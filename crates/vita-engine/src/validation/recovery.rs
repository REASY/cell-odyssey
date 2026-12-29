//! Retrospective, matched interventions on M9. Never estimate interval
//! transfers from endpoint rates. Positive W06 cancels in the whole extract.
use super::{
    Observation, Score,
    calibration::{self, EARLY, Loss, RECOVERY, carbon_loss},
    score, targets,
};
use crate::{
    Allocation, END, Error, Ledger, Network, RESTART, Resolution, Run, Sample, Scenario, Stage,
    Study, Trajectory,
};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, Serialize)]
pub struct RecoveryPlan {
    pub(crate) f01_saturation: bool,
    pub(crate) t02_saturation: bool,
    pub(crate) atp_limited_transfer: bool,
}

impl RecoveryPlan {
    pub(crate) const COUPLED: Self = Self {
        f01_saturation: true,
        t02_saturation: true,
        atp_limited_transfer: true,
    };
    fn design() -> impl Iterator<Item = Self> {
        (0..8).map(|n| Self {
            f01_saturation: n & 1 != 0,
            t02_saturation: n & 2 != 0,
            atp_limited_transfer: n & 4 != 0,
        })
    }
}

#[derive(Serialize)]
pub struct Recovery {
    schema: &'static str,
    revision: String,
    evidence: &'static str,
    observation_means: Vec<Observation>,
    cases: Vec<Case>,
}
#[derive(Serialize)]
struct Case {
    plan: RecoveryPlan,
    control_after_restart: Window,
    forced_after_restart: Window,
    control: Vec<Window>,
    interruption: Vec<Window>,
    early_carbon: Loss,
    recovery_carbon: Loss,
    max_refinement_difference: BTreeMap<&'static str, f64>,
    assessment: Score,
}

#[derive(Serialize)]
struct Window {
    start_s: u32,
    end: Sample,
    net_extents_umol_g: BTreeMap<&'static str, f64>,
    unresolved_share_of_net_glucose_consumption: Option<f64>,
    matrix_synthase_atp_umol_g: f64,
    max_balance_residual_umol_g: f64,
}

impl Window {
    fn between(start_s: u32, left: &Ledger, end: &Sample, right: &Ledger) -> Result<Self, Error> {
        let v: BTreeMap<_, _> = right
            .net_extents_umol_g
            .iter()
            .map(|(&id, amount)| (id, amount - left.net_extents_umol_g[id]))
            .collect();
        let delta = |key: &str| right.amounts_umol_g[key] - left.amounts_umol_g[key];
        let consumed = v["G01"] + v["transfer.Glc.c"];
        let synthase = 3. * v["W05"];
        let mut worst = 0_f64;
        for (quantity, observed, projected) in [
            ("Glc.c", delta("Glc.c"), v["G00"] + 2. * v["S05"] - consumed),
            ("PEP.c", delta("PEP.c"), v["G09"] - v["G10"]),
            ("Pyr.c", delta("Pyr.c"), v["G10"] - v["F01"] - v["T01"]),
            ("Pyr.m", delta("Pyr.m"), v["T01"] - v["T02"]),
            (
                "NADH.m",
                delta("NADH.m"),
                v["T02"] + v["T05"] + v["T06"] + v["T10"] - v["W01"],
            ),
            ("ATP.m", delta("ATP.m"), v["T07"] + synthase - v["W06"]),
            (
                "ATP.c",
                delta("ATP.c"),
                v["G07"] + v["G10"] + v["W06"] + v["R01"]
                    - v["G01"]
                    - v["G03"]
                    - v["S08"]
                    - v["R06"]
                    - v["R09"]
                    - v["D03"]
                    - v["U01"],
            ),
        ] {
            let error = (observed - projected).abs();
            if !error.is_finite() || error > 1e-8 {
                return Err(Error::SupplyBalance {
                    seconds: end.seconds,
                    quantity,
                    change_umol_g: observed,
                    projected_umol_g: projected,
                });
            }
            worst = worst.max(error);
        }
        Ok(Self {
            start_s,
            end: *end,
            unresolved_share_of_net_glucose_consumption: (consumed > 0. && v["G01"] >= 0.)
                .then(|| v["transfer.Glc.c"] / consumed),
            matrix_synthase_atp_umol_g: synthase,
            net_extents_umol_g: v,
            max_balance_residual_umol_g: worst,
        })
    }
}

