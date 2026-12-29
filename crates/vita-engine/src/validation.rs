//! Frozen retrospective comparisons. Only matched samples contribute to
//! joint adenylate diagnostics. Archived ratios never feed a rate law.
mod calibration;
mod lower;
mod recovery;
pub use recovery::{Recovery, RecoveryPlan};
mod onset;
mod supply;
pub use calibration::Calibration;
pub use lower::Lower;
pub use onset::Onset;
pub use supply::Supply;

use crate::{
    Allocation, END, EVIDENCE, Error, HYPOTHESIS, Pool, Resolution, Run, Sample, Scenario, Stage,
    Study, Trajectory,
};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Debug, Serialize)]
pub struct Observation {
    pub(crate) seconds: u32,
    replicates: Vec<String>,
    pub(crate) atp: f64,
    adp: f64,
    amp: f64,
    adenylates: f64,
    energy_charge: f64,
    archived_sum: Option<f64>,
    archived_charge: Option<f64>,
}
#[derive(Debug, Serialize)]
struct Residual {
    seconds: u32,
    atp: f64,
    adp: f64,
    amp: f64,
    adenylates: f64,
    energy_charge: f64,
    versus_archived_sum: Option<f64>,
    versus_archived_charge: Option<f64>,
}

#[derive(Debug, Serialize)]
pub(crate) struct Response {
    minimum_atp: f64,
    first_minimum_s: u32,
    first_return_to_95_percent_after_minimum_s: Option<u32>,
    integrated_atp_deficit_umol_s_g: f64,
}

#[derive(Debug, Serialize)]
pub(crate) struct Score {
    stage: Stage,
    allocation_factor: f64,
    mean_absolute_errors: BTreeMap<&'static str, f64>,
    max_control_atp_drift: f64,
    sampled_response: Response,
    residuals: Vec<Residual>,
    control: Endpoint,
    interruption: Endpoint,
}

#[derive(Debug, Serialize)]
struct Endpoint {
    final_sample: Sample,
    max_row_residual_umol_g: f64,
    energy_residual_mj_g: f64,
    oxygen_uptake_mmol_g_h: f64,
    co2_release_mmol_g_h: f64,
    measured_purine_pool_change_umol_g: Option<f64>,
    asuc_change_umol_g: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Comparison {
    hypothesis: &'static str,
    revision: String,
    evidence: &'static str,
    decision: &'static str,
    unresolved: &'static [&'static str],
    scoring: &'static str,
    units: &'static str,
    control_reference_oxygen_mmol_g_h: f64,
    control_reference_co2_mmol_g_h: f64,
    control_co2_error_mmol_g_h: f64,
    restart_glucose_umol_l: f64,
    observed: Vec<Observation>,
    observed_response: Response,
    observed_purine_change_replicate_c_umol_g: f64,
    constant_baseline_mae: BTreeMap<&'static str, f64>,
    comparisons: Vec<Score>,
    m3_sensitivity: Vec<Score>,
    m3_additional_assays: Vec<AnalyteComparison>,
    refinement_max_abs_change: BTreeMap<&'static str, f64>,
}

pub(crate) fn response(points: &[(u32, f64)]) -> Response {
    // Study::load has already established a nonempty, ordered observation grid.
    let baseline = points[0].1;
    let mut min = points[0];
    let mut area = 0.0;
    for w in points.windows(2) {
        if w[1].1 < min.1 {
            min = w[1];
        }
        let deficit = |value: f64| (baseline - value).max(0.0);
        area += f64::from(w[1].0 - w[0].0) * 0.5 * (deficit(w[0].1) + deficit(w[1].1));
    }
    Response {
        minimum_atp: min.1,
        first_minimum_s: min.0,
        first_return_to_95_percent_after_minimum_s: points
            .iter()
            .find(|(t, a)| *t > min.0 && *a >= 0.95 * baseline)
            .map(|(t, _)| *t),
        integrated_atp_deficit_umol_s_g: area,
    }
}

