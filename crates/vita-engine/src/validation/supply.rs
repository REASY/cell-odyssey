//! Paired M7 factorial experiment. No minimization or parameter updates.
mod contrasts;

use super::{
    Observation, Score, Targets,
    calibration::{self, EARLY, Loss, RECOVERY, carbon_loss},
    opposite_atp, score, targets,
};
use crate::{
    Allocation, Error, Ledger, Network, Resolution, Run, Sample, Scenario, Stage, Study,
    Trajectory,
    homeostasis::Budget,
    supply::{EVIDENCE, Factor, HYPOTHESIS, Plan, Rates},
};
use serde::Serialize;

#[derive(Serialize)]
pub struct Supply {
    schema: &'static str,
    hypothesis: &'static str,
    revision: String,
    evidence: &'static str,
    design: &'static str,
    replay: Plan,
    observation_means: Vec<Observation>,
    observed_response: super::Response,
    constant_baseline_mae: std::collections::BTreeMap<&'static str, f64>,
    decision: &'static str,
    matched_changes: Vec<contrasts::Contrast>,
    cases: Vec<Case>,
    mean_on_minus_off: Vec<Effect>,
    replay_refinement_max_absolute_difference: Refinement,
}

#[derive(Serialize)]
struct Case {
    plan: Plan,
    early_carbon: Loss,
    recovery_carbon: Loss,
    opposite_direction_seconds: Vec<u32>,
    first_five_percent_fall_s: Timing,
    control_maximum_terminal_drift_umol_g: f64,
    assessment: Score,
    interrupted_levels: Vec<contrasts::Projection>,
    control: Vec<Snapshot>,
    interruption: Vec<Snapshot>,
    balance_at_80_s: Difference,
    control_ledger: Ledger,
    interruption_ledger: Ledger,
}

#[derive(Serialize)]
struct Snapshot {
    atp_budget_umol_g: Budget,
    rates_umol_g_s: Rates,
    free_pi_c_umol_g: f64,
    bound_pi_c_umol_g: f64,
    pi_m_umol_g: f64,
    fbp_umol_g: f64,
    pep_umol_g: f64,
    trehalose_change_umol_g: f64,
    glycogen_change_umol_g: f64,
    cytosolic_nadh_generated_umol_g: f64,
    cytosolic_nadh_oxidized_umol_g: f64,
    matrix_nadh_generated_umol_g: f64,
    matrix_nadh_oxidized_umol_g: f64,
    max_supply_balance_error_umol_g: f64,
}

impl Snapshot {
    fn checked(run: &Run, rates: Rates, ledger: &Ledger) -> Result<Self, Error> {
        let n = &ledger.amounts_umol_g;
        let delta = |id: &str| n[id] - ledger.initial_umol_g[id];
        let v = &ledger.net_extents_umol_g;
        let free = run.network.free_pi(run.solver.state());
        let matrix = v["T02"] + v["T05"] + v["T06"] + v["T10"];
        let released = v["S04"] + 2. * v["S09"] + v["R03"] - v["R04"] + v["R08"] + v["D03"];
        let pg_pep = delta("PG2.c") + delta("PG3.c") + delta("PEP.c");
        // Independent reductions of the active R1 rows. Only changes can be
        // compared to measured stocks. No single flux follows from a stock.
        let mut largest = 0_f64;
        for (quantity, change, projected) in [
            ("PG + PEP", pg_pep, v["G07"] - v["G10"]),
            (
                "PG + PEP + Pyr",
                pg_pep + delta("Pyr.c") + delta("Pyr.m"),
                v["G07"] - v["T02"] - v["F01"],
            ),
            ("Tre.c", delta("Tre.c"), v["S04"] - v["S05"]),
            ("Gly.c", delta("Gly.c"), v["S06"] - v["S07"]),
            (
                "Pi.c",
                delta("Pi.c"),
                released - v["G06"] - v["S07"] - v["W07"],
            ),
            ("Pi.m", delta("Pi.m"), v["W07"] - v["T07"] - 3. * v["W05"]),
            ("NADH.c", delta("NADH.c"), v["G06"] - v["W02"]),
            ("NADH.m", delta("NADH.m"), matrix - v["W01"]),
            ("NAD total.c", delta("NADH.c") + delta("NADox.c"), 0.),
            ("NAD total.m", delta("NADH.m") + delta("NADox.m"), 0.),
        ] {
            let residual = (change - projected).abs();
            if !residual.is_finite() || residual > 1e-8 {
                return Err(Error::SupplyBalance {
                    seconds: run.seconds,
                    quantity,
                    change_umol_g: change,
                    projected_umol_g: projected,
                });
            }
            largest = largest.max(residual);
        }
        Ok(Self {
            atp_budget_umol_g: Budget::from_ledger(run, ledger)?,
            rates_umol_g_s: rates,
            free_pi_c_umol_g: free,
            bound_pi_c_umol_g: n["Pi.c"] - free,
            pi_m_umol_g: n["Pi.m"],
            fbp_umol_g: n["FBP.c"],
            pep_umol_g: n["PEP.c"],
            trehalose_change_umol_g: delta("Tre.c"),
            glycogen_change_umol_g: delta("Gly.c"),
            cytosolic_nadh_generated_umol_g: v["G06"],
            cytosolic_nadh_oxidized_umol_g: v["W02"],
            matrix_nadh_generated_umol_g: matrix,
            matrix_nadh_oxidized_umol_g: v["W01"],
            max_supply_balance_error_umol_g: largest,
        })
    }
}

