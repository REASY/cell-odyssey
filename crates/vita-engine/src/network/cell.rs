//! A single pre-budded cell sharing the adaptive M9 trial. All extensions
//! use amounts per gram of *initial* dry mass. Only the report rescales.
mod physiology;
mod regulation;
pub(super) mod spatial;
use regulation::Feedback;
pub(in crate::network) use regulation::Plan;
mod report;
pub use report::{
    CellReport, LineageReport, LiveCell, MotionSample, Population, PopulationReport,
    RegulationReport, SceneFrame, SceneStream,
};

use super::{COUNT, EXTENTS, FINITE, MAGNESIUM, Network, Pool, RESERVOIR_WORK};
use crate::{Error, RESTART};
use serde::Serialize;
use vita_solver::TrialError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CellExperiment {
    Control,
    Interruption,
    Starvation,
    Refeed,
}

impl std::str::FromStr for CellExperiment {
    type Err = Error;
    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "control" => Ok(Self::Control),
            "interruption" => Ok(Self::Interruption),
            "starvation" => Ok(Self::Starvation),
            "refeed" => Ok(Self::Refeed),
            _ => Err(Error::InvalidCellExperiment {
                value: value.chars().take(64).collect(),
            }),
        }
    }
}

impl CellExperiment {
    pub(super) fn synthetic_bath(self, t: f64, baseline: f64) -> Option<f64> {
        match self {
            Self::Control | Self::Interruption => None,
            Self::Starvation | Self::Refeed => {
                // A strictly positive activity keeps reservoir work defined.
                let low = |s: f64| 0.01 + 0.99 * (-s / 12.).exp();
                let restart = f64::from(RESTART);
                let ratio = if self == Self::Refeed && t > restart {
                    1. - (1. - low(restart)) * (-(t - restart) / 12.).exp()
                } else {
                    low(t)
                };
                Some(baseline * ratio)
            }
        }
    }
}

// The declaration owns the private solver layout, including its initial values.
// Each trial derivative is zero-initialized. The solver alone integrates it.
macro_rules! coordinates {
    ($($field:ident:$initial:expr),+ $(,)?) => {
        #[derive(Default,Clone,Copy)]
        struct State { $($field:f64),+ }
        pub(super) const SLOTS:usize=[$(stringify!($field)),+].len();
        impl State {
            fn read(y:&[f64])->Self {
                let mut i=y.len()-SLOTS;
                $(let $field=y[i]; i+=1;)+
                debug_assert_eq!(i,y.len());
                Self{$($field),+}
            }
            fn write(&self,dy:&mut [f64]){
                let start=dy.len()-SLOTS;
                dy[start..].copy_from_slice(&[$(self.$field),+]);
            }
        }
        pub(super) fn initialize(y:&mut Vec<f64>){
            let glucose=y[Pool::Glucose as usize]/3.;
            y.extend_from_slice(&[$($initial),+]);
            let mut initial=State::read(y);
            initial.outer=glucose;
            initial.middle=glucose;
            initial.write(y);
        }
    }
}

const INITIAL_MASS_PG: f64 = 15.;
const PROTEIN: f64 = 20_000.; // µmol C/g0
const RESERVE: f64 = 40.;
const GENOME: f64 = 26.6; // µmol C/g0 per haploid genome
const REPLICATED: f64 = 0.84;
const DRY_C: f64 = 40_000.;
const INITIAL_VOLUME: f64 = 45.; // fL
const BUD_VOLUME: f64 = 12.; // fL
const MEMBRANE_FRACTION: f64 = 0.4;
const STEPS_PER_C: f64 = 112. / regulation::PACKET_ATOMS; // two motors × 56 steps / packet C
coordinates! {
    snf1:0.,pka:1.,torc1:1.,loaded:0.8,pump_signal:1.,vac_assembly:1.,secretory_signal:1.,
    outer:0.,middle:0.,outer_to_middle:0.,middle_to_inner:0.,
    // Proton pump and passive return extents, potassium into cytosol
    pma:0.,vat:0.,surface_return:0.,vac_return:0.,potassium:0.,
    pump_work:0.,volume_work:0.,diffusion_loss:0.,
    // Hydrolysis allocations other than the two pumps
    basal:0.,motor:0.,secretion:0.,translation:0.,repair:0.,replication:0.,
    // Carbon in reserve, assembled molecules, and secretory pathway
    reserve:RESERVE,protein:PROTEIN,damaged:0.,golgi:0.,transit:0.,docked:0.,
    lipid:0.,wall:0.,recycled:0.,fused:0.,dna:GENOME*REPLICATED,
    turned_over:0.,repaired:0.,adaptation:0.,wall_growth:0.,volume:INITIAL_VOLUME,
}

