//! Accept the first whole-second checkpoint that meets all constraints.
//! Only validated pairs leave this module. No external offsets or timestamps.
use super::{
    BUD_VOLUME, CellExperiment, DRY_C, GENOME, INITIAL_VOLUME, Network, Pool, State,
    physiology::Ions,
};
use super::{
    regulation::{MOTORS, PACKET_ATOMS, PACKETS_PER_C, Plan, RIBOSOMES},
    spatial::Fields,
};
use crate::{
    Allocation, END, Error, Ledger, Observation, RESTART, RecoveryPlan, Resolution, Run, Sample,
    Scenario, Stage, Study,
};
use serde::Serialize;
mod comparison;
mod lineage;
mod population;
mod scene;
pub use comparison::RegulationReport;
pub use lineage::LineageReport;
pub use population::{Population, PopulationReport};
pub use scene::{SceneFrame, SceneStream};
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct CellReport {
    schema: &'static str,
    revision: String,
    experiment: CellExperiment,
    metabolism: RecoveryPlan,
    #[serde(skip_serializing_if = "Option::is_none")]
    regulation: Option<Plan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    terminal_cargo: Option<Vec<Cargo>>,
    evidence: &'static str,
    initial_dry_mass_pg: DryMassPg,
    samples: Vec<Frame>,
    terminal_chemistry: Ledger,
    outcome: Outcome,
    assay_contrasts: Vec<Contrast>,
    division: Option<Division>,
}

#[derive(Serialize)]
struct Frame {
    #[serde(skip_serializing_if = "Option::is_none")]
    regulation: Option<Regulated>,
    chemistry_per_initial_g: Sample,
    atp_umol_per_current_g: f64,
    observed_atp_umol_g: Option<f64>,
    cytosolic_ph: f64,
    vacuolar_ph: f64,
    plasma_mv: f64,
    vacuole_mv: f64,
    cytosolic_k_umol_g0: f64,
    glucose_outer_middle_inner_umol_g0: [f64; 3],
    mg_atp_c_umol_g0: f64,
    work_atp_umol_g0: Work,
    atp_balance_umol_g0: crate::homeostasis::Budget,
    synthase_atp_umol_g0: f64,
    exchanged_atp_umol_g0: f64,
    // Positive extents run in the indicated directions, including passive return.
    proton_to_bath_umol_g0: f64,
    proton_to_vacuole_umol_g0: f64,
    proton_from_bath_umol_g0: f64,
    proton_from_vacuole_umol_g0: f64,
    pump_work_mj_g0: f64,
    volume_work_mj_g0: f64,
    diffusion_loss_mj_g0: f64,
    receiver_umol_c_g0: Material,
    fused_umol_c_g0: f64,
    recycled_umol_c_g0: f64,
    repaired_umol_c_g0: f64,
    turnover_umol_c_g0: f64,
    adaptation: f64,
    volume_fl: VolumeFl,
    bud_fl: VolumeFl,
    dry_mass_pg: DryMassPg,
    turgor_mpa: f64,
    added_membrane_um2: f64,
    replication_fraction: f64,
    checkpoints: Checkpoints,
}
#[derive(Serialize)]
struct Work {
    pma1: f64,
    v_atpase: f64,
    motor: f64,
    secretion: f64,
    translation: f64,
    repair: f64,
    replication: f64,
    maintenance: f64,
    total_d03: f64,
}
#[derive(Serialize)]
struct Material {
    precursor: f64,
    active_protein: f64,
    damaged_protein: f64,
    golgi: f64,
    transit: f64,
    docked: f64,
    lipid: f64,
    wall: f64,
    new_dna_and_precursors: f64,
}

#[derive(Clone, Copy, Serialize)]
#[serde(transparent)]
struct VolumeFl(f64);
#[derive(Clone, Copy, Serialize)]
#[serde(transparent)]
struct DryMassPg(f64);
const INITIAL_MASS: DryMassPg = DryMassPg(super::INITIAL_MASS_PG);
#[derive(Clone, Copy, Serialize)]
#[serde(transparent)]
struct AmountFmol(f64);

impl DryMassPg {
    fn amount(self, umol_g: f64) -> AmountFmol {
        AmountFmol(umol_g * self.0 * 0.001)
    }
}

