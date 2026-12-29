//! Platform-independent qualification. Analytic references have no dependency
//! on the stage coefficients in methods.rs.
use crate::{
    Method, Options, Progress, Solver, SolverError, Stats, System, TrialError, bound_pair,
};
use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Verification {
    pub passed: bool,
    pub baseline: Measurements,
    pub refined: Measurements,
    pub explicit: Measurements,
    pub bound: f64,
    pub binding_residual: f64,
    pub event_time_s: f64,
    pub exact_resume: bool,
    pub rollback: bool,
    pub singular_rejections: u64,
    pub refinement_difference: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Measurements {
    pub policy: Options,
    pub maximum_error: f64,
    pub maximum_balance_residual: f64,
    pub decay_error: f64,
    pub algebraic_residual: f64,
    pub pair_stats: Stats,
    pub samples: Vec<PairSample>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PairSample {
    pub time_s: f64,
    pub amounts: [f64; 4],
    pub extents: [f64; 2],
}

fn require(fixture: &'static str, value: f64, limit: f64) -> Result<(), SolverError> {
    if !value.is_finite() || value > limit {
        return Err(SolverError::Verification {
            fixture,
            value,
            limit,
        });
    }
    Ok(())
}

struct Pairs;
impl System for Pairs {
    fn rhs(&self, _t: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        let fast = 999.0 * y[0] - y[1];
        let slow = 0.75 * y[2] - 0.25 * y[3];
        dy.copy_from_slice(&[-fast, fast, -slow, slow, fast, slow]);
        Ok(())
    }
    fn validate(&self, _t: f64, y: &[f64]) -> Result<(), TrialError> {
        if balance(y) > 1e-10 {
            return Err(TrialError::Invariant(
                "pair or extent residual above 1e-10".into(),
            ));
        }
        Ok(())
    }
}

fn balance(y: &[f64]) -> f64 {
    (y[0] + y[1] - 1.0)
        .abs()
        .max((y[2] + y[3] - 1.0).abs())
        .max((y[1] - y[4]).abs())
        .max((y[3] - y[5]).abs())
}

// Index-one test g = a z - y_2. The regular fixture uses a = 1. Set a = 0
// for a failure injection independent of whether the residual is small.
struct Decay {
    guess: f64,
    a: f64,
}
impl Decay {
    fn project(&self, second: f64) -> Result<f64, TrialError> {
        if self.a == 0. {
            return Err(TrialError::Singular { column: 2 });
        }
        Ok(self.guess - (self.a * self.guess - second) / self.a)
    }
}
impl System for Decay {
    fn rhs(&self, _t: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        dy[0] = -0.1 * y[0];
        dy[1] = -0.1 * self.project(y[1])?;
        Ok(())
    }
}

struct Clock(bool);
impl System for Clock {
    fn rhs(&self, _t: f64, _y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        let flux = if self.0 { 1.0 } else { 0.0 };
        dy.copy_from_slice(&[-flux, flux]);
        Ok(())
    }
    fn guard(&self, _t: f64, y: &[f64]) -> Result<Option<f64>, TrialError> {
        Ok(self.0.then_some(y[0] - 0.75))
    }
}

fn solve_pairs(policy: Options) -> Result<Measurements, SolverError> {
    let mut s = Solver::new(0.0, vec![1., 0., 1., 0., 0., 0.], 4, vec![1.; 6], policy)?;
    let mut maximum_error: f64 = 0.;
    let mut maximum_balance_residual: f64 = 0.;
    let mut samples = Vec::new();
    for t in [0., 0.001, 0.01, 0.1, 1., 5.] {
        if s.advance(&Pairs, t, 100_000)? != Progress::Reached {
            return Err(SolverError::Invalid("pair fixture exceeded attempt budget"));
        }
        let y = s.state();
        let fast = (1. + 999. * (-1000. * t).exp()) / 1000.;
        let slow = 0.25 + 0.75 * (-t).exp();
        for (&x, target) in y
            .iter()
            .zip([fast, 1. - fast, slow, 1. - slow, 1. - fast, 1. - slow])
        {
            maximum_error = maximum_error.max((x - target).abs());
        }
        maximum_balance_residual = maximum_balance_residual.max(balance(y));
        samples.push(PairSample {
            time_s: t,
            amounts: [y[0], y[1], y[2], y[3]],
            extents: [y[4], y[5]],
        });
    }
    require("pair trajectory", maximum_error, 1e-5)?;
    require("closed pairs and extents", maximum_balance_residual, 1e-10)?;
    let mut decay_error: f64 = 0.;
    let mut algebraic_residual: f64 = 0.;
    for guess in [1., 0.] {
        let sys = Decay { guess, a: 1.0 };
        let projected = sys
            .project(1.)
            .map_err(|source| SolverError::State { time_s: 0., source })?;
        require("consistent initialization", (projected - 1.).abs(), 1e-9)?;
        let mut decay = Solver::new(0., vec![1., 1.], 2, vec![1.; 2], policy)?;
        if decay.advance(&sys, 0.4, 20_000)? != Progress::Reached {
            return Err(SolverError::Invalid(
                "decay fixture exceeded attempt budget",
            ));
        }
        let y = decay.state();
        let algebraic = sys.project(y[1]).map_err(|source| SolverError::State {
            time_s: decay.time(),
            source,
        })?;
        for x in [y[0], y[1], algebraic] {
            decay_error = decay_error.max((x - (-0.04f64).exp()).abs());
        }
        algebraic_residual = algebraic_residual.max((algebraic - y[1]).abs());
    }
    require("reduced algebraic decay", decay_error, 1e-5)?;
    require("algebraic residual", algebraic_residual, 1e-9)?;
    Ok(Measurements {
        policy,
        maximum_error,
        maximum_balance_residual,
        decay_error,
        algebraic_residual,
        pair_stats: s.stats(),
        samples,
    })
}

fn event_clock() -> Result<f64, SolverError> {
    let policy = Options {
        initial_step: 0.6,
        max_step: 0.6,
        ..Options::default()
    };
    let mut s = Solver::new(0., vec![1., 0.], 1, vec![1.; 2], policy)?;
    if s.advance(&Clock(true), 1., 1)? != Progress::Event {
        return Err(SolverError::Invalid("missed state event"));
    }
    let root = s.time();
    require("clock event time", (root - 0.25).abs(), 1e-7)?;
    let mut resumed = Solver::restore(s.checkpoint())?;
    if s.advance(&Clock(false), 1., 8)? != Progress::Reached {
        return Err(SolverError::Invalid("clock stopped early"));
    }
    while resumed.advance(&Clock(false), 1., 1)? == Progress::Pending {}
    if s.checkpoint() != resumed.checkpoint() || s.stats().events != 1 {
        return Err(SolverError::Invalid("event replay mismatch"));
    }
    require("clock inventory", (s.state()[0] - 0.75).abs(), 1e-10)?;
    require("clock extent", (s.state()[1] - 0.25).abs(), 1e-10)?;
    Ok(root)
}

/// Run §§19.11–12 synthetic gates on the invoking target. Any missed gate
/// returns a named failure instead of an apparently successful report.
pub fn verify() -> Result<Verification, SolverError> {
    let policy = Options {
        method: Method::Implicit,
        ..Options::default()
    };
    let baseline = solve_pairs(policy)?;
    let refined = solve_pairs(Options {
        rtol: policy.rtol / 10.,
        atol: policy.atol / 10.,
        max_step: policy.max_step / 2.,
        ..policy
    })?;
    let explicit = solve_pairs(Options::default())?;
    let refinement_difference = baseline
        .samples
        .iter()
        .zip(&refined.samples)
        .flat_map(|(a, b)| {
            a.amounts
                .iter()
                .zip(&b.amounts)
                .chain(a.extents.iter().zip(&b.extents))
        })
        .map(|(a, b)| (a - b).abs())
        .fold(0.0, f64::max);
    require("refinement agreement", refinement_difference, 1e-5)?;
    let bound =
        bound_pair(2., 1., 1.).map_err(|source| SolverError::State { time_s: 0., source })?;
    let binding_residual = ((2. - bound) * (1. - bound) - bound).abs();
    require(
        "physical binding root",
        (bound - (2. - 2f64.sqrt())).abs(),
        1e-9,
    )?;
    require("mass-action binding", binding_residual, 1e-9)?;
    if crate::validate_bound(2., 1., 2. + 2f64.sqrt()).is_ok() {
        return Err(SolverError::Invalid("accepted nonphysical binding root"));
    }
    let event_time_s = event_clock()?;
    let mut stock = Solver::new(0., vec![1., 0.], 1, vec![1.; 2], policy)?;
    let before = stock.checkpoint();
    let demand = 0.6 + 0.6;
    if !matches!(
        stock.apply_jump(&Clock(false), &[-demand, demand]),
        Err(SolverError::State {
            source: TrialError::Negative { .. },
            ..
        })
    ) || before != stock.checkpoint()
    {
        return Err(SolverError::Invalid(
            "simultaneous withdrawal was not atomic",
        ));
    }
    let failed = stock.advance(&Decay { a: 0., guess: 0. }, 1., 64);
    if !matches!(
        failed,
        Err(SolverError::Rejected {
            source: TrialError::Singular { column: 2 },
            ..
        })
    ) || stock.stats().accepted != 0
        || stock.time() != 0.
        || stock.state() != [1.0, 0.0]
    {
        return Err(SolverError::Invalid(
            "singular constraint violated rollback contract",
        ));
    }
    Ok(Verification {
        passed: true,
        baseline,
        refined,
        explicit,
        bound,
        binding_residual,
        event_time_s,
        exact_resume: true,
        rollback: true,
        singular_rejections: stock.stats().rejected,
        refinement_difference,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reference_gates() -> Result<(), SolverError> {
        let report = verify()?;
        assert!(report.refined.maximum_error < report.baseline.maximum_error);
        assert!(report.baseline.pair_stats.rejected > 0);
        assert_eq!(report, verify()?);
        Ok(())
    }
}
