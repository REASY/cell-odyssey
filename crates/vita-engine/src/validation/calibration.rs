//! M5. Fit a single transfer elasticity against early carbon data. Lock it
//! before evaluating any adenylate, purine or restart observation.
use super::{
    Analyte, AnalyteComparison, Observation, Score, Targets, errors, residuals, score, targets,
};
use crate::{
    Allocation, Error, Ledger, Resolution, Run, Scenario, Stage, Study,
    carbon::{
        self, Candidate, Demand, Exchange, Forcing, Partition, RS, Redistribution, SD, Saturation,
    },
    network::Network,
    purine,
};
use serde::Serialize;
use std::collections::BTreeMap;

pub(super) const EARLY: [u32; 8] = [10, 20, 30, 40, 50, 60, 80, 100];
pub(super) const RECOVERY: [u32; 10] = [130, 160, 190, 220, 250, 300, 350, 400, 470, 540];
const CARBON: [(Analyte, &str); 4] = [
    (Analyte::G6p, "G6P"),
    (Analyte::Dhap, "DHAP"),
    (Analyte::Pg2And3, "2/3PG"),
    (Analyte::Pyr, "pyruvate"),
];

pub(super) type Projection = BTreeMap<(u32, Analyte), f64>;
#[derive(Serialize, Debug)]
pub(super) struct Loss {
    pub(super) normalized_mae: f64,
    pub(super) pairs: u32,
    by_analyte: BTreeMap<&'static str, f64>,
}

// Paired changes and the denominator use only included cultures. Each
// analyte/time receives equal weight even with a missing recovery assay.
pub(super) fn carbon_loss(
    measurements: &Targets,
    predictions: &Projection,
    times: &[u32],
    omit: Option<&str>,
) -> Result<Loss, Error> {
    let mut pairs = 0;
    let mut by_analyte = BTreeMap::new();
    for (channel, analyte) in CARBON {
        let issue = |seconds, reason| Error::CalibrationSample {
            analyte,
            seconds,
            reason,
        };
        let measured = |t| {
            measurements
                .get(&t)
                .and_then(|row| row.get(&channel))
                .ok_or_else(|| issue(t, "missing carbon observation"))
        };
        let predicted = |t| {
            predictions
                .get(&(t, channel))
                .copied()
                .filter(|v| v.is_finite())
                .ok_or_else(|| issue(t, "missing finite projection"))
        };
        let base = measured(0)?;
        let initial = predicted(0)?;
        let (total, n) = base
            .iter()
            .filter(|(label, _)| Some(label.as_str()) != omit)
            .fold((0.0, 0.0), |(s, n), (_, value)| (s + value, n + 1.0));
        if n == 0.0 || total <= 0.0 {
            return Err(issue(0, "undefined baseline scale"));
        }
        let scale = total / n;
        let mut sum = 0.0;
        let mut groups = 0.0;
        for &t in times {
            let prediction = predicted(t)? - initial;
            let mut subtotal = 0.0;
            let mut count = 0;
            for (label, amount) in measured(t)? {
                if Some(label.as_str()) != omit
                    && let Some(reference) = base.get(label)
                {
                    subtotal += (prediction - (amount - reference)).abs();
                    count += 1;
                }
            }
            if count == 0 {
                return Err(issue(t, "no matched culture"));
            }
            pairs += count;
            sum += subtotal / f64::from(count) / scale;
            groups += 1.0;
        }
        if groups == 0.0 || !sum.is_finite() {
            return Err(issue(0, "invalid objective"));
        }
        by_analyte.insert(analyte, sum / groups);
    }
    Ok(Loss {
        normalized_mae: by_analyte.values().sum::<f64>() / 4.0,
        pairs,
        by_analyte,
    })
}

#[derive(Serialize)]
struct Trial {
    relative_k: f64,
    training: Loss,
    training_omitting_culture: BTreeMap<&'static str, f64>,
}

#[derive(Serialize)]
struct Fit {
    training_seconds: [u32; 8],
    recovery_seconds: [u32; 10],
    objective: &'static str,
    grid: Vec<Trial>,
    selected_relative_k: f64,
    at_grid_boundary: bool,
    selected_omitting_culture: BTreeMap<&'static str, f64>,
}

pub(super) fn capture(run: &Run, predictions: &mut Projection) {
    for (channel, _) in CARBON {
        predictions.insert((run.seconds, channel), channel.project(run));
    }
}

