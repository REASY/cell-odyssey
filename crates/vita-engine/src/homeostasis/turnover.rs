//! A finite RNA adenylate inventory, never available as extractable ATP.
//! The two signed extents are the independent coordinates of that inventory.
use crate::{Error, Pool, hypothesis::Turnover};
use serde::Serialize;
use vita_model::RnaEvent;
use vita_solver::TrialError;

// Yeast9 v9.0.0 R_r_4049 and R_r_4041. Transfer priors, not R1 measurements.
pub(crate) const RNA_INITIAL: f64 = 0.0445348319234424 * 1000.;
pub(crate) const ATP_PER_BIOMASS: f64 = 55.3;
pub(crate) const DILUTION_H: f64 = 0.101;
pub(crate) const GROWTH_COST: f64 = ATP_PER_BIOMASS * DILUTION_H / 3.6;
pub(crate) const ASP_EXTRACT: f64 = 22.9; // Minden et al., Appendix B Table A2
pub(crate) const RNA_POTENTIAL_RT: f64 = -2.0; // constructed reference

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Experiment {
    TurnoverOnly,
    PersistentLoad,
    ReducedSynthesis,
    ImpairedRecycling,
    FastTurnoverImpairedRecycling,
    WholeExtractAsp,
}
impl Experiment {
    pub(crate) const REPLAY: Self = Self::PersistentLoad;
    pub(crate) fn lagged(self) -> bool {
        matches!(
            self,
            Self::ReducedSynthesis | Self::ImpairedRecycling | Self::FastTurnoverImpairedRecycling
        )
    }
    pub(crate) fn turnover(self) -> f64 {
        let multiple = if self == Self::FastTurnoverImpairedRecycling {
            10.0
        } else {
            1.0
        };
        multiple * RNA_INITIAL * DILUTION_H / 3600.
    }
    // U01 + U02 + S09 - R01 = 2 D03. Substitute this cost once.
    pub(crate) fn adjust(self, id: &str, original: Turnover) -> Turnover {
        let v = self.turnover();
        match (id, original) {
            ("D03", Turnover::Net(n)) => Turnover::Net(n - 2. * v),
            ("R01", Turnover::Net(n)) => Turnover::Net(n - v),
            ("S09", Turnover::Net(n)) => Turnover::Net(n + v),
            _ => original,
        }
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Cycle {
    plan: Experiment,
    incorporation: usize,
    hydrolysis: usize,
    growth_share: f64,
}

impl Cycle {
    pub(crate) fn new(
        plan: Experiment,
        incorporation: usize,
        hydrolysis: usize,
        load: f64,
    ) -> Result<Self, Error> {
        let growth = GROWTH_COST - 2. * plan.turnover();
        if !load.is_finite() || load <= 0. || !(0.0..=load).contains(&growth) {
            return Err(Error::InfeasibleDemand {
                growth_umol_g_s: growth,
                residual_umol_g_s: load,
            });
        }
        Ok(Self {
            plan,
            incorporation,
            hydrolysis,
            growth_share: growth / load,
        })
    }

    pub(crate) fn change(self, y: &[f64]) -> f64 {
        y[self.incorporation] - y[self.hydrolysis]
    }

    pub(crate) fn stock(self, y: &[f64]) -> Result<f64, TrialError> {
        let n = RNA_INITIAL + self.change(y);
        if n.is_finite() && n > 0. {
            Ok(n)
        } else {
            Err(TrialError::Invariant(format!(
                "RNA_A.c amount {n} µmol/g is outside the positive activity domain"
            )))
        }
    }

    /// Positive multiplier of the entire thermodynamic rate, including its
    /// reverse term. f is the activity of the lagged glucose response.
    pub(crate) fn modulation(self, id: &str, x: &[f64], f: f64) -> f64 {
        match (id, self.plan) {
            ("U01", Experiment::ReducedSynthesis)
            | ("U02", Experiment::ImpairedRecycling | Experiment::FastTurnoverImpairedRecycling) => {
                f
            }
            ("D03", plan) if plan != Experiment::TurnoverOnly => {
                let atp = x[Pool::Atp as usize];
                let products = x[Pool::Adp as usize] * x[Pool::Phosphate as usize];
                // Replace the growth fraction's mobility by a saturating
                // function of free ATP normalized to the same initial load.
                let saturation = (1.1 / 3.) * (1. + atp + products) / (0.1 + atp);
                let regulation = if plan == Experiment::ReducedSynthesis {
                    f
                } else {
                    1.
                };
                1. - self.growth_share + self.growth_share * regulation * saturation
            }
            _ => 1.,
        }
    }

    pub(crate) fn error(self, y: &[f64], initial: &[f64]) -> f64 {
        let soluble = [
            Pool::Atp,
            Pool::AtpM,
            Pool::Adp,
            Pool::AdpM,
            Pool::Amp,
            Pool::Imp,
            Pool::Inosine,
            Pool::Hx,
            Pool::ASuc,
        ];
        self.change(y)
            + soluble
                .iter()
                .map(|&p| y[p as usize] - initial[p as usize])
                .sum::<f64>()
    }
}

pub(crate) fn event(id: &str) -> Option<RnaEvent> {
    match id {
        "U01" => Some(RnaEvent::Incorporation),
        "U02" => Some(RnaEvent::Hydrolysis),
        _ => None,
    }
}
