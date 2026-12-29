//! One attempted step. All stage vectors include the auxiliary extents.
use crate::{Method, Options, Stats, System, TrialError, check};

pub(crate) struct Context<'a> {
    pub system: &'a dyn System,
    pub options: Options,
    pub scales: &'a [f64],
    pub nonnegative: usize,
    pub stats: &'a mut Stats,
}

impl Context<'_> {
    fn rhs(&mut self, t: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        check(y, self.nonnegative, "trial state")?;
        self.stats.evaluations = self
            .stats
            .evaluations
            .checked_add(1)
            .ok_or(TrialError::CounterOverflow)?;
        dy.fill(f64::NAN);
        self.system.rhs(t, y, dy)?;
        check(dy, 0, "derivative")
    }

    fn weight(&self, i: usize, x: f64, y: f64) -> Result<f64, TrialError> {
        let w = self.options.atol * self.scales[i] + self.options.rtol * x.abs().max(y.abs());
        if !w.is_finite() {
            return Err(TrialError::nonfinite("error weight", i, w));
        }
        Ok(w)
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Scratch {
    k: [Vec<f64>; 5],
    stage: Vec<f64>,
    embedded: Vec<f64>,
    pub end: Vec<f64>,
    newton: Option<Newton>,
}

impl Scratch {
    pub(crate) fn new(n: usize, method: Method) -> Self {
        Self {
            k: std::array::from_fn(|_| vec![0.; n]),
            stage: vec![0.; n],
            embedded: vec![0.; n],
            end: vec![0.; n],
            newton: if method == Method::Implicit {
                Some(Newton::new(n))
            } else {
                None
            },
        }
    }

    pub(crate) fn trial(
        &mut self,
        c: &mut Context<'_>,
        t: f64,
        end: f64,
        y: &[f64],
    ) -> Result<f64, TrialError> {
        let h = end - t;
        let [start, k1, k2, k3, last] = &mut self.k;
        c.rhs(t, y, start)?;
        let stage = &mut self.stage;
        if let Some(newton) = &mut self.newton {
            // Alexander (1977). Diagonal satisfies 6g³ - 18g² + 9g - 1 = 0.
            let g = 0.435866521508459;
            let a21 = (1.0 - g) / 2.0;
            let a31 = -1.5 * g * g + 4.0 * g - 0.25;
            let a32 = 1.0 - g - a31;
            // Embedded weights choose b3=0 and solve sum b=1, b.c=1/2.
            let b2 = (0.5 - g) / a21;
            newton.stage(c, t + g * h, y, g * h, y, k1)?;
            for i in 0..y.len() {
                stage[i] = y[i] + h * a21 * k1[i];
            }
            newton.stage(c, t + (g + a21) * h, stage, g * h, y, k2)?;
            for i in 0..y.len() {
                stage[i] = y[i] + h * (a31 * k1[i] + a32 * k2[i]);
                self.embedded[i] = y[i] + h * ((1.0 - b2) * k1[i] + b2 * k2[i]);
            }
            newton.stage(c, end, stage, g * h, y, k3)?;
            // Reassemble from rates so linear invariants survive finite Newton tolerance.
            for i in 0..y.len() {
                self.end[i] = stage[i] + g * h * k3[i];
            }
        } else {
            // SSPRK(3,3) with an embedded Heun estimate. For linear decay the
            // defect has magnitude |lambda*h|^3/6, even at lambda*h = -1.
            for i in 0..y.len() {
                stage[i] = y[i] + h * start[i];
            }
            c.rhs(end, stage, k2)?;
            for i in 0..y.len() {
                stage[i] = y[i] + 0.25 * h * (start[i] + k2[i]);
                self.embedded[i] = y[i] + 0.5 * h * (start[i] + k2[i]);
            }
            c.rhs(t + 0.5 * h, stage, k3)?;
            for i in 0..y.len() {
                self.end[i] = y[i] + h * (start[i] + k2[i] + 4.0 * k3[i]) / 6.0;
            }
        }
        c.rhs(end, &self.end, last)?;
        let mut norm: f64 = 0.0;
        for (i, &x) in y.iter().enumerate() {
            let error = (self.end[i] - self.embedded[i]).abs() / c.weight(i, x, self.end[i])?;
            if !error.is_finite() {
                return Err(TrialError::nonfinite("error", i, error));
            }
            norm = norm.max(error);
        }
        if norm > 1.0 {
            return Err(TrialError::LocalError { norm });
        }
        Ok(norm)
    }

    pub(crate) fn interpolate(&self, y: &[f64], h: f64, u: f64, output: &mut [f64]) {
        crate::integration::hermite(y, &self.end, &self.k[0], &self.k[4], h, u, output);
    }

    pub(crate) fn copy_slopes(&self, start: &mut [f64], last: &mut [f64]) {
        start.copy_from_slice(&self.k[0]);
        last.copy_from_slice(&self.k[4]);
    }
}

#[derive(Clone, Debug)]
struct Newton {
    x: Vec<f64>,
    jac: Vec<f64>,
    correction: Vec<f64>,
    probe: Vec<f64>,
}

impl Newton {
    fn new(n: usize) -> Self {
        Self {
            x: vec![0.; n],
            jac: vec![0.; n * n],
            correction: vec![0.; n],
            probe: vec![0.; n],
        }
    }

    fn stage(
        &mut self,
        c: &mut Context<'_>,
        t: f64,
        base: &[f64],
        gh: f64,
        initial: &[f64],
        rate: &mut [f64],
    ) -> Result<(), TrialError> {
        self.x.copy_from_slice(initial);
        let n = initial.len();
        let mut residual: f64 = 0.0;
        for _ in 0..10 {
            c.rhs(t, &self.x, rate)?;
            residual = 0.0;
            for i in 0..n {
                let r = (base[i] - self.x[i]) + gh * rate[i];
                let weighted = r.abs() / c.weight(i, initial[i], self.x[i])?;
                if !weighted.is_finite() {
                    return Err(TrialError::nonfinite("Newton residual", i, weighted));
                }
                residual = residual.max(weighted);
                self.correction[i] = r / c.scales[i];
            }
            if residual <= 0.001 {
                return Ok(());
            }
            c.stats.newton_iterations = c
                .stats
                .newton_iterations
                .checked_add(1)
                .ok_or(TrialError::CounterOverflow)?;
            // Forward differences in each scaled coordinate preserve feasibility at zero.
            for j in 0..n {
                let x = self.x[j];
                self.x[j] += f64::EPSILON.sqrt() * x.abs().max(c.scales[j]);
                let dx = self.x[j] - x;
                c.rhs(t, &self.x, &mut self.probe)?;
                self.x[j] = x;
                for i in 0..n {
                    let df = (self.probe[i] - rate[i]) / dx;
                    let diag = if i == j { 1.0 } else { 0.0 };
                    self.jac[i * n + j] = diag - gh * df * (c.scales[j] / c.scales[i]);
                }
            }
            solve(&mut self.jac, &mut self.correction)?;
            for i in 0..n {
                self.x[i] += c.scales[i] * self.correction[i];
            }
            // An infeasible Newton iterate rejects the entire attempt. Never clamp it.
        }
        Err(TrialError::Newton { residual })
    }
}

// Partial-pivot elimination on the dimensionless Newton matrix.
fn solve(a: &mut [f64], b: &mut [f64]) -> Result<(), TrialError> {
    check(a, 0, "Jacobian")?;
    let n = b.len();
    for k in 0..n {
        let mut p = k;
        for i in k + 1..n {
            if a[i * n + k].abs() > a[p * n + k].abs() {
                p = i;
            }
        }
        if a[p * n + k].abs() <= f64::EPSILON {
            return Err(TrialError::Singular { column: k });
        }
        if p != k {
            for j in k..n {
                a.swap(p * n + j, k * n + j);
            }
            b.swap(p, k);
        }
        for i in k + 1..n {
            let multiplier = a[i * n + k] / a[k * n + k];
            for j in k + 1..n {
                a[i * n + j] -= multiplier * a[k * n + j];
            }
            b[i] -= multiplier * b[k];
        }
    }
    for i in (0..n).rev() {
        for j in i + 1..n {
            b[i] -= a[i * n + j] * b[j];
        }
        b[i] /= a[i * n + i];
    }
    check(b, 0, "Newton correction")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pivot_and_rank_loss() -> Result<(), TrialError> {
        let mut b = [4., 3.];
        solve(&mut [0., 2., 1., 1.], &mut b)?;
        assert_eq!(b, [1., 2.]);
        assert_eq!(
            solve(&mut [1., 2., 2., 4.], &mut b),
            Err(TrialError::Singular { column: 1 })
        );
        Ok(())
    }
}