fn fit(study: &Study) -> Result<(Candidate, Fit), Error> {
    // Restrict the objective data and simulated interval before searching.
    let mut early = targets(study);
    early.retain(|&t, _| t == 0 || EARLY.contains(&t));
    for row in early.values_mut() {
        row.retain(|id, _| CARBON.iter().any(|(c, _)| c == id));
    }
    let mut grid = Vec::new();
    let mut selected = None;
    let mut reduced = BTreeMap::new();
    for k in Saturation::GRID {
        let mut run = study.candidate(
            Candidate::training(k),
            Scenario::Interruption,
            Resolution::Reference,
        )?;
        let mut predicted = Projection::new();
        capture(&run, &mut predicted);
        for t in EARLY {
            while run.seconds < t {
                run.advance()?;
            }
            capture(&run, &mut predicted);
        }
        run.network.ledger(run.solver.state())?;
        let training = carbon_loss(&early, &predicted, &EARLY, None)?;
        let loss = training.normalized_mae;
        if selected.is_none_or(|(best, _)| loss < best) {
            selected = Some((loss, k));
        }
        let mut training_omitting_culture = BTreeMap::new();
        for label in ["A", "B", "C"] {
            let score = carbon_loss(&early, &predicted, &EARLY, Some(label))?.normalized_mae;
            let best = reduced.entry(label).or_insert((score, k));
            if score < best.0 {
                *best = (score, k);
            }
            training_omitting_culture.insert(label, score);
        }
        grid.push(Trial {
            relative_k: k.relative_k(),
            training,
            training_omitting_culture,
        });
    }
    let (_, k) = selected.ok_or(Error::Protocol {
        reason: "empty M5 grid",
    })?;
    let fit = Fit {
        training_seconds: EARLY,
        recovery_seconds: RECOVERY,
        objective: "Equal-weight normalized absolute errors of paired carbon changes. Only early G6P, DHAP, 2/3PG, pyruvate. Ties use grid order.",
        grid,
        selected_relative_k: k.relative_k(),
        at_grid_boundary: matches!(k, Saturation::Tight | Saturation::Loose),
        selected_omitting_culture: reduced
            .into_iter()
            .map(|(label, (_, k))| (label, k.relative_k()))
            .collect(),
    };
    Ok((Candidate::training(k), fit))
}

impl Study {
    fn candidate(
        &self,
        candidate: Candidate,
        scenario: Scenario,
        resolution: Resolution,
    ) -> Result<Run, Error> {
        self.begin(
            Stage::M5,
            scenario,
            resolution,
            Allocation::Reference,
            Network::candidate(&self.0, candidate)?,
        )
    }
}
#[derive(Serialize)]
struct Evaluation {
    relative_k: Option<f64>,
    demand: Demand,
    redistribution: Redistribution,
    forcing: Forcing,
    training_carbon: Loss,
    recovery_carbon: Loss,
    opposite_atp_direction_before_restart_s: Vec<u32>,
    mean_absolute_errors_by_window: BTreeMap<&'static str, BTreeMap<&'static str, f64>>,
    assessment: Score,
    analytes: Vec<AnalyteComparison>,
    control_ledger: Ledger,
    interruption_ledger: Ledger,
}

#[derive(Serialize)]
pub struct Calibration {
    schema: &'static str,
    revision: String,
    hypothesis: &'static str,
    evidence: &'static str,
    source: &'static str,
    exchange_units: &'static str,
    rs_means: Exchange,
    rs_sd: Exchange,
    baseline_partition: Partition,
    unassigned_carbon_one_sd_corner_range: [f64; 2],
    fit: Fit,
    observations: Vec<Observation>,
    observed_response: super::Response,
    constant_baseline_mae: BTreeMap<&'static str, f64>,
    constant_carbon_training: Loss,
    constant_carbon_recovery: Loss,
    m3: Evaluation,
    replay: Evaluation,
    mechanism_comparisons: Vec<Evaluation>,
    restart_knot_sensitivity: Evaluation,
    alternative_scale_sensitivity: Evaluation,
    purine_audit: purine::PurineAudit,
    refinement_max_abs_change: BTreeMap<&'static str, f64>,
    decision: &'static str,
    limitations: &'static [&'static str],
}

