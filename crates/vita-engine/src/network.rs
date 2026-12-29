//! Compile one immutable F1 projection. All rates see the same trial.
mod cell;
mod inspect;
pub use cell::{
    CellExperiment, CellReport, LineageReport, LiveCell, MotionSample, Population,
    PopulationReport, RegulationReport, SceneFrame, SceneStream,
};
pub use inspect::ReactionInfo;

use crate::carbon::{Candidate, Demand, Forcing, Port, Redistribution};
use crate::homeostasis::turnover::{self, Cycle, Experiment, RNA_INITIAL, RNA_POTENTIAL_RT};
use crate::hypothesis::{self, COUNT, FINITE, POOLS, Pool, Turnover};
use crate::onset::{self, Gate, bath::Bath};
use crate::supply::{Plan, Rates};
use crate::{Error, Model, Scenario, Stage, lower};
use serde::Serialize;
use std::collections::BTreeMap;
use vita_model::RnaEvent;
use vita_solver::{System, TrialError};

// Charge is the integrated inward transfer in µmol of positive charge per gDMB.
// The capacitor slope is an explicit hypothesis, with fixed area and dry mass.
const CHARGE: usize = COUNT;
const DISSIPATED: usize = COUNT + 1;
const RESERVOIR_WORK: usize = COUNT + 2;
const EXTENTS: usize = COUNT + 3;
const INITIAL_V: f64 = -0.150;
const VOLTS_PER_CHARGE: f64 = 0.02;
const FARADAY: f64 = 96485.33212;
const RT: f64 = 8.314462618 * 303.15;
const BALANCE_LIMIT: f64 = 1e-8;

#[derive(Clone, Copy)]
struct Term {
    pool: Pool,
    change: i32,
}

struct Reaction {
    id: &'static str,
    terms: Vec<Term>,
    chemical_rt: f64,
    inward: f64,
    capacity: f64,
    transfer: Option<(Port, f64)>,
    residue: Option<RnaEvent>,
    occupancy: Option<Pool>,
}

fn projection(model: &Model, id: &'static str) -> Result<BTreeMap<String, i32>, Error> {
    if let Some(event) = turnover::event(id) {
        Ok(model
            .rna_event(event)?
            .into_iter()
            .map(|(name, n)| (name.to_owned(), n))
            .collect())
    } else {
        Ok(model.project(&[(id, 1)])?)
    }
}

impl Reaction {
    fn compile(
        model: &Model,
        potentials: &[f64; COUNT],
        lower: lower::Plan,
        id: &'static str,
        reference: Turnover,
    ) -> Result<Self, Error> {
        let mut terms = Vec::new();
        let mut chemical_rt = 0.0;
        for (name, change) in projection(model, id)? {
            if name == RnaEvent::RESIDUE {
                chemical_rt += f64::from(change) * RNA_POTENTIAL_RT;
                continue;
            }
            let pool =
                POOLS
                    .iter()
                    .copied()
                    .find(|p| p.label() == name)
                    .ok_or(Error::MissingPool {
                        reaction: id,
                        state: name,
                    })?;
            chemical_rt += f64::from(change) * potentials[pool as usize];
            terms.push(Term { pool, change });
        }
        // Ch. 15.4. Independent of the chemical H coefficient in W05.
        let inward = match id {
            "W03" => -2.0,
            "W04" => -8.0,
            "W05" => 10.0,
            "W06" | "W08" => 1.0,
            _ => 0.0,
        };
        let g = chemical_rt + inward * FARADAY * INITIAL_V / RT;
        let forward_minus_reverse = (-g.max(0.0)).exp() - g.min(0.0).exp();
        let capacity = match reference {
            Turnover::Net(rate) => 3.0 * rate / forward_minus_reverse,
            Turnover::Exchange(rate) if g.abs() < 1e-10 => 3.0 * rate,
            Turnover::Exchange(_) => {
                return Err(Error::InvalidDrive {
                    reaction: id,
                    cost_rt: g,
                });
            }
        };
        if !capacity.is_finite() || capacity <= 0.0 {
            return Err(Error::InvalidDrive {
                reaction: id,
                cost_rt: g,
            });
        }
        Ok(Self {
            id,
            terms,
            chemical_rt,
            inward,
            capacity,
            transfer: None,
            residue: turnover::event(id),
            occupancy: lower.occupancy(id),
        })
    }

