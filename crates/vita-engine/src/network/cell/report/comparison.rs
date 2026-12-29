//! Whole-trajectory perturbations. Measurements are read only after integration.
use super::{
    CellExperiment, CellReport, Error, Frame, INITIAL_MASS, Plan, Resolution, Serialize, Study,
};
use vita_model::Assay;

#[derive(Serialize)]
pub struct RegulationReport {
    schema: &'static str,
    revision: String,
    evidence: &'static str,
    demand: Vec<Pair>,
    mean_effects: Vec<Effect>,
    independent_withdrawal: Vec<Withdrawal>,
    sensitivity: Vec<Endpoint>,
    atp_80_s_envelope_umol_g: [f64; 2],
    external_exchange: Vec<Exchange>,
    purine_accounting: Vec<Balance>,
}
#[derive(Serialize)]
struct Pair {
    control: Endpoint,
    interruption: Endpoint,
}
#[derive(Serialize)]
struct Endpoint {
    plan: Plan,
    atp_at_80_umol_g: f64,
    adenylates_at_80_umol_g: f64,
    pump_atp_to_80_umol_g0: f64,
    translation_atp_to_80_umol_g0: f64,
    secretion_atp_to_80_umol_g0: f64,
    d03_to_80_umol_g0: f64,
    supply_to_80_umol_g0: f64,
    oxygen_to_80_umol_g0: f64,
    mean_absolute_atp_error_to_250_umol_g: Option<f64>,
    end_s: u32,
    separated: bool,
}

pub(super) fn at(report: &CellReport, t: u32) -> Result<&Frame, Error> {
    report
        .samples
        .iter()
        .find(|s| s.chemistry_per_initial_g.seconds == t)
        .ok_or(Error::CalibrationSample {
            analyte: "regulated ATP",
            seconds: t,
            reason: "missing accepted comparison boundary",
        })
}

impl Endpoint {
    fn read(r: &CellReport) -> Result<Self, Error> {
        let s = at(r, 80)?;
        let w = &s.work_atp_umol_g0;
        let b = &s.atp_balance_umol_g0;
        let mut error = 0.;
        let mut n = 0_u32;
        at(r, 250)?;
        for sample in &r.samples {
            if (1..=250).contains(&sample.chemistry_per_initial_g.seconds)
                && let Some(measured) = sample.observed_atp_umol_g
            {
                error += (sample.atp_umol_per_current_g - measured).abs();
                n += 1;
            }
        }
        Ok(Self {
            plan: r.regulation.ok_or(Error::Protocol {
                reason: "missing regulated plan",
            })?,
            atp_at_80_umol_g: s.atp_umol_per_current_g,
            adenylates_at_80_umol_g: s.chemistry_per_initial_g.adenylates * INITIAL_MASS.0
                / s.dry_mass_pg.0,
            pump_atp_to_80_umol_g0: w.pma1 + w.v_atpase,
            translation_atp_to_80_umol_g0: w.translation,
            secretion_atp_to_80_umol_g0: w.secretion,
            d03_to_80_umol_g0: w.total_d03,
            supply_to_80_umol_g0: b.glycolytic_payoff - b.glycolytic_investment
                + b.respiration_and_tca,
            oxygen_to_80_umol_g0: s.chemistry_per_initial_g.oxygen_used,
            mean_absolute_atp_error_to_250_umol_g: (n > 0).then(|| error / f64::from(n)),
            end_s: r
                .samples
                .last()
                .ok_or(Error::Protocol {
                    reason: "missing terminal frame",
                })?
                .chemistry_per_initial_g
                .seconds,
            separated: r.division.is_some(),
        })
    }
}

// Main effects are high minus low, averaging over all combinations
// of the other factors. A change in expenditure also changes production.
#[derive(Serialize)]
struct Effect {
    factor: &'static str,
    high_minus_low_atp_umol_g: f64,
    high_minus_low_d03_umol_g0: f64,
    high_minus_low_supply_umol_g0: f64,
}
fn effect<'a>(
    factor: &'static str,
    rows: impl ExactSizeIterator<Item = &'a Endpoint>,
    high: impl Fn(Plan) -> bool,
) -> Effect {
    let mut change = Effect {
        factor,
        high_minus_low_atp_umol_g: 0.,
        high_minus_low_d03_umol_g0: 0.,
        high_minus_low_supply_umol_g0: 0.,
    };
    let scale = 2. / rows.len() as f64;
    for row in rows {
        let weight = if high(row.plan) { scale } else { -scale };
        change.high_minus_low_atp_umol_g += weight * row.atp_at_80_umol_g;
        change.high_minus_low_d03_umol_g0 += weight * row.d03_to_80_umol_g0;
        change.high_minus_low_supply_umol_g0 += weight * row.supply_to_80_umol_g0;
    }
    change
}

