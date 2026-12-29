//! Reduced constitutive hypotheses. Thermal work is in RT per molecule,
//! currents in µmol of positive charge per gram initial dry mass per s.
use super::super::{FARADAY, RT};
use super::{
    BUD_VOLUME, GENOME, INITIAL_VOLUME, MEMBRANE_FRACTION, Network, PROTEIN, Pool, RESERVE,
    STEPS_PER_C, State, Trial, TrialError, particles,
};

const CYT_BUFFER: f64 = 70.; // µmol H / (g0 pH)
const VAC_BUFFER: f64 = 16.;
const SURFACE_V: f64 = -0.12;
const VAC_V: f64 = 0.025; // lumen relative to cytosol
const K0: f64 = 500.; // µmol/g0
const LOG10: f64 = std::f64::consts::LN_10;
const PUMP_SHARE: f64 = 0.14;
const VAC_SHARE: f64 = 0.06;
const MAINTENANCE: f64 = 0.25;
const BUILD_SHARE: f64 = 1. - MAINTENANCE - PUMP_SHARE - VAC_SHARE;
const TRANSLATION_COST: f64 = 4. / 4.5; // ATP equivalents / protein carbon
const PACKAGING_COST: f64 = 2.;
const DNA_COST: f64 = 0.4;
const REPAIR_COST: f64 = 0.25;
const MEMBRANE_AREA: f64 = 0.055; // µm² per µmol lipid C/g0
const PRESSURE: f64 = 0.4; // MPa

pub(super) struct Ions {
    pub(super) ph: f64,
    pub(super) vac_ph: f64,
    pub(super) surface_v: f64,
    pub(super) vac_v: f64,
    pub(super) k: f64,
}

impl Ions {
    pub(super) fn new(s: &State, y: &[f64]) -> Result<Self, TrialError> {
        let v = s.volume / INITIAL_VOLUME;
        let exported = s.pma - s.surface_return;
        let stored = 2. * s.vat - s.vac_return;
        let ph = 7. - (y[Pool::Proton as usize] - exported - stored) / CYT_BUFFER;
        let vac_ph = 5.6 - stored / VAC_BUFFER;
        let k = K0 + s.potassium;
        // dQ/dt is the *net* current. Each membrane has its own
        // capacitor, independent of the mitochondrial CHARGE coordinate.
        let surface_v = (SURFACE_V + 0.8 * (s.potassium - exported)) / v.powf(2. / 3.);
        let vac_v = (VAC_V + 0.6 * stored) / v.powf(2. / 3.);
        if !(4.0..=9.).contains(&ph)
            || !(3.0..=9.).contains(&vac_ph)
            || k <= 0.
            || !surface_v.is_finite()
            || !vac_v.is_finite()
        {
            return Err(TrialError::Domain(format!(
                "buffer domain pH.c={ph}, pH.v={vac_ph}, K.c={k} µmol/g0, ψ.c={surface_v} V, ψ.v={vac_v} V"
            )));
        }
        Ok(Self {
            ph,
            vac_ph,
            surface_v,
            vac_v,
            k,
        })
    }
    // Electrochemical costs for pumping one proton, in RT.
    fn drives(&self) -> (f64, f64) {
        (
            (self.ph - 5.) * LOG10 - self.surface_v * FARADAY / RT,
            (self.ph - self.vac_ph) * LOG10 + self.vac_v * FARADAY / RT,
        )
    }
}

impl State {
    pub(super) fn turgor(&self) -> f64 {
        (PRESSURE + 12. * (self.volume / INITIAL_VOLUME - 1. - self.wall_growth)).max(0.)
    }
    pub(super) fn area(&self) -> f64 {
        self.lipid * MEMBRANE_AREA
    }
}