struct Arm {
    trajectory: Trajectory,
    projections: calibration::Projection,
    windows: Vec<Window>,
    after_restart: Window,
}
impl Arm {
    fn record(run: Run) -> Result<Self, Error> {
        let mut projections = calibration::Projection::new();
        let mut windows = Vec::new();
        let mut left = run.network.ledger(run.solver.state())?;
        let mut start = 0;
        let mut restart = None;
        let trajectory = run.record(|r| {
            if r.seconds == 0 || EARLY.contains(&r.seconds) || RECOVERY.contains(&r.seconds) {
                calibration::capture(r, &mut projections);
            }
            if matches!(r.seconds, 10 | 80 | 100 | RESTART | 130 | 220 | 350 | END) {
                let right = r.network.ledger(r.solver.state())?;
                windows.push(Window::between(start, &left, &r.sample()?, &right)?);
                start = r.seconds;
                left = right;
                if r.seconds == RESTART {
                    restart = Some(r.network.ledger(r.solver.state())?);
                }
            }
            Ok(())
        })?;
        let restart = restart.ok_or(Error::Protocol {
            reason: "missing restart ledger",
        })?;
        let end = trajectory.samples.last().ok_or(Error::Protocol {
            reason: "missing endpoint",
        })?;
        let after_restart = Window::between(RESTART, &restart, end, &trajectory.ledger)?;
        Ok(Self {
            after_restart,
            trajectory,
            projections,
            windows,
        })
    }
}

impl Study {
    /// Two pyruvate sinks × glucose allocation. Evaluate the complete design,
    /// retaining the failed replay and all refined integrations.
    pub fn recovery(&self) -> Result<Recovery, Error> {
        let observation_means = self.observations();
        let data = targets(self);
        let mut cases = Vec::new();
        for plan in RecoveryPlan::design() {
            let arm = |scenario, resolution| {
                Network::recovery(&self.0, plan)
                    .and_then(|net| {
                        self.begin(Stage::M9, scenario, resolution, Allocation::Reference, net)
                    })
                    .and_then(Arm::record)
                    .map_err(|cause| Error::RecoveryArm {
                        scenario,
                        plan,
                        refined: resolution == Resolution::Refined,
                        cause: Box::new(cause),
                    })
            };
            let control = arm(Scenario::Control, Resolution::Reference)?;
            let forced = arm(Scenario::Interruption, Resolution::Reference)?;
            let fine = arm(Scenario::Interruption, Resolution::Refined)?;
            let ledger = &control.trajectory.ledger;
            if ledger
                .amounts_umol_g
                .iter()
                .any(|(id, v)| (v - ledger.initial_umol_g[id]).abs() > 1e-7)
            {
                return Err(Error::Protocol {
                    reason: "recovery control drift above 1e-7 µmol/g",
                });
            }
            cases.push(Case {
                plan,
                early_carbon: carbon_loss(&data, &forced.projections, &EARLY, None)?,
                recovery_carbon: carbon_loss(&data, &forced.projections, &RECOVERY, None)?,
                max_refinement_difference: super::refinement(
                    Stage::M9,
                    &forced.trajectory.samples,
                    &fine.trajectory.samples,
                )?,
                assessment: score(
                    &observation_means,
                    &control.trajectory,
                    &forced.trajectory,
                    Allocation::Reference,
                ),
                control_after_restart: control.after_restart,
                forced_after_restart: forced.after_restart,
                control: control.windows,
                interruption: forced.windows,
            });
        }
        Ok(Recovery {
            schema: "vita.recovery.v1",
            revision: self.revision().to_owned(),
            evidence: "Retrospective M9 sensitivity study. The glucose receiver has unknown chemistry. No fit or selection. The 120 s restart is not an ATP observation.",
            observation_means,
            cases,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn factorial_design_separates_sinks_and_reproduces_the_failed_replay()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Study::bundled()?;
        let r = study.recovery()?;
        assert_eq!(r.cases.len(), 8);
        for case in &r.cases {
            let end = &case.interruption.last().ok_or("no endpoint")?.end;
            let collapse = case.plan.f01_saturation && !case.plan.atp_limited_transfer;
            assert_eq!(end.atp < 1., collapse);
            assert_eq!(end.membrane_mv.ok_or("missing voltage")? > 0., collapse);
            assert_eq!(case.control.len(), 8);
            assert!(
                case.control
                    .iter()
                    .all(|w| (w.end.atp - 8.233).abs() < 1e-7)
            );
            assert!(case.max_refinement_difference.values().all(|&v| v < 1e-4));
        }
        let baseline = study.start(Stage::M9, Scenario::Interruption)?.finish()?;
        let windows = &r.cases[3].interruption;
        for window in windows {
            assert_eq!(window.end, baseline.samples[window.end.seconds as usize]);
        }
        let sum = |id: &str| {
            windows
                .iter()
                .filter(|w| w.start_s >= RESTART)
                .map(|w| w.net_extents_umol_g[id])
                .sum::<f64>()
        };
        assert!((sum("transfer.Glc.c") - 71.47673).abs() < 1e-4);
        assert!((sum("G01") - 13.2839).abs() < 1e-4);
        Ok(())
    }

    #[test]
    fn rejects_duplicated_mitochondrial_export() -> Result<(), Error> {
        let run = Study::bundled()?.start(Stage::M9, Scenario::Control)?;
        let ledger = run.network.ledger(run.solver.state())?;
        let mut altered = run.network.ledger(run.solver.state())?;
        altered.net_extents_umol_g.insert("W06", 1.);
        assert!(matches!(
            Window::between(0, &ledger, &run.sample()?, &altered),
            Err(Error::SupplyBalance {
                quantity: "ATP.m",
                ..
            })
        ));
        Ok(())
    }
}