fn residuals(obs: &[Observation], prediction: impl Fn(u32) -> Sample) -> Vec<Residual> {
    obs.iter()
        .map(|o| {
            let p = prediction(o.seconds);
            Residual {
                seconds: o.seconds,
                atp: p.atp - o.atp,
                adp: p.adp - o.adp,
                amp: p.amp - o.amp,
                adenylates: p.adenylates - o.adenylates,
                energy_charge: p.energy_charge - o.energy_charge,
                versus_archived_sum: o.archived_sum.map(|s| p.adenylates - s),
                versus_archived_charge: o.archived_charge.map(|s| p.energy_charge - s),
            }
        })
        .collect()
}

fn errors(residuals: &[Residual]) -> BTreeMap<&'static str, f64> {
    let mut totals = BTreeMap::new();
    for r in residuals.iter().filter(|r| r.seconds > 0) {
        for (field, value) in [
            ("atp", Some(r.atp)),
            ("adp", Some(r.adp)),
            ("amp", Some(r.amp)),
            ("adenylates", Some(r.adenylates)),
            ("energy_charge", Some(r.energy_charge)),
            ("versus_archived_sum", r.versus_archived_sum),
            ("versus_archived_charge", r.versus_archived_charge),
        ] {
            if let Some(v) = value {
                let pair = totals.entry(field).or_insert((0.0, 0.0));
                pair.0 += v.abs();
                pair.1 += 1.0;
            }
        }
    }
    totals
        .into_iter()
        .map(|(name, (total, count))| (name, total / count))
        .collect()
}

fn endpoint(t: &Trajectory) -> Endpoint {
    let ledger = &t.ledger;
    let gas = |id: &str| {
        ledger
            .net_extents_umol_g
            .get(id)
            .copied()
            .unwrap_or_default()
            * 3.6
            / f64::from(END)
    };
    let change = |id: &str| Some(ledger.amounts_umol_g.get(id)? - ledger.initial_umol_g.get(id)?);
    Endpoint {
        final_sample: t.samples[END as usize],
        max_row_residual_umol_g: ledger.max_balance_error_umol_g,
        energy_residual_mj_g: ledger.energy_residual_mj_g,
        oxygen_uptake_mmol_g_h: gas("E01"),
        co2_release_mmol_g_h: gas("E04"),
        measured_purine_pool_change_umol_g: change("IMP.c")
            .and_then(|i| Some(i + change("Ino.c")? + change("Hx.c")?)),
        asuc_change_umol_g: change("ASuc.c"),
    }
}

pub(crate) fn opposite_atp(observations: &[Observation], forced: &Trajectory) -> Vec<u32> {
    observations
        .iter()
        .filter(|o| o.seconds > 0 && o.seconds < crate::RESTART)
        .filter(|o| {
            (o.atp - observations[0].atp)
                * (forced.samples[o.seconds as usize].atp - forced.samples[0].atp)
                < 0.
        })
        .map(|o| o.seconds)
        .collect()
}

pub(crate) fn score(
    obs: &[Observation],
    c: &Trajectory,
    p: &Trajectory,
    allocation: Allocation,
) -> Score {
    let at = |t: u32| p.samples[t as usize];
    let residuals = residuals(obs, at);
    let sampled = obs
        .iter()
        .map(|o| (o.seconds, at(o.seconds).atp))
        .collect::<Vec<_>>();
    Score {
        stage: p.stage,
        allocation_factor: allocation.factor(),
        mean_absolute_errors: errors(&residuals),
        max_control_atp_drift: c
            .samples
            .iter()
            .map(|s| (s.atp - c.samples[0].atp).abs())
            .fold(0.0, f64::max),
        sampled_response: response(&sampled),
        residuals,
        control: endpoint(c),
        interruption: endpoint(p),
    }
}

