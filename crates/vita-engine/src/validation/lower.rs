//! M9. Keep observed amounts, instantaneous rates and cumulative extents
//! distinct. The sensitivity analysis never feeds back into the trajectory.
mod assays;
mod balance;

use super::{
    Observation, Score, Targets,
    calibration::{self, EARLY, Loss, RECOVERY, carbon_loss},
    opposite_atp, score, targets,
};
use crate::{
    Allocation, END, Error, Network, RESTART, Resolution, Run, Scenario, Stage, Study, Trajectory,
    lower::{EVIDENCE, HYPOTHESIS, Plan},
};
use assays::{Bounds, CHECKS, Observed, Quantity};
use balance::Snapshot;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct Lower {
    schema: &'static str,
    hypothesis: &'static str,
    revision: String,
    evidence: &'static str,
    design: &'static str,
    replay: Plan,
    observed: Observed,
    observation_means: Vec<Observation>,
    observed_response: super::Response,
    cases: Vec<Case>,
    ten_second_ranges_umol_g: BTreeMap<Quantity, Range>,
    within_all_five_ranges: usize,
    decision: &'static str,
}

#[derive(Serialize)]
struct Range {
    minimum: f64,
    maximum: f64,
    within_observed_range: usize,
}

#[derive(Serialize)]
struct Case {
    plan: Plan,
    refinement_max_absolute_difference: BTreeMap<&'static str, f64>,
    refined_terminal_atp_umol_g: f64,
    control_10_s: Snapshot,
    interruption_by_second: BTreeMap<u32, Snapshot>,
    outside_observed_range_at_10_s: Vec<Quantity>,
    recovery_bounds_at_10_s: BTreeMap<String, Bounds>,
    early_carbon: Loss,
    recovery_carbon: Loss,
    opposite_atp_direction_s: Vec<u32>,
    maximum_balance_residual_umol_g: f64,
    control_maximum_terminal_drift_umol_g: f64,
    assessment: Score,
}

struct Arm {
    trajectory: Trajectory,
    projections: calibration::Projection,
    snapshots: BTreeMap<u32, Snapshot>,
    max_residual: f64,
}

impl Arm {
    fn record(run: Run) -> Result<Self, Error> {
        let mut projections = calibration::Projection::new();
        let mut snapshots = BTreeMap::new();
        let mut max_residual = 0_f64;
        let trajectory = run.record(|r| {
            if r.seconds == 0 || EARLY.contains(&r.seconds) || RECOVERY.contains(&r.seconds) {
                calibration::capture(r, &mut projections);
            }
            if matches!(r.seconds, 8 | 10 | 12 | 20 | 80 | RESTART | END) {
                let snapshot = Snapshot::read(r)?;
                max_residual = max_residual.max(snapshot.maximum_residual_umol_g);
                snapshots.insert(r.seconds, snapshot);
            }
            Ok(())
        })?;
        Ok(Self {
            trajectory,
            projections,
            snapshots,
            max_residual,
        })
    }
}

struct Reference<'a> {
    data: Targets,
    observed: Observed,
    adenylates: &'a [Observation],
}

