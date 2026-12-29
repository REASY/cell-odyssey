//! M6. No kinetic parameter is fitted to the post-baseline measurements.
mod assay;
pub(crate) mod turnover;
pub(crate) const HYPOTHESIS: &str = "r1-f1-turnover-v1";
pub(crate) const EVIDENCE: &str =
    "Hypothetical RNA turnover and ATP demand. No ATP fit. Retrospective only.";

use crate::{
    Allocation, Error, Ledger, Network, Observation, Pool, Resolution, Run, Sample, Scenario,
    Stage, Study,
    purine::Limits,
    validation::{self, Score},
};
use serde::Serialize;
use turnover::{ASP_EXTRACT, ATP_PER_BIOMASS, DILUTION_H, Experiment, GROWTH_COST, RNA_INITIAL};

/// Paired, retrospective assessment. All variants share the frozen M5
/// forcing and reference budgets. None is selected by an outcome score.
#[derive(Serialize)]
pub struct Homeostasis {
    schema: &'static str,
    hypothesis: &'static str,
    revision: String,
    evidence: &'static str,
    assumptions: &'static [&'static str],
    assay: assay::AssayAudit,
    constraints: Constraints,
    observation_means: Vec<Observation>,
    observed_response: validation::Response,
    m5: Paired,
    replay: Paired,
    alternatives: Vec<Paired>,
    refinement_max_atp_umol_g: f64,
    refinement_max_rna_umol_g: f64,
    decision: &'static str,
}

#[derive(Serialize)]
struct Constraints {
    culture: &'static str,
    seconds: u32,
    six_component_loss_umol_g: f64,
    archived_basis_loss_umol_g: f64,
    nicotinamide_gain_umol_g: f64,
    loss_including_nicotinamides_umol_g: f64,
    reference_asuc_precursor_limit_umol_g: f64,
    reference_asuc_rate_limit_umol_g_s: f64,
    whole_extract_asp_umol_g: f64,
    whole_extract_asp_sd_umol_g: f64,
    whole_extract_asuc_precursor_limit_umol_g: f64,
    minimum_asp_fraction_for_inventory_alone: f64,
    rna_initial_umol_g: f64,
    biomass_atp_mmol_g: f64,
    reference_dilution_h_inverse: f64,
    growth_equivalent_atp_umol_g_s: f64,
    growth_equivalent_rna_umol_g_s: f64,
    rna_net_accumulation_upper_umol_g: f64,
    unexplained_after_asuc_and_rna_umol_g: f64,
}

impl Constraints {
    fn diagnose(study: &Study, replay: &Paired) -> Result<Self, Error> {
        // Culture C has the six components at both endpoints. Figure 5
        // contributes four distinct adenine-bearing cofactors, each once.
        let extract = |seconds| -> Option<(f64, f64, f64)> {
            let row = study
                .0
                .assays()
                .iter()
                .find(|a| a.replicate() == "C" && a.seconds() == seconds)?;
            let purines = row.imp()? + row.inosine()? + row.hx()?;
            let mut nicotinamides = 0.;
            for label in ["NAD+", "NADH", "NADP+", "NADPH"] {
                let a = study.0.metabolites().iter().find(|a| {
                    a.figure() == "5"
                        && a.replicate() == "C"
                        && a.seconds() == seconds
                        && a.observable() == label
                })?;
                nicotinamides += a.umol_g();
            }
            Some((
                row.atp()? + row.adp()? + row.amp()? + purines,
                row.archived_sum()? + purines,
                nicotinamides,
            ))
        };
        let seconds = 80;
        let Some((before, after)) = extract(0).zip(extract(seconds)) else {
            return Err(Error::Protocol {
                reason: "missing matched 0 and 80 s Figure 5 or 6a components for C",
            });
        };
        let loss = before.0 - after.0;
        let cofactors = after.2 - before.2;
        let limits = Limits::reference(study, Stage::M5)?;
        let other = limits.maximum_inventory_gain_umol_g - Pool::Asp.initial(Stage::M5);
        let allowance = limits.maximum_absolute_rate_umol_g_s * f64::from(seconds);
        // U01 forward and U02 reverse both add RNA. For C/(1+X+Y)
        // each direction is bounded by its own prefactor, independent of pools.
        let caps = &replay.control_ledger.capacity_umol_g_s;
        let reverse_cost = Pool::Amp.potential(Stage::M6) + Pool::Proton.potential(Stage::M6)
            - Pool::Water.potential(Stage::M6)
            - turnover::RNA_POTENTIAL_RT;
        let rna_cap = f64::from(seconds) * (caps["U01"] + caps["U02"] * reverse_cost.min(0.).exp());
        Ok(Self {
            culture: "C",
            seconds,
            six_component_loss_umol_g: loss,
            archived_basis_loss_umol_g: before.1 - after.1,
            nicotinamide_gain_umol_g: cofactors,
            loss_including_nicotinamides_umol_g: loss - cofactors,
            reference_asuc_precursor_limit_umol_g: limits.maximum_inventory_gain_umol_g,
            reference_asuc_rate_limit_umol_g_s: limits.maximum_absolute_rate_umol_g_s,
            whole_extract_asp_umol_g: ASP_EXTRACT,
            whole_extract_asp_sd_umol_g: 5.7,
            whole_extract_asuc_precursor_limit_umol_g: other + ASP_EXTRACT,
            minimum_asp_fraction_for_inventory_alone: (loss - other).max(0.) / ASP_EXTRACT,
            rna_initial_umol_g: RNA_INITIAL,
            biomass_atp_mmol_g: ATP_PER_BIOMASS,
            reference_dilution_h_inverse: DILUTION_H,
            growth_equivalent_atp_umol_g_s: GROWTH_COST,
            growth_equivalent_rna_umol_g_s: Experiment::REPLAY.turnover(),
            rna_net_accumulation_upper_umol_g: rna_cap,
            unexplained_after_asuc_and_rna_umol_g: (loss
                - allowance.min(limits.maximum_inventory_gain_umol_g)
                - rna_cap)
                .max(0.),
        })
    }
}

