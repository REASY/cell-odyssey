//! M8 upper-glycolysis contrasts. See docs/onset.md. The glucose signal
//! changes reaction mobility only. It never enters the material balances.
pub(crate) mod bath;
use crate::{Pool, Stage};
use bath::Profile;
use serde::Serialize;
use vita_solver::TrialError;

pub(crate) const HYPOTHESIS: &str = "r1-f1-onset-v1";
pub(crate) const EVIDENCE: &str = "Retrospective glucose timing, G6P binding, PGI exchange and PFK activity hypotheses. No ATP or redox fit.";

#[derive(Debug, Default, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Pfk {
    #[default]
    Baseline,
    Instant,
    TwoSeconds,
}

#[derive(Debug, Default, Clone, Copy, Serialize, PartialEq, Eq)]
pub(crate) struct Kinetics {
    pub(crate) bind_g6p: bool,
    pub(crate) pgi_near_equilibrium: bool,
    pub(crate) pfk: Pfk,
}

#[derive(Debug, Default, Clone, Copy, Serialize, PartialEq, Eq)]
pub struct Plan {
    pub(crate) profile: Profile,
    pub(crate) kinetics: Kinetics,
}

impl Plan {
    pub(crate) const REPLAY: Self = Self {
        profile: Profile::NonAdapted,
        kinetics: Kinetics {
            bind_g6p: true,
            pgi_near_equilibrium: true,
            pfk: Pfk::TwoSeconds,
        },
    };
}

impl Kinetics {
    pub(crate) fn design() -> impl Iterator<Item = Self> {
        [false, true].into_iter().flat_map(|bind_g6p| {
            [false, true]
                .into_iter()
                .flat_map(move |pgi_near_equilibrium| {
                    [Pfk::Baseline, Pfk::Instant, Pfk::TwoSeconds]
                        .into_iter()
                        .map(move |pfk| Self {
                            bind_g6p,
                            pgi_near_equilibrium,
                            pfk,
                        })
                })
        })
    }

    /// Changing one shared reference potential affects both G02 and G03.
    /// The same potential must enter chemical work at every accepted state.
    pub(crate) fn potential(self, stage: Stage, pool: Pool) -> f64 {
        if self.pgi_near_equilibrium && pool == Pool::F6p {
            pool.potential(stage) + 1.9
        } else {
            pool.potential(stage)
        }
    }
}

/// Only the lagged case owns one additional state. The other two have
/// no hidden history to initialize or serialize.
pub(crate) enum Gate {
    Baseline,
    Instant,
    Relaxing(usize),
}
impl Gate {
    pub(crate) fn new(pfk: Pfk, offset: usize) -> Self {
        match pfk {
            Pfk::Baseline => Self::Baseline,
            Pfk::Instant => Self::Instant,
            Pfk::TwoSeconds => Self::Relaxing(offset),
        }
    }
    pub(crate) fn initial(&self) -> Option<f64> {
        matches!(self, Self::Relaxing(_)).then_some(0.5)
    }
    pub(crate) fn check(&self, state: &[f64]) -> Result<(), TrialError> {
        if let Self::Relaxing(i) = *self
            && !(0.0..=1.0).contains(&state[i])
        {
            return Err(TrialError::Invariant(format!(
                "G03 PFK activity {} outside [0, 1]",
                state[i]
            )));
        }
        Ok(())
    }
    pub(crate) fn multiplier(&self, glucose: f64, y: &[f64], dy: &mut [f64]) -> f64 {
        let target = glucose / (1. + glucose);
        match *self {
            Self::Baseline => 1.,
            Self::Instant => 2. * target,
            Self::Relaxing(i) => {
                dy[i] = (target - y[i]) / 2.;
                2. * y[i]
            }
        }
    }
}