#[derive(Serialize)]
struct Checkpoints {
    replication_complete: bool,
    sufficient_incorporation: bool,
    bud_expanded: bool,
    membrane_supplied: bool,
    energy_available: bool,
}
impl Checkpoints {
    fn ready(&self) -> bool {
        self.replication_complete
            && self.sufficient_incorporation
            && self.bud_expanded
            && self.membrane_supplied
            && self.energy_available
    }
}
#[derive(Serialize)]
struct Division {
    seconds: u32,
    mother: Offspring,
    daughter: Offspring,
}
#[derive(Serialize)]
struct Offspring {
    volume_fl: VolumeFl,
    dry_mass_pg: DryMassPg,
    genomes: u8,
    chemistry_fmol: BTreeMap<&'static str, AmountFmol>,
    material_fmol_c: BTreeMap<&'static str, AmountFmol>,
}

/// Experimental sign tests stay outside the dynamics. The second interval
/// straddles pump restart. R1 has no sample at the event itself.
#[derive(Serialize)]
struct Contrast {
    start_s: u32,
    end_s: u32,
    measured_change_umol_g: f64,
    simulated_change_umol_g: f64,
    direction_reproduced: bool,
}

fn contrasts(rows: &[Frame]) -> Vec<Contrast> {
    let at = |t| rows.iter().find(|r| r.chemistry_per_initial_g.seconds == t);
    [(0, 80), (100, 130), (80, 250)]
        .into_iter()
        .filter_map(|(start_s, end_s)| {
            let a = at(start_s)?;
            let b = at(end_s)?;
            let measured_change_umol_g = b.observed_atp_umol_g? - a.observed_atp_umol_g?;
            let simulated_change_umol_g = b.atp_umol_per_current_g - a.atp_umol_per_current_g;
            Some(Contrast {
                start_s,
                end_s,
                measured_change_umol_g,
                simulated_change_umol_g,
                direction_reproduced: simulated_change_umol_g.total_cmp(&0.)
                    == measured_change_umol_g.total_cmp(&0.),
            })
        })
        .collect()
}

#[derive(Serialize)]
struct Outcome {
    minimum_atp_umol_g: f64,
    minimum_at_s: u32,
    post_restart_atp_gain_umol_g: Option<f64>,
    post_restart_dry_mass_change_pg: Option<f64>,
    first_nonnegative_matrix_mv_s: Option<u32>,
    atp_assay_pairs: usize,
    atp_mae_umol_g: Option<f64>,
    division_observed: bool,
    viability: &'static str,
}

