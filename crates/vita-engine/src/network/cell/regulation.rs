//! Regulatory signals are dimensionless activity proxies. None is a second
//! ATP or nucleotide inventory. Values are evaluated only on solver trials.
use super::{COUNT, Network, Pool, State, TrialError, spatial, volume};
use serde::Serialize;

pub(super) const PACKET_ATOMS: f64 = 100_000.;
pub(super) const PACKETS_PER_C: f64 =
    6.02214076e17 * (super::INITIAL_MASS_PG * 1e-12) / PACKET_ATOMS;
pub(super) const MOTORS: f64 = 512.;
pub(super) const RIBOSOMES: f64 = 200_000.;

#[derive(Debug, Clone, Copy, Serialize)]
pub(in crate::network) struct Plan {
    pub(super) pump_delay: bool,
    pub(super) translation_delay: bool,
    pub(super) secretion_delay: bool,
    pub(super) lag_scale: f64,
    pub(super) t6p_ki_mm: f64,
    pub(super) oxygen_half_um: f64,
    pub(super) deamination_scale: f64,
}
impl Plan {
    pub(super) const REFERENCE: Self = Self {
        pump_delay: true,
        translation_delay: true,
        secretion_delay: true,
        lag_scale: 1.,
        t6p_ki_mm: 0.07,
        oxygen_half_um: 1.,
        deamination_scale: 1.,
    };
    pub(super) fn factors() -> impl Iterator<Item = Self> {
        (0..8).map(|i| Self {
            pump_delay: i & 1 != 0,
            translation_delay: i & 2 != 0,
            secretion_delay: i & 4 != 0,
            ..Self::REFERENCE
        })
    }
    pub(super) fn sensitivity() -> impl Iterator<Item = Self> {
        (0..16).map(|i| Self {
            // Published inhibition constants for Hxk2 and Hxk1 bracket
            // the transferred lumped yeast-model value.
            t6p_ki_mm: if i & 8 == 0 { 0.04 } else { 0.20 },
            lag_scale: if i & 1 == 0 { 0.5 } else { 2. },
            oxygen_half_um: if i & 2 == 0 { 0.5 } else { 2. },
            deamination_scale: if i & 4 == 0 { 0.5 } else { 2. },
            ..Self::REFERENCE
        })
    }
}
impl State {
    pub(super) fn check_signals(&self) -> Result<(), TrialError> {
        for (name, value) in [
            ("Snf1", self.snf1),
            ("PKA", self.pka),
            ("TORC1", self.torc1),
            ("ribosome occupancy", self.loaded),
            ("Pma1", self.pump_signal),
            ("V-ATPase assembly", self.vac_assembly),
            ("secretion", self.secretory_signal),
            ("Myo2 occupancy", 2. * self.transit * PACKETS_PER_C / MOTORS),
        ] {
            if !(-1e-10..=1.0000000001).contains(&value) {
                return Err(TrialError::Invariant(format!(
                    "{name} fraction {value} outside [0,1]"
                )));
            }
        }
        Ok(())
    }
}

pub(super) struct Feedback {
    pub(super) ports: [f64; 4],
    pub(super) plan: Plan,
    hxk: f64,
    oxidase: f64,
    deamination: f64,
}

pub(super) fn matrix_ph(y: &[f64]) -> f64 {
    7.5 - y[Pool::ProtonM as usize] / 30.
}

impl Feedback {
    pub(super) fn prepare(
        net: &Network,
        y: &[f64],
        x: &mut [f64; COUNT],
        s: &State,
        ds: &mut State,
        stress: f64,
    ) -> Result<Self, TrialError> {
        let plan = net
            .regulation
            .ok_or_else(|| TrialError::Invariant("missing regulation plan".into()))?;
        let fields = spatial::Fields::read(y);
        fields.check()?;
        let ports = fields.activities(net, volume(y));
        let lag = plan.lag_scale;
        let glucose = 1. - stress;
        let energy = x[Pool::Atp as usize];
        let deficit = (1. - energy).clamp(0., 1.);
        let hunger = stress.max(deficit);
        ds.snf1 = (hunger - s.snf1) / (30. * lag);
        ds.pka = (glucose - s.pka) / (12. * lag);
        ds.torc1 = (glucose * (1. - 0.6 * s.snf1) - s.torc1) / (45. * lag);
        ds.pump_signal = (s.pka - s.pump_signal) / (35. * lag);
        ds.secretory_signal = (s.torc1 - s.secretory_signal) / (60. * lag);
        let initiation = (0.25 * s.pka + 0.75 * s.torc1) * (1. - 0.8 * s.snf1);
        // Free subunits load, elongating ones run off. At unit inputs 80% load.
        ds.loaded = (4. * initiation * (1. - s.loaded) - s.loaded) / (60. * lag);
        let ph = matrix_ph(y);
        if !(4.0..=10.).contains(&ph) {
            return Err(TrialError::Domain(format!(
                "pH.m {ph} outside buffer domain"
            )));
        }
        x[Pool::ProtonM as usize] = 10_f64.powf(7.5 - ph);
        // Replace G01's unit-scale T6P term with an apparent Ki under the
        // 2 mL/g0 accessible-water hypothesis. Normalize at initial activity.
        let t = x[Pool::T6p as usize];
        let k = net.initial[Pool::T6p as usize] / (2. * plan.t6p_ki_mm);
        let hxk = (1. + k) * (1. + t) / (2. * (1. + k * t));
        // Apparent whole-respiration affinity transferred to W04, with
        // 0.25 µmol/g0 in 0.25 mL/g0 of matrix water at baseline.
        let o = x[Pool::OxygenM as usize];
        let half = plan.oxygen_half_um / (1000. * net.initial[Pool::OxygenM as usize] / 0.25);
        let oxidase = (1. + half) / (o + half);
        let deamination = 1. + (plan.deamination_scale - 1.) * s.snf1;
        Ok(Self {
            plan,
            ports,
            hxk,
            oxidase,
            deamination,
        })
    }
    pub(super) fn modulate(&self, id: &str, s: &State) -> f64 {
        // Mobility multiplies both directions so the thermodynamic stall
        // point cannot move when a signal changes.
        match id {
            "G01" => self.hxk,
            "W04" => self.oxidase,
            "R02" => self.deamination,
            "S05" | "S07" => 1. + 0.4 * s.snf1,
            "U01" => 0.5 + 0.5 * s.torc1,
            _ => 1.,
        }
    }
}