pub(super) fn pump_work(y: &[f64]) -> f64 {
    0.001 * super::RT * State::read(y).pump_work
}

pub(super) fn volume(y: &[f64]) -> f64 {
    State::read(y).volume / INITIAL_VOLUME
}

fn particles(net: &Network, y: &[f64], v: f64) -> f64 {
    let mut total = y[..FINITE].iter().sum::<f64>();
    for &(site, _) in &net.binding {
        // Free ligand + occupied sites + empty sites.
        total += site.sites + site.free_at(y, v) - y[site.pool as usize];
    }
    total
}

impl State {
    fn glucose(&self, y: &[f64]) -> [f64; 3] {
        [
            self.outer,
            self.middle,
            y[Pool::Glucose as usize] - self.outer - self.middle,
        ]
    }
    fn carbon(&self) -> f64 {
        self.reserve
            + self.protein
            + self.damaged
            + self.golgi
            + self.transit
            + self.docked
            + self.lipid
            + self.wall
            + self.dna
    }
    fn incorporated(&self) -> f64 {
        self.protein + self.damaged - PROTEIN + self.lipid + self.wall + self.dna
            - GENOME * REPLICATED
    }
    fn paid(&self) -> f64 {
        self.pma
            + self.vat
            + self.basal
            + self.motor
            + self.secretion
            + self.translation
            + self.repair
            + self.replication
    }
}

// Replace the uniform glucose mixing term. All aqueous pools in this
// reduced geometry expand with the same relative accessible volume.
pub(super) fn mixing_correction(net: &Network, y: &[f64]) -> f64 {
    if net.regulation.is_some() {
        return spatial::Fields::read(y).entropy() - particles(net, y, volume(y)) * volume(y).ln();
    }
    let total = y[Pool::Glucose as usize];
    let segregation = State::read(y)
        .glucose(y)
        .iter()
        .map(|n| n * (3. * n / total).ln())
        .sum::<f64>();
    segregation - particles(net, y, volume(y)) * volume(y).ln()
}

pub(super) struct Trial {
    s: State,
    ds: State,
    ions: physiology::Ions,
    local: [f64; 3],
    feedback: Option<Feedback>,
    reference_hydrolysis: f64,
    mg: f64,
    expression: f64,
    activity: f64,
    stress: f64,
}

impl Trial {
    pub(super) fn prepare(
        net: &Network,
        y: &[f64],
        x: &mut [f64; COUNT],
    ) -> Result<Self, TrialError> {
        let s = State::read(y);
        let v = volume(y);
        let local = if net.regulation.is_some() {
            [1.; 3]
        } else {
            s.glucose(y)
                .map(|n| 3. * n / net.initial[Pool::Glucose as usize] / v)
        };
        if !(v > 0. && local.iter().all(|n| n.is_finite() && *n > 0.)) {
            return Err(TrialError::Domain(format!(
                "Glc.c relative activities {local:?}, volume {v} × initial"
            )));
        }
        let ions = physiology::Ions::new(&s, y)?;
        x[Pool::Proton as usize] = 10_f64.powf(7. - ions.ph);
        let i = Pool::Atp as usize;
        let site = MAGNESIUM[0];
        let mg = (y[i] - site.free_at(y, v)) / (net.initial[i] - site.free(&net.initial)) / v;
        let expression = net
            .cycle
            .ok_or_else(|| TrialError::Invariant("cell requires M9 RNA turnover".into()))?
            .stock(y)?
            / crate::homeostasis::turnover::RNA_INITIAL;
        let stress = (1. - x[Pool::BathGlucose as usize]).clamp(0., 1.);
        let mut ds = State::default();
        let feedback = net
            .regulation
            .map(|_| Feedback::prepare(net, y, x, &s, &mut ds, stress))
            .transpose()?;
        let activity = s.protein / PROTEIN;
        Ok(Self {
            s,
            ds,
            feedback,
            ions,
            local,
            reference_hydrolysis: net.reference_hydrolysis,
            mg,
            expression,
            activity,
            stress,
        })
    }

    pub(super) fn localize(&self, id: &str, x: &mut [f64; COUNT]) {
        if let Some(f) = &self.feedback {
            x[Pool::Glucose as usize] = f.ports[usize::from(id != "G00")];
            x[Pool::Oxygen as usize] = f.ports[2 + usize::from(id != "E01")];
            return;
        }
        // Every reaction with a Glc.c coefficient has exactly one site.
        x[Pool::Glucose as usize] = if id == "G00" {
            self.local[0]
        } else {
            self.local[2]
        };
    }

