//! M8. Compare glucose timing and upper glycolysis at ten seconds,
//! retaining the complete interruption and restart for every case.
mod inventory;

use super::{
    Observation, Score, Targets,
    calibration::{self, EARLY, Loss, RECOVERY, carbon_loss},
    opposite_atp, score, targets,
};
use crate::{
    Allocation, END, Error, Network, Resolution, Run, Scenario, Stage, Study, Trajectory,
    homeostasis::Budget,
    onset::{
        EVIDENCE, HYPOTHESIS, Kinetics, Plan,
        bath::{self, Bath, Profile},
    },
};
use inventory::{Levels, Observed, Quantity, Quantity::*};
use serde::Serialize;
use std::collections::BTreeMap;

const TEN: u32 = 10;
const CHECKS: [Quantity; 4] = [Fbp, PgPepPyruvate, Nadh, PartialC3];

#[derive(Serialize)]
pub struct Onset {
    schema: &'static str,
    revision: String,
    hypothesis: &'static str,
    evidence: &'static str,
    design: &'static str,
    replay: Plan,
    baths: Vec<Bath>,
    observed: Observed,
    observation_means: Vec<Observation>,
    observed_response: super::Response,
    constant_baseline_mae: BTreeMap<&'static str, f64>,
    m6: Case,
    m7: Case,
    cases: Vec<Case>,
    predicted_change_ranges: BTreeMap<Quantity, Range>,
    within_all_four_ranges: usize,
    refinement_max_absolute_difference: BTreeMap<&'static str, f64>,
    decision: &'static str,
}

#[derive(Serialize)]
struct Case {
    stage: Stage,
    plan: Option<Plan>,
    ten_seconds: Window,
    early_carbon: Loss,
    recovery_carbon: Loss,
    opposite_atp_direction_s: Vec<u32>,
    atp_at_80_s_umol_g: f64,
    control_maximum_terminal_drift_umol_g: f64,
    maximum_inventory_residual_umol_c3_g: f64,
    assessment: Score,
}

#[derive(Serialize)]
struct Window {
    bath_umol_l: f64,
    uptake_umol_g_s: f64,
    free_g6p_umol_g: f64,
    levels: Levels,
    change: BTreeMap<Quantity, f64>,
    outside_observed_range: Vec<Quantity>,
    interruption: Integrated,
    control: Integrated,
}

#[derive(Serialize, Clone)]
struct Integrated {
    atp_budget_umol_g: Budget,
    net_extents_umol_g: BTreeMap<&'static str, f64>,
    gap_plus_bpg_change_umol_g: f64,
    inventory_residual_umol_c3_g: f64,
}

impl Integrated {
    fn read(run: &Run) -> Result<Self, Error> {
        let ledger = run.network.ledger(run.solver.state())?;
        let delta = |key: &str| ledger.amounts_umol_g[key] - ledger.initial_umol_g[key];
        let net_extents_umol_g = [
            "G00",
            "G01",
            "G02",
            "G03",
            "G04",
            "G06",
            "G07",
            "G10",
            "F01",
            "T02",
            "S04",
            "S05",
            "S06",
            "S07",
            "transfer.Glc.c",
        ]
        .into_iter()
        .map(|id| (id, ledger.net_extents_umol_g[id]))
        .collect();
        Ok(Self {
            atp_budget_umol_g: Budget::from_ledger(run, &ledger)?,
            net_extents_umol_g,
            gap_plus_bpg_change_umol_g: delta("GAP.c") + delta("BPG.c"),
            inventory_residual_umol_c3_g: inventory::audit(&ledger, run.seconds)?,
        })
    }
}

struct Arm {
    trajectory: Trajectory,
    projections: calibration::Projection,
    ten: Integrated,
    levels: Levels,
    uptake: f64,
    free_g6p: f64,
    max_inventory_error: f64,
}

impl Arm {
    fn record(run: Run) -> Result<Self, Error> {
        let mut projections = calibration::Projection::new();
        let mut ten = None;
        let mut max_inventory_error = 0_f64;
        let trajectory = run.record(|r| {
            if r.seconds == 0 || EARLY.contains(&r.seconds) || RECOVERY.contains(&r.seconds) {
                calibration::capture(r, &mut projections);
            }
            if matches!(r.seconds, TEN | 80 | crate::RESTART | END) {
                let integrated = Integrated::read(r)?;
                max_inventory_error =
                    max_inventory_error.max(integrated.inventory_residual_umol_c3_g.abs());
                if r.seconds == TEN {
                    let y = r.solver.state();
                    let rates = r.dynamics().rates(f64::from(TEN), y)?;
                    ten = Some((
                        integrated,
                        inventory::prediction(r)?,
                        rates.uptake,
                        r.network.free_g6p(y),
                    ));
                }
            }
            Ok(())
        })?;
        let (ten, levels, uptake, free_g6p) = ten.ok_or(Error::Protocol {
            reason: "missing 10 s onset sample",
        })?;
        Ok(Self {
            trajectory,
            projections,
            ten,
            levels,
            uptake,
            free_g6p,
            max_inventory_error,
        })
    }
}

#[derive(Serialize)]
struct Range {
    minimum: f64,
    maximum: f64,
    within_observed_range: usize,
}

struct Reference<'a> {
    observations: &'a [Observation],
    data: Targets,
    observed: Observed,
    initial: Levels,
}