    fn rate(
        &self,
        x: &[f64; COUNT],
        voltage: f64,
        glucose_ref: f64,
        rna_activity: f64,
        supply: Plan,
    ) -> Result<(f64, f64), TrialError> {
        let mut substrates = 1.0;
        let mut products = 1.0;
        for term in &self.terms {
            let ratio = x[term.pool as usize];
            if term.change < 0 {
                substrates *= ratio.powi(-term.change);
            } else {
                products *= ratio.powi(term.change);
            }
        }
        match self.residue {
            Some(RnaEvent::Incorporation) => products *= rna_activity,
            Some(RnaEvent::Hydrolysis) => substrates *= rna_activity,
            None => {}
        }
        let cost = self.chemical_rt + self.inward * FARADAY * voltage / RT;
        let forward = substrates * (-cost.max(0.0)).exp();
        let reverse = products * cost.min(0.0).exp();
        // All factors multiply both directions. The symmetric positive denominator
        // is a reduced, saturating alternative to the full Ch. 17 denominator.
        let denominator = 1.0 + substrates + products;
        let mut mobility = match self.occupancy {
            // Extra singly bound substrate term. Normalize to preserve the
            // original mobility at unit activities in both directions.
            Some(pool) => 4.0 * self.capacity / (denominator + 9.0 * x[pool as usize]),
            None => self.capacity / denominator,
        };
        let activation = |p: Pool| {
            let r = x[p as usize];
            0.5 + r / (1.0 + r)
        };
        match self.id {
            "G00" => {
                // Equal affinity on both sides, c0/e0 = 0.1. K = 1.9 mol/m³.
                mobility = (self.capacity / 3.0) * (1.9 + 1.1 * glucose_ref)
                    / (1.9 + glucose_ref * (substrates + 0.1 * products));
            }
            "G01" => mobility *= 2.0 / (1.0 + x[Pool::T6p as usize]),
            "G03" => mobility *= activation(Pool::Amp) * 2.0 / (1.0 + x[Pool::Atp as usize]),
            "G10" => mobility *= supply.pyruvate_kinase(x[Pool::Fbp as usize]),
            "S05" | "S07" => mobility *= supply.release(x[Pool::G6p as usize]),
            "R02" => mobility *= activation(Pool::Atp) * 2.0 / (1.0 + x[Pool::Phosphate as usize]),
            _ => {}
        }
        if let Some((_, k)) = self.transfer {
            // Same molecule handed off to the receiving inventory. At or
            // below stall there is neither withdrawal nor a reverse supply.
            mobility = self.capacity / (k + substrates);
        }
        let mut rate = mobility * (forward - reverse);
        if self.id == "D03" || self.transfer.is_some() {
            rate = rate.max(0.0);
        }
        // Reaction cost in RT. A one-sided limit can have finite flux
        // but undefined instantaneous power. Never introduce a concentration floor.
        let loss = if rate == 0.0 {
            0.0
        } else {
            rate * ((substrates / products).ln() - cost)
        };
        if !rate.is_finite() || !loss.is_finite() || loss < -1e-12 {
            return Err(TrialError::Invariant(format!(
                "{} rate {rate}, dissipation {loss} RT µmol/g/s at {voltage} V",
                self.id
            )));
        }
        Ok((rate, loss))
    }
}

#[derive(Default)]
struct Alternatives {
    candidate: Option<Candidate>,
    turnover: Option<Experiment>,
    supply: Plan,
    onset: Option<onset::Plan>,
    lower: lower::Plan,
}

pub(super) struct Network {
    cell: Option<CellExperiment>,
    regulation: Option<cell::Plan>,
    reference_hydrolysis: f64,
    reference_g10: f64,
    gate_transfer: bool,
    stage: Stage,
    matrix_charges: Vec<(Pool, f64)>,
    carbon: Vec<(Pool, f64)>,
    forcing: Forcing,
    bath: Option<Bath>,
    potentials: [f64; COUNT],
    pfk: Gate,
    lag: Option<usize>,
    cycle: Option<Cycle>,
    initial: [f64; COUNT],
    reactions: Vec<Reaction>,
    // Independent row-major projection for auditing the integrated extents.
    rows: Vec<Vec<(usize, f64)>>,
    glucose_ref: f64,
    binding: Vec<(Binding, f64)>,
    supply: Plan,
    immobile: Vec<(Pool, f64)>,
}

#[derive(Serialize)]
pub struct Ledger {
    pub(crate) initial_umol_g: BTreeMap<&'static str, f64>,
    pub(crate) amounts_umol_g: BTreeMap<&'static str, f64>,
    pub(crate) reservoir_changes_umol_g: BTreeMap<&'static str, f64>,
    pub(crate) net_extents_umol_g: BTreeMap<&'static str, f64>,
    pub(crate) absolute_extents_umol_g: BTreeMap<&'static str, f64>,
    pub(crate) capacity_umol_g_s: BTreeMap<&'static str, f64>,
    pub(crate) inward_charge_umol_g: f64,
    pub(crate) capacitor_change_mj_g: f64,
    pub(crate) reservoir_work_mj_g: f64,
    pub(crate) chemical_change_mj_g: f64,
    pub(crate) energy_residual_mj_g: f64,
    pub(crate) dissipation_mj_g: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) pump_work_mj_g: Option<f64>,
    pub(crate) max_balance_error_umol_g: f64,
    pub(crate) mg_atp_umol_g: [f64; 2],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) carbon: Option<CarbonLedger>,
    /// Included in the two analytical inventories. Never spent.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub(crate) immobile_umol_g: BTreeMap<&'static str, f64>,
}

#[derive(Serialize)]
pub(crate) struct CarbonLedger {
    glucose_received_umol_g: f64,
    aldehyde_received_umol_g: f64,
    unresolved_carbon_umol_g: f64,
    receiver_work_mj_g: f64,
    carbon_residual_umol_g: f64,
}

/// Binding sites and Kd at reference volume in µmol/g initial dry mass.
#[derive(Clone, Copy)]
struct Binding {
    pool: Pool,
    sites: f64,
    kd: f64,
}

const MAGNESIUM: [Binding; 2] = [
    Binding {
        pool: Pool::Atp,
        sites: 2.,
        kd: 1.,
    },
    Binding {
        pool: Pool::AtpM,
        sites: 0.25,
        kd: 0.1,
    },
];

const PHOSPHATE: Binding = Binding {
    pool: Pool::Phosphate,
    sites: 12.,
    kd: 6.,
};

impl Binding {
    fn free(self, y: &[f64]) -> f64 {
        self.free_at(y, 1.)
    }