impl Frame {
    fn read(
        run: &Run,
        experiment: CellExperiment,
        observed: &[Observation],
        ledger: &Ledger,
    ) -> Result<Self, Error> {
        let y = run.solver.state();
        let s = State::read(y);
        let ions = Ions::new(&s, y)?;
        let mut chemistry = run.sample()?;
        chemistry.restart = matches!(
            experiment,
            CellExperiment::Refeed | CellExperiment::Interruption
        ) && run.seconds == RESTART;
        let site = super::MAGNESIUM[0];
        let mg_atp = y[Pool::Atp as usize] - site.free_at(y, super::volume(y));
        // Dry mass is inferred from net retained carbon, including the
        // metabolites consumed to supply the receiver. Aldehyde leaves the cell.
        let extents = &ledger.net_extents_umol_g;
        let aldehyde = extents["transfer.Ald.c"];
        let retained = -6. * y[Pool::BathGlucose as usize]
            - y[Pool::BathCo2 as usize]
            - 2. * y[Pool::BathEthanol as usize]
            - 2. * aldehyde;
        let ratio = 1. + retained / DRY_C;
        let mass = DryMassPg(INITIAL_MASS.0 * ratio);
        let bud = VolumeFl(BUD_VOLUME + s.wall_growth * INITIAL_VOLUME);
        if !(mass.0 > 0. && mass.0.is_finite() && bud.0 > 0. && bud.0 < s.volume) {
            return Err(Error::Protocol {
                reason: "invalid cell mass (pg) or bud volume (fL)",
            });
        }
        let to_mj = 0.001 * super::super::RT;
        Ok(Self {
            atp_umol_per_current_g: chemistry.atp / ratio,
            observed_atp_umol_g: observed
                .iter()
                .find(|o| o.seconds == run.seconds)
                .map(|o| o.atp),
            chemistry_per_initial_g: chemistry,
            cytosolic_ph: ions.ph,
            vacuolar_ph: ions.vac_ph,
            plasma_mv: 1000. * ions.surface_v,
            vacuole_mv: 1000. * ions.vac_v,
            cytosolic_k_umol_g0: ions.k,
            glucose_outer_middle_inner_umol_g0: if run.network.regulation.is_some() {
                Fields::read(y).layers()
            } else {
                s.glucose(y)
            },
            regulation: run
                .network
                .regulation
                .map(|_| Regulated::read(&s, y, ledger, ions.ph)),
            mg_atp_c_umol_g0: mg_atp,
            atp_balance_umol_g0: crate::homeostasis::Budget::from_ledger(run, ledger)?,
            synthase_atp_umol_g0: 3. * extents["W05"],
            exchanged_atp_umol_g0: extents["W06"],
            work_atp_umol_g0: Work {
                pma1: s.pma,
                v_atpase: s.vat,
                motor: s.motor,
                secretion: s.secretion,
                translation: s.translation,
                repair: s.repair,
                replication: s.replication,
                maintenance: s.basal,
                total_d03: s.paid(),
            },
            proton_to_bath_umol_g0: s.pma,
            proton_to_vacuole_umol_g0: 2. * s.vat,
            proton_from_bath_umol_g0: s.surface_return,
            proton_from_vacuole_umol_g0: s.vac_return,
            pump_work_mj_g0: super::pump_work(y),
            volume_work_mj_g0: s.volume_work * to_mj,
            diffusion_loss_mj_g0: s.diffusion_loss * to_mj,
            receiver_umol_c_g0: Material {
                precursor: s.reserve,
                active_protein: s.protein,
                damaged_protein: s.damaged,
                golgi: s.golgi,
                transit: s.transit,
                docked: s.docked,
                lipid: s.lipid,
                wall: s.wall,
                new_dna_and_precursors: s.dna,
            },
            fused_umol_c_g0: s.fused,
            recycled_umol_c_g0: s.recycled,
            repaired_umol_c_g0: s.repaired,
            turnover_umol_c_g0: s.turned_over,
            adaptation: s.adaptation,
            volume_fl: VolumeFl(s.volume),
            bud_fl: bud,
            dry_mass_pg: mass,
            turgor_mpa: s.turgor(),
            added_membrane_um2: s.area(),
            replication_fraction: (s.dna / GENOME).min(1.),
            checkpoints: Checkpoints {
                replication_complete: s.dna >= GENOME,
                sufficient_incorporation: s.incorporated() >= 300.,
                bud_expanded: bud.0 >= 12.30,
                membrane_supplied: s.area() >= 0.50,
                energy_available: mg_atp >= 1. && ions.ph >= 6.6,
            },
        })
    }
}