struct Arm {
    trajectory: Trajectory,
    projections: calibration::Projection,
    levels: Vec<contrasts::Projection>,
    rates: Vec<Rates>,
    snapshots: Vec<Snapshot>,
}

impl Arm {
    fn record(run: Run) -> Result<Self, Error> {
        let mut projections = calibration::Projection::new();
        let mut levels = Vec::new();
        let mut rates = Vec::new();
        let mut snapshots = Vec::new();
        let trajectory = run.record(|r| {
            let y = r.solver.state();
            let rate = r.dynamics().rates(r.solver.time(), y)?;
            rates.push(rate);
            if matches!(r.seconds, 0 | 10 | 80 | 100) {
                levels.push(contrasts::prediction(r));
            }
            if matches!(r.seconds, 0 | crate::RESTART)
                || EARLY.contains(&r.seconds)
                || RECOVERY.contains(&r.seconds)
            {
                calibration::capture(r, &mut projections);
                snapshots.push(Snapshot::checked(r, rate, &r.network.ledger(y)?)?);
            }
            Ok(())
        })?;
        Ok(Self {
            trajectory,
            projections,
            levels,
            rates,
            snapshots,
        })
    }

    fn budget_at_80(&self) -> Result<&Budget, Error> {
        self.snapshots
            .iter()
            .map(|s| &s.atp_budget_umol_g)
            .find(|b| b.seconds == 80)
            .ok_or(Error::Protocol {
                reason: "missing 80 s ATP budget",
            })
    }
}

#[derive(Serialize)]
struct Timing {
    investment: Option<u32>,
    payoff: Option<u32>,
    mitochondrial: Option<u32>,
    net: Option<u32>,
}

#[derive(Serialize)]
struct Difference {
    atp_umol_g: f64,
    saved_investment_umol_g: f64,
    payoff_change_umol_g: f64,
    mitochondrial_change_umol_g: f64,
    net_supply_change_umol_g: f64,
    atp_change_umol_g: f64,
}

