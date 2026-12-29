//! Frozen M7 contrasts. Activities use exchangeable stocks. Assay ledgers
//! include immobile material. No rate reads an observation or a clock here.
use crate::{Pool, hypothesis::COUNT};
use serde::Serialize;

pub(crate) const HYPOTHESIS: &str = "r1-f1-supply-v1";
pub(crate) const EVIDENCE: &str = "Hypothetical regulation, binding and substrate access. No ATP or redox fit. Retrospective only.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Factor {
    CooperativePyk,
    PhosphateBinding,
    ReserveMobilization,
    RestrictedTca,
}

impl Factor {
    pub(crate) const ALL: [Self; 4] = [
        Self::CooperativePyk,
        Self::PhosphateBinding,
        Self::ReserveMobilization,
        Self::RestrictedTca,
    ];
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Plan {
    cooperative_pyk: bool,
    pub(crate) phosphate_binding: bool,
    reserve_mobilization: bool,
    restricted_tca: bool,
}

impl Plan {
    pub(crate) const REPLAY: Self = Self {
        cooperative_pyk: true,
        phosphate_binding: true,
        reserve_mobilization: true,
        restricted_tca: true,
    };

    pub(crate) fn enable(mut self, factor: Factor) -> Self {
        match factor {
            Factor::CooperativePyk => self.cooperative_pyk = true,
            Factor::PhosphateBinding => self.phosphate_binding = true,
            Factor::ReserveMobilization => self.reserve_mobilization = true,
            Factor::RestrictedTca => self.restricted_tca = true,
        }
        self
    }

    pub(crate) fn design() -> Vec<Self> {
        let mut cases = vec![Self::default()];
        for factor in Factor::ALL {
            for i in 0..cases.len() {
                cases.push(cases[i].enable(factor));
            }
        }
        cases
    }

    /// Exclude the stationary inventory from both the integrator and
    /// mixing work. It has constant composition and contributes zero change.
    pub(crate) fn partition(self, active: &mut [f64; COUNT]) -> Vec<(Pool, f64)> {
        if !self.restricted_tca {
            return Vec::new();
        }
        [Pool::Citrate, Pool::Isocitrate, Pool::MalateM]
            .into_iter()
            .map(|pool| {
                let amount = &mut active[pool as usize];
                let total = *amount;
                *amount *= 0.25;
                (pool, total - *amount)
            })
            .collect()
    }

    pub(crate) fn pyruvate_kinase(self, fbp: f64) -> f64 {
        if self.cooperative_pyk {
            let square = fbp * fbp;
            2. * square / (1. + square)
        } else {
            0.5 + fbp / (1. + fbp)
        }
    }

    pub(crate) fn release(self, g6p: f64) -> f64 {
        if self.reserve_mobilization {
            2. / (1. + g6p)
        } else {
            1.
        }
    }
}

/// ATP in µmol/(gDMB s). No contribution from transport between compartments.
#[derive(Debug, Default, Clone, Copy, Serialize)]
pub(crate) struct Rates {
    #[serde(skip)]
    pub(crate) uptake: f64,
    #[serde(skip)]
    pub(crate) lower: crate::lower::Fluxes,
    pub(crate) investment: f64,
    pub(crate) payoff: f64,
    pub(crate) mitochondrial: f64,
}

impl Rates {
    pub(crate) fn add(&mut self, reaction: &str, rate: f64) {
        self.lower.add(reaction, rate);
        match reaction {
            "G00" => self.uptake = rate,
            "G01" | "G03" => self.investment += rate,
            "G07" | "G10" => self.payoff += rate,
            "T07" => self.mitochondrial += rate,
            "W05" => self.mitochondrial += 3. * rate,
            _ => {}
        }
    }

    pub(crate) fn net(self) -> f64 {
        self.payoff + self.mitochondrial - self.investment
    }
}