impl Reference<'_> {
    fn pair(&self, plan: Option<Plan>, control: &Arm, forced: &Arm) -> Result<Case, Error> {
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
                reason: "M8 terminal control drift exceeds 1e-7 µmol/g",
            });
        }
        let change: BTreeMap<_, _> = forced
            .levels
            .amounts_umol_g
            .iter()
            .map(|(&q, v)| (q, v - self.initial.amounts_umol_g[&q]))
            .collect();
        let outside = CHECKS
            .into_iter()
            .filter(|q| {
                let o = &self.observed.paired[q];
                !(o.minimum_change..=o.maximum_change).contains(&change[q])
            })
            .collect();
        Ok(Case {
            stage: p.stage,
            plan,
            ten_seconds: Window {
                bath_umol_l: p.samples[TEN as usize].glucose_umol_l,
                uptake_umol_g_s: forced.uptake,
                free_g6p_umol_g: forced.free_g6p,
                levels: forced.levels.clone(),
                change,
                outside_observed_range: outside,
                interruption: forced.ten.clone(),
                control: control.ten.clone(),
            },
            early_carbon: carbon_loss(&self.data, &forced.projections, &EARLY, None)?,
            recovery_carbon: carbon_loss(&self.data, &forced.projections, &RECOVERY, None)?,
            opposite_atp_direction_s: opposite_atp(self.observations, p),
            atp_at_80_s_umol_g: p.samples[80].atp,
            control_maximum_terminal_drift_umol_g: drift,
            maximum_inventory_residual_umol_c3_g: control
                .max_inventory_error
                .max(forced.max_inventory_error),
            assessment: score(self.observations, c, p, Allocation::Reference),
        })
    }
}

impl Study {
    fn onset_arm(&self, plan: Plan, scenario: Scenario) -> Result<Arm, Error> {
        let prepare = || {
            self.begin(
                Stage::M8,
                scenario,
                Resolution::Reference,
                Allocation::Reference,
                Network::onset(&self.0, plan)?,
            )
        };
        prepare()
            .and_then(Arm::record)
            .map_err(|cause| Error::OnsetCase {
                plan,
                scenario,
                cause: Box::new(cause),
            })
    }

    /// Reuse a single constant-input control per kinetic setting. Profiles
    /// change only the interrupted bath, with a common reference concentration.
    pub fn onset(&self) -> Result<Onset, Error> {
        let observation_means = self.observations();
        let baseline = self.start(Stage::M8, Scenario::Control)?;
        let initial = baseline.sample()?;
        let constant_baseline_mae =
            super::errors(&super::residuals(&observation_means, |_| initial));
        let points = observation_means
            .iter()
            .map(|o| (o.seconds, o.atp))
            .collect::<Vec<_>>();
        let reference = Reference {
            observations: &observation_means,
            observed: inventory::observed(self)?,
            data: targets(self),
            initial: inventory::prediction(&baseline)?,
        };
        let previous = |stage| {
            reference.pair(
                None,
                &Arm::record(self.start(stage, Scenario::Control)?)?,
                &Arm::record(self.start(stage, Scenario::Interruption)?)?,
            )
        };
        let m6 = previous(Stage::M6)?;
        let m7 = previous(Stage::M7)?;
        let baths = bath::ALL
            .into_iter()
            .map(|p| Bath::new(&self.0, p))
            .collect::<Result<Vec<_>, _>>()?;
        let mut cases = Vec::new();
        let mut refined = None;
        for kinetics in Kinetics::design() {
            let control = self.onset_arm(
                Plan {
                    kinetics,
                    profile: Profile::Literal,
                },
                Scenario::Control,
            )?;
            for profile in bath::ALL {
                let plan = Plan { profile, kinetics };
                let forced = self.onset_arm(plan, Scenario::Interruption)?;
                if plan == Plan::REPLAY {
                    let finer = self
                        .prepare(
                            Stage::M8,
                            Scenario::Interruption,
                            Resolution::Refined,
                            Allocation::Reference,
                        )?
                        .finish()?;
                    refined = Some(super::refinement(
                        Stage::M8,
                        &forced.trajectory.samples,
                        &finer.samples,
                    )?);
                }
                cases.push(reference.pair(Some(plan), &control, &forced)?);
            }
        }
        let predicted_change_ranges = CHECKS
            .into_iter()
            .map(|q| {
                let predictions = cases.iter().map(|c| c.ten_seconds.change[&q]);
                (
                    q,
                    Range {
                        minimum: predictions.clone().fold(f64::INFINITY, f64::min),
                        maximum: predictions.fold(f64::NEG_INFINITY, f64::max),
                        within_observed_range: cases
                            .iter()
                            .filter(|c| !c.ten_seconds.outside_observed_range.contains(&q))
                            .count(),
                    },
                )
            })
            .collect();
        let within_all_four_ranges = cases
            .iter()
            .filter(|c| c.ten_seconds.outside_observed_range.is_empty())
            .count();
        Ok(Onset {
            schema: "vita.onset.v1",
            revision: self.revision().to_owned(),
            hypothesis: HYPOTHESIS,
            evidence: EVIDENCE,
            design: "Five bath profiles per kinetic setting, one shared steady control. No selection. Ten-second paired changes and full recovery. Stocks in µmol/g dry mass, partial inventory in µmol C3 equivalents/g.",
            baths,
            replay: Plan::REPLAY,
            observed: reference.observed,
            observation_means,
            observed_response: super::response(&points),
            constant_baseline_mae,
            m6,
            m7,
            cases,
            predicted_change_ranges,
            within_all_four_ranges,
            refinement_max_absolute_difference: refined.ok_or(Error::Protocol {
                reason: "missing M8 replay",
            })?,
            decision: if within_all_four_ranges == 0 {
                "No case reproduces all four early changes within the observed culture ranges. Withhold quantitative use."
            } else {
                "At least one case falls inside all four observed ranges. These descriptive ranges cannot establish predictive validity."
            },
        })
    }
}