impl Division {
    fn partition(frame: &Frame, ledger: &Ledger) -> Result<Self, Error> {
        if !frame.checkpoints.ready() {
            return Err(Error::Protocol {
                reason: "division checkpoints incomplete",
            });
        }
        let fraction = frame.bud_fl.0 / frame.volume_fl.0;
        let make = |volume_fl, share| Offspring {
            volume_fl,
            dry_mass_pg: DryMassPg(frame.dry_mass_pg.0 * share),
            genomes: 1,
            chemistry_fmol: BTreeMap::new(),
            material_fmol_c: BTreeMap::new(),
        };
        let mut daughter = make(frame.bud_fl, fraction);
        let mut mother = make(VolumeFl(frame.volume_fl.0 - frame.bud_fl.0), 1. - fraction);
        let split = |amount: AmountFmol, share: f64| -> Result<_, Error> {
            let received = amount.0 * share;
            let retained = amount.0 - received;
            if !amount.0.is_finite()
                || received < 0.
                || retained < 0.
                || (received + retained - amount.0).abs() > 1e-12
            {
                return Err(Error::Protocol {
                    reason: "nonconservative division inventory (fmol)",
                });
            }
            Ok((AmountFmol(retained), AmountFmol(received)))
        };
        let mut pools = ledger.amounts_umol_g.clone();
        pools.insert("K.c", frame.cytosolic_k_umol_g0);
        for (id, value) in pools {
            let (m, d) = split(INITIAL_MASS.amount(value), fraction)?;
            mother.chemistry_fmol.insert(id, m);
            daughter.chemistry_fmol.insert(id, d);
        }
        let c = &frame.receiver_umol_c_g0;
        for (id, n, share) in [
            ("precursor", c.precursor, fraction),
            ("protein", c.active_protein, fraction),
            ("damaged", c.damaged_protein, fraction),
            ("Golgi", c.golgi, fraction),
            ("transit", c.transit, fraction),
            ("docked", c.docked, fraction),
            ("new_membrane", c.lipid, 1.),
            ("new_wall", c.wall, 1.),
            ("genomic", 2. * GENOME, 0.5),
            (
                "surplus_nucleotides",
                c.new_dna_and_precursors - GENOME,
                fraction,
            ),
        ] {
            let (m, d) = split(INITIAL_MASS.amount(n), share)?;
            mother.material_fmol_c.insert(id, m);
            daughter.material_fmol_c.insert(id, d);
        }
        Ok(Self {
            seconds: frame.chemistry_per_initial_g.seconds,
            mother,
            daughter,
        })
    }
}

/// Bounded pre-separation stream for kinetic illustrations. No solver state
/// crosses the worker boundary, and only ledger-checked seconds are visible.
pub struct LiveCell {
    run: Run,
    experiment: CellExperiment,
}

#[derive(Serialize)]
pub struct MotionSample {
    seconds: u32,
    atp_umol_g: f64,
    synthase_atp: f64,
    motor_atp: f64,
    translation_atp: f64,
}
impl LiveCell {
    fn failed(&self, cause: Error) -> Error {
        self.run
            .study
            .cell_failure(self.experiment, self.run.seconds, cause)
    }
    pub fn sample(&self) -> Result<MotionSample, Error> {
        let ledger = self
            .run
            .network
            .ledger(self.run.solver.state())
            .map_err(|cause| self.failed(cause.into()))?;
        let frame = Frame::read(&self.run, self.experiment, &[], &ledger)
            .map_err(|cause| self.failed(cause))?;
        if frame.checkpoints.ready() {
            return Err(Error::Complete {
                seconds: self.run.seconds,
            });
        }
        Ok(MotionSample {
            seconds: self.run.seconds,
            atp_umol_g: frame.atp_umol_per_current_g,
            synthase_atp: frame.synthase_atp_umol_g0,
            motor_atp: frame.work_atp_umol_g0.motor,
            translation_atp: frame.work_atp_umol_g0.translation,
        })
    }
    pub fn advance(&mut self) -> Result<MotionSample, Error> {
        if self.run.seconds >= 300 {
            return Err(Error::Complete {
                seconds: self.run.seconds,
            });
        }
        let previous = self.run.solver.clone();
        self.run.advance().map_err(|cause| self.failed(cause))?;
        self.sample().inspect_err(|_| {
            self.run.solver = previous;
            self.run.seconds -= 1;
        })
    }
}
impl Study {
    fn cell_failure(&self, experiment: CellExperiment, seconds: u32, cause: Error) -> Error {
        Error::CellFailure {
            experiment,
            seconds,
            revision: self.revision().into(),
            cause: Box::new(cause),
        }
    }
    pub fn live(&self, experiment: CellExperiment) -> Result<LiveCell, Error> {
        Ok(LiveCell {
            run: self
                .prepare_cell(experiment, Resolution::Reference, Some(Plan::REFERENCE))
                .map_err(|cause| self.cell_failure(experiment, 0, cause))?,
            experiment,
        })
    }
    fn prepare_cell(
        &self,
        experiment: CellExperiment,
        resolution: Resolution,
        regulation: Option<Plan>,
    ) -> Result<Run, Error> {
        // D03 provides one shared ATP hydrolysis debit for all loads.
        // Check both sided transport remainders against the imported matrix.
        for (reaction, destination, n) in [("D01", "H.e", 1), ("D02", "H.v", 2)] {
            let projection = self.0.project(&[(reaction, 1), ("D03", -1)])?;
            if projection != BTreeMap::from([("H.c".to_owned(), -n), (destination.to_owned(), n)]) {
                return Err(Error::PumpProjection {
                    reaction,
                    destination,
                    projection,
                });
            }
        }
        let mut net = Network::recovery(&self.0, RecoveryPlan::COUPLED)?;
        net.cell = Some(experiment);
        net.regulation = regulation;
        let scenario = if experiment == CellExperiment::Control {
            Scenario::Control
        } else {
            Scenario::Interruption
        };

        self.begin(Stage::M9, scenario, resolution, Allocation::Reference, net)
    }