#[derive(Serialize)]
struct Paired {
    experiment: Option<Experiment>,
    turnover_umol_g_s: f64,
    assessment: Score,
    opposite_direction_seconds: Vec<u32>,
    maximum_purine_error_umol_g: Option<f64>,
    control_maximum_pool_drift_umol_g: f64,
    control_budget: Vec<Budget>,
    interruption_budget: Vec<Budget>,
    control_ledger: Ledger,
    interruption_ledger: Ledger,
}

#[derive(Serialize, Clone)]
pub(crate) struct Budget {
    pub(crate) seconds: u32,
    pub(crate) atp_umol_g: f64,
    adenylates_umol_g: f64,
    pub(crate) glycolytic_investment: f64,
    pub(crate) glycolytic_payoff: f64,
    pub(crate) respiration_and_tca: f64,
    adenylate_kinase: f64,
    other_nucleotide_cost: f64,
    residual_atp_hydrolysis: f64,
    rna_incorporation: f64,
    rna_hydrolysis: f64,
    rna_change: f64,
    asuc_change: f64,
    imp_inosine_hx_change: f64,
    atp_residual: f64,
    adenylate_residual: f64,
}
impl Budget {
    fn sample(run: &Run) -> Result<Self, Error> {
        Self::from_ledger(run, &run.network.ledger(run.solver.state())?)
    }

    pub(crate) fn from_ledger(run: &Run, ledger: &Ledger) -> Result<Self, Error> {
        let measured = run.sample()?;
        let seconds = run.seconds;
        let v = &ledger.net_extents_umol_g;
        let delta = |name: &str| ledger.amounts_umol_g[name] - ledger.initial_umol_g[name];
        let (rna_incorporation, rna_hydrolysis, rna_change) =
            if measured.rna_adenylate_umol_g.is_some() {
                (v["U01"], v["U02"], delta("RNA_A.c"))
            } else {
                (0., 0., 0.)
            };
        let glycolytic_investment = v["G01"] + v["G03"];
        let glycolytic_payoff = v["G07"] + v["G10"];
        let respiration_and_tca = 3. * v["W05"] + v["T07"];
        let adenylate_kinase = v["R01"];
        let other_nucleotide_cost = v["R06"] + v["R09"] + v["S08"];
        let residual_atp_hydrolysis = v["D03"];
        let atp_change = delta("ATP.c") + delta("ATP.m");
        let atp_residual = atp_change
            - (glycolytic_payoff + respiration_and_tca + adenylate_kinase
                - glycolytic_investment
                - other_nucleotide_cost
                - residual_atp_hydrolysis
                - rna_incorporation);
        let adenylate_residual = atp_change + delta("ADP.c") + delta("ADP.m") + delta("AMP.c")
            - (v["R10"] - v["R02"] + rna_hydrolysis - rna_incorporation);
        if !atp_residual.is_finite()
            || !adenylate_residual.is_finite()
            || atp_residual.abs() > 1e-8
            || adenylate_residual.abs() > 1e-8
        {
            return Err(Error::NucleotideBalance {
                seconds,
                atp_umol_g: atp_residual,
                adenylates_umol_g: adenylate_residual,
            });
        }
        Ok(Self {
            seconds,
            atp_umol_g: measured.atp,
            adenylates_umol_g: measured.adenylates,
            glycolytic_investment,
            glycolytic_payoff,
            respiration_and_tca,
            adenylate_kinase,
            other_nucleotide_cost,
            residual_atp_hydrolysis,
            rna_incorporation,
            rna_hydrolysis,
            rna_change,
            asuc_change: delta("ASuc.c"),
            imp_inosine_hx_change: delta("IMP.c") + delta("Ino.c") + delta("Hx.c"),
            atp_residual,
            adenylate_residual,
        })
    }
}

