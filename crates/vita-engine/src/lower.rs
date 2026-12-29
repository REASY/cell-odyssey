//! M9. Four independent contrasts on top of the fixed M8 replay.
//! No reaction reads the observation archive or the perturbation clock.
use crate::Pool;
use serde::Serialize;

pub(crate) const HYPOTHESIS: &str = "r1-f1-lower-v1";
pub(crate) const EVIDENCE: &str = "Retrospective lower glycolysis, pyruvate consumption and NADH oxidation hypotheses. No ATP or redox fit.";

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Plan {
    gapdh_pgk_exchange: bool,
    mutase_enolase_exchange: bool,
    pyruvate_saturation: bool,
    nadh_saturation: bool,
}

impl Plan {
    pub(crate) const REPLAY: Self = Self {
        gapdh_pgk_exchange: true,
        mutase_enolase_exchange: true,
        pyruvate_saturation: true,
        nadh_saturation: true,
    };

    pub(crate) fn design() -> impl Iterator<Item = Self> {
        (0..16).map(|bits| Self {
            gapdh_pgk_exchange: bits & 1 != 0,
            mutase_enolase_exchange: bits & 2 != 0,
            pyruvate_saturation: bits & 4 != 0,
            nadh_saturation: bits & 8 != 0,
        })
    }

    /// Shift shared reference potentials in RT. The drive redistributed
    /// from G06–G09 moves to G10, preserving the overall path cost.
    pub(crate) fn potential(self, pool: Pool, base: f64) -> f64 {
        let upstream = match pool {
            Pool::Bpg if self.gapdh_pgk_exchange => 3.9,
            Pool::Pg3 | Pool::Pg2 | Pool::Pep if self.gapdh_pgk_exchange => 7.8,
            _ => 0.,
        };
        let downstream = match pool {
            Pool::Pg2 if self.mutase_enolase_exchange => 1.9,
            Pool::Pep if self.mutase_enolase_exchange => 3.8,
            _ => 0.,
        };
        base + upstream + downstream
    }

    pub(crate) fn occupancy(self, id: &str) -> Option<Pool> {
        match id {
            "F01" if self.pyruvate_saturation => Some(Pool::Pyruvate),
            "T02" if self.pyruvate_saturation => Some(Pool::PyruvateM),
            "W01" if self.nadh_saturation => Some(Pool::NadhM),
            "W02" if self.nadh_saturation => Some(Pool::Nadh),
            _ => None,
        }
    }
}

/// Signed net rates in µmol/(g dry biomass s). T01 is internal transport.
#[derive(Debug, Default, Clone, Copy)]
pub(crate) struct Fluxes {
    pub(crate) pgk: f64,
    pub(crate) pyk: f64,
    pub(crate) pyruvate_consumption: f64,
    pub(crate) nadh_production: f64,
    pub(crate) nadh_oxidation: f64,
}

impl Fluxes {
    pub(crate) fn add(&mut self, reaction: &str, rate: f64) {
        match reaction {
            "G07" => self.pgk += rate,
            "G10" => self.pyk += rate,
            "F01" => self.pyruvate_consumption += rate,
            "T02" => {
                self.pyruvate_consumption += rate;
                self.nadh_production += rate;
            }
            "G06" | "T05" | "T06" | "T10" => self.nadh_production += rate,
            "W01" | "W02" => self.nadh_oxidation += rate,
            _ => {}
        }
    }
    pub(crate) fn finite(self) -> bool {
        [
            self.pgk,
            self.pyk,
            self.pyruvate_consumption,
            self.nadh_production,
            self.nadh_oxidation,
        ]
        .into_iter()
        .all(f64::is_finite)
    }
}