impl Case {
    fn pair(
        study: &Study,
        plan: Plan,
        observations: &[Observation],
        data: &Targets,
    ) -> Result<(Self, Vec<Sample>), Error> {
        let arm = |scenario| {
            let prepare = || {
                study.begin(
                    Stage::M7,
                    scenario,
                    Resolution::Reference,
                    Allocation::Reference,
                    Network::supply(&study.0, plan)?,
                )
            };
            prepare()
                .and_then(Arm::record)
                .map_err(|cause| Error::SupplyCase {
                    scenario,
                    plan,
                    resolution: "reference",
                    cause: Box::new(cause),
                })
        };
        let control = arm(Scenario::Control)?;
        let interrupted = arm(Scenario::Interruption)?;
        let c = &control.trajectory;
        let p = &interrupted.trajectory;
        let drift = c
            .ledger
            .amounts_umol_g
            .iter()
            .map(|(id, n)| (n - c.ledger.initial_umol_g[id]).abs())
            .fold(0_f64, f64::max);
        if drift > 1e-7 {
            return Err(Error::Protocol {
                reason: "M7 terminal control drift exceeds 1e-7 µmol/g",
            });
        }
        let first = |read: fn(Rates) -> f64| {
            (1..=crate::END).find(|&s| {
                read(interrupted.rates[s as usize]) <= 0.95 * read(control.rates[s as usize])
            })
        };
        let a = control.budget_at_80()?;
        let b = interrupted.budget_at_80()?;
        let saved = a.glycolytic_investment - b.glycolytic_investment;
        let payoff = b.glycolytic_payoff - a.glycolytic_payoff;
        let mitochondrial = b.respiration_and_tca - a.respiration_and_tca;
        Ok((
            Self {
                plan,
                early_carbon: carbon_loss(data, &interrupted.projections, &EARLY, None)?,
                recovery_carbon: carbon_loss(data, &interrupted.projections, &RECOVERY, None)?,
                opposite_direction_seconds: opposite_atp(observations, p),
                first_five_percent_fall_s: Timing {
                    investment: first(|r| r.investment),
                    payoff: first(|r| r.payoff),
                    mitochondrial: first(|r| r.mitochondrial),
                    net: first(Rates::net),
                },
                balance_at_80_s: Difference {
                    atp_umol_g: b.atp_umol_g,
                    saved_investment_umol_g: saved,
                    payoff_change_umol_g: payoff,
                    mitochondrial_change_umol_g: mitochondrial,
                    net_supply_change_umol_g: saved + payoff + mitochondrial,
                    atp_change_umol_g: b.atp_umol_g - a.atp_umol_g,
                },
                control_maximum_terminal_drift_umol_g: drift,
                assessment: score(observations, c, p, Allocation::Reference),
                interrupted_levels: interrupted.levels,
                control: control.snapshots,
                interruption: interrupted.snapshots,
                control_ledger: control.trajectory.ledger,
                interruption_ledger: interrupted.trajectory.ledger,
            },
            interrupted.trajectory.samples,
        ))
    }
}

#[derive(Serialize)]
struct Effect {
    factor: Factor,
    pairs: usize,
    early_carbon: Range,
    recovery_carbon: Range,
    net_supply_through_80_s_umol_g: Range,
    atp_at_80_s_umol_g: Range,
    atp_at_540_s_umol_g: Range,
}

#[derive(Serialize)]
struct Range {
    mean: f64,
    minimum: f64,
    maximum: f64,
}

impl Effect {
    fn paired(cases: &[Case], factor: Factor) -> Result<Self, Error> {
        let mut pairs = Vec::new();
        for off in cases {
            let enabled = off.plan.enable(factor);
            if enabled != off.plan {
                let on = cases
                    .iter()
                    .find(|c| c.plan == enabled)
                    .ok_or(Error::Protocol {
                        reason: "missing paired M7 condition",
                    })?;
                pairs.push((off, on));
            }
        }
        if pairs.len() != 8 {
            return Err(Error::Protocol {
                reason: "expected eight paired M7 conditions",
            });
        }
        let contrast = |read: fn(&Case) -> f64| {
            let values = pairs.iter().map(|(off, on)| read(on) - read(off));
            Range {
                mean: values.clone().sum::<f64>() / 8.,
                minimum: values.clone().fold(f64::INFINITY, f64::min),
                maximum: values.fold(f64::NEG_INFINITY, f64::max),
            }
        };
        Ok(Self {
            factor,
            pairs: pairs.len(),
            early_carbon: contrast(|c| c.early_carbon.normalized_mae),
            recovery_carbon: contrast(|c| c.recovery_carbon.normalized_mae),
            net_supply_through_80_s_umol_g: contrast(|c| {
                c.balance_at_80_s.net_supply_change_umol_g
            }),
            atp_at_80_s_umol_g: contrast(|c| c.balance_at_80_s.atp_umol_g),
            atp_at_540_s_umol_g: contrast(|c| c.assessment.interruption.final_sample.atp),
        })
    }
}