    fn free_at(self, y: &[f64], volume: f64) -> f64 {
        let total = y[self.pool as usize];
        let b = self.sites + self.kd * volume - total;
        let root = (b * b + 4.0 * total * self.kd * volume).sqrt();
        // Positive root without cancellation near depletion.
        if b >= 0.0 {
            2.0 * total * self.kd * volume / (b + root)
        } else {
            (root - b) * 0.5
        }
    }

    fn check(self, y: &[f64], volume: f64) -> Result<(), TrialError> {
        let free = self.free_at(y, volume);
        let bound = y[self.pool as usize] - free;
        let residual = bound * self.kd * volume - free * (self.sites - bound);
        if !residual.is_finite()
            || free < 0.
            || bound < -BALANCE_LIMIT
            || bound > self.sites + BALANCE_LIMIT
            || residual.abs() > 1e-9
        {
            return Err(TrialError::Invariant(format!(
                "{} binding residual {residual} (µmol/g)², free {free}, bound {bound} µmol/g",
                self.pool.label()
            )));
        }
        Ok(())
    }
}

pub(super) fn potential(y: &[f64]) -> f64 {
    INITIAL_V + VOLTS_PER_CHARGE * y[CHARGE]
}

impl Network {
    pub(super) fn compile(
        model: &Model,
        stage: Stage,
        allocation: hypothesis::Allocation,
    ) -> Result<Self, Error> {
        if stage == Stage::M9 {
            return Self::lower(model, lower::Plan::REPLAY);
        }
        if stage == Stage::M8 {
            return Self::onset(model, onset::Plan::REPLAY);
        }
        if stage == Stage::M7 {
            return Self::supply(model, Plan::REPLAY);
        }
        if stage == Stage::M6 {
            return Self::homeostasis(model, Experiment::REPLAY);
        }
        if stage == Stage::M5 {
            return Self::candidate(model, Candidate::REPLAY);
        }
        Self::assemble(model, stage, allocation, Alternatives::default())
    }

    pub(super) fn candidate(model: &Model, candidate: Candidate) -> Result<Self, Error> {
        Self::assemble(
            model,
            Stage::M5,
            hypothesis::Allocation::Reference,
            Alternatives {
                candidate: Some(candidate),
                ..Alternatives::default()
            },
        )
    }

    pub(super) fn homeostasis(model: &Model, plan: Experiment) -> Result<Self, Error> {
        Self::assemble(
            model,
            Stage::M6,
            hypothesis::Allocation::Reference,
            Alternatives {
                candidate: Some(Candidate::REPLAY),
                turnover: Some(plan),
                ..Alternatives::default()
            },
        )
    }

    pub(super) fn supply(model: &Model, supply: Plan) -> Result<Self, Error> {
        Self::assemble(
            model,
            Stage::M7,
            hypothesis::Allocation::Reference,
            Alternatives {
                candidate: Some(Candidate::REPLAY),
                turnover: Some(Experiment::REPLAY),
                supply,
                ..Alternatives::default()
            },
        )
    }

    pub(super) fn onset(model: &Model, plan: onset::Plan) -> Result<Self, Error> {
        Self::assemble(
            model,
            Stage::M8,
            hypothesis::Allocation::Reference,
            Alternatives {
                candidate: Some(Candidate::REPLAY),
                turnover: Some(Experiment::REPLAY),
                onset: Some(plan),
                ..Alternatives::default()
            },
        )
    }

    pub(super) fn recovery(model: &Model, plan: crate::RecoveryPlan) -> Result<Self, Error> {
        let mut net = Self::lower(model, lower::Plan::REPLAY)?;
        for reaction in &mut net.reactions {
            if matches!(reaction.id, "F01") && !plan.f01_saturation
                || matches!(reaction.id, "T02") && !plan.t02_saturation
            {
                reaction.occupancy = None;
            }
        }
        net.gate_transfer = plan.atp_limited_transfer;
        Ok(net)
    }

    pub(super) fn lower(model: &Model, lower: lower::Plan) -> Result<Self, Error> {
        Self::assemble(
            model,
            Stage::M9,
            hypothesis::Allocation::Reference,
            Alternatives {
                candidate: Some(Candidate::REPLAY),
                turnover: Some(Experiment::REPLAY),
                onset: Some(onset::Plan::REPLAY),
                lower,
                ..Alternatives::default()
            },
        )
    }