impl Study {
    /// Compute a ratio in each complete extract before averaging cultures.
    pub fn observations(&self) -> Vec<Observation> {
        let mut groups = BTreeMap::new();
        for a in self.0.assays() {
            if let (Some(atp), Some(adp), Some(amp)) = (a.atp(), a.adp(), a.amp()) {
                groups
                    .entry(a.seconds())
                    .or_insert_with(Vec::new)
                    .push((a, atp, adp, amp));
            }
        }
        groups
            .into_iter()
            .map(|(seconds, rows)| {
                let mut o = Observation {
                    seconds,
                    replicates: Vec::new(),
                    atp: 0.0,
                    adp: 0.0,
                    amp: 0.0,
                    adenylates: 0.0,
                    energy_charge: 0.0,
                    archived_sum: Some(0.0),
                    archived_charge: Some(0.0),
                };
                let n = rows.iter().fold(0.0, |count, _| count + 1.0);
                for (a, atp, adp, amp) in rows {
                    let sum = atp + adp + amp;
                    o.replicates.push(a.replicate().to_owned());
                    o.atp += atp / n;
                    o.adp += adp / n;
                    o.amp += amp / n;
                    o.adenylates += sum / n;
                    o.energy_charge += (atp + 0.5 * adp) / sum / n;
                    o.archived_sum = o.archived_sum.zip(a.archived_sum()).map(|(v, u)| v + u / n);
                    o.archived_charge = o
                        .archived_charge
                        .zip(a.archived_charge())
                        .map(|(v, u)| v + u / n);
                }
                o
            })
            .collect()
    }

    pub fn compare(&self) -> Result<Comparison, Error> {
        let observed = self.observations();
        let purines = |t| {
            self.0
                .assays()
                .iter()
                .find(|a| a.seconds() == t && a.replicate() == "C")
                .and_then(|a| Some(a.imp()? + a.inosine()? + a.hx()?))
                .ok_or(Error::Protocol {
                    reason: "missing matched purine endpoint for C",
                })
        };
        let baseline = self.start(Stage::M3, Scenario::Control)?.sample()?;
        let mut comparisons = Vec::new();
        let mut m3_sensitivity = Vec::new();
        let mut m3_additional_assays = Vec::new();
        let mut targets = targets(self);
        let mut refinement = BTreeMap::<_, f64>::new();
        for stage in [Stage::M1, Stage::M2, Stage::M3] {
            let control = self.start(stage, Scenario::Control)?.finish()?;
            let forced = self.start(stage, Scenario::Interruption)?.record(|run| {
                if stage == Stage::M3
                    && let Some(group) = targets.remove(&run.seconds)
                {
                    m3_additional_assays.extend(
                        group
                            .into_iter()
                            .map(|(analyte, values)| analyte.compare(run, values)),
                    );
                }
                Ok(())
            })?;
            comparisons.push(score(&observed, &control, &forced, Allocation::Reference));
            if stage == Stage::M3 {
                let finer = self
                    .prepare(
                        stage,
                        Scenario::Interruption,
                        Resolution::Refined,
                        Allocation::Reference,
                    )?
                    .finish()?;
                for (a, b) in forced.samples.iter().zip(finer.samples) {
                    for (field, delta) in [
                        ("atp", a.atp - b.atp),
                        ("adp", a.adp - b.adp),
                        ("amp", a.amp - b.amp),
                        ("adenylates", a.adenylates - b.adenylates),
                        ("energy_charge", a.energy_charge - b.energy_charge),
                        ("oxygen_used", a.oxygen_used - b.oxygen_used),
                    ] {
                        let max = refinement.entry(field).or_default();
                        *max = max.max(delta.abs());
                    }
                }
            }
        }
        if !targets.is_empty() {
            return Err(Error::Protocol {
                reason: "assay outside sampled interval",
            });
        }
        for allocation in [Allocation::Low, Allocation::High] {
            let run = |scenario| {
                self.prepare(Stage::M3, scenario, Resolution::Reference, allocation)?
                    .finish()
            };
            m3_sensitivity.push(score(
                &observed,
                &run(Scenario::Control)?,
                &run(Scenario::Interruption)?,
                allocation,
            ));
        }
        let co2_error = comparisons[2].control.co2_release_mmol_g_h - 2.71;
        let points = observed
            .iter()
            .map(|o| (o.seconds, o.atp))
            .collect::<Vec<_>>();
        Ok(Comparison {
            hypothesis: HYPOTHESIS,
            revision: self.revision().to_owned(),
            evidence: EVIDENCE,
            decision: if co2_error.abs() > 0.02 {
                "M3 misses the reported control CO2 range. Reject this closure for quantitative R1 prediction."
            } else {
                "Unresolved. Agreement on a single exchange cannot qualify the model."
            },
            unresolved: &[
                "Compartment allocations, formation energies and capacities are assumptions",
                "Dry mass, acid and water reservoirs replace growth and ionic homeostasis",
                "No gas transfer, measurement delay or biomass density for converting Figure 3c",
                "AMP normalization, sample recovery and missingness remain unresolved",
            ],
            scoring: "Prediction minus matched mean. MAE excludes baseline. Charges and sums are separate diagnostics. Deficit uses trapezoids on sampled positive shortfalls.",
            units: "seconds, µmol/gDMB and dimensionless charge unless otherwise named",
            control_reference_oxygen_mmol_g_h: 2.52,
            control_reference_co2_mmol_g_h: 2.71,
            control_co2_error_mmol_g_h: co2_error,
            m3_sensitivity,
            m3_additional_assays,
            restart_glucose_umol_l: 1000.0 * self.0.glucose_at(120.0)?,
            constant_baseline_mae: errors(&residuals(&observed, |_| baseline)),
            observed_response: response(&points),
            observed_purine_change_replicate_c_umol_g: purines(END)? - purines(0)?,
            observed,
            comparisons,
            refinement_max_abs_change: refinement,
        })
    }
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize)]
enum Analyte {
    G6p,
    Fbp,
    Dhap,
    Pg2And3,
    Pep,
    Pyr,
    Trehalose,
    Nad,
    Nadh,
    Imp,
    Inosine,
    Hx,
}