impl Trial {
    pub(super) fn allocate(&mut self, available: f64, loss: f64) -> Result<f64, TrialError> {
        let s = &self.s;
        let d = &mut self.ds;
        let v = s.volume / INITIAL_VOLUME;
        let (pm, vac) = self.ions.drives();
        let drive = if available > 0. { loss / available } else { 0. };
        // D03 is the shared hydrolysis event. Adding the H transport gives
        // D01/D02 stoichiometry. A pump cannot run uphill past ATP stall.
        let gate = |cost: f64| ((drive - cost) / 3.).clamp(0., 1.);
        let energized = self.mg * 1.2 / (0.2 + self.mg);
        let delayed = self.feedback.as_ref().map(|f| f.plan);
        let pump_stress = if delayed.is_some_and(|p| p.pump_delay) {
            1. - s.pump_signal
        } else {
            self.stress
        };
        d.pma = PUMP_SHARE * available * gate(pm) * (1. - 0.55 * pump_stress);
        let disassembly = if delayed.is_some_and(|p| p.pump_delay) {
            1. - s.vac_assembly
        } else {
            self.stress
        };
        d.vat = VAC_SHARE * available * gate(2. * vac) * (1. - 0.75 * disassembly);
        d.pump_work = d.pma * pm + 2. * d.vat * vac;
        if d.pump_work > (d.pma + d.vat) * drive + 1e-10 {
            return Err(TrialError::Invariant(format!(
                "pump load {} above D03 drive {drive} RT/ATP",
                d.pump_work
            )));
        }
        let pm0 = 2. * LOG10 - SURFACE_V * FARADAY / RT;
        let vac0 = 1.4 * LOG10 + VAC_V * FARADAY / RT;
        d.surface_return = self.reference_hydrolysis * PUMP_SHARE * pm / pm0;
        d.vac_return = 2. * self.reference_hydrolysis * VAC_SHARE * vac / vac0;
        d.potassium = -0.08
            * ((self.ions.k / K0 / v).ln() + (self.ions.surface_v - SURFACE_V) * FARADAY / RT);
        d.adaptation = (self.stress - s.adaptation) / 45.;
        d.basal = available * MAINTENANCE;

        // Request all non-pump work before scaling it by the one available
        // growth budget. Translation reads the U01/U02 RNA residue stock.
        let reserve = 2. * s.reserve / (RESERVE + s.reserve);
        let synthesis = reserve * energized * (1. - 0.7 * s.adaptation);
        let translation = 0.61
            * self.expression
            * if delayed.is_some_and(|p| p.translation_delay) {
                reserve * energized * s.loaded / 0.8
            } else {
                synthesis
            };
        let package = 0.30
            * if delayed.is_some_and(|p| p.secretion_delay) {
                reserve * energized * (0.3 + 0.7 * s.secretory_signal)
            } else {
                synthesis
            };
        let transport = s.transit * energized / 4.;
        let repair = s.damaged * energized / 180.;
        // Buffer a small excess of nucleotide carbon. Only a full template
        // permits segregation. Excess remains in the precursor inventory.
        let replication = 0.016 * synthesis * ((GENOME + 0.01 - s.dna) * 100.).clamp(0., 1.);
        let request = translation * TRANSLATION_COST
            + package * PACKAGING_COST
            + transport * STEPS_PER_C
            + repair * REPAIR_COST
            + replication * DNA_COST;
        let paid = if request > 0. {
            (BUILD_SHARE * available / request).min(1.)
        } else {
            0.
        };
        let translated = translation * paid;
        let packed = package * paid;
        let arrived = transport * paid;
        d.dna = replication * paid;
        d.repaired = repair * paid;
        d.translation = translated * TRANSLATION_COST;
        d.secretion = packed * PACKAGING_COST;
        d.replication = d.dna * DNA_COST;
        d.repair = d.repaired * REPAIR_COST;
        d.motor = arrived * STEPS_PER_C;
        // Independent carbon balances for protein turnover, cargo and DNA.
        let insult = self.stress * (1. - 0.8 * s.adaptation) + (1. - energized).max(0.);
        let damage = s.protein * (0.0000005 + 0.00002 * insult);
        let discarded = s.damaged / 900.;
        let renewal = 0.055 * s.protein / PROTEIN;
        d.turned_over = renewal + discarded;
        d.protein = translated - damage + d.repaired - renewal;
        d.damaged = damage - discarded - d.repaired;
        let mut launched = s.golgi / 3.;
        if delayed.is_some() {
            use super::regulation::{MOTORS, PACKETS_PER_C};
            let unbound = (MOTORS / (2. * PACKETS_PER_C) - s.transit).max(0.);
            launched = launched.min(unbound);
        }
        d.golgi = packed - launched;
        d.transit = launched - arrived;
        d.fused = s.docked / 2.;
        d.docked = arrived - d.fused;
        d.recycled = s.lipid * energized / 900.;
        d.lipid = MEMBRANE_FRACTION * d.fused - d.recycled;
        d.wall = (1. - MEMBRANE_FRACTION) * d.fused;
        d.reserve += d.turned_over + d.recycled - translated - packed - d.dna;
        Ok(if available > 0. {
            d.paid() / available
        } else {
            0.
        })
    }

    pub(super) fn mechanics(&mut self, y: &[f64], net: &Network) {
        let s = &self.s;
        let turgor = s.turgor();
        let v = s.volume / INITIAL_VOLUME;
        // Osmotic background and bath are matched at t=0. 15 pg / 45 fL
        // gives 1/3 mM per µmol/g0 before dilution.
        let solutes = particles(net, y, v) - particles(net, &net.initial, 1.)
            + s.potassium
            + (s.reserve - RESERVE) / 6.;
        let osmotic = (1. + RT * solutes / 3_000_000.) / v - 0.6;
        self.ds.volume = 0.8 * (osmotic - turgor);
        // Spherical bud dV/dA = r/2. Wall loosening needs turgor above
        // yield and both membrane area and wall material already delivered.
        let radius = (3. * BUD_VOLUME / (4. * std::f64::consts::PI)).cbrt();
        let capacity = (s.area() * radius / 2.).min(0.022 * s.wall) / INITIAL_VOLUME;
        self.ds.wall_growth = (capacity - s.wall_growth).max(0.) * (turgor - 0.18).max(0.) / 8.;
    }
}