    /// Advance one late-bud hypothesis to separation or 540 seconds. No
    /// trajectory escapes on a rejected step, ledger or segregation failure.
    pub fn cell(&self, experiment: CellExperiment) -> Result<CellReport, Error> {
        self.cell_at(experiment, Resolution::Reference)
    }
    fn cell_at(
        &self,
        experiment: CellExperiment,
        resolution: Resolution,
    ) -> Result<CellReport, Error> {
        self.experiment(experiment, resolution, None)
    }

    /// Experimental two-metabolite spatial model. The original cell experiment
    /// remains the unmodified comparator.
    pub fn regulated_cell(&self, experiment: CellExperiment) -> Result<CellReport, Error> {
        self.experiment(experiment, Resolution::Reference, Some(Plan::REFERENCE))
    }

    fn experiment(
        &self,
        experiment: CellExperiment,
        resolution: Resolution,
        regulation: Option<Plan>,
    ) -> Result<CellReport, Error> {
        let mut seconds = 0;
        let result = (|| {
            let mut run = self.prepare_cell(experiment, resolution, regulation)?;
            let observed = if experiment == CellExperiment::Interruption {
                self.observations()
            } else {
                Vec::new()
            };
            let mut samples = Vec::new();
            let mut minimum = (0, f64::INFINITY);
            let mut restart = None;
            let mut reversed = None;
            let mut pairs = 0_u32;
            let mut total_error = 0.;
            let (terminal_chemistry, division, outcome) = loop {
                // Check the resolved chemistry, ATP and adenylate projections
                // before a time point can affect the outcome or division guard.
                let ledger = run.network.ledger(run.solver.state())?;
                let frame = Frame::read(&run, experiment, &observed, &ledger)?;
                let atp = frame.atp_umol_per_current_g;
                if seconds != 0
                    && let Some(reference) = frame.observed_atp_umol_g
                {
                    total_error += (atp - reference).abs();
                    pairs += 1;
                }
                if reversed.is_none()
                    && frame
                        .chemistry_per_initial_g
                        .membrane_mv
                        .is_some_and(|v| v >= 0.)
                {
                    reversed = Some(seconds);
                }
                if atp < minimum.1 {
                    minimum = (seconds, atp);
                }
                if frame.chemistry_per_initial_g.restart {
                    restart = Some((atp, frame.dry_mass_pg.0));
                }
                let divide = frame.checkpoints.ready();
                if seconds == END || divide {
                    let pair = if divide {
                        Some(Division::partition(&frame, &ledger)?)
                    } else {
                        None
                    };
                    let outcome = Outcome {
                        minimum_atp_umol_g: minimum.1,
                        minimum_at_s: minimum.0,
                        post_restart_atp_gain_umol_g: restart.map(|(a, _)| atp - a),
                        first_nonnegative_matrix_mv_s: reversed,
                        atp_assay_pairs: pairs as usize,
                        atp_mae_umol_g: (pairs > 0).then(|| total_error / f64::from(pairs)),
                        post_restart_dry_mass_change_pg: restart
                            .map(|(_, m)| frame.dry_mass_pg.0 - m),
                        division_observed: divide,
                        viability: "Unresolved. No lineage outgrowth or viability assay in R1.",
                    };
                    samples.push(frame);
                    break (ledger, pair, outcome);
                }
                if seconds.is_multiple_of(if regulation.is_some() { 5 } else { 10 })
                    || frame.observed_atp_umol_g.is_some()
                {
                    samples.push(frame);
                }
                run.advance()?;
                seconds = run.seconds;
            };
            Ok(CellReport {
                schema: if regulation.is_some() {
                    "vita.regulated.v1"
                } else {
                    "vita.cell.v1"
                },
                regulation,
                terminal_cargo: regulation
                    .map(|_| cargo(&State::read(run.solver.state())))
                    .transpose()?,
                revision: self.revision().to_owned(),
                experiment,
                metabolism: RecoveryPlan::COUPLED,
                evidence: "Uncalibrated late-bud hypothesis. Samples per g initial dry mass unless otherwise labeled. Receiver tracks carbon only. No survival prediction.",
                initial_dry_mass_pg: INITIAL_MASS,
                assay_contrasts: contrasts(&samples),
                samples,
                terminal_chemistry,
                outcome,
                division,
            })
        })();
        result.map_err(|cause| self.cell_failure(experiment, seconds, cause))
    }
}