#[derive(Debug, Serialize)]
struct AnalyteComparison {
    seconds: u32,
    analyte: Analyte,
    observations_umol_g: BTreeMap<String, f64>,
    prediction_umol_g: f64,
    prediction_minus_mean_umol_g: f64,
}

type Targets = BTreeMap<u32, BTreeMap<Analyte, BTreeMap<String, f64>>>;

fn targets(study: &Study) -> Targets {
    use Analyte::*;
    let mut groups = Targets::new();
    for a in study.0.metabolites() {
        let channel = match a.observable() {
            "glucose-6-phosphate (G6P)" => G6p,
            "fructose 1,6-bisphosphate (FBP)" => Fbp,
            "dihydroxyacetone phosphate (DHAP)" => Dhap,
            "2/3-phosphoglyceric acid (2/3PG)" => Pg2And3,
            "phosphoenolpyruvic acid (PEP)" => Pep,
            "pyruvic acid (PYR)" => Pyr,
            "trehalose" => Trehalose,
            "NAD+" => Nad,
            "NADH" => Nadh,
            _ => continue,
        };
        groups
            .entry(a.seconds())
            .or_default()
            .entry(channel)
            .or_default()
            .insert(a.replicate().to_owned(), a.umol_g());
    }
    for a in study.0.assays() {
        for (channel, value) in [(Imp, a.imp()), (Inosine, a.inosine()), (Hx, a.hx())] {
            if let Some(value) = value {
                groups
                    .entry(a.seconds())
                    .or_default()
                    .entry(channel)
                    .or_default()
                    .insert(a.replicate().to_owned(), value);
            }
        }
    }
    groups
}