impl Study {
    fn turnover_pair(
        &self,
        plan: Option<Experiment>,
        observations: &[Observation],
    ) -> Result<(Paired, Vec<Sample>), Error> {
        let arm = |scenario| -> Result<(crate::Trajectory, Vec<Budget>), Error> {
            let run = if let Some(p) = plan {
                self.begin(
                    Stage::M6,
                    scenario,
                    Resolution::Reference,
                    Allocation::Reference,
                    Network::homeostasis(&self.0, p)?,
                )?
            } else {
                self.start(Stage::M5, scenario)?
            };
            let mut records = Vec::new();
            let trajectory = run.record(|s| {
                if observations.iter().any(|o| o.seconds == s.seconds) {
                    records.push(Budget::sample(s)?);
                }
                Ok(())
            })?;
            Ok((trajectory, records))
        };
        let (control, control_budget) = arm(Scenario::Control)?;
        let (forced, interruption_budget) = arm(Scenario::Interruption)?;
        let assessment = validation::score(observations, &control, &forced, Allocation::Reference);
        let drift = control
            .ledger
            .amounts_umol_g
            .iter()
            .map(|(id, n)| (n - control.ledger.initial_umol_g[id]).abs())
            .fold(0_f64, f64::max);
        if drift > 1e-7 {
            return Err(Error::Protocol {
                reason: "ATP turnover study exceeded the 1e-7 µmol/g control drift limit",
            });
        }
        let opposite_direction_seconds = validation::opposite_atp(observations, &forced);
        let maximum_purine_error_umol_g = control
            .samples
            .iter()
            .chain(&forced.samples)
            .filter_map(|s| s.purine_balance_error_umol_g)
            .map(f64::abs)
            .reduce(f64::max);
        Ok((
            Paired {
                experiment: plan,
                turnover_umol_g_s: plan.map_or(0., Experiment::turnover),
                assessment,
                opposite_direction_seconds,
                maximum_purine_error_umol_g,
                control_maximum_pool_drift_umol_g: drift,
                control_budget,
                interruption_budget,
                control_ledger: control.ledger,
                interruption_ledger: forced.ledger,
            },
            forced.samples,
        ))
    }

    /// Reproduce the M5–M6 assay, inventory, throughput and demand tests.
    pub fn homeostasis(&self) -> Result<Homeostasis, Error> {
        let assay = assay::assess(self)?;
        let observations = self.observations();
        let observed_response = validation::response(
            &observations
                .iter()
                .map(|o| (o.seconds, o.atp))
                .collect::<Vec<_>>(),
        );
        let (m5, _) = self.turnover_pair(None, &observations)?;
        let (replay, samples) = self.turnover_pair(Some(Experiment::REPLAY), &observations)?;
        let constraints = Constraints::diagnose(self, &replay)?;
        let mut alternatives = Vec::new();
        for alternative in [
            Experiment::TurnoverOnly,
            Experiment::ReducedSynthesis,
            Experiment::ImpairedRecycling,
            Experiment::FastTurnoverImpairedRecycling,
            Experiment::WholeExtractAsp,
        ] {
            alternatives.push(self.turnover_pair(Some(alternative), &observations)?.0);
        }
        let refined = self
            .prepare(
                Stage::M6,
                Scenario::Interruption,
                Resolution::Refined,
                Allocation::Reference,
            )?
            .finish()?;
        let mut max_atp = 0.0_f64;
        let mut max_rna = 0.0_f64;
        for (a, b) in samples.iter().zip(refined.samples) {
            max_atp = max_atp.max((a.atp - b.atp).abs());
            let (x, y) =
                a.rna_adenylate_umol_g
                    .zip(b.rna_adenylate_umol_g)
                    .ok_or(Error::Protocol {
                        reason: "missing RNA refinement sample",
                    })?;
            max_rna = max_rna.max((x - y).abs());
        }
        let decision = if !replay.opposite_direction_seconds.is_empty()
            || constraints.unexplained_after_asuc_and_rna_umol_g > 0.
        {
            "Withhold quantitative use. The reference fails the ATP direction or joint inventory and throughput checks."
        } else {
            "Necessary checks passed. The destination and demand law still require independent evidence."
        };
        Ok(Homeostasis {
            schema: "vita.homeostasis.v1",
            hypothesis: HYPOTHESIS,
            revision: self.revision().to_owned(),
            evidence: EVIDENCE,
            assumptions: &[
                "Budgets in µmol/g dry mass, time in seconds. Event totals are cumulative since baseline. Purines exclude unrelated guanine and cofactor pools.",
                "Fixed dry mass, ideal effective RNA activity, constant chain ends and no net de novo purines. Yeast9 sets pool and burden scales only.",
                "Extra aspartate tests access up to the entire reported whole-extract mean. This is a sensitivity limit, not a measurement of cytosolic Asp.",
                "ASuc plus RNA bounds assume exact matched extracts, common recovery and the reference kinetic ceilings. Joint nicotinamide changes are a separate diagnostic.",
                "No use of archived sums or post-interruption outcomes as model inputs. Comparisons are retrospective.",
            ],
            assay,
            constraints,
            observation_means: observations,
            observed_response,
            m5,
            replay,
            alternatives,
            refinement_max_atp_umol_g: max_atp,
            refinement_max_rna_umol_g: max_rna,
            decision,
        })
    }
}