#[derive(Serialize)]
struct Regulated {
    v_atpase_assembly_signal: f64,
    pma1_signal: f64,
    snf1: f64,
    pka: f64,
    torc1: f64,
    matrix_ph: f64,
    proton_motive_mv: f64,
    oxygen_uptake_umol_g0: f64,
    oxygen_reduced_umol_g0: f64,
    carbon_dioxide_umol_g0: f64,
    glucose_uptake_umol_g0: f64,
    nadh_oxidized_umol_g0: f64,
    ribosomes_occupied: f64,
    ribosomes_free: f64,
    motors_busy: f64,
    motors_free: f64,
    fields: Fields,
    purines_umol_g0: Purines,
}
#[derive(Serialize)]
struct Purines {
    adenylates: f64,
    imp: f64,
    inosine: f64,
    hypoxanthine: f64,
    adenylosuccinate: f64,
    rna: f64,
    deaminated: f64,
    salvaged: f64,
    returned: f64,
}
impl Regulated {
    fn read(s: &State, y: &[f64], ledger: &Ledger, cytosol_ph: f64) -> Self {
        let matrix_ph = super::regulation::matrix_ph(y);
        let v = &ledger.net_extents_umol_g;
        let a = &ledger.amounts_umol_g;
        let bound = 2. * s.transit * PACKETS_PER_C;
        Self {
            v_atpase_assembly_signal: s.vac_assembly,
            pma1_signal: s.pump_signal,
            snf1: s.snf1,
            pka: s.pka,
            torc1: s.torc1,
            matrix_ph,
            proton_motive_mv: 1000.
                * (super::super::potential(y)
                    - super::super::RT * std::f64::consts::LN_10 / super::super::FARADAY
                        * (matrix_ph - cytosol_ph)),
            oxygen_uptake_umol_g0: v["E01"],
            oxygen_reduced_umol_g0: v["W04"],
            carbon_dioxide_umol_g0: v["E04"],
            glucose_uptake_umol_g0: v["G00"],
            nadh_oxidized_umol_g0: v["W01"] + v["W02"],
            ribosomes_occupied: s.loaded * RIBOSOMES,
            ribosomes_free: (1. - s.loaded) * RIBOSOMES,
            motors_busy: bound,
            motors_free: MOTORS - bound,
            fields: Fields::read(y),
            purines_umol_g0: Purines {
                adenylates: a["ATP.c"] + a["ADP.c"] + a["ATP.m"] + a["ADP.m"] + a["AMP.c"],
                imp: a["IMP.c"],
                inosine: a["Ino.c"],
                hypoxanthine: a["Hx.c"],
                adenylosuccinate: a["ASuc.c"],
                rna: a[vita_model::RnaEvent::RESIDUE],
                deaminated: v["R02"],
                salvaged: v["R07"],
                returned: v["R10"],
            },
        }
    }
}

#[derive(Serialize)]
#[serde(transparent)]
struct PacketId(u32);
#[derive(Serialize)]
struct Cargo {
    id: PacketId,
    golgi_c_atoms: f64,
    transit_c_atoms: f64,
    docked_c_atoms: f64,
    motors_bound: f64,
}