#[derive(Serialize)]
struct Withdrawal {
    source: &'static str,
    seconds: u32,
    fed_reference_s: u32,
    observed_nmol_mg_protein: f64,
    observed_sem_nmol_mg_protein: f64,
    fed_nmol_mg_protein: f64,
    fed_sem_nmol_mg_protein: f64,
    observed_fraction: f64,
    simulated_fraction: f64,
    residual_fraction: f64,
}
fn withdrawal(control: &CellReport, scarcity: &CellReport) -> Result<Vec<Withdrawal>, Error> {
    // Table 3 lacks a 5-minute rich-medium arm. Both ratios use the
    // one-minute fed reference. The unknown protein/C conversion cancels.
    let atp_per_protein = |r: &CellReport, t| -> Result<f64, Error> {
        let f = at(r, t)?;
        let m = &f.receiver_umol_c_g0;
        let ratio = f.chemistry_per_initial_g.atp / (m.active_protein + m.damaged_protein);
        if !ratio.is_finite() || ratio <= 0. {
            return Err(Error::Protocol {
                reason: "invalid ATP to protein comparison",
            });
        }
        Ok(ratio)
    };
    let fed = atp_per_protein(control, 60)?;
    [(60, 3.6, 0.6), (300, 4.6, 0.5)]
        .into_iter()
        .map(|(seconds, mean, sem)| {
            let simulated_fraction = atp_per_protein(scarcity, seconds)? / fed;
            let observed_fraction = mean / 7.3;
            Ok(Withdrawal {
                source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC109288/ (Table 3)",
                seconds,
                fed_reference_s: 60,
                observed_nmol_mg_protein: mean,
                observed_sem_nmol_mg_protein: sem,
                fed_nmol_mg_protein: 7.3,
                fed_sem_nmol_mg_protein: 0.8,
                observed_fraction,
                simulated_fraction,
                residual_fraction: simulated_fraction - observed_fraction,
            })
        })
        .collect()
}

#[derive(Serialize)]
struct Exchange {
    source: &'static str,
    quantity: &'static str,
    observed_mmol_g_h: f64,
    sd_mmol_g_h: f64,
    simulated_mmol_g_h: f64,
    residual_in_reported_sd: f64,
}
fn exchange(r: &CellReport) -> Result<Vec<Exchange>, Error> {
    let s = at(r, 80)?.regulation.as_ref().ok_or(Error::Protocol {
        reason: "missing gas counters",
    })?;
    // Specific rate = extent / integral of relative biomass over time.
    let exposure = r
        .samples
        .windows(2)
        .take_while(|p| p[1].chemistry_per_initial_g.seconds <= 80)
        .map(|p| {
            f64::from(p[1].chemistry_per_initial_g.seconds - p[0].chemistry_per_initial_g.seconds)
                * (p[0].dry_mass_pg.0 + p[1].dry_mass_pg.0)
                / (2. * INITIAL_MASS.0)
        })
        .sum::<f64>();
    if !exposure.is_finite() || exposure <= 0. {
        return Err(Error::Protocol {
            reason: "invalid biomass exposure (s)",
        });
    }
    let mut out = Vec::new();
    for (source, values) in [
        (
            "https://bionumbers.hms.harvard.edu/files/Biomass%20yield%2C%20residual%20substrate%20concentration%2C%20and%20protein%20content.pdf#page=1",
            [(1.1, 0.1), (2.6, 0.1), (2.8, 0.04)],
        ),
        (
            "https://research.tudelft.nl/files/113786641/foac007.pdf#page=7",
            [(0.95, 0.05), (2.61, 0.20), (2.82, 0.17)],
        ),
    ] {
        for ((quantity, extent), (mean, sd)) in [
            ("glucose_uptake", s.glucose_uptake_umol_g0),
            ("oxygen_uptake", s.oxygen_uptake_umol_g0),
            ("co2_release", s.carbon_dioxide_umol_g0),
        ]
        .into_iter()
        .zip(values)
        {
            let rate = extent * 3.6 / exposure;
            out.push(Exchange {
                source,
                quantity,
                observed_mmol_g_h: mean,
                sd_mmol_g_h: sd,
                simulated_mmol_g_h: rate,
                residual_in_reported_sd: (rate - mean) / sd,
            });
        }
    }
    Ok(out)
}