impl Study {
    fn evaluate(
        &self,
        candidate: Option<Candidate>,
        observed: &[Observation],
    ) -> Result<(Evaluation, Vec<crate::Sample>), Error> {
        let run = |scenario| match candidate {
            Some(c) => self.candidate(c, scenario, Resolution::Reference),
            None => self.start(Stage::M3, scenario),
        };
        let control = run(Scenario::Control)?.finish()?;
        let mut all = targets(self);
        let mut predicted = Projection::new();
        let mut analytes = Vec::new();
        let forced = run(Scenario::Interruption)?.record(|run| {
            if let Some(group) = all.remove(&run.seconds) {
                capture(run, &mut predicted);
                analytes.extend(
                    group
                        .into_iter()
                        .map(|(channel, values)| channel.compare(run, values)),
                );
            }
            Ok(())
        })?;
        if !all.is_empty() {
            return Err(Error::Protocol {
                reason: "unscored M5 assay",
            });
        }
        let assessment = score(observed, &control, &forced, Allocation::Reference);
        // The control is a numerical check of the RS initialization, never
        // counted as a held-out success.
        if assessment.max_control_atp_drift > 1e-7 {
            return Err(Error::Protocol {
                reason: "M5 control drift in ATP exceeds 1e-7 µmol/g",
            });
        }
        if candidate.is_some() {
            for (id, expected) in [("G00", RS.glucose), ("E01", RS.oxygen), ("E04", RS.co2)] {
                let Some(amount) = control.ledger.net_extents_umol_g.get(id) else {
                    return Err(Error::Protocol {
                        reason: "missing control exchange",
                    });
                };
                let rate = amount * 3.6 / f64::from(crate::END);
                if (rate - expected).abs() > 1e-7 {
                    return Err(Error::ExchangeMismatch {
                        reaction: id,
                        expected_mmol_g_h: expected,
                        observed_mmol_g_h: rate,
                    });
                }
            }
        }
        let mut mean_absolute_errors_by_window = BTreeMap::new();
        for (window, start, end) in [
            ("interruption", 1, 100),
            ("restart", 130, 160),
            ("late", 190, 540),
        ] {
            let start = assessment.residuals.partition_point(|s| s.seconds < start);
            let stop = assessment.residuals.partition_point(|s| s.seconds <= end);
            mean_absolute_errors_by_window
                .insert(window, errors(&assessment.residuals[start..stop]));
        }
        let data = targets(self);
        let metadata = candidate.unwrap_or(Candidate::REPLAY);
        let result = Evaluation {
            relative_k: candidate.map(|c| c.saturation.relative_k()),
            demand: metadata.demand,
            redistribution: metadata.redistribution,
            forcing: metadata.forcing,
            training_carbon: carbon_loss(&data, &predicted, &EARLY, None)?,
            recovery_carbon: carbon_loss(&data, &predicted, &RECOVERY, None)?,
            opposite_atp_direction_before_restart_s: super::opposite_atp(observed, &forced),
            mean_absolute_errors_by_window,
            assessment,
            analytes,
            control_ledger: control.ledger,
            interruption_ledger: forced.ledger,
        };
        Ok((result, forced.samples))
    }

