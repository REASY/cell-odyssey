//! Necessary conditions for reconciling matched Figure 6a extracts with
//! the M3 and M5 pools. These bounds use no fitted trajectory or archived ratio.
use crate::{
    Error, Stage, Study,
    hypothesis::{Allocation, Pool, Turnover, pathways},
};
use serde::Serialize;
use std::collections::BTreeMap;
use vita_model::Assay;

const GROWTH_PER_HOUR: f64 = 0.101; // Chapter 1, dilution-rate sensitivity
const PRECURSORS: [Pool; 4] = [Pool::Asp, Pool::Oaa, Pool::Fumarate, Pool::Malate];
const PURINES: [Pool; 8] = [
    Pool::Atp,
    Pool::AtpM,
    Pool::Adp,
    Pool::AdpM,
    Pool::Amp,
    Pool::Imp,
    Pool::Inosine,
    Pool::Hx,
];

#[derive(Debug, Serialize)]
pub(crate) struct PurineAudit {
    assumptions: &'static str,
    invariant_totals: [&'static str; 2],
    rate_bound_scope: &'static str,
    sensitivity: &'static str,
    growth_per_hour: f64,
    limits: Limits,
    incomplete_baseline_labels: Vec<String>,
    matched: Vec<Matched>,
}

#[derive(Debug, PartialEq, Serialize)]
pub(crate) struct Limits {
    pub(crate) initial_asuc_umol_g: f64,
    pub(crate) maximum_inventory_gain_umol_g: f64,
    pub(crate) maximum_absolute_rate_umol_g_s: f64,
}

#[derive(Debug, Clone, Copy, Serialize)]
struct Extract {
    adenylates_umol_g: f64,
    imp_ino_hx_umol_g: f64,
}

impl Extract {
    fn complete(a: &Assay) -> Option<Self> {
        Some(Self {
            adenylates_umol_g: a.atp()? + a.adp()? + a.amp()?,
            imp_ino_hx_umol_g: a.imp()? + a.inosine()? + a.hx()?,
        })
    }

    fn total(self) -> f64 {
        self.adenylates_umol_g + self.imp_ino_hx_umol_g
    }
}

#[derive(Debug, Serialize)]
struct Matched {
    replicate: String,
    seconds: u32,
    baseline: Extract,
    observed: Extract,
    fixed_mass: Feasibility,
    growth_sensitivity: Feasibility,
}

#[derive(Debug, Serialize)]
struct Feasibility {
    mass_relative_to_baseline: f64,
    required_asuc_change_umol_initial_g: f64,
    maximum_rate_limited_change_umol_initial_g: f64,
    inventory_violation_umol_initial_g: f64,
    rate_violation_umol_initial_g: f64,
}

impl Limits {
    pub(crate) fn reference(study: &Study, stage: Stage) -> Result<Self, Error> {
        let initial = Allocation::Reference.initial(stage);
        let mut exchanges = 0.0;
        let mut exchange_count = 0;
        for (id, turnover) in pathways(stage, Allocation::Reference)?.rates {
            let column = study.0.project(&[(id, 1)])?;
            let coefficient = |p: Pool| column.get(p.label()).copied().unwrap_or_default();
            let asuc = coefficient(Pool::ASuc);
            // Both sums include ASuc once. Fail closed if a future pathway
            // breaks either identity or introduces another ASuc source.
            if PURINES.map(coefficient).iter().sum::<i32>() + asuc != 0
                || PRECURSORS.map(coefficient).iter().sum::<i32>() + asuc != 0
                || asuc
                    != match id {
                        "R08" => 1,
                        "R10" => -1,
                        _ => 0,
                    }
            {
                return Err(Error::Protocol {
                    reason: "rederive the purine inventory bounds",
                });
            }
            if asuc != 0 {
                let Turnover::Exchange(rate) = turnover else {
                    return Err(Error::Protocol {
                        reason: "R08 and R10 require equilibrium exchange for this rate bound",
                    });
                };
                exchanges += rate;
                exchange_count += 1;
            }
        }
        if exchange_count != 2 || exchanges <= 0.0 || !exchanges.is_finite() {
            return Err(Error::Protocol {
                reason: "missing R08 or R10 reference exchange",
            });
        }
        Ok(Self {
            initial_asuc_umol_g: initial[Pool::ASuc as usize],
            maximum_inventory_gain_umol_g: PRECURSORS.map(|p| initial[p as usize]).iter().sum(),
            // At X=Y=1 each equilibrium one-way turnover is C/3. For
            // nonnegative X,Y, |X-Y|/(1+X+Y) <= 1. Use the triangle
            // inequality on dASuc/dt = v_R08 - v_R10.
            maximum_absolute_rate_umol_g_s: 3.0 * exchanges,
        })
    }