#[derive(Serialize)]
struct Balance {
    culture: String,
    seconds: u32,
    baseline_atp_line: Option<u32>,
    atp_line: Option<u32>,
    measured_adenylate_loss_umol_g: f64,
    measured_imp_ino_hx_gain_umol_g: f64,
    unassigned_six_pool_loss_umol_g: f64,
    measured_cofactor_gain_umol_g: Option<f64>,
    assumed_mass_ratio: f64,
    asuc_rna_transfer_ceiling_umol_g0: f64,
    minimum_unresolved_with_cofactors_umol_g0: Option<f64>,
    modeled_adenylate_loss_umol_g0: f64,
    modeled_imp_ino_hx_gain_umol_g0: f64,
    modeled_asuc_gain_umol_g0: f64,
    modeled_rna_gain_umol_g0: f64,
    closure_umol_g0: f64,
}
fn purines(study: &Study, r: &CellReport) -> Result<Vec<Balance>, Error> {
    let mut balances = Vec::new();
    let total = |a: &Assay| {
        Some((
            a.atp()? + a.adp()? + a.amp()?,
            a.imp()? + a.inosine()? + a.hx()?,
        ))
    };
    // Conservative absolute ceilings. No signal in this model can raise
    // these four reversible mobilities above their capacity. Including the
    // full reverse U02 capacity makes this bound deliberately generous.
    let capacities = &r.terminal_chemistry.capacity_umol_g_s;
    let max_rate = ["R08", "R10", "U01", "U02"]
        .iter()
        .map(|id| capacities[id])
        .sum::<f64>();
    let cofactors = |a: &Assay| -> Option<f64> {
        ["NAD+", "NADH", "NADP+", "NADPH"]
            .iter()
            .map(|label| {
                study
                    .0
                    .metabolites()
                    .iter()
                    .find(|m| {
                        m.figure() == "5"
                            && m.replicate() == a.replicate()
                            && m.seconds() == a.seconds()
                            && m.observable() == *label
                    })
                    .map(|m| m.umol_g())
            })
            .sum()
    };
    let p0 = &at(r, 0)?
        .regulation
        .as_ref()
        .ok_or(Error::Protocol {
            reason: "missing baseline purines",
        })?
        .purines_umol_g0;
    for a in study.0.assays().iter().filter(|a| a.seconds() > 0) {
        let Some(base) = study
            .0
            .assays()
            .iter()
            .find(|b| b.replicate() == a.replicate() && b.seconds() == 0)
        else {
            continue;
        };
        let (Some((aden, other)), Some((aden0, other0))) = (total(a), total(base)) else {
            continue;
        };
        let Some(frame) = r
            .samples
            .iter()
            .find(|s| s.chemistry_per_initial_g.seconds == a.seconds())
        else {
            continue;
        };
        let Some(signals) = &frame.regulation else {
            continue;
        };
        let p = &signals.purines_umol_g0;
        let loss = p0.adenylates - p.adenylates;
        let bases = p.imp + p.inosine + p.hypoxanthine - p0.imp - p0.inosine - p0.hypoxanthine;
        let asuc = p.adenylosuccinate - p0.adenylosuccinate;
        let rna = p.rna - p0.rna;
        let closure = loss - bases - asuc - rna;
        if !closure.is_finite() || closure.abs() > 1e-8 {
            return Err(Error::SupplyBalance {
                seconds: a.seconds(),
                quantity: "purine rings",
                change_umol_g: loss,
                projected_umol_g: bases + asuc + rna,
            });
        }
        let cofactors = cofactors(base).zip(cofactors(a));
        let assumed_mass_ratio = frame.dry_mass_pg.0 / INITIAL_MASS.0;
        let ceiling = f64::from(a.seconds()) * max_rate;
        balances.push(Balance {
            measured_cofactor_gain_umol_g: cofactors.map(|(before, after)| after - before),
            assumed_mass_ratio,
            asuc_rna_transfer_ceiling_umol_g0: ceiling,
            minimum_unresolved_with_cofactors_umol_g0: cofactors.map(|(before, after)| {
                (aden0 + other0 + before - assumed_mass_ratio * (aden + other + after) - ceiling)
                    .max(0.)
            }),
            culture: a.replicate().to_string(),
            seconds: a.seconds(),
            baseline_atp_line: base.source_line("adenosine triphosphate"),
            atp_line: a.source_line("adenosine triphosphate"),
            measured_adenylate_loss_umol_g: aden0 - aden,
            measured_imp_ino_hx_gain_umol_g: other - other0,
            unassigned_six_pool_loss_umol_g: aden0 - aden - other + other0,
            modeled_adenylate_loss_umol_g0: loss,
            modeled_imp_ino_hx_gain_umol_g0: bases,
            modeled_asuc_gain_umol_g0: asuc,
            modeled_rna_gain_umol_g0: rna,
            closure_umol_g0: closure,
        });
    }
    Ok(balances)
}