    fn assemble(
        model: &Model,
        stage: Stage,
        allocation: hypothesis::Allocation,
        alternatives: Alternatives,
    ) -> Result<Self, Error> {
        let Alternatives {
            candidate,
            turnover: plan,
            supply,
            onset,
            lower,
        } = alternatives;
        let kinetics = onset.map(|p| p.kinetics).unwrap_or_default();
        // Compile once for rate laws, inventory work and reservoir work.
        let potentials = std::array::from_fn(|i| {
            let pool = POOLS[i];
            lower.potential(pool, kinetics.potential(stage, pool))
        });
        let bath = onset.map(|p| Bath::new(model, p.profile)).transpose()?;
        let mut initial = allocation.initial(stage);
        let immobile = supply.partition(&mut initial);
        let g6p = initial[Pool::G6p as usize];
        let binding = MAGNESIUM
            .into_iter()
            .chain(supply.phosphate_binding.then_some(PHOSPHATE))
            .chain(kinetics.bind_g6p.then_some(Binding {
                pool: Pool::G6p,
                sites: g6p,
                kd: g6p / 12.,
            }))
            .map(|site| (site, site.free(&initial)))
            .collect();
        if plan == Some(Experiment::WholeExtractAsp) {
            initial[Pool::Asp as usize] = turnover::ASP_EXTRACT;
        }
        let mut reactions = Vec::new();
        let mut rows = vec![Vec::new(); COUNT];
        let hypothesis::Reference { rates, partition } = hypothesis::pathways(stage, allocation)?;
        let mut residual_load = 0.0;
        let mut reference_g10 = 0.;
        for (id, reference) in rates {
            let reference = plan.map_or(reference, |p| p.adjust(id, reference));
            if let ("D03", Turnover::Net(load)) = (id, reference) {
                residual_load = load;
            }
            if let ("G10", Turnover::Net(rate)) = (id, reference) {
                reference_g10 = rate;
            }
            // Keep the ATP cost of the R03–07 cycle paired. R02 and R10
            // are the only events changing the total adenylate count.
            if candidate.is_some_and(|c| c.redistribution == Redistribution::Closed)
                && matches!(id, "R02" | "R08" | "R09" | "R10" | "N05" | "N06" | "N07")
            {
                continue;
            }
            reactions.push(Reaction::compile(model, &potentials, lower, id, reference)?);
        }
        if let (Some(c), Some(flux)) = (candidate, partition) {
            for port in [Port::Glucose, Port::Aldehyde] {
                let (capacity, k) = port.kinetics(flux, c.saturation);
                reactions.push(Reaction {
                    id: port.id(),
                    terms: vec![Term {
                        pool: port.source(),
                        change: -1,
                    }],
                    chemical_rt: -Port::DRIVE_RT,
                    inward: 0.0,
                    capacity,
                    transfer: Some((port, k)),
                    residue: None,
                    occupancy: None,
                });
            }
        }
        let cycle = if let Some(plan) = plan {
            let first = EXTENTS + reactions.len();
            for event in [RnaEvent::Incorporation, RnaEvent::Hydrolysis] {
                reactions.push(Reaction::compile(
                    model,
                    &potentials,
                    lower,
                    event.id(),
                    Turnover::Net(plan.turnover()),
                )?);
            }
            Some(Cycle::new(plan, first, first + 1, residual_load)?)
        } else {
            None
        };
        for (j, reaction) in reactions.iter().enumerate() {
            // Build the independent row ledger from the audited matrix.
            let column = if let Some((port, _)) = reaction.transfer {
                BTreeMap::from([(port.source().label().to_string(), -1)])
            } else {
                projection(model, reaction.id)?
            };
            for (i, &pool) in POOLS.iter().enumerate() {
                if let Some(value) = column.get(pool.label()) {
                    if i < FINITE && initial[i] <= 0.0 {
                        return Err(Error::MissingPool {
                            reaction: reaction.id,
                            state: pool.label().to_owned(),
                        });
                    }
                    rows[i].push((j, f64::from(*value)));
                }
            }
        }
        let carbon = model
            .carbon_numbers()
            .filter_map(|(name, atoms)| {
                POOLS
                    .iter()
                    .copied()
                    .find(|p| p.label() == name && atoms != 0)
                    .map(|p| (p, f64::from(atoms)))
            })
            .collect();
        let lag = (candidate.is_some_and(|c| c.demand == Demand::Delayed)
            || plan.is_some_and(Experiment::lagged))
        .then_some(EXTENTS + 2 * reactions.len());
        let pfk = Gate::new(
            kinetics.pfk,
            EXTENTS + 2 * reactions.len() + usize::from(lag.is_some()),
        );
        let forcing = candidate.map_or(Forcing::Linear, |c| c.forcing);
        let matrix_charges = model
            .matrix_charges()
            .filter_map(|(name, z)| {
                POOLS
                    .iter()
                    .copied()
                    .find(|p| p.label() == name)
                    .map(|p| (p, f64::from(z)))
            })
            .collect();
        Ok(Self {
            cell: None,
            regulation: None,
            reference_hydrolysis: residual_load,
            reference_g10,
            gate_transfer: false,
            stage,
            carbon,
            forcing,
            bath,
            potentials,
            pfk,
            lag,
            cycle,
            matrix_charges,
            initial,
            reactions,
            rows,
            glucose_ref: model.glucose_at(0.0)?,
            binding,
            supply,
            immobile,
        })
    }

    pub(super) fn free_g6p(&self, y: &[f64]) -> f64 {
        self.binding
            .iter()
            .find(|(site, _)| site.pool == Pool::G6p)
            .map_or(y[Pool::G6p as usize], |(site, _)| site.free(y))
    }

    pub(super) fn free_pi(&self, y: &[f64]) -> f64 {
        if self.supply.phosphate_binding {
            PHOSPHATE.free_at(y, self.volume(y))
        } else {
            y[Pool::Phosphate as usize]
        }
    }

    fn volume(&self, y: &[f64]) -> f64 {
        self.cell.map_or(1., |_| cell::volume(y))
    }

    pub(super) fn glucose(&self, model: &Model, t: f64) -> Result<f64, vita_model::ModelError> {
        if let Some(bath) = self
            .cell
            .and_then(|p| p.synthetic_bath(t, self.glucose_ref))
        {
            return Ok(bath);
        }
        match &self.bath {
            Some(bath) => bath.concentration(t),
            None => self.forcing.concentration(model, t),
        }
    }