    pub(super) fn modulation(&mut self, id: &str, rate: f64, loss: f64) -> Result<f64, TrialError> {
        let factor = self
            .feedback
            .as_ref()
            .map_or(1., |f| f.modulate(id, &self.s));
        Ok(factor
            * match id {
                "D03" => self.allocate(rate, loss)?,
                "G00" => {
                    (self.s.volume / INITIAL_VOLUME).powf(2. / 3.) * (1. + 0.25 * self.s.adaptation)
                }
                "G01" | "G03" | "G07" | "G10" | "F01" | "T02" | "W01" | "W02" => self.activity,
                "U01" => 1. - 0.4 * self.s.adaptation,
                _ => 1.,
            })
    }

    pub(super) fn finish(
        mut self,
        net: &Network,
        y: &[f64],
        dy: &mut [f64],
    ) -> Result<(), TrialError> {
        let v = volume(y);
        let mut uptake = 0.;
        let mut allocated = 0.;
        for (j, r) in net.reactions.iter().enumerate() {
            match r.id {
                "G00" => uptake = dy[EXTENTS + j],
                "G10" => {
                    if let Some(f) = &self.feedback {
                        // Glycolytic throughput is an assembly proxy independent
                        // of the PKA arm. A stalled or reversed G10 gives no drive.
                        if net.reference_g10 <= 0. {
                            return Err(TrialError::Invariant(
                                "missing positive G10 reference for V-ATPase assembly".into(),
                            ));
                        }
                        let drive = (dy[EXTENTS + j] / net.reference_g10).clamp(0., 1.);
                        self.ds.vac_assembly =
                            (drive - self.s.vac_assembly) / (60. * f.plan.lag_scale);
                    }
                }
                "transfer.Glc.c" => allocated = 6. * dy[EXTENTS + j],
                _ => {}
            }
        }
        if self.feedback.is_some() {
            let fields = spatial::Fields::read(y);
            self.ds.diffusion_loss = fields.rates(dy, v);
            // A second, integrated check on the x-layer balances. The
            // nine links across each plane have equal conductance.
            let [a, b, c] = fields.layers();
            let transport = spatial::GLUCOSE_CONDUCTANCE / v.powf(2. / 3.);
            self.ds.outer_to_middle = transport * (a - b);
            self.ds.middle_to_inner = transport * (b - c);
        } else {
            // Three equal finite volumes. The inner amount is the exact remainder
            // of the parent Glc.c row. Diffusion has no term in the bulk balance.
            let [a, b, c] = self.local;
            let conductance = 60. * net.initial[Pool::Glucose as usize] / 3. * v.cbrt();
            let ab = conductance * (a - b);
            let bc = conductance * (b - c);
            self.ds.outer = uptake - ab;
            self.ds.middle = ab - bc;
            self.ds.outer_to_middle = ab;
            self.ds.middle_to_inner = bc;
            self.ds.diffusion_loss = ab * (a / b).ln() + bc * (b / c).ln();
        }
        // Hydrolysis work delivered across the proton ports has not been
        // dissipated in the chemical network. Account for it exactly once.
        dy[super::DISSIPATED] += self.ds.diffusion_loss - self.ds.pump_work;
        self.ds.reserve += allocated;
        self.mechanics(y, net);
        self.ds.volume_work = -particles(net, y, v) * self.ds.volume / self.s.volume;
        dy[RESERVOIR_WORK] += self.ds.volume_work;
        self.ds.write(dy);
        Ok(())
    }
}