impl Study {
    pub fn regulation(&self) -> Result<RegulationReport, Error> {
        let mut demand = Vec::new();
        let mut external_exchange = Vec::new();
        let mut purine_accounting = Vec::new();
        let mut independent_withdrawal = Vec::new();
        let run = |arm, plan| self.experiment(arm, Resolution::Reference, Some(plan));
        for plan in Plan::factors() {
            let c = run(CellExperiment::Control, plan)?;
            let p = run(CellExperiment::Interruption, plan)?;
            if plan.pump_delay && plan.translation_delay && plan.secretion_delay {
                external_exchange = exchange(&c)?;
                independent_withdrawal = withdrawal(&c, &run(CellExperiment::Starvation, plan)?)?;
                purine_accounting = purines(self, &p)?;
            }
            demand.push(Pair {
                control: Endpoint::read(&c)?,
                interruption: Endpoint::read(&p)?,
            });
        }
        let mut sensitivity = Vec::new();
        let mut range = [f64::INFINITY, f64::NEG_INFINITY];
        for plan in Plan::sensitivity() {
            let endpoint = Endpoint::read(&run(CellExperiment::Interruption, plan)?)?;
            range[0] = range[0].min(endpoint.atp_at_80_umol_g);
            range[1] = range[1].max(endpoint.atp_at_80_umol_g);
            sensitivity.push(endpoint);
        }
        let interrupted = || demand.iter().map(|p| &p.interruption);
        let mean_effects = vec![
            effect("pump_delay", interrupted(), |p| p.pump_delay),
            effect("translation_delay", interrupted(), |p| p.translation_delay),
            effect("secretion_delay", interrupted(), |p| p.secretion_delay),
            effect("t6p_ki_mm", sensitivity.iter(), |p| {
                p.t6p_ki_mm > Plan::REFERENCE.t6p_ki_mm
            }),
            effect("lag_scale", sensitivity.iter(), |p| p.lag_scale > 1.),
            effect("oxygen_half_um", sensitivity.iter(), |p| {
                p.oxygen_half_um > 1.
            }),
            effect("deamination_scale", sensitivity.iter(), |p| {
                p.deamination_scale > 1.
            }),
        ];
        Ok(RegulationReport {
            mean_effects,
            independent_withdrawal,
            schema: "vita.regulation.v1",
            revision: self.revision().into(),
            evidence: "Matched R1 replay. External exchange data describe steady cultures. Withdrawal compares intact cells in residual glucose with glucose-deprived spheroplasts. Effects are interrupted-arm high minus low at 80 s. Sixteen sensitivity corners describe a conditional range. No statistical confidence level is assigned. No viability claim.",
            demand,
            sensitivity,
            atp_80_s_envelope_umol_g: range,
            external_exchange,
            purine_accounting,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::super::{MOTORS, PACKETS_PER_C, RIBOSOMES, State};
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn perturbations_cross_every_factor_once() {
        let masks: BTreeSet<_> = Plan::factors()
            .map(|p| (p.pump_delay, p.translation_delay, p.secretion_delay))
            .collect();
        assert_eq!(masks.len(), 8);
        let corners: BTreeSet<_> = Plan::sensitivity()
            .map(|p| {
                (
                    p.t6p_ki_mm > Plan::REFERENCE.t6p_ki_mm,
                    p.lag_scale > 1.,
                    p.oxygen_half_um > 1.,
                    p.deamination_scale > 1.,
                )
            })
            .collect();
        assert_eq!(corners.len(), 16);
    }

    #[test]
    fn occupancy_and_voxel_overdrafts_cannot_be_published() -> Result<(), Error> {
        let study = Study::bundled()?;
        let run = study.live(CellExperiment::Control)?;
        let y = run.run.solver.state();
        let mut s = State::read(y);
        s.loaded = 1.01;
        assert!(s.check_signals().is_err());
        s.loaded = 0.8;
        s.transit = MOTORS / PACKETS_PER_C;
        assert!(s.check_signals().is_err());
        let mut fields = super::super::Fields::read(y);
        fields.oxygen_umol_g0[26] = -1.;
        assert!(fields.check().is_err());
        assert_eq!(run.sample()?.seconds, 0);
        Ok(())
    }

    #[test]
    fn regulated_fields_machinery_and_matched_culture_close()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Study::bundled()?;
        let arm = CellExperiment::Interruption;
        let report = study.regulated_cell(arm)?;
        assert!(report.lineage().is_err());
        let fine = study.experiment(arm, Resolution::Refined, Some(Plan::REFERENCE))?;
        assert_eq!(report.samples.len(), fine.samples.len());
        for (coarse, fine) in report.samples.iter().zip(&fine.samples) {
            assert_eq!(
                coarse.chemistry_per_initial_g.seconds,
                fine.chemistry_per_initial_g.seconds
            );
            assert!((coarse.atp_umol_per_current_g - fine.atp_umol_per_current_g).abs() < 1e-4);
            let signals = coarse
                .regulation
                .as_ref()
                .zip(fine.regulation.as_ref())
                .ok_or("missing refined signals")?;
            let (a, b) = (&signals.0.fields, &signals.1.fields);
            for (x, y) in a
                .glucose_umol_g0
                .iter()
                .chain(&a.oxygen_umol_g0)
                .zip(b.glucose_umol_g0.iter().chain(&b.oxygen_umol_g0))
            {
                assert!((x - y).abs() < 1e-6);
            }
        }
        let mut live = study.live(arm)?;
        for _ in 0..5 {
            live.advance()?;
        }
        let motion = live.sample()?;
        let point = at(&report, 5)?;
        assert_eq!(motion.atp_umol_g, point.atp_umol_per_current_g);
        assert_eq!(motion.translation_atp, point.work_atp_umol_g0.translation);
        assert_eq!(motion.synthase_atp, point.synthase_atp_umol_g0);
        assert_eq!(motion.motor_atp, point.work_atp_umol_g0.motor);
        assert!(matches!(
            at(&report, 541),
            Err(Error::CalibrationSample { seconds: 541, .. })
        ));
        let endpoints = purines(&study, &report)?;
        let paired: Vec<_> = endpoints.iter().filter(|p| p.seconds == 80).collect();
        assert_eq!(paired.len(), 1);
        assert_eq!(paired[0].culture, "C");
        assert!(
            paired[0]
                .measured_cofactor_gain_umol_g
                .is_some_and(|n| (n - 0.043).abs() < 1e-8)
        );
        assert!(
            paired[0]
                .minimum_unresolved_with_cofactors_umol_g0
                .is_some_and(|n| n > 0.9 && n < 1.)
        );
        assert!((paired[0].unassigned_six_pool_loss_umol_g - 3.9885).abs() < 1e-10);
        assert!(endpoints.iter().all(|p| p.closure_umol_g0.abs() < 1e-8));
        let end = report.samples.last().ok_or("missing final sample")?;
        let r = end.regulation.as_ref().ok_or("missing fields")?;
        let ledger = &report.terminal_chemistry;
        assert!(ledger.energy_residual_mj_g.abs() < 1e-6);
        for (id, field) in [
            ("Glc.c", r.fields.glucose_umol_g0),
            ("O2.c", r.fields.oxygen_umol_g0),
        ] {
            assert!((field.iter().sum::<f64>() - ledger.amounts_umol_g[id]).abs() < 1e-12);
            assert!(field.iter().all(|&x| x > 0.));
        }
        let delta = |id: &str| ledger.amounts_umol_g[id] - ledger.initial_umol_g[id];
        assert!(
            (delta("O2.c") + delta("O2.m") - r.oxygen_uptake_umol_g0 + r.oxygen_reduced_umol_g0)
                .abs()
                < 1e-8
        );
        assert!(
            (delta("QH2.i") - ledger.net_extents_umol_g["T08"] - r.nadh_oxidized_umol_g0
                + ledger.net_extents_umol_g["W03"])
                .abs()
                < 1e-8
        );
        assert!((r.ribosomes_occupied + r.ribosomes_free - RIBOSOMES).abs() < 1e-7);
        assert!((r.motors_busy + r.motors_free - MOTORS).abs() < 1e-7);
        let cargo = report.terminal_cargo.as_ref().ok_or("empty inventory")?;
        assert!(cargo.windows(2).all(|w| w[0].id.0 + 1 == w[1].id.0));
        assert!((cargo.iter().map(|p| p.motors_bound).sum::<f64>() - r.motors_busy).abs() < 1e-7);
        let m = &end.receiver_umol_c_g0;
        let atoms = cargo
            .iter()
            .map(|p| p.transit_c_atoms + p.golgi_c_atoms + p.docked_c_atoms)
            .sum::<f64>();
        assert!((atoms - (m.golgi + m.transit + m.docked) * 100_000. * PACKETS_PER_C).abs() < 1e-5);
        Ok(())
    }
}