#[derive(Default, Serialize)]
struct Refinement {
    atp_umol_g: f64,
    net_supply_umol_g_s: f64,
    free_pi_umol_g: f64,
    nadh_umol_g: f64,
}

impl Refinement {
    fn compare(study: &Study, reference: &[Sample]) -> Result<Self, Error> {
        let refined = study
            .prepare(
                Stage::M7,
                Scenario::Interruption,
                Resolution::Refined,
                Allocation::Reference,
            )?
            .finish()?;
        let mut diff = Self::default();
        for (x, y) in reference.iter().zip(refined.samples) {
            diff.atp_umol_g = diff.atp_umol_g.max((x.atp - y.atp).abs());
            for (max, a, b) in [
                (
                    &mut diff.net_supply_umol_g_s,
                    x.net_atp_supply_umol_g_s,
                    y.net_atp_supply_umol_g_s,
                ),
                (
                    &mut diff.free_pi_umol_g,
                    x.cytosolic_pi_umol_g,
                    y.cytosolic_pi_umol_g,
                ),
                (&mut diff.nadh_umol_g, x.nadh_umol_g, y.nadh_umol_g),
            ] {
                let (a, b) = a.zip(b).ok_or(Error::Protocol {
                    reason: "missing M7 sample diagnostics",
                })?;
                *max = max.max((a - b).abs());
            }
        }
        Ok(diff)
    }
}

