//! Frozen M5 exchange constraints and same-species transfers (§14.8).
//! All reported rates are mmol per g dry biomass per hour. Only reference
//! fluxes use these constraints. No exchange is clamped during integration.
use crate::{Error, Pool};
use serde::Serialize;

pub(super) const HYPOTHESIS: &str = "r1-f1-carbon-v1";
pub(super) const EVIDENCE: &str =
    "Retrospective carbon calibration only. Unresolved biomass, demand and purine kinetics.";

// Minden et al. Table 2, RS only. One reported SD is not a confidence limit.
#[derive(Clone, Copy, Debug, Serialize)]
pub(super) struct Exchange {
    pub(super) glucose: f64,
    pub(super) oxygen: f64,
    pub(super) co2: f64,
    pub(super) other_carbon: f64,
    pub(super) ammonia: f64,
}
pub(super) const RS: Exchange = Exchange {
    glucose: 1.13,
    oxygen: 2.52,
    co2: 2.71,
    other_carbon: 0.140,
    ammonia: 0.86,
};
pub(super) const SD: Exchange = Exchange {
    glucose: 0.01,
    oxygen: 0.01,
    co2: 0.02,
    other_carbon: 0.008,
    ammonia: 0.04,
};

#[derive(Debug, Clone, Copy, Serialize)]
pub(super) struct Partition {
    pub(super) oxidative_pyruvate: f64,
    pub(super) glycolysis: f64,
    pub(super) residual_glucose: f64,
    pub(super) residual_aldehyde: f64,
    pub(super) unresolved_carbon: f64,
    pub(super) unassigned_after_other_carbon: f64,
}

impl Exchange {
    pub(super) fn partition(self) -> Result<Partition, Error> {
        // No alcohol dehydrogenase flux. All glycolytic NADH feeds W02.
        // O = 3p + a/2, CO2 = 3p + a, G = (p+a)/2 + u.
        let a = 2.0 * (self.co2 - self.oxygen);
        let p = (self.oxygen - 0.5 * a) / 3.0;
        let glycolysis = 0.5 * (p + a);
        let u = self.glucose - glycolysis;
        let unresolved = 6.0 * u + 2.0 * a;
        let unassigned = unresolved - self.other_carbon;
        for (quantity, value) in [
            ("oxidative_pyruvate", p),
            ("aldehyde_transfer", a),
            ("glucose_transfer", u),
            ("other_carbon", self.other_carbon),
            ("ammonia", self.ammonia),
            ("unassigned_carbon", unassigned),
        ] {
            if !value.is_finite() || value <= 0.0 {
                return Err(Error::InfeasibleExchange {
                    quantity,
                    mmol_g_h: value,
                });
            }
        }
        Ok(Partition {
            oxidative_pyruvate: p,
            glycolysis,
            residual_glucose: u,
            residual_aldehyde: a,
            unresolved_carbon: unresolved,
            unassigned_after_other_carbon: unassigned,
        })
    }
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Demand {
    FixedCapacity,
    Delayed,
}
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Redistribution {
    Active,
    Closed,
}
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Forcing {
    Linear,
    RestartKnot,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Saturation {
    Tight,
    Low,
    Unit,
    High,
    Loose,
}
impl Saturation {
    pub(super) const GRID: [Self; 5] =
        [Self::Tight, Self::Low, Self::Unit, Self::High, Self::Loose];
    pub(super) const fn relative_k(self) -> f64 {
        match self {
            Self::Tight => 0.05,
            Self::Low => 0.2,
            Self::Unit => 1.0,
            Self::High => 5.0,
            Self::Loose => 20.0,
        }
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Candidate {
    pub(super) saturation: Saturation,
    pub(super) demand: Demand,
    pub(super) redistribution: Redistribution,
    pub(super) forcing: Forcing,
}
impl Candidate {
    // Static replay of the carbon-only grid winner. The calibration command
    // and regression test check this against the training data on every run.
    pub(super) const REPLAY: Self = Self::training(Saturation::Low);
    pub(super) const fn training(saturation: Saturation) -> Self {
        Self {
            saturation,
            demand: Demand::FixedCapacity,
            redistribution: Redistribution::Active,
            forcing: Forcing::Linear,
        }
    }
}

impl Forcing {
    pub(super) fn concentration(
        self,
        model: &crate::Model,
        t: f64,
    ) -> Result<f64, vita_model::ModelError> {
        // Figure 2b samples adjacent to feed restart. The added point is a
        // sensitivity assumption in mol/m³, never an observation.
        if self == Self::RestartKnot && (102.0..=132.0).contains(&t) {
            let bridge =
                |start: f64, end: f64, a: f64, b: f64| a + (b - a) * ((t - start) / (end - start));
            return Ok(if t <= 120.0 {
                bridge(102.0, 120.0, model.glucose_at(102.0)?, 0.022)
            } else {
                bridge(120.0, 132.0, 0.022, model.glucose_at(132.0)?)
            });
        }
        model.glucose_at(t)
    }
}

#[derive(Debug, Clone, Copy)]
pub(super) enum Port {
    Glucose,
    Aldehyde,
}
impl Port {
    pub(super) fn source(self) -> Pool {
        match self {
            Self::Glucose => Pool::Glucose,
            Self::Aldehyde => Pool::Aldehyde,
        }
    }
    pub(super) fn id(self) -> &'static str {
        match self {
            Self::Glucose => "transfer.Glc.c",
            Self::Aldehyde => "transfer.Ald.c",
        }
    }
    pub(super) fn carbon(self) -> f64 {
        match self {
            Self::Glucose => 6.0,
            Self::Aldehyde => 2.0,
        }
    }
    // An unresolved receiver at a fixed chemical potential, in RT.
    // It never supplies material. Its received amount is the integrated extent.
    pub(super) const DRIVE_RT: f64 = 5.0;
    pub(super) fn receiver_rt(self) -> f64 {
        self.source().potential(crate::Stage::M5) - Self::DRIVE_RT
    }
    pub(super) fn kinetics(self, flux: Partition, saturation: Saturation) -> (f64, f64) {
        let (v, k) = match self {
            Self::Glucose => (flux.residual_glucose, saturation.relative_k()),
            Self::Aldehyde => (flux.residual_aldehyde, 1.0),
        };
        let capacity = (v / 3.6) * (1.0 + k) / (1.0 - (-Self::DRIVE_RT).exp());
        (capacity, k)
    }
}