    pub(super) fn start(&self) -> Vec<f64> {
        let mut y = self.initial.to_vec();
        y.resize(EXTENTS + 2 * self.reactions.len(), 0.0);
        if self.lag.is_some() {
            y.push(1.0);
        }
        y.extend(self.pfk.initial());
        if self.cell.is_some() {
            if self.regulation.is_some() {
                cell::spatial::initialize(&mut y);
            }
            cell::initialize(&mut y);
        }
        y
    }

    pub(super) fn scales(&self) -> Vec<f64> {
        let mut scales = self.start();
        for x in &mut scales {
            if *x == 0.0 {
                *x = 1.0;
            }
        }
        scales
    }

    pub(super) fn purines(&self, y: &[f64]) -> Result<(Option<f64>, Option<f64>), TrialError> {
        if let Some(cycle) = self.cycle {
            let stock = cycle.stock(y)?;
            let error = cycle.error(y, &self.initial);
            if !error.is_finite() || error.abs() > BALANCE_LIMIT {
                return Err(TrialError::Invariant(format!(
                    "adenylate-derived purine residual {error} µmol/g"
                )));
            }
            Ok((Some(stock), Some(error)))
        } else {
            Ok((None, None))
        }
    }

    fn residual(&self, y: &[f64]) -> Result<f64, TrialError> {
        let n = self.reactions.len();
        if y.len()
            != EXTENTS
                + 2 * n
                + usize::from(self.lag.is_some())
                + usize::from(self.pfk.initial().is_some())
                + usize::from(self.cell.is_some()) * cell::SLOTS
                + usize::from(self.regulation.is_some()) * cell::spatial::EXTRA
        {
            return Err(TrialError::Invariant("wrong state layout".into()));
        }
        if let Some(i) = self.lag
            && !(0.0..=1.0).contains(&y[i])
        {
            return Err(TrialError::Invariant(format!(
                "D03 activity outside [0,1]: {}",
                y[i]
            )));
        }
        if self.cell.is_some() {
            cell::validate(self, y)?;
        }
        self.pfk.check(y)?;
        self.purines(y)?;
        let mut largest = 0.0_f64;
        for (i, row) in self.rows.iter().enumerate() {
            let expected = row.iter().map(|(j, k)| k * y[EXTENTS + j]).sum::<f64>();
            let residual = (y[i] - self.initial[i] - expected).abs();
            if !residual.is_finite() || residual > BALANCE_LIMIT {
                return Err(TrialError::Invariant(format!(
                    "{} residual {residual} µmol/g",
                    POOLS[i].label()
                )));
            }
            largest = largest.max(residual);
        }
        // Independently check the electrical counter using analytical amounts,
        // including the clamped matrix proton ledger. Constant Mg cancels.
        let charge = self
            .matrix_charges
            .iter()
            .map(|&(pool, z)| {
                let i = pool as usize;
                z * (y[i] - self.initial[i])
            })
            .sum::<f64>();
        for (j, r) in self.reactions.iter().enumerate() {
            let net = y[EXTENTS + j];
            if r.transfer.is_some()
                && (net < 0.0 || (y[EXTENTS + n + j] - net).abs() > BALANCE_LIMIT)
            {
                return Err(TrialError::Invariant(format!(
                    "{} reversed or overdrawn",
                    r.id
                )));
            }
            if net.abs() > y[EXTENTS + n + j] + BALANCE_LIMIT {
                return Err(TrialError::Invariant(format!(
                    "{} gross < net extent",
                    r.id
                )));
            }
        }
        if !charge.is_finite()
            || (charge - y[CHARGE]).abs() > BALANCE_LIMIT
            || y[DISSIPATED] < -BALANCE_LIMIT
        {
            return Err(TrialError::Invariant(format!(
                "inward charge {charge} vs {}, dissipation {}",
                y[CHARGE], y[DISSIPATED]
            )));
        }
        for (site, _) in &self.binding {
            site.check(y, self.volume(y))?;
        }
        Ok(largest)
    }

    // Start from the fixed-volume integral of ln(n/n0). Inactive pools
    // stay at zero. Each binding equilibrium contributes three mixing terms.
    fn chemical_change(&self, y: &[f64]) -> f64 {
        let mix = |n: f64, n0: f64| {
            if n == 0.0 {
                n0
            } else {
                n * (n / n0).ln() - n + n0
            }
        };
        let volume = self.volume(y);
        let mut total = 0.0;
        for (i, &pool) in POOLS[..FINITE].iter().enumerate() {
            total += self.potentials[i] * (y[i] - self.initial[i]);
            if !self.binding.iter().any(|(site, _)| site.pool == pool) {
                total += mix(y[i], self.initial[i]);
            }
        }
        for &(site, free0) in &self.binding {
            let free = site.free_at(y, volume);
            let bound = y[site.pool as usize] - free;
            let bound0 = self.initial[site.pool as usize] - free0;
            total += mix(free, free0)
                + mix(bound, bound0)
                + mix(site.sites - bound, site.sites - bound0);
        }
        if let Some(cycle) = self.cycle {
            let delta = cycle.change(y);
            total += RNA_POTENTIAL_RT * delta + mix(RNA_INITIAL + delta, RNA_INITIAL);
        }
        if self.cell.is_some() {
            total += cell::mixing_correction(self, y);
        }
        0.001 * RT * total
    }

