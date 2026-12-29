use crate::{
    Method, Options, Progress, SolverError, Stats, System, TrialError, check,
    methods::{Context, Scratch},
};
use serde::{Deserialize, Serialize};

/// Transport record. Only Solver::restore can turn it into a live solver.
/// The owning experiment separately binds its model revision and event cursor.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Checkpoint {
    version: u32,
    time_s: f64,
    state: Vec<f64>,
    nonnegative: usize,
    scales: Vec<f64>,
    options: Options,
    next_step: f64,
    consecutive_rejections: u32,
    stats: Stats,
}

impl Checkpoint {
    fn validate(&self) -> Result<(), SolverError> {
        let n = self.state.len();
        let o = self.options;
        if self.version != 1
            || n == 0
            || self.scales.len() != n
            || self.nonnegative > n
            || n > 65536
            || (o.method == Method::Implicit && n > 512)
        {
            return Err(SolverError::Invalid(
                "invalid checkpoint version, dimension or layout",
            ));
        }
        if !self.time_s.is_finite() || self.time_s < 0.0 {
            return Err(SolverError::Invalid("invalid biological time"));
        }
        if [o.rtol, o.atol, o.initial_step, o.max_step, self.next_step]
            .iter()
            .any(|v| !v.is_finite() || *v <= 0.0)
            || self.next_step > o.max_step
            || o.max_rejections == 0
            || o.max_rejections > 128
            || self.consecutive_rejections >= o.max_rejections
            || self.stats.rejected < u64::from(self.consecutive_rejections)
            || self.stats.events > self.stats.accepted
            || self
                .scales
                .iter()
                .any(|s| !(s * o.atol).is_finite() || s * o.atol <= 0.0)
        {
            return Err(SolverError::Invalid(
                "invalid tolerances, scales, controller or counters",
            ));
        }
        check(&self.state, self.nonnegative, "state").map_err(|source| SolverError::State {
            time_s: self.time_s,
            source,
        })
    }
}

/// Fixed-layout trajectory. Only successful attempts can replace the accepted
/// state. Attempt counts and step adaptation survive a yield on a rejected step.
#[derive(Clone, Debug)]
pub struct Solver {
    current: Checkpoint,
    trial: Scratch,
    candidate: Vec<f64>,
    dense: Dense,
}

#[derive(Clone, Debug)]
struct Dense {
    start: f64,
    end: f64,
    previous: Vec<f64>,
    slope0: Vec<f64>,
    slope1: Vec<f64>,
}

impl Solver {
    /// The first nonnegative coordinates are inventories. Remaining coordinates
    /// may be signed and have individual physical scales like the inventories.
    pub fn new(
        time_s: f64,
        y: Vec<f64>,
        nonnegative: usize,
        scales: Vec<f64>,
        options: Options,
    ) -> Result<Self, SolverError> {
        Self::restore(Checkpoint {
            version: 1,
            time_s,
            state: y,
            nonnegative,
            scales,
            options,
            next_step: options.initial_step.min(options.max_step),
            consecutive_rejections: 0,
            stats: Stats::default(),
        })
    }

    /// Rebuild scratch arrays. No rates or uncommitted stages are trusted.
    pub fn restore(checkpoint: Checkpoint) -> Result<Self, SolverError> {
        checkpoint.validate()?;
        let n = checkpoint.state.len();
        Ok(Self {
            trial: Scratch::new(n, checkpoint.options.method),
            candidate: vec![0.; n],
            dense: Dense {
                start: checkpoint.time_s,
                end: checkpoint.time_s,
                previous: vec![0.; n],
                slope0: vec![0.; n],
                slope1: vec![0.; n],
            },
            current: checkpoint,
        })
    }

    pub fn time(&self) -> f64 {
        self.current.time_s
    }
    pub fn state(&self) -> &[f64] {
        &self.current.state
    }
    pub fn stats(&self) -> Stats {
        self.current.stats
    }
    pub fn nonnegative(&self) -> usize {
        self.current.nonnegative
    }
    pub fn scales(&self) -> &[f64] {
        &self.current.scales
    }
    pub fn options(&self) -> Options {
        self.current.options
    }
    pub fn checkpoint(&self) -> Checkpoint {
        self.current.clone()
    }