    /// Refit only against early Figure 4 responses. The public simulation
    /// replays the frozen result without optimizing against the held-out run.
    pub fn calibrate(&self) -> Result<Calibration, Error> {
        let (locked, fit) = fit(self)?;
        if locked != Candidate::REPLAY {
            return Err(Error::CalibrationMismatch {
                replay: Candidate::REPLAY.saturation.relative_k(),
                selected: fit.selected_relative_k,
            });
        }
        let observations = self.observations();
        let (replay, samples) = self.evaluate(Some(locked), &observations)?;
        let constant_baseline_mae = errors(&residuals(&observations, |_| samples[0]));
        let mut constant = Projection::new();
        for t in [0].iter().chain(EARLY.iter()).chain(RECOVERY.iter()) {
            for (channel, _) in CARBON {
                constant.insert((*t, channel), 0.0);
            }
        }
        let data = targets(self);
        let constant_carbon_training = carbon_loss(&data, &constant, &EARLY, None)?;
        let constant_carbon_recovery = carbon_loss(&data, &constant, &RECOVERY, None)?;
        let m3 = self.evaluate(None, &observations)?.0;
        let mut mechanism_comparisons = Vec::new();
        for (demand, redistribution) in [
            (Demand::FixedCapacity, Redistribution::Closed),
            (Demand::Delayed, Redistribution::Active),
            (Demand::Delayed, Redistribution::Closed),
        ] {
            let alternative = Candidate {
                demand,
                redistribution,
                ..locked
            };
            mechanism_comparisons.push(self.evaluate(Some(alternative), &observations)?.0);
        }
        let sensitivity = |c| self.evaluate(Some(c), &observations).map(|v| v.0);
        let restart_knot_sensitivity = sensitivity(Candidate {
            forcing: Forcing::RestartKnot,
            ..locked
        })?;
        // Unit scale is the untuned reference and also wins when omitting C.
        let alternative_scale_sensitivity = sensitivity(Candidate::training(Saturation::Unit))?;
        let refined = self
            .candidate(locked, Scenario::Interruption, Resolution::Refined)?
            .finish()?;
        let mut refinement_max_abs_change = BTreeMap::<_, f64>::new();
        for (a, b) in samples.iter().zip(&refined.samples) {
            for (field, change) in [
                ("atp", a.atp - b.atp),
                ("adp", a.adp - b.adp),
                ("amp", a.amp - b.amp),
                ("adenylates", a.adenylates - b.adenylates),
                ("energy_charge", a.energy_charge - b.energy_charge),
                ("oxygen_used", a.oxygen_used - b.oxygen_used),
            ] {
                let max = refinement_max_abs_change.entry(field).or_default();
                *max = max.max(change.abs());
            }
        }
        let partition = RS.partition()?;
        let remaining = partition.unassigned_after_other_carbon;
        let spread = 6.0 * SD.glucose + SD.co2 + SD.other_carbon;
        let points = observations
            .iter()
            .map(|o| (o.seconds, o.atp))
            .collect::<Vec<_>>();
        let decision = if replay.assessment.mean_absolute_errors["atp"]
            >= constant_baseline_mae["atp"]
        {
            "Reject this M5 parameterization for quantitative ATP prediction. ATP MAE fails to beat a constant baseline."
        } else if replay.opposite_atp_direction_before_restart_s.len() == EARLY.len() {
            "ATP MAE beats the constant baseline, but every sampled pre-restart ATP change has the wrong sign. Withhold quantitative use."
        } else {
            "ATP MAE beats a constant baseline. Quantitative validity and the underlying mechanism remain unresolved."
        };
        Ok(Calibration {
            schema: "vita.calibration.v1",
            revision: self.revision().to_owned(),
            hypothesis: carbon::HYPOTHESIS,
            evidence: carbon::EVIDENCE,
            source: "Minden et al. (2022), Table 2 RS, doi:10.3390/metabo12030263 and V1 doi:10.34894/LOOQ71",
            exchange_units: "mmol/gDMB/h, carbon fields in mmol C/gDMB/h. Positive uptake or release magnitudes.",
            rs_means: RS,
            rs_sd: SD,
            baseline_partition: partition,
            unassigned_carbon_one_sd_corner_range: [remaining - spread, remaining + spread],
            fit,
            observations,
            observed_response: super::response(&points),
            constant_baseline_mae,
            constant_carbon_training,
            constant_carbon_recovery,
            m3,
            replay,
            mechanism_comparisons,
            restart_knot_sensitivity,
            alternative_scale_sensitivity,
            purine_audit: purine::diagnose(self)?,
            refinement_max_abs_change,
            decision,
            limitations: &[
                "Steady glucose and gas rates set capacities. They are calibration inputs.",
                "Transferred glucose and aldehyde are an unresolved inventory. Biomass composition, ammonia assimilation and other carbon release remain unspecified.",
                "Fixed dry mass and synthetic potentials, free pools and turnover assumptions. No measurement likelihood or prediction intervals.",
                "The V1 gas file labels conflict with the experimental time courses. Transient gas scores are withheld.",
                "Post-baseline adenylates, redox, purines and recovery carbon were inspected previously and excluded from fitting.",
            ],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn training_excludes_recovery_and_noncarbon_assays_and_requires_baselines() -> Result<(), Error>
    {
        let study = Study::bundled()?;
        let mut data = targets(&study);
        let mut predicted = Projection::new();
        for t in [0].iter().chain(EARLY.iter()) {
            for (channel, _) in CARBON {
                predicted.insert((*t, channel), 0.0);
            }
        }
        let before = carbon_loss(&data, &predicted, &EARLY, None)?;
        assert_eq!(before.pairs, 96);
        for (t, group) in &mut data {
            for (id, cultures) in group {
                if *t > 100 || !CARBON.iter().any(|(c, _)| c == id) {
                    for value in cultures.values_mut() {
                        *value = f64::NAN;
                    }
                }
            }
        }
        let after = carbon_loss(&data, &predicted, &EARLY, None)?;
        assert_eq!(before.normalized_mae, after.normalized_mae);
        data.remove(&0);
        assert!(matches!(
            carbon_loss(&data, &predicted, &EARLY, None),
            Err(Error::CalibrationSample {
                analyte: "G6P",
                seconds: 0,
                ..
            })
        ));
        Ok(())
    }

    #[test]
    fn restart_knot_changes_only_the_untested_bridge() -> Result<(), Error> {
        let study = Study::bundled()?;
        let alternative = |t| Forcing::RestartKnot.concentration(&study.0, t);
        for point in study.0.glucose() {
            assert!((alternative(f64::from(point.seconds()))? - point.mol_m3()).abs() < 1e-15);
        }
        assert!((alternative(120.0)? - 0.022).abs() < 1e-15);
        assert!((study.0.glucose_at(120.0)? - 0.03294).abs() < 1e-15);
        assert!(alternative(-1.0).is_err());
        Ok(())
    }
}