    pub(super) fn ledger(&self, y: &[f64]) -> Result<Ledger, TrialError> {
        let max_balance_error_umol_g = self.residual(y)?;
        let n = self.reactions.len();
        let inventory = |values: &[f64], range: std::ops::Range<usize>| {
            range
                .filter(|&i| !self.rows[i].is_empty())
                .map(|i| (POOLS[i].label(), values[i]))
                .collect()
        };
        let extents = |offset| {
            self.reactions
                .iter()
                .enumerate()
                .map(|(i, r)| (r.id, y[EXTENTS + offset + i]))
                .collect()
        };
        let mut initial_umol_g: BTreeMap<_, _> = inventory(&self.initial, 0..FINITE);
        let mut amounts_umol_g: BTreeMap<_, _> = inventory(y, 0..FINITE);
        if let Some(cycle) = self.cycle {
            initial_umol_g.insert(RnaEvent::RESIDUE, RNA_INITIAL);
            amounts_umol_g.insert(RnaEvent::RESIDUE, cycle.stock(y)?);
        }
        let mut immobile_umol_g = BTreeMap::new();
        for &(pool, n) in &self.immobile {
            immobile_umol_g.insert(pool.label(), n);
            *initial_umol_g.entry(pool.label()).or_default() += n;
            *amounts_umol_g.entry(pool.label()).or_default() += n;
        }
        let carbon = if self.stage.carbon_partition() {
            let mut received = 0.0;
            let mut work = 0.0;
            let mut glucose = 0.0;
            let mut aldehyde = 0.0;
            for (j, r) in self.reactions.iter().enumerate() {
                if let Some((port, _)) = r.transfer {
                    let amount = y[EXTENTS + j];
                    received += amount * port.carbon();
                    work += amount * port.receiver_rt();
                    match port {
                        Port::Glucose => glucose += amount,
                        Port::Aldehyde => aldehyde += amount,
                    }
                }
            }
            let residual = received
                + self.cycle.map_or(0.0, |cycle| 10.0 * cycle.change(y))
                + self
                    .carbon
                    .iter()
                    .map(|&(pool, atoms)| {
                        let i = pool as usize;
                        atoms * (y[i] - self.initial[i])
                    })
                    .sum::<f64>();
            if !residual.is_finite() || residual.abs() > BALANCE_LIMIT {
                return Err(TrialError::Invariant(format!(
                    "carbon residual {residual} µmol/g"
                )));
            }
            Some(CarbonLedger {
                glucose_received_umol_g: glucose,
                aldehyde_received_umol_g: aldehyde,
                unresolved_carbon_umol_g: received,
                receiver_work_mj_g: 0.001 * RT * work,
                carbon_residual_umol_g: residual,
            })
        } else {
            None
        };
        let mg_atp_umol_g =
            MAGNESIUM.map(|site| y[site.pool as usize] - site.free_at(y, self.volume(y)));
        let chemical_change_mj_g = self.chemical_change(y);
        let capacitor_change_mj_g = 0.001 * FARADAY * y[CHARGE] * (INITIAL_V + potential(y)) * 0.5;
        let reservoir_work_mj_g = 0.001 * RT * y[RESERVOIR_WORK];
        let dissipation_mj_g = 0.001 * RT * y[DISSIPATED];
        let pump_work_mj_g = self.cell.map(|_| cell::pump_work(y));
        let energy_residual_mj_g = reservoir_work_mj_g
            - pump_work_mj_g.unwrap_or(0.)
            - carbon.as_ref().map_or(0.0, |c| c.receiver_work_mj_g)
            - chemical_change_mj_g
            - capacitor_change_mj_g
            - dissipation_mj_g;
        if !energy_residual_mj_g.is_finite() || energy_residual_mj_g.abs() > 1e-4 {
            return Err(TrialError::Invariant(format!(
                "energy residual {energy_residual_mj_g} mJ/g exceeds 1e-4 mJ/g"
            )));
        }
        Ok(Ledger {
            carbon,
            max_balance_error_umol_g,
            initial_umol_g,
            amounts_umol_g,
            reservoir_changes_umol_g: inventory(y, FINITE..COUNT),
            net_extents_umol_g: extents(0),
            absolute_extents_umol_g: extents(n),
            capacity_umol_g_s: self.reactions.iter().map(|r| (r.id, r.capacity)).collect(),
            inward_charge_umol_g: y[CHARGE],
            chemical_change_mj_g,
            capacitor_change_mj_g,
            reservoir_work_mj_g,
            dissipation_mj_g,
            pump_work_mj_g,
            energy_residual_mj_g,
            mg_atp_umol_g,
            immobile_umol_g,
        })
    }
}

pub(super) struct Dynamics<'a> {
    pub(super) network: &'a Network,
    pub(super) model: &'a Model,
    pub(super) scenario: Scenario,
}

impl Dynamics<'_> {
    /// Re-evaluate at the accepted state. Neither a last solver stage nor
    /// a differenced display sample is an instantaneous reaction rate.
    pub(super) fn rates(&self, time_s: f64, y: &[f64]) -> Result<Rates, TrialError> {
        let mut dy = vec![0.; y.len()];
        self.rhs(time_s, y, &mut dy)?;
        let mut rates = Rates::default();
        for (reaction, &rate) in self.network.reactions.iter().zip(&dy[EXTENTS..]) {
            rates.add(reaction.id, rate);
        }
        if !rates.lower.finite() {
            return Err(TrialError::Invariant(format!(
                "nonfinite lower rates at {time_s} s, {:?} µmol/g/s",
                rates.lower
            )));
        }
        if !rates.net().is_finite() || !rates.uptake.is_finite() {
            return Err(TrialError::Invariant(format!(
                "nonfinite ATP supply at {time_s} s, {rates:?} µmol/g/s"
            )));
        }
        Ok(rates)
    }
}