    /// Apply a single simultaneous jump after its owner has aggregated all
    /// stoichiometrically coupled changes. No partial mutation on failure.
    pub fn apply_jump(&mut self, system: &dyn System, delta: &[f64]) -> Result<(), SolverError> {
        if delta.len() != self.state().len() {
            return Err(SolverError::Invalid("jump layout mismatch"));
        }
        let time_s = self.time();
        for ((dest, &x), &d) in self
            .candidate
            .iter_mut()
            .zip(self.current.state.iter())
            .zip(delta)
        {
            *dest = x + d;
        }
        check(&self.candidate, self.nonnegative(), "jump")
            .and_then(|()| system.validate(time_s, &self.candidate))
            .map_err(|source| SolverError::State { time_s, source })?;
        self.current.state.copy_from_slice(&self.candidate);
        self.current.consecutive_rejections = 0;
        self.current.next_step = self.options().initial_step.min(self.options().max_step);
        self.dense.start = time_s;
        self.dense.end = time_s;
        Ok(())
    }

    /// Hermite sample from the last accepted interval. A jump, event or restore
    /// invalidates the previous interval. Observations never change controller state.
    pub fn sample(&self, system: &dyn System, time_s: f64) -> Result<Vec<f64>, SolverError> {
        if !time_s.is_finite() || time_s < self.dense.start || time_s > self.time() {
            return Err(SolverError::Invalid(
                "sample outside last accepted interval",
            ));
        }
        let d = &self.dense;
        let mut y = self.state().to_vec();
        if time_s < self.time() {
            let h = d.end - d.start;
            let u = (time_s - d.start) / h;
            hermite(
                &d.previous,
                self.state(),
                &d.slope0,
                &d.slope1,
                h,
                u,
                &mut y,
            );
        }
        check(&y, self.nonnegative(), "sample")
            .and_then(|()| system.validate(time_s, &y))
            .map_err(|source| SolverError::State { time_s, source })?;
        Ok(y)
    }

    /// One hard stop, with the caller's forcing fixed to the left-hand segment
    /// through the stop itself. A budget counts attempts, including rejected ones.
    /// On Event the owner handles priority and the right-hand mode before resuming.
    pub fn advance(
        &mut self,
        system: &dyn System,
        stop_s: f64,
        max_attempts: usize,
    ) -> Result<Progress, SolverError> {
        let c = &mut self.current;
        if !stop_s.is_finite() || stop_s < c.time_s || max_attempts == 0 {
            return Err(SolverError::Invalid(
                "a nondecreasing finite stop and positive budget are required",
            ));
        }
        system
            .validate(c.time_s, &c.state)
            .map_err(|source| SolverError::State {
                time_s: c.time_s,
                source,
            })?;
        if stop_s == c.time_s {
            return Ok(Progress::Reached);
        }
        for _ in 0..max_attempts {
            let t = c.time_s;
            let end = if stop_s - t <= c.next_step {
                stop_s
            } else {
                (t + c.next_step).min(stop_s)
            };
            if end <= t {
                return Err(SolverError::NoProgress {
                    time_s: t,
                    step_s: c.next_step,
                });
            }
            let h = end - t;
            let previous_stats = c.stats;
            let mut context = Context {
                system,
                options: c.options,
                nonnegative: c.nonnegative,
                scales: &c.scales,
                stats: &mut c.stats,
            };
            let trial = self
                .trial
                .trial(&mut context, t, end, &c.state)
                .and_then(|norm| {
                    let at = locate(
                        system,
                        t,
                        end,
                        &c.state,
                        c.nonnegative,
                        &self.trial,
                        &mut self.candidate,
                    )?;
                    let y = if at.is_some() {
                        &self.candidate
                    } else {
                        &self.trial.end
                    };
                    check(y, c.nonnegative, "candidate")?;
                    system.validate(at.unwrap_or(end), y)?;
                    Ok((at, norm))
                });
            let (event, norm) = match trial {
                Ok(v) => v,
                Err(source) => {
                    c.stats.rejected = bump(c.stats.rejected, t)?;
                    c.consecutive_rejections += 1;
                    if c.consecutive_rejections >= c.options.max_rejections || t + h * 0.5 <= t {
                        // No pending retry remains. Retain the last good physical state.
                        let rejections = c.consecutive_rejections;
                        c.consecutive_rejections = 0;
                        return Err(SolverError::Rejected {
                            method: c.options.method,
                            time_s: t,
                            step_s: h,
                            rejections,
                            last_trial_iterations: c.stats.newton_iterations
                                - previous_stats.newton_iterations,
                            last_trial_evaluations: c.stats.evaluations
                                - previous_stats.evaluations,
                            source,
                        });
                    }
                    c.next_step = h * 0.5;
                    continue;
                }
            };
            let accepted = bump(c.stats.accepted, t)?;
            c.consecutive_rejections = 0;
            if let Some(root) = event {
                c.stats.events = bump(c.stats.events, t)?;
                c.stats.accepted = accepted;
                c.time_s = root;
                c.state.copy_from_slice(&self.candidate);
                c.next_step = c.options.initial_step.min(c.options.max_step);
                self.dense.start = root;
                self.dense.end = root;
                return Ok(Progress::Event);
            }
            self.dense.start = t;
            self.dense.end = end;
            self.dense.previous.copy_from_slice(&c.state);
            self.trial
                .copy_slopes(&mut self.dense.slope0, &mut self.dense.slope1);
            c.stats.accepted = accepted;
            c.state.copy_from_slice(&self.trial.end);
            c.time_s = end;
            // Keep accepted step sizes on a simple grid. A small final remainder
            // at a hard stop must not determine the next full proposed step.
            if norm < 0.08 && h >= c.next_step * 0.99 {
                c.next_step = (c.next_step * 2.0).min(c.options.max_step);
            }
            if end == stop_s {
                return Ok(Progress::Reached);
            }
        }
        Ok(Progress::Pending)
    }
}