impl Reference<'_> {
    fn pair(&self, plan: Plan, mut control: Arm, forced: Arm, fine: &Arm) -> Result<Case, Error> {
        let c = &control.trajectory;
        let p = &forced.trajectory;
        let drift = c
            .ledger
            .amounts_umol_g
            .iter()
            .map(|(id, v)| (v - c.ledger.initial_umol_g[id]).abs())
            .fold(0_f64, f64::max);
        if drift > 1e-7 {
            return Err(Error::Protocol {
                reason: "M9 terminal control drift exceeds 1e-7 µmol/g",
            });
        }
        let change = &forced.snapshots[&10].change_umol_g;
        Ok(Case {
            plan,
            refinement_max_absolute_difference: super::refinement(
                Stage::M9,
                &p.samples,
                &fine.trajectory.samples,
            )?,
            refined_terminal_atp_umol_g: fine.snapshots[&END].sample.atp,
            control_10_s: control.snapshots.remove(&10).ok_or(Error::Protocol {
                reason: "missing M9 control at 10 s",
            })?,
            outside_observed_range_at_10_s: CHECKS
                .into_iter()
                .filter(|&q| !self.observed.contains(q, change[&q]))
                .collect(),
            recovery_bounds_at_10_s: self.observed.recovery_bounds(change)?,
            interruption_by_second: forced.snapshots,
            early_carbon: carbon_loss(&self.data, &forced.projections, &EARLY, None)?,
            recovery_carbon: carbon_loss(&self.data, &forced.projections, &RECOVERY, None)?,
            opposite_atp_direction_s: opposite_atp(self.adenylates, p),
            maximum_balance_residual_umol_g: control.max_residual.max(forced.max_residual),
            control_maximum_terminal_drift_umol_g: drift,
            assessment: score(self.adenylates, c, p, Allocation::Reference),
        })
    }
}

impl Study {
    fn lower_arm(
        &self,
        plan: Plan,
        scenario: Scenario,
        resolution: Resolution,
    ) -> Result<Arm, Error> {
        Network::lower(&self.0, plan)
            .and_then(|net| self.begin(Stage::M9, scenario, resolution, Allocation::Reference, net))
            .and_then(Arm::record)
            .map_err(|cause| Error::LowerCase {
                plan,
                scenario,
                resolution: match resolution {
                    Resolution::Reference => "reference",
                    Resolution::Refined => "refined",
                },
                cause: Box::new(cause),
            })
    }

    /// Compare all sixteen lower-pathway alternatives to matched R1 extracts.
    /// The all-on replay is fixed before evaluating any score.
    pub fn lower(&self) -> Result<Lower, Error> {
        let observation_means = self.observations();
        let points = observation_means
            .iter()
            .map(|o| (o.seconds, o.atp))
            .collect::<Vec<_>>();
        let reference = Reference {
            data: targets(self),
            observed: Observed::read(self)?,
            adenylates: &observation_means,
        };
        let mut cases = Vec::new();
        for plan in Plan::design() {
            let control = self.lower_arm(plan, Scenario::Control, Resolution::Reference)?;
            let forced = self.lower_arm(plan, Scenario::Interruption, Resolution::Reference)?;
            let fine = self.lower_arm(plan, Scenario::Interruption, Resolution::Refined)?;
            cases.push(reference.pair(plan, control, forced, &fine)?);
        }
        let ten_second_ranges_umol_g = CHECKS
            .into_iter()
            .map(|q| {
                let changes = cases
                    .iter()
                    .map(|case| case.interruption_by_second[&10].change_umol_g[&q]);
                (
                    q,
                    Range {
                        minimum: changes.clone().fold(f64::INFINITY, f64::min),
                        maximum: changes.clone().fold(f64::NEG_INFINITY, f64::max),
                        within_observed_range: changes
                            .filter(|&v| reference.observed.contains(q, v))
                            .count(),
                    },
                )
            })
            .collect();
        let within_all_five_ranges = cases
            .iter()
            .filter(|c| c.outside_observed_range_at_10_s.is_empty())
            .count();
        Ok(Lower {
            schema: "vita.lower.v1",
            hypothesis: HYPOTHESIS,
            revision: self.revision().to_owned(),
            evidence: EVIDENCE,
            design: "Four binary factors on the M8 replay. Compare paired ten-second changes and inspect 8, 12 and 20 s separately. No selection. Signed extents are integrated from time zero. Amounts in µmol/g dry biomass, rates in µmol/(g s).",
            replay: Plan::REPLAY,
            observed: reference.observed,
            observation_means,
            observed_response: super::response(&points),
            cases,
            ten_second_ranges_umol_g,
            within_all_five_ranges,
            decision: if within_all_five_ranges == 0 {
                "No case reproduces the five dependent lower carbon and NADH changes together. Withhold quantitative use."
            } else {
                "At least one case matches all five descriptive ranges. Independent validation is still required."
            },
        })
    }
}