impl System for Dynamics<'_> {
    fn rhs(&self, time_s: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        let net = self.network;
        dy.fill(0.0);
        let mut x = [1.0; COUNT];
        let volume = net.volume(y);
        for i in 0..FINITE {
            if net.initial[i] > 0.0 {
                x[i] = y[i] / net.initial[i] / volume;
            }
        }
        for &(site, free0) in &net.binding {
            if free0 > 0. {
                x[site.pool as usize] = site.free_at(y, volume) / free0 / volume;
            }
        }
        if self.scenario == Scenario::Interruption {
            x[Pool::BathGlucose as usize] = net
                .glucose(self.model, time_s)
                .map_err(|e| TrialError::Domain(e.to_string()))?
                / net.glucose_ref;
        }
        let mut cell = net
            .cell
            .map(|_| cell::Trial::prepare(net, y, &mut x))
            .transpose()?;
        let response = if let Some(i) = net.lag {
            let r = x[Pool::BathGlucose as usize];
            let target = (2.0 * r / (1.0 + r)).min(1.0);
            dy[i] = (target - y[i]) / 30.0;
            y[i]
        } else {
            1.0
        };
        let rna_activity = if let Some(cycle) = net.cycle {
            cycle.stock(y)? / RNA_INITIAL
        } else {
            1.
        };
        let pfk = net.pfk.multiplier(x[Pool::Glucose as usize], y, dy);
        let voltage = potential(y);
        for (j, r) in net.reactions.iter().enumerate() {
            if let Some(state) = &cell {
                state.localize(r.id, &mut x);
            }
            let (mut rate, mut loss) =
                r.rate(&x, voltage, net.glucose_ref, rna_activity, net.supply)?;
            let mut modulation = match net.cycle {
                _ if cell.is_some() && r.id == "D03" => 1.,
                Some(cycle) => cycle.modulation(r.id, &x, response),
                None if r.id == "D03" => 0.5 + 0.5 * response,
                None => 1.,
            };
            if net.gate_transfer && r.id == "transfer.Glc.c" {
                let a = x[Pool::Atp as usize];
                modulation *= 2. * a / (1. + a);
            }
            if r.id == "G03" {
                modulation *= pfk;
            }
            if let Some(state) = &mut cell {
                modulation *= state.modulation(r.id, rate, loss)?;
            }
            rate *= modulation;
            loss *= modulation;
            for t in &r.terms {
                dy[t.pool as usize] += f64::from(t.change) * rate;
            }
            dy[CHARGE] += r.inward * rate;
            dy[DISSIPATED] += loss;
            dy[EXTENTS + j] = rate;
            dy[EXTENTS + net.reactions.len() + j] = rate.abs();
        }
        if let Some(state) = cell {
            state.finish(net, y, dy)?;
        }
        for &pool in &POOLS[FINITE..] {
            let i = pool as usize;
            dy[RESERVOIR_WORK] -= dy[i] * (net.potentials[i] + x[i].ln());
        }
        Ok(())
    }

    fn validate(&self, _time_s: f64, y: &[f64]) -> Result<(), TrialError> {
        self.network.residual(y).map(|_| ())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::hypothesis::Allocation;

    #[test]
    fn no_sustained_work_without_chemical_or_electrical_drive() -> Result<(), crate::Error> {
        let study = crate::Study::bundled()?;
        let mut net = Network::compile(&study.0, Stage::M3, Allocation::Reference)?;
        for r in &mut net.reactions {
            r.chemical_rt = 0.0;
            let (rate, dissipation) =
                r.rate(&[1.0; COUNT], 0.0, net.glucose_ref, 1.0, net.supply)?;
            assert_eq!((rate, dissipation), (0.0, 0.0), "{}", r.id);
        }
        Ok(())
    }

    #[test]
    fn synthesis_reverses_independently_of_export() -> Result<(), Box<dyn std::error::Error>> {
        let study = crate::Study::bundled()?;
        let net = Network::compile(&study.0, Stage::M2, Allocation::Reference)?;
        let find = |id: &str| {
            net.reactions
                .iter()
                .find(|r| r.id == id)
                .ok_or("missing reaction")
        };
        let synth = find("W05")?;
        let aac = find("W06")?;
        let x = [1.0; COUNT];
        let stall = -synth.chemical_rt * RT / (10.0 * FARADAY);
        assert!((-0.133..-0.130).contains(&stall));
        assert!(synth.rate(&x, -0.15, net.glucose_ref, 1.0, net.supply)?.0 > 0.0);
        assert!(synth.rate(&x, -0.12, net.glucose_ref, 1.0, net.supply)?.0 < 0.0);
        assert!(aac.rate(&x, -0.12, net.glucose_ref, 1.0, net.supply)?.0 > 0.0);
        assert!(
            synth
                .rate(&x, stall, net.glucose_ref, 1.0, net.supply)?
                .0
                .abs()
                < 1e-12
        );
        Ok(())
    }

    #[test]
    fn rejects_missing_extent_and_unequal_opposing_transfers() -> Result<(), crate::Error> {
        let study = crate::Study::bundled()?;
        let net = Network::compile(&study.0, Stage::M3, Allocation::Reference)?;
        let mut state = net.start();
        state[Pool::Atp as usize] -= 0.1;
        state[Pool::Adp as usize] += 0.1;
        assert!(net.residual(&state).is_err());
        let mut state = net.start();
        state[CHARGE] += 0.1;
        assert!(net.residual(&state).is_err());
        Ok(())
    }

    #[test]
    fn changing_pgi_exchange_preserves_the_coupled_reference_cost()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = crate::Study::bundled()?;
        for plan in [onset::Plan::default(), onset::Plan::REPLAY] {
            let net = Network::onset(&study.0, plan)?;
            let reaction = |id| {
                net.reactions
                    .iter()
                    .find(|r| r.id == id)
                    .ok_or("missing glycolytic enzyme")
            };
            let pgi = reaction("G02")?;
            let pfk = reaction("G03")?;
            let cost = if plan.kinetics.pgi_near_equilibrium {
                -0.1
            } else {
                -2.
            };
            assert!((pgi.chemical_rt - cost).abs() < 1e-12);
            assert!((pgi.chemical_rt + pfk.chemical_rt + 6.).abs() < 1e-12);
        }
        Ok(())
    }

    #[test]
    fn lower_plans_preserve_path_cost_and_all_m8_reference_rates()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = crate::Study::bundled()?;
        let initial = |network: &Network| -> Result<_, TrialError> {
            let y = network.start();
            let mut dy = vec![0.; y.len()];
            let dynamics = Dynamics {
                network,
                model: &study.0,
                scenario: Scenario::Interruption,
            };
            dynamics.rhs(0., &y, &mut dy)?;
            Ok(network
                .reactions
                .iter()
                .zip(&dy[EXTENTS..])
                .map(|(r, &v)| (r.id, v))
                .collect::<BTreeMap<_, _>>())
        };
        let reference = initial(&Network::onset(&study.0, onset::Plan::REPLAY)?)?;
        let mut seen = Vec::new();
        for plan in lower::Plan::design() {
            assert!(!seen.contains(&plan));
            seen.push(plan);
            let net = Network::lower(&study.0, plan)?;
            let cost: f64 = net
                .reactions
                .iter()
                .filter(|r| matches!(r.id, "G06" | "G07" | "G08" | "G09" | "G10"))
                .map(|r| r.chemical_rt)
                .sum();
            assert!((cost + 16.).abs() < 1e-12, "{plan:?}");
            let rates = initial(&net)?;
            assert_eq!(rates.len(), reference.len());
            for (id, expected) in &reference {
                assert!((rates[id] - expected).abs() < 1e-12, "{plan:?} {id}");
            }
        }
        assert_eq!(seen.len(), 16);
        Ok(())
    }

    #[test]
    fn lower_occupancy_preserves_local_stall_and_flux_direction()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = crate::Study::bundled()?;
        let net = Network::lower(&study.0, lower::Plan::REPLAY)?;
        for (id, pool) in [
            ("F01", Pool::Pyruvate),
            ("T02", Pool::PyruvateM),
            ("W01", Pool::NadhM),
            ("W02", Pool::Nadh),
        ] {
            let r = net
                .reactions
                .iter()
                .find(|r| r.id == id)
                .ok_or("missing reaction")?;
            assert_eq!(r.occupancy, Some(pool), "{id}");
            // Only this substrate differs from unity, so stall occurs at exp(ΔG₀/RT).
            let stall = r.chemical_rt.exp();
            for activity in [stall / 2., stall, 2.] {
                let mut x = [1.; COUNT];
                x[pool as usize] = activity;
                let (v, loss) = r.rate(&x, INITIAL_V, net.glucose_ref, 1., net.supply)?;
                if activity == stall {
                    assert_eq!((v, loss), (0., 0.), "{id}");
                } else {
                    assert!(v * (activity - stall) > 0. && loss > 0., "{id}");
                    let bare = r.capacity * (activity - stall) / (2. + activity);
                    let ratio = 4. * (2. + activity) / (2. + 10. * activity);
                    assert!((v / bare - ratio).abs() < 1e-12, "{id}");
                }
            }
        }
        Ok(())
    }

    #[test]
    fn lower_sample_rates_close_instantaneous_pool_derivatives()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = crate::Study::bundled()?;
        let mut run = study.start(Stage::M9, Scenario::Interruption)?;
        for t in [10, 130] {
            while run.seconds < t {
                run.advance()?;
            }
            let sample = run.sample()?;
            let y = run.solver.state();
            let mut dy = vec![0.; y.len()];
            run.dynamics().rhs(f64::from(t), y, &mut dy)?;
            let d = |p: Pool| dy[p as usize];
            let pgk = sample.pgk_umol_g_s.ok_or("missing PGK")?;
            let pyk = sample.pyk_umol_g_s.ok_or("missing PYK")?;
            let consumed = sample
                .pyruvate_consumption_umol_g_s
                .ok_or("missing pyruvate consumption")?;
            let produced = sample
                .nadh_production_umol_g_s
                .ok_or("missing NADH production")?;
            let oxidized = sample
                .nadh_oxidation_umol_g_s
                .ok_or("missing NADH oxidation")?;
            assert!((d(Pool::Pg2) + d(Pool::Pg3) + d(Pool::Pep) - (pgk - pyk)).abs() < 1e-12);
            assert!((d(Pool::Pyruvate) + d(Pool::PyruvateM) - (pyk - consumed)).abs() < 1e-12);
            assert!((d(Pool::Nadh) + d(Pool::NadhM) - (produced - oxidized)).abs() < 1e-12);
        }
        Ok(())
    }
}