impl Analyte {
    fn project(self, run: &Run) -> f64 {
        let get = |p: Pool| run.solver.state()[p as usize];
        match self {
            Self::G6p => get(Pool::G6p),
            Self::Fbp => get(Pool::Fbp),
            Self::Dhap => get(Pool::Dhap),
            Self::Pg2And3 => get(Pool::Pg2) + get(Pool::Pg3),
            Self::Pep => get(Pool::Pep),
            Self::Pyr => get(Pool::Pyruvate) + get(Pool::PyruvateM),
            Self::Trehalose => get(Pool::Trehalose),
            Self::Nad => get(Pool::Nad) + get(Pool::NadM),
            Self::Nadh => get(Pool::Nadh) + get(Pool::NadhM),
            Self::Imp => get(Pool::Imp),
            Self::Inosine => get(Pool::Inosine),
            Self::Hx => get(Pool::Hx),
        }
    }
    fn compare(self, run: &Run, observations_umol_g: BTreeMap<String, f64>) -> AnalyteComparison {
        let prediction_umol_g = self.project(run);
        let (sum, n) = observations_umol_g
            .values()
            .fold((0.0, 0.0), |(total, n), value| (total + value, n + 1.0));
        AnalyteComparison {
            seconds: run.seconds,
            analyte: self,
            observations_umol_g,
            prediction_umol_g,
            prediction_minus_mean_umol_g: prediction_umol_g - sum / n,
        }
    }
}

fn refinement(
    stage: Stage,
    reference: &[Sample],
    refined: &[Sample],
) -> Result<BTreeMap<&'static str, f64>, Error> {
    let mut diff = BTreeMap::<_, f64>::new();
    if reference.len() != refined.len() {
        return Err(Error::Protocol {
            reason: "different refinement horizons",
        });
    }
    for (a, b) in reference.iter().zip(refined) {
        let common = [
            ("atp_umol_g", Some(a.atp), Some(b.atp)),
            (
                "net_atp_supply_umol_g_s",
                a.net_atp_supply_umol_g_s,
                b.net_atp_supply_umol_g_s,
            ),
            (
                "glucose_uptake_umol_g_s",
                a.glucose_uptake_umol_g_s,
                b.glucose_uptake_umol_g_s,
            ),
            ("g6p_umol_g", a.g6p_umol_g, b.g6p_umol_g),
            ("fbp_umol_g", a.fbp_umol_g, b.fbp_umol_g),
            ("pyruvate_umol_g", a.pyruvate_umol_g, b.pyruvate_umol_g),
            ("nadh_umol_g", a.nadh_umol_g, b.nadh_umol_g),
        ];
        let lower = [
            ("pg_umol_g", a.pg_umol_g, b.pg_umol_g),
            ("pep_umol_g", a.pep_umol_g, b.pep_umol_g),
            ("pgk_umol_g_s", a.pgk_umol_g_s, b.pgk_umol_g_s),
            ("pyk_umol_g_s", a.pyk_umol_g_s, b.pyk_umol_g_s),
            (
                "pyruvate_consumption_umol_g_s",
                a.pyruvate_consumption_umol_g_s,
                b.pyruvate_consumption_umol_g_s,
            ),
            (
                "nadh_production_umol_g_s",
                a.nadh_production_umol_g_s,
                b.nadh_production_umol_g_s,
            ),
            (
                "nadh_oxidation_umol_g_s",
                a.nadh_oxidation_umol_g_s,
                b.nadh_oxidation_umol_g_s,
            ),
        ];
        for (name, x, y) in common
            .into_iter()
            .chain(lower.into_iter().filter(|_| stage == Stage::M9))
        {
            let (x, y) = x.zip(y).ok_or(Error::Protocol {
                reason: "missing refinement field",
            })?;
            let max = diff.entry(name).or_default();
            *max = max.max((x - y).abs());
        }
    }
    Ok(diff)
}