pub(super) fn validate(net: &Network, y: &[f64]) -> Result<(), TrialError> {
    let s = State::read(y);
    let _ = physiology::Ions::new(&s, y)?;
    if net.regulation.is_some() {
        spatial::Fields::read(y).check()?;
        s.check_signals()?;
    }
    let g = if net.regulation.is_some() {
        spatial::Fields::read(y).layers()
    } else {
        s.glucose(y)
    };
    if !s.volume.is_finite()
        || s.volume <= 0.
        || g.iter().any(|&n| n <= 0. || !n.is_finite())
        || !(0.0..=1.).contains(&s.adaptation)
    {
        return Err(TrialError::Invariant(format!(
            "volume {} fL, Glc.c {g:?} µmol/g0, adaptation {}",
            s.volume, s.adaptation
        )));
    }
    for (name, n) in [
        ("reserve", s.reserve),
        ("protein", s.protein),
        ("damaged", s.damaged),
        ("Golgi", s.golgi),
        ("transit", s.transit),
        ("docked", s.docked),
        ("membrane", s.lipid),
        ("wall", s.wall),
        ("DNA", s.dna),
    ] {
        if !n.is_finite() || n < 0. {
            return Err(TrialError::Invariant(format!(
                "{name} inventory {n} µmol C/g0"
            )));
        }
    }
    let mut received = 0.;
    let mut uptake = 0.;
    let mut work = 0.;
    for (j, r) in net.reactions.iter().enumerate() {
        match r.id {
            "transfer.Glc.c" => received = 6. * y[EXTENTS + j],
            "D03" => work = y[EXTENTS + j],
            "G00" => uptake = y[EXTENTS + j],
            _ => {}
        }
    }
    let initial = net.initial[Pool::Glucose as usize] / 3.;
    for (name, residual) in [
        ("Glc.outer", g[0] - initial - uptake + s.outer_to_middle),
        (
            "Glc.middle",
            g[1] - initial - s.outer_to_middle + s.middle_to_inner,
        ),
        ("D03 hydrolysis", s.paid() - work),
        (
            "receiver carbon",
            s.carbon() - PROTEIN - RESERVE - GENOME * REPLICATED - received,
        ),
        (
            "membrane C",
            s.lipid + s.recycled - s.fused * MEMBRANE_FRACTION,
        ),
        ("wall C", s.wall - s.fused * (1. - MEMBRANE_FRACTION)),
        ("motor ATP", s.motor - STEPS_PER_C * (s.docked + s.fused)),
        (
            "secretion C",
            s.secretion / 2. - s.golgi - s.transit - s.docked - s.fused,
        ),
        (
            "protein C",
            s.protein + s.damaged + s.turned_over - PROTEIN - s.translation * 4.5 / 4.,
        ),
        (
            "genome C",
            s.dna - GENOME * REPLICATED - s.replication / 0.4,
        ),
    ] {
        if !residual.is_finite() || residual.abs() > 1e-7 {
            return Err(TrialError::Balance {
                pool: name,
                residual,
                units: "µmol/g0",
                tolerance: 1e-7,
            });
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{RecoveryPlan, Study};
    use vita_solver::System;

    #[test]
    fn glucose_entry_has_one_site_and_diffusion_redistributes_without_creation() -> Result<(), Error>
    {
        let study = Study::bundled()?;
        let mut net = Network::recovery(&study.0, RecoveryPlan::COUPLED)?;
        net.cell = Some(CellExperiment::Control);
        let system = super::super::Dynamics {
            network: &net,
            model: &study.0,
            scenario: crate::Scenario::Control,
        };
        let mut y = net.start();
        let mut dy = vec![0.; y.len()];
        system.rhs(0., &y, &mut dy)?;
        let initial = State::read(&dy);
        assert!(initial.outer_to_middle.abs() < 1e-12 && initial.middle_to_inner.abs() < 1e-12);
        assert!((initial.outer + dy[Pool::BathGlucose as usize]).abs() < 1e-12);
        // Hold the aggregate inventory fixed while moving glucose to the surface.
        let mut pulse = State::read(&y);
        pulse.outer *= 1.5;
        pulse.write(&mut y);
        system.rhs(0., &y, &mut dy)?;
        let flux = State::read(&dy);
        assert!(flux.outer_to_middle > 0. && flux.middle_to_inner > 0. && flux.diffusion_loss > 0.);
        let core = dy[Pool::Glucose as usize] - flux.outer - flux.middle;
        let mut interior = 0.;
        for (r, &rate) in net.reactions.iter().zip(&dy[EXTENTS..]) {
            interior += match r.id {
                "S05" => 2. * rate,
                "G01" | "transfer.Glc.c" => -rate,
                _ => 0.,
            };
        }
        assert!((core - interior - flux.middle_to_inner).abs() < 1e-12);
        assert!(mixing_correction(&net, &y) > 0.);
        Ok(())
    }

    #[test]
    fn pump_stall_and_motor_starvation_do_not_create_work() -> Result<(), Box<dyn std::error::Error>>
    {
        let study = Study::bundled()?;
        let mut net = Network::recovery(&study.0, RecoveryPlan::COUPLED)?;
        net.cell = Some(CellExperiment::Control);
        let y = net.start();
        let mut trial = Trial::prepare(&net, &y, &mut [1.; COUNT])?;
        trial.s.transit = 5.;
        // A weakly driven hydrolysis event cannot support either gradient.
        let demand = trial.modulation("D03", 1., 0.01)?;
        assert!((0.0..=1.).contains(&demand));
        assert_eq!((trial.ds.pma, trial.ds.vat), (0., 0.));
        assert!(trial.ds.motor > 0. && trial.ds.docked > 0.);
        trial.ds = State::default();
        trial.mg = 0.;
        assert_eq!(trial.modulation("D03", 0., 0.)?, 0.);
        assert_eq!(trial.ds.docked, 0.);
        assert_eq!(trial.ds.paid(), 0.);
        Ok(())
    }
}