// FIFO partition of the continuous packet stream. A partial packet may
// straddle a boundary. This read-only view never withdraws cargo twice.
#[derive(Serialize)]
struct PacketBounds {
    fused: f64,
    docked_end: f64,
    transit_end: f64,
    packed: f64,
}
fn packet_bounds(s: &State) -> Result<PacketBounds, Error> {
    let start = s.fused * PACKETS_PER_C;
    let dock = start + s.docked * PACKETS_PER_C;
    let travel = dock + s.transit * PACKETS_PER_C;
    let end = travel + s.golgi * PACKETS_PER_C;
    if !(0.0..=f64::from(u32::MAX)).contains(&end) || end - start > 4096. {
        return Err(Error::Protocol {
            reason: "packet inventory exceeds report capacity",
        });
    }
    Ok(PacketBounds {
        fused: start,
        docked_end: dock,
        transit_end: travel,
        packed: end,
    })
}
fn cargo(s: &State) -> Result<Vec<Cargo>, Error> {
    let PacketBounds {
        fused: start,
        docked_end: dock,
        transit_end: travel,
        packed: end,
    } = packet_bounds(s)?;
    let mut packets = Vec::new();
    for id in (start.floor() as u32)..(end.ceil() as u32) {
        let left = f64::from(id);
        let part = |a: f64, b: f64| (b.min(left + 1.) - a.max(left)).max(0.);
        packets.push(Cargo {
            id: PacketId(id),
            golgi_c_atoms: part(travel, end) * PACKET_ATOMS,
            transit_c_atoms: part(dock, travel) * PACKET_ATOMS,
            docked_c_atoms: part(start, dock) * PACKET_ATOMS,
            motors_bound: 2. * part(dock, travel),
        });
    }
    Ok(packets)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::cell::validate;
    use vita_solver::TrialError;

    #[test]
    fn overdraw_duplicate_carbon_and_unpaid_motion_are_rejected() -> Result<(), Error> {
        let study = Study::bundled()?;
        let mut net = Network::recovery(&study.0, RecoveryPlan::COUPLED)?;
        net.cell = Some(CellExperiment::Control);
        let initial = net.start();
        validate(&net, &initial)?;
        let mut y = initial.clone();
        let mut trial = State::read(&y);
        trial.outer = 1.;
        trial.write(&mut y);
        assert!(validate(&net, &y).is_err());
        for name in ["receiver carbon", "motor ATP", "D03 hydrolysis"] {
            let mut trial = State::read(&initial);
            match name {
                "receiver carbon" => trial.reserve += 1.,
                "motor ATP" => {
                    trial.docked += 1.;
                    trial.reserve -= 1.;
                }
                _ => trial.basal += 1.,
            }
            trial.write(&mut y);
            let error = validate(&net, &y);
            assert!(
                matches!(error,Err(TrialError::Balance{pool,units:"µmol/g0",..}) if pool==name)
            );
        }
        validate(&net, &initial)?;
        Ok(())
    }

    #[test]
    fn matched_starvation_and_refeeding_diverge_only_after_the_restart()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Study::bundled()?;
        let low = study.cell(CellExperiment::Starvation)?;
        let high = study.cell(CellExperiment::Refeed)?;
        for (a, b) in low
            .samples
            .iter()
            .zip(&high.samples)
            .take_while(|(a, _)| a.chemistry_per_initial_g.seconds <= RESTART)
        {
            assert_eq!(a.atp_umol_per_current_g, b.atp_umol_per_current_g);
            assert_eq!(a.cytosolic_ph, b.cytosolic_ph);
            assert_eq!(a.dry_mass_pg.0, b.dry_mass_pg.0);
        }
        let last = low.samples.last().ok_or("missing sample")?;
        assert!(!last.checkpoints.replication_complete);
        assert!(low.division.is_none());
        assert!(Division::partition(last, &low.terminal_chemistry).is_err());
        assert!(low.outcome.first_nonnegative_matrix_mv_s.is_some());
        assert!(
            high.outcome
                .post_restart_atp_gain_umol_g
                .is_some_and(|a| a > 0.)
        );
        assert!(high.division.is_some());
        assert!(high.samples.iter().all(|s| s.observed_atp_umol_g.is_none()));
        assert!(
            high.samples
                .last()
                .ok_or("missing refeed sample")?
                .receiver_umol_c_g0
                .damaged_protein
                < last.receiver_umol_c_g0.damaged_protein
        );
        Ok(())
    }

    #[test]
    fn energetics_geometry_assays_and_partition_survive_refinement()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Study::bundled()?;
        for experiment in [
            CellExperiment::Control,
            CellExperiment::Interruption,
            CellExperiment::Starvation,
            CellExperiment::Refeed,
        ] {
            let arm = study.cell(experiment)?;
            let fine = study.cell_at(experiment, Resolution::Refined)?;
            assert_eq!(arm.samples.len(), fine.samples.len());
            for (a, b) in arm.samples.iter().zip(&fine.samples) {
                assert_eq!(
                    a.chemistry_per_initial_g.seconds,
                    b.chemistry_per_initial_g.seconds
                );
                assert!((a.atp_umol_per_current_g - b.atp_umol_per_current_g).abs() < 1e-4);
                assert!((a.cytosolic_ph - b.cytosolic_ph).abs() < 1e-4);
                assert!((a.volume_fl.0 - b.volume_fl.0).abs() < 1e-4);
                assert!(
                    (a.receiver_umol_c_g0.active_protein - b.receiver_umol_c_g0.active_protein)
                        .abs()
                        < 1e-4
                );
            }
            let last = arm.samples.last().ok_or("no terminal sample")?;
            let ledger = &arm.terminal_chemistry;
            assert!(ledger.energy_residual_mj_g.abs() < 1e-4);
            assert_eq!(ledger.pump_work_mj_g, Some(last.pump_work_mj_g0));
            let acid = ledger.reservoir_changes_umol_g["H.c"] - last.proton_to_bath_umol_g0
                + last.proton_from_bath_umol_g0
                - last.proton_to_vacuole_umol_g0
                + last.proton_from_vacuole_umol_g0;
            assert!((acid - 70. * (7. - last.cytosolic_ph)).abs() < 1e-9);
            assert!(
                (ledger.net_extents_umol_g["D03"] - last.work_atp_umol_g0.total_d03).abs() < 1e-7
            );
            assert!(
                last.work_atp_umol_g0.motor > 0.
                    && last.work_atp_umol_g0.repair > 0.
                    && last.recycled_umol_c_g0 > 0.
            );
            assert!(last.diffusion_loss_mj_g0 > 0. && last.pump_work_mj_g0 > 0.);
            assert!(
                (last.glucose_outer_middle_inner_umol_g0.iter().sum::<f64>()
                    - ledger.amounts_umol_g["Glc.c"])
                    .abs()
                    < 1e-9
            );
            if experiment == CellExperiment::Interruption {
                assert!(arm.outcome.atp_assay_pairs > 10);
                assert_eq!(arm.assay_contrasts.len(), 3);
                assert!(!arm.assay_contrasts[0].direction_reproduced);
                let restart = arm
                    .samples
                    .iter()
                    .find(|f| f.chemistry_per_initial_g.restart)
                    .ok_or("no restart sample")?;
                assert!(restart.observed_atp_umol_g.is_none());
            }
            if experiment == CellExperiment::Starvation {
                continue;
            }
            let pair = arm.division.ok_or("missing division")?;
            let m = pair.mother;
            let d = pair.daughter;
            assert_eq!((m.genomes, d.genomes), (1, 1));
            assert!((m.dry_mass_pg.0 + d.dry_mass_pg.0 - last.dry_mass_pg.0).abs() < 1e-12);
            assert!((m.volume_fl.0 + d.volume_fl.0 - last.volume_fl.0).abs() < 1e-12);
            for (id, n) in &ledger.amounts_umol_g {
                assert!(
                    (m.chemistry_fmol[id].0 + d.chemistry_fmol[id].0 - INITIAL_MASS.amount(*n).0)
                        .abs()
                        < 1e-12
                );
            }
            let received = m
                .material_fmol_c
                .values()
                .chain(d.material_fmol_c.values())
                .map(|n| n.0)
                .sum::<f64>();
            let initial = super::super::PROTEIN
                + super::super::RESERVE
                + (1. + super::super::REPLICATED) * GENOME;
            let expected = initial + 6. * ledger.net_extents_umol_g["transfer.Glc.c"];
            assert!((received - INITIAL_MASS.amount(expected).0).abs() < 1e-8);
        }
        Ok(())
    }
}