impl Study {
    /// Run each prespecified mechanism both ways in all eight backgrounds.
    pub fn supply(&self) -> Result<Supply, Error> {
        let observation_means = self.observations();
        let initial = self.start(Stage::M7, Scenario::Control)?.sample()?;
        let constant_baseline_mae =
            super::errors(&super::residuals(&observation_means, |_| initial));
        let points = observation_means
            .iter()
            .map(|o| (o.seconds, o.atp))
            .collect::<Vec<_>>();
        let data = targets(self);
        let mut cases = Vec::new();
        let mut refinement = None;
        for plan in Plan::design() {
            let (case, samples) = Case::pair(self, plan, &observation_means, &data)?;
            if plan == Plan::REPLAY {
                refinement = Some(Refinement::compare(self, &samples).map_err(|cause| {
                    Error::SupplyCase {
                        scenario: Scenario::Interruption,
                        plan,
                        resolution: "refined",
                        cause: Box::new(cause),
                    }
                })?);
            }
            cases.push(case);
        }
        let effects = Factor::ALL
            .into_iter()
            .map(|f| Effect::paired(&cases, f))
            .collect::<Result<_, _>>()?;
        let replay =
            cases
                .iter()
                .find(|case| case.plan == Plan::REPLAY)
                .ok_or(Error::Protocol {
                    reason: "M7 replay is absent from the factorial comparison",
                })?;
        let decision = if replay.assessment.mean_absolute_errors["atp"]
            >= constant_baseline_mae["atp"]
        {
            "Reject the combined M7 hypothesis for quantitative ATP prediction. Its ATP MAE fails to beat the constant baseline."
        } else {
            "ATP MAE beats the constant baseline. Mechanism and predictive validity remain unresolved."
        };
        Ok(Supply {
            schema: "vita.supply.v1",
            decision,
            observed_response: super::response(&points),
            constant_baseline_mae,
            hypothesis: HYPOTHESIS,
            revision: self.revision().to_owned(),
            evidence: EVIDENCE,
            design: "All 16 combinations with M6 demand, RNA and carbon parameters fixed. All off reproduces M6. All on is the replay. No selection. Amounts per g dry mass.",
            replay: Plan::REPLAY,
            observation_means,
            matched_changes: contrasts::observed(self)?,
            cases,
            mean_on_minus_off: effects,
            replay_refinement_max_absolute_difference: refinement.ok_or(Error::Protocol {
                reason: "missing M7 replay",
            })?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn factorial_pairs_preserve_reference_fluxes_and_expose_recovery_failure()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Study::bundled()?;
        let report = study.supply()?;
        assert_eq!(report.cases.len(), 16);
        assert_eq!(report.observed_response.first_minimum_s, 80);
        assert!(report.decision.starts_with("Reject"));
        assert!((report.constant_baseline_mae["atp"] - 3.302387).abs() < 1e-6);
        assert_eq!(report.mean_on_minus_off.len(), 4);
        let baseline = study.start(Stage::M6, Scenario::Interruption)?.finish()?;
        let off = report
            .cases
            .iter()
            .find(|c| c.plan == Plan::default())
            .ok_or("missing M6")?;
        assert_eq!(
            off.interruption_ledger.net_extents_umol_g,
            baseline.ledger.net_extents_umol_g
        );
        let all = report
            .cases
            .iter()
            .find(|c| c.plan == Plan::REPLAY)
            .ok_or("missing combined case")?;
        let replay = study.start(Stage::M7, Scenario::Interruption)?.finish()?;
        assert_eq!(
            replay.ledger.net_extents_umol_g,
            all.interruption_ledger.net_extents_umol_g
        );
        for c in &report.cases {
            assert_eq!(report.cases.iter().filter(|x| x.plan == c.plan).count(), 1);
            assert_eq!((c.early_carbon.pairs, c.recovery_carbon.pairs), (96, 119));
            assert!(c.control_maximum_terminal_drift_umol_g < 1e-8);
            assert_eq!(
                c.control_ledger.initial_umol_g,
                baseline.ledger.initial_umol_g
            );
            for (id, extent) in &c.control_ledger.net_extents_umol_g {
                assert!(
                    (extent - off.control_ledger.net_extents_umol_g[id]).abs() < 1e-8,
                    "{id}"
                );
            }
            assert_eq!(c.interruption.len(), 20);
            assert!(
                c.interruption
                    .iter()
                    .all(|s| s.max_supply_balance_error_umol_g < 1e-8)
            );
            assert_eq!(c.first_five_percent_fall_s.investment, Some(7));
            assert!(c.balance_at_80_s.net_supply_change_umol_g > 0.);
            assert!(c.balance_at_80_s.atp_umol_g > 7.9);
        }
        assert_eq!(all.opposite_direction_seconds, [10, 20, 30, 40, 50, 60]);
        assert_eq!(all.first_five_percent_fall_s.net, Some(77));
        let pyk = report
            .mean_on_minus_off
            .iter()
            .find(|e| e.factor == Factor::CooperativePyk)
            .ok_or("missing contrast")?;
        assert!(pyk.early_carbon.maximum < 0.);
        assert!(pyk.recovery_carbon.minimum > 0.);
        assert!(pyk.atp_at_540_s_umol_g.maximum < -7.);
        let diff = report.replay_refinement_max_absolute_difference;
        assert!(diff.atp_umol_g < 1e-6 && diff.free_pi_umol_g < 1e-6 && diff.nadh_umol_g < 1e-6);
        assert!(diff.net_supply_umol_g_s < 1e-5);
        Ok(())
    }

    #[test]
    fn reject_unbalanced_phosphate_and_unpaired_design() -> Result<(), Error> {
        let study = Study::bundled()?;
        let mut run = study.start(Stage::M7, Scenario::Interruption)?;
        run.advance()?;
        let y = run.solver.state();
        let mut ledger = run.network.ledger(y)?;
        ledger.amounts_umol_g.insert("Pi.c", 0.);
        assert!(matches!(
            Snapshot::checked(&run, run.dynamics().rates(1.,y)?, &ledger),
            Err(Error::SupplyBalance { quantity: "Pi.c", seconds: 1, change_umol_g, .. }) if change_umol_g == -12.
        ));
        assert!(matches!(
            Effect::paired(&[], Factor::RestrictedTca),
            Err(Error::Protocol { .. })
        ));
        Ok(())
    }
}