    fn assess(
        &self,
        baseline: Extract,
        observed: Extract,
        seconds: u32,
        growth_per_hour: f64,
    ) -> Feasibility {
        let dt = f64::from(seconds);
        let mu = growth_per_hour / 3600.;
        let relative_mass = (mu * dt).exp();
        let required = baseline.total() - relative_mass * observed.total();
        // Preserve the per-g turnover ceiling, allowing the active mass to
        // scale with the denominator. The inventory bound is in initial grams.
        let mass_seconds = if mu == 0. {
            dt
        } else {
            (mu * dt).exp_m1() / mu
        };
        let allowance = self.maximum_absolute_rate_umol_g_s * mass_seconds;
        Feasibility {
            mass_relative_to_baseline: relative_mass,
            required_asuc_change_umol_initial_g: required,
            maximum_rate_limited_change_umol_initial_g: allowance,
            inventory_violation_umol_initial_g: (required - self.maximum_inventory_gain_umol_g)
                .max(-self.initial_asuc_umol_g - required)
                .max(0.),
            rate_violation_umol_initial_g: (required.abs() - allowance).max(0.),
        }
    }
}

pub(crate) fn diagnose(study: &Study) -> Result<PurineAudit, Error> {
    let limits = Limits::reference(study, Stage::M5)?;
    let legacy = Limits::reference(study, Stage::M3)?;
    if limits != legacy {
        return Err(Error::Protocol {
            reason: "M3 and M5 require separate purine bounds",
        });
    }
    let mut baselines = BTreeMap::new();
    let mut incomplete_baseline_labels = Vec::new();
    for a in study.0.assays().iter().filter(|a| a.seconds() == 0) {
        if let Some(sample) = Extract::complete(a) {
            baselines.insert(a.replicate(), sample);
        } else {
            incomplete_baseline_labels.push(a.replicate().to_owned());
        }
    }
    let mut matched = Vec::new();
    for a in study.0.assays().iter().filter(|a| a.seconds() > 0) {
        let (Some(&baseline), Some(observed)) =
            (baselines.get(a.replicate()), Extract::complete(a))
        else {
            continue;
        };
        matched.push(Matched {
            replicate: a.replicate().to_owned(),
            seconds: a.seconds(),
            baseline,
            observed,
            fixed_mass: limits.assess(baseline, observed, a.seconds(), 0.),
            growth_sensitivity: limits.assess(baseline, observed, a.seconds(), GROWTH_PER_HOUR),
        });
    }
    if matched.is_empty() {
        return Err(Error::Protocol {
            reason: "no complete six-component baseline and follow-up from the same culture",
        });
    }
    Ok(PurineAudit {
        assumptions: "Exact six-component observations, equal quantitative recovery, fixed dry mass and M3 and M5 reference hidden pools. Both conserved totals have zero external flux. Positive violations measure infeasibility. Zero passes a necessary condition only.",
        invariant_totals: [
            "ATP + ADP + AMP across compartments + IMP.c + Ino.c + Hx.c + ASuc.c",
            "Asp.c + OAA.c + Fum.c + Mal.c + ASuc.c",
        ],
        rate_bound_scope: "Only active M3 and M5 R08 and R10 exchange capacities with mobility C/(1+X+Y). Changes in turnover or regulation require a new rate bound.",
        sensitivity: "Multiply the follow-up extract by exp(growth_per_hour × seconds / 3600) and integrate the per-gram rate allowance over that relative mass. Conserved inventories stay closed. This tests denominator sensitivity only.",
        growth_per_hour: GROWTH_PER_HOUR,
        limits,
        incomplete_baseline_labels,
        matched,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integer_projections_preserve_both_moieties() -> Result<(), Error> {
        let study = Study::bundled()?;
        for (id, _) in pathways(Stage::M5, Allocation::Reference)?.rates {
            let column = study.0.project(&[(id, 1)])?;
            for names in [
                &[
                    "ATP.c", "ATP.m", "ADP.c", "ADP.m", "AMP.c", "IMP.c", "Ino.c", "Hx.c", "ASuc.c",
                ][..],
                &["Asp.c", "OAA.c", "Fum.c", "Mal.c", "ASuc.c"][..],
            ] {
                let residual: i32 = names.iter().filter_map(|&key| column.get(key)).sum();
                assert_eq!(residual, 0, "{id} changes {names:?}");
            }
        }
        // Activating additional cytosolic OAA creation invalidates the bound.
        let open = study.0.project(&[("N02", 1)])?;
        assert_eq!(open.get("OAA.c"), Some(&1));
        Ok(())
    }

    #[test]
    fn matched_culture_exceeds_inventory_even_with_dilution() -> Result<(), Error> {
        let audit = diagnose(&Study::bundled()?)?;
        assert_eq!(audit.incomplete_baseline_labels, ["A", "B"]);
        assert_eq!(audit.matched.len(), 18);
        let fixed_excesses: Vec<_> = audit
            .matched
            .iter()
            .filter(|m| m.fixed_mass.inventory_violation_umol_initial_g > 0.)
            .map(|m| m.seconds)
            .collect();
        assert_eq!(fixed_excesses, [60, 80, 220, 300, 400, 470]);
        let early_excesses: Vec<_> = audit
            .matched
            .iter()
            .filter(|m| m.growth_sensitivity.rate_violation_umol_initial_g > 0.)
            .map(|m| m.seconds)
            .collect();
        assert_eq!(early_excesses, [10, 20, 30, 40, 50, 60, 80, 100]);
        assert!(
            audit
                .matched
                .iter()
                .all(|m| m.replicate == "C" && m.seconds != 120)
        );
        let t = audit
            .matched
            .iter()
            .find(|m| m.seconds == 80)
            .ok_or(Error::Protocol {
                reason: "missing 80 s assay",
            })?;
        let near = |x: f64, y: f64| assert!((x - y).abs() < 1e-10, "{x} != {y}");
        near(t.baseline.total(), 10.1155);
        near(t.observed.total(), 6.127);
        near(t.fixed_mass.required_asuc_change_umol_initial_g, 3.9885);
        near(t.fixed_mass.inventory_violation_umol_initial_g, 0.4885);
        near(t.fixed_mass.rate_violation_umol_initial_g, 1.5885);
        near(
            t.growth_sensitivity.required_asuc_change_umol_initial_g,
            3.974732844860828,
        );
        near(
            t.growth_sensitivity
                .maximum_rate_limited_change_umol_initial_g,
            2.4026953494768324,
        );
        near(
            t.growth_sensitivity.inventory_violation_umol_initial_g,
            0.474732844860828,
        );
        Ok(())
    }
}