fn bump(counter: u64, time_s: f64) -> Result<u64, SolverError> {
    counter.checked_add(1).ok_or(SolverError::State {
        time_s,
        source: TrialError::CounterOverflow,
    })
}

fn guard(system: &dyn System, t: f64, y: &[f64]) -> Result<Option<f64>, TrialError> {
    let g = system.guard(t, y)?;
    if let Some(value) = g.filter(|x| !x.is_finite()) {
        return Err(TrialError::nonfinite("guard", 0, value));
    }
    Ok(g)
}

fn locate(
    system: &dyn System,
    t: f64,
    end: f64,
    y: &[f64],
    nonnegative: usize,
    trial: &Scratch,
    sample: &mut [f64],
) -> Result<Option<f64>, TrialError> {
    let (a, b) = (guard(system, t, y)?, guard(system, end, &trial.end)?);
    let (a, b) = match (a, b) {
        (None, None) => return Ok(None),
        (Some(a), Some(b)) => (a, b),
        _ => return Err(TrialError::GuardChanged),
    };
    if a == 0.0 || (b != 0.0 && a.is_sign_positive() == b.is_sign_positive()) {
        return Ok(None);
    }
    if b == 0.0 {
        sample.copy_from_slice(&trial.end);
        return Ok(Some(end));
    }
    let (mut lo, mut hi) = (t, end);
    for _ in 0..64 {
        let mid = lo + (hi - lo) * 0.5;
        if mid == lo || mid == hi {
            break;
        }
        trial.interpolate(y, end - t, (mid - t) / (end - t), sample);
        check(sample, nonnegative, "event interpolation")?;
        let m = guard(system, mid, sample)?.ok_or(TrialError::GuardChanged)?;
        if m == 0.0 {
            return Ok(Some(mid));
        }
        if m.is_sign_positive() == a.is_sign_positive() {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    trial.interpolate(y, end - t, (hi - t) / (end - t), sample);
    Ok(Some(hi))
}

pub(crate) fn hermite(
    y: &[f64],
    end: &[f64],
    k0: &[f64],
    k1: &[f64],
    h: f64,
    u: f64,
    output: &mut [f64],
) {
    let v = 1.0 - u;
    for (i, dest) in output.iter_mut().enumerate() {
        *dest =
            y[i] + u * u * (3.0 - 2.0 * u) * (end[i] - y[i]) + h * u * v * (v * k0[i] - u * k1[i]);
    }
}
