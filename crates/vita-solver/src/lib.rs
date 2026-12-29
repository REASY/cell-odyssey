//! Bounded, transactional integration for InnerCosmos. See the crate README for
//! method choices, numerical assumptions and the restart contract.
mod integration;
mod methods;
mod verification;

use serde::{Deserialize, Serialize};
use thiserror::Error;

pub use integration::{Checkpoint, Solver};
pub use verification::{Measurements, PairSample, Verification, verify};

/// A system supplies the same rate law at every stage, without side effects.
/// The mutable output is scratch memory. Fill each derivative, including
/// signed reaction/port counters, on every evaluation. Time is in seconds.
pub trait System {
    fn rhs(&self, time_s: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError>;

    /// Check the complete proposed physical state, including counter balances.
    fn validate(&self, _time_s: f64, _y: &[f64]) -> Result<(), TrialError> {
        Ok(())
    }

    /// One continuous scalar guard per smooth segment. Disable on firing,
    /// or switch the model before the next call. Detects sign crossings.
    fn guard(&self, _time_s: f64, _y: &[f64]) -> Result<Option<f64>, TrialError> {
        Ok(None)
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum Method {
    /// SSPRK(3,3) with an embedded Heun estimator.
    Explicit,
    /// Alexander's three-stage L-stable SDIRK with a second-order estimator.
    Implicit,
}

/// Builder inputs. The solver validates all fields before accepting them.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Options {
    pub method: Method,
    pub rtol: f64,
    /// Multiplier of each physical scale.
    pub atol: f64,
    pub initial_step: f64,
    pub max_step: f64,
    pub max_rejections: u32,
}

impl Default for Options {
    fn default() -> Self {
        Self {
            method: Method::Explicit,
            rtol: 1e-6,
            atol: 1e-10,
            initial_step: 0.001,
            max_step: 0.1,
            max_rejections: 32,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Stats {
    pub accepted: u64,
    pub rejected: u64,
    pub evaluations: u64,
    pub newton_iterations: u64,
    pub events: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Progress {
    Reached,
    Pending,
    Event,
}

#[derive(Clone, Debug, Error, Serialize, PartialEq)]
#[serde(tag = "code", content = "evidence")]
pub enum TrialError {
    #[error("inadmissible rate evaluation: {0}")]
    Domain(String),
    #[error("invariant failed: {0}")]
    Invariant(String),
    #[error("non-finite {quantity} {token} at coordinate {index}")]
    NonFinite {
        quantity: &'static str,
        index: usize,
        token: &'static str,
    },
    #[error("negative amount {value} at coordinate {index}")]
    Negative { index: usize, value: f64 },
    #[error("{pool} residual {residual} {units} exceeds {tolerance}")]
    Balance {
        pool: &'static str,
        residual: f64,
        units: &'static str,
        tolerance: f64,
    },
    #[error("local weighted error {norm} exceeds one")]
    LocalError { norm: f64 },
    #[error("singular constraint or Newton matrix at pivot {column}")]
    Singular { column: usize },
    #[error("Newton iteration failed at scaled residual {residual}")]
    Newton { residual: f64 },
    #[error("event guard changed definition within a smooth interval")]
    GuardChanged,
    #[error("solver statistics exhausted their representation")]
    CounterOverflow,
}

impl TrialError {
    fn nonfinite(quantity: &'static str, index: usize, value: f64) -> Self {
        let token = if value.is_nan() {
            "NaN"
        } else if value.is_sign_negative() {
            "-Infinity"
        } else {
            "+Infinity"
        };
        Self::NonFinite {
            quantity,
            index,
            token,
        }
    }
}

#[derive(Clone, Debug, Error, Serialize, PartialEq)]
#[serde(tag = "code", content = "evidence")]
pub enum SolverError {
    #[error("invalid solver request: {0}")]
    Invalid(&'static str),
    #[error("invalid state at {time_s} s: {source}")]
    State {
        time_s: f64,
        #[source]
        source: TrialError,
    },
    #[error("time cannot advance from {time_s} s by {step_s} s")]
    NoProgress { time_s: f64, step_s: f64 },
    #[error(
        "{method:?} at {time_s} s failed after {rejections} rejections (step {step_s} s): {source}"
    )]
    Rejected {
        method: Method,
        time_s: f64,
        step_s: f64,
        rejections: u32,
        last_trial_iterations: u64,
        last_trial_evaluations: u64,
        #[source]
        source: TrialError,
    },
    #[error("qualification failed for {fixture}: {value} exceeds {limit}")]
    Verification {
        fixture: &'static str,
        value: f64,
        limit: f64,
    },
}

fn check(values: &[f64], nonnegative: usize, quantity: &'static str) -> Result<(), TrialError> {
    for (index, &value) in values.iter().enumerate() {
        if !value.is_finite() {
            return Err(TrialError::nonfinite(quantity, index, value));
        }
        if index < nonnegative && value < 0.0 {
            return Err(TrialError::Negative { index, value });
        }
    }
    Ok(())
}

/// Stable lower root of (a-q)(b-q) = kd q for one independent binding pair.
/// Totals and dissociation constant must use the same concentration unit.
pub fn bound_pair(a: f64, b: f64, kd: f64) -> Result<f64, TrialError> {
    check(&[a, b, kd], 3, "binding input")?;
    if kd == 0.0 {
        return Err(TrialError::Domain(
            "binding constant must be positive".into(),
        ));
    }
    let hi = a.max(b);
    let lo = a.min(b);
    let scale = hi.max(kd);
    let (x, y, k) = (hi / scale, lo / scale, kd / scale);
    let disc = ((x - y) * (x - y) + k * (2.0 * (x + y) + k)).sqrt();
    let q = lo * ((2.0 * x) / (x + y + k + disc));
    validate_bound(a, b, q)?;
    Ok(q)
}

fn validate_bound(a: f64, b: f64, q: f64) -> Result<(), TrialError> {
    if !q.is_finite() || q < 0. || q > a.min(b) {
        return Err(TrialError::Invariant(
            "binding root outside available inventory".into(),
        ));
    }
    Ok(())
}
