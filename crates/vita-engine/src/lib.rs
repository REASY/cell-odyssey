//! InnerCosmos R1. A host can run the frozen experiment, but cannot edit an
//! accepted inventory, bypass the matrix audit, or spend a display value.
mod carbon;
mod field;
mod homeostasis;
mod hypothesis;
mod life;
mod lower;
mod network;
mod onset;
mod purine;
mod supply;
mod validation;

use hypothesis::{Allocation, FINITE, Pool};
use network::{Dynamics, Network};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::rc::Rc;
use thiserror::Error;
use vita_model::{AuditError, Model, ModelError};
use vita_solver::{Checkpoint, Options, Progress, Solver, SolverError, Stats, System, TrialError};

pub use field::{FieldControls, FieldError, FieldReport, Tracer};
pub use homeostasis::Homeostasis;
pub use life::{Environment, Life, LifeError, LifePhase, LifeSample};
pub use lower::Plan as LowerPlan;
pub use network::{
    CellExperiment, CellReport, Ledger, LineageReport, LiveCell, MotionSample, Population,
    PopulationReport, ReactionInfo, RegulationReport, SceneFrame, SceneStream,
};
pub use onset::Plan as OnsetPlan;
pub use supply::Plan as SupplyPlan;
pub use validation::{
    Calibration, Comparison, Lower, Observation, Onset, Recovery, RecoveryPlan, Supply,
};
pub use vita_model::AuditReport;
pub use vita_solver::Verification;

const MATRIX: &[u8] = include_bytes!("../../../docs/science/data/r1-stoichiometry.tsv");
const OBSERVATIONS: &[u8] = include_bytes!("../../../docs/science/data/r1-observations.tsv");
const END: u32 = 540;
const RESTART: u32 = 120;
pub const HYPOTHESIS: &str = "r1-f1-illustrative-v1";
pub const EVIDENCE: &str = "Uncalibrated fixed-dry-mass hypothesis. Retrospective comparison only.";

#[derive(Debug, Error, Serialize)]
#[serde(tag = "code")]
pub enum Error {
    #[error("the R1 audit failed: {cause}")]
    AuditFailed {
        #[source]
        cause: Box<AuditError>,
    },
    #[error("model query failed: {cause}")]
    ModelQuery {
        #[source]
        cause: ModelError,
    },
    #[error("{reaction} minus D03 does not match the proton port to {destination}: {projection:?}")]
    PumpProjection {
        reaction: &'static str,
        destination: &'static str,
        projection: std::collections::BTreeMap<String, i32>,
    },
    #[error(
        "cell {cell} at {seconds} s failed carbon or genome balance by {residual_fmol_c} fmol C"
    )]
    LineageBalance {
        cell: u32,
        seconds: u32,
        residual_fmol_c: f64,
    },
    #[error("cell {cell} did not complete division by {seconds} s")]
    LineageStall { cell: u32, seconds: u32 },
    #[error("population buffer expected {expected} f32 lanes, got {actual}")]
    PopulationLayout { expected: usize, actual: usize },
    #[error(
        "population cell {cell}, voxel {voxel}, scaled lane {lane}: {observed} vs {reference} ± {tolerance}"
    )]
    PopulationTrial {
        cell: usize,
        voxel: usize,
        lane: usize,
        reference: f64,
        observed: String,
        tolerance: f64,
    },
    #[error("unknown cell experiment {value}")]
    InvalidCellExperiment { value: String },
    #[error("cell {experiment:?} at {seconds} s ({revision}): {cause}")]
    CellFailure {
        experiment: CellExperiment,
        seconds: u32,
        revision: String,
        #[source]
        cause: Box<Error>,
    },
    #[error("unknown stage {value}")]
    InvalidStage { value: String },
    #[error("unknown scenario {value}")]
    InvalidScenario { value: String },
    #[error(
        "ATP or purine imbalance at {seconds} s, ATP residual {atp_umol_g}, adenylate residual {adenylates_umol_g} µmol/g"
    )]
    NucleotideBalance {
        seconds: u32,
        atp_umol_g: f64,
        adenylates_umol_g: f64,
    },
    #[error(
        "growth demand {growth_umol_g_s} is incompatible with residual demand {residual_umol_g_s} µmol/g/s"
    )]
    InfeasibleDemand {
        growth_umol_g_s: f64,
        residual_umol_g_s: f64,
    },
    #[error("recovery {scenario:?} {plan:?} ({refined:?} refined): {cause}")]
    RecoveryArm {
        scenario: Scenario,
        plan: RecoveryPlan,
        refined: bool,
        #[source]
        cause: Box<Error>,
    },
    #[error("M9 {scenario:?} failed for {plan:?} ({resolution} integration): {cause}")]
    LowerCase {
        scenario: Scenario,
        plan: LowerPlan,
        resolution: &'static str,
        #[source]
        cause: Box<Error>,
    },
    #[error("M8 {scenario:?} failed for {plan:?}: {cause}")]
    OnsetCase {
        scenario: Scenario,
        plan: OnsetPlan,
        #[source]
        cause: Box<Error>,
    },
    #[error("M7 {scenario:?} failed for {plan:?} ({resolution} integration): {cause}")]
    SupplyCase {
        scenario: Scenario,
        plan: SupplyPlan,
        resolution: &'static str,
        #[source]
        cause: Box<Error>,
    },
    #[error(
        "{quantity} balance at {seconds} s, change {change_umol_g} vs projected {projected_umol_g} µmol/g"
    )]
    SupplyBalance {
        seconds: u32,
        quantity: &'static str,
        change_umol_g: f64,
        projected_umol_g: f64,
    },
    #[error("invalid calibration sample for {analyte} at {seconds} s: {reason}")]
    CalibrationSample {
        analyte: &'static str,
        seconds: u32,
        reason: &'static str,
    },
    #[error("frozen M5 replay uses K={replay}, calibration selected K={selected}")]
    CalibrationMismatch { replay: f64, selected: f64 },
    #[error(
        "{reaction} control exchange {observed_mmol_g_h} differs from {expected_mmol_g_h} mmol/g/h"
    )]
    ExchangeMismatch {
        reaction: &'static str,
        expected_mmol_g_h: f64,
        observed_mmol_g_h: f64,
    },
    #[error("infeasible RS partition for {quantity} at {mmol_g_h} mmol/g/h")]
    InfeasibleExchange {
        quantity: &'static str,
        mmol_g_h: f64,
    },
    #[error("missing pool {state} in {reaction}")]
    MissingPool {
        reaction: &'static str,
        state: String,
    },
    #[error("incompatible drive for {reaction} at {cost_rt} RT")]
    InvalidDrive {
        reaction: &'static str,
        cost_rt: f64,
    },
    #[error("integration failed after the sample at {seconds} s: {cause}")]
    NumericalFailure {
        seconds: u32,
        #[source]
        cause: Box<SolverError>,
    },
    #[error("invalid state: {cause}")]
    InvalidState {
        #[source]
        cause: TrialError,
    },
    #[error("invalid checkpoint: {reason}")]
    InvalidCheckpoint { reason: String },
    #[error("the experiment is complete at {seconds} s")]
    Complete { seconds: u32 },
    #[error("protocol mismatch: {reason}")]
    Protocol { reason: &'static str },
}
impl From<ModelError> for Error {
    fn from(cause: ModelError) -> Self {
        Self::ModelQuery { cause }
    }
}
impl From<TrialError> for Error {
    fn from(cause: TrialError) -> Self {
        Self::InvalidState { cause }
    }
}
fn failed_at(seconds: u32) -> impl FnOnce(SolverError) -> Error {
    move |cause| Error::NumericalFailure {
        seconds,
        cause: Box::new(cause),
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    M1,
    M2,
    M3,
    M5,
    M6,
    M7,
    M8,
    M9,
}
impl Stage {
    fn carbon_partition(self) -> bool {
        matches!(self, Self::M5 | Self::M6 | Self::M7 | Self::M8 | Self::M9)
    }
    fn reserves(self) -> bool {
        self == Self::M3 || self.carbon_partition()
    }
    fn identity(self) -> (&'static str, &'static str) {
        match self {
            Self::M1 | Self::M2 | Self::M3 => (HYPOTHESIS, EVIDENCE),
            Self::M5 => (carbon::HYPOTHESIS, carbon::EVIDENCE),
            Self::M6 => (homeostasis::HYPOTHESIS, homeostasis::EVIDENCE),
            Self::M7 => (supply::HYPOTHESIS, supply::EVIDENCE),
            Self::M9 => (lower::HYPOTHESIS, lower::EVIDENCE),
            Self::M8 => (onset::HYPOTHESIS, onset::EVIDENCE),
        }
    }
    pub fn hypothesis(self) -> &'static str {
        self.identity().0
    }
    fn evidence(self) -> &'static str {
        self.identity().1
    }
}
impl std::str::FromStr for Stage {
    type Err = Error;
    fn from_str(s: &str) -> Result<Self, Error> {
        match s {
            "m1" => Ok(Self::M1),
            "m2" => Ok(Self::M2),
            "m3" => Ok(Self::M3),
            "m5" => Ok(Self::M5),
            "m6" => Ok(Self::M6),
            "m7" => Ok(Self::M7),
            "m9" => Ok(Self::M9),
            "m8" => Ok(Self::M8),
            _ => Err(Error::InvalidStage { value: s.into() }),
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Scenario {
    Control,
    Interruption,
}
impl std::str::FromStr for Scenario {
    type Err = Error;
    fn from_str(s: &str) -> Result<Self, Error> {
        match s {
            "control" => Ok(Self::Control),
            "interruption" => Ok(Self::Interruption),
            _ => Err(Error::InvalidScenario { value: s.into() }),
        }
    }
}

/// The model is shared read-only between independent paired experiments.
#[derive(Clone)]
pub struct Study(Rc<Model>);

impl Study {
    pub fn load(matrix: &[u8], observations: &[u8]) -> Result<Self, Error> {
        Model::load(matrix, observations)
            .map(|m| Self(Rc::new(m)))
            .map_err(|cause| Error::AuditFailed {
                cause: Box::new(cause),
            })
    }
    pub fn bundled() -> Result<Self, Error> {
        Self::load(MATRIX, OBSERVATIONS)
    }
    pub fn audit(&self) -> &AuditReport {
        self.0.audit()
    }
    pub fn revision(&self) -> &str {
        self.0.revision()
    }
    pub fn start(&self, stage: Stage, scenario: Scenario) -> Result<Run, Error> {
        self.prepare(
            stage,
            scenario,
            Resolution::Reference,
            Allocation::Reference,
        )
    }
    fn prepare(
        &self,
        stage: Stage,
        scenario: Scenario,
        resolution: Resolution,
        allocation: Allocation,
    ) -> Result<Run, Error> {
        let network = Network::compile(&self.0, stage, allocation)?;
        self.begin(stage, scenario, resolution, allocation, network)
    }
    fn begin(
        &self,
        stage: Stage,
        scenario: Scenario,
        resolution: Resolution,
        allocation: Allocation,
        network: Network,
    ) -> Result<Run, Error> {
        let solver = Solver::new(
            0.0,
            network.start(),
            FINITE,
            network.scales(),
            resolution.options(),
        )
        .map_err(failed_at(0))?;
        let run = Run {
            study: self.clone(),
            network,
            solver,
            stage,
            scenario,
            resolution,
            allocation,
            seconds: 0,
        };
        run.sample()?;
        Ok(run)
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
enum Resolution {
    Reference,
    Refined,
}
impl Resolution {
    fn options(self) -> Options {
        let (rtol, atol, max_step) = match self {
            Self::Reference => (1e-6, 1e-9, 0.2),
            Self::Refined => (1e-7, 1e-10, 0.1),
        };
        Options {
            rtol,
            atol,
            max_step,
            ..Options::default()
        }
    }
}

pub struct Run {
    study: Study,
    network: Network,
    solver: Solver,
    stage: Stage,
    scenario: Scenario,
    resolution: Resolution,
    allocation: Allocation,
    seconds: u32,
}

/// Total extractable adenylates and integrated transfers, in µmol/g dry mass.
/// The energy charge is dimensionless. Restart marks the prescribed event.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
pub struct Sample {
    pub seconds: u32,
    pub glucose_umol_l: f64,
    pub atp: f64,
    pub adp: f64,
    pub amp: f64,
    pub adenylates: f64,
    pub energy_charge: f64,
    pub oxygen_used: f64,
    pub ethanol: f64,
    pub membrane_mv: Option<f64>,
    pub restart: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rna_adenylate_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub purine_balance_error_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub net_atp_supply_umol_g_s: Option<f64>,
    /// Free cytosolic inorganic phosphate at binding equilibrium.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cytosolic_pi_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nadh_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub glucose_uptake_umol_g_s: Option<f64>,
    /// Analytical G6P includes reversibly bound material.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub g6p_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fbp_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pyruvate_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pg_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pep_umol_g: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pgk_umol_g_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pyk_umol_g_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pyruvate_consumption_umol_g_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nadh_production_umol_g_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nadh_oxidation_umol_g_s: Option<f64>,
}

#[derive(Serialize)]
pub struct Trajectory {
    pub hypothesis: &'static str,
    pub evidence: &'static str,
    pub revision: String,
    pub stage: Stage,
    pub scenario: Scenario,
    pub solver: Options,
    pub stats: Stats,
    pub samples: Vec<Sample>,
    pub ledger: Ledger,
}

impl Run {
    pub fn study(&self) -> &Study {
        &self.study
    }
    pub fn stage(&self) -> Stage {
        self.stage
    }
    pub fn scenario(&self) -> Scenario {
        self.scenario
    }
    fn dynamics(&self) -> Dynamics<'_> {
        Dynamics {
            network: &self.network,
            model: &self.study.0,
            scenario: self.scenario,
        }
    }
    pub fn sample(&self) -> Result<Sample, Error> {
        let y = self.solver.state();
        let atp = y[Pool::Atp as usize] + y[Pool::AtpM as usize];
        let adp = y[Pool::Adp as usize] + y[Pool::AdpM as usize];
        let amp = y[Pool::Amp as usize];
        let adenylates = atp + adp + amp;
        if adenylates <= 0.0 {
            return Err(Error::Protocol {
                reason: "undefined charge for an empty extract",
            });
        }
        let interruption = self.scenario == Scenario::Interruption;
        let time = if interruption {
            self.solver.time()
        } else {
            0.0
        };
        let (rna_adenylate_umol_g, purine_balance_error_umol_g) = self.network.purines(y)?;
        let lower = self.stage == Stage::M9;
        let onset = lower || self.stage == Stage::M8;
        let supply = onset || self.stage == Stage::M7;
        let rates = supply.then(|| self.dynamics().rates(time, y)).transpose()?;
        let fluxes = rates.filter(|_| lower).map(|r| r.lower);
        Ok(Sample {
            pg_umol_g: lower.then(|| y[Pool::Pg2 as usize] + y[Pool::Pg3 as usize]),
            pep_umol_g: lower.then(|| y[Pool::Pep as usize]),
            pgk_umol_g_s: fluxes.map(|v| v.pgk),
            pyk_umol_g_s: fluxes.map(|v| v.pyk),
            pyruvate_consumption_umol_g_s: fluxes.map(|v| v.pyruvate_consumption),
            nadh_production_umol_g_s: fluxes.map(|v| v.nadh_production),
            nadh_oxidation_umol_g_s: fluxes.map(|v| v.nadh_oxidation),
            glucose_uptake_umol_g_s: rates.filter(|_| onset).map(|r| r.uptake),
            g6p_umol_g: onset.then(|| y[Pool::G6p as usize]),
            fbp_umol_g: onset.then(|| y[Pool::Fbp as usize]),
            pyruvate_umol_g: onset
                .then(|| y[Pool::Pyruvate as usize] + y[Pool::PyruvateM as usize]),
            net_atp_supply_umol_g_s: rates.map(supply::Rates::net),
            cytosolic_pi_umol_g: supply.then(|| self.network.free_pi(y)),
            nadh_umol_g: supply.then(|| y[Pool::Nadh as usize] + y[Pool::NadhM as usize]),
            rna_adenylate_umol_g,
            purine_balance_error_umol_g,
            seconds: self.seconds,
            glucose_umol_l: self.network.glucose(&self.study.0, time)? * 1000.0,
            atp,
            adp,
            amp,
            adenylates,
            energy_charge: (atp + 0.5 * adp) / adenylates,
            oxygen_used: -y[Pool::BathOxygen as usize],
            ethanol: y[Pool::BathEthanol as usize],
            membrane_mv: (self.stage != Stage::M1).then(|| 1000.0 * network::potential(y)),
            restart: interruption && self.seconds == RESTART,
        })
    }

    /// All frozen forcing knots, observations and the feed transition fall on
    /// integer seconds. The inner solver adapts its own steps independently.
    pub fn advance(&mut self) -> Result<Sample, Error> {
        if self.seconds >= END {
            return Err(Error::Complete {
                seconds: self.seconds,
            });
        }
        let stop = self.seconds + 1;
        let dynamics = self.dynamics();
        let mut trial = self.solver.clone();
        match trial
            .advance(&dynamics, f64::from(stop), 4096)
            .map_err(failed_at(self.seconds))?
        {
            Progress::Reached => {}
            Progress::Pending => {
                return Err(Error::Protocol {
                    reason: "per-second solver budget exhausted",
                });
            }
            Progress::Event => {
                return Err(Error::Protocol {
                    reason: "unexpected unscheduled event",
                });
            }
        }
        // A sample error must also roll back the entire interval.
        let previous = std::mem::replace(&mut self.solver, trial);
        self.seconds = stop;
        self.sample().inspect_err(|_| {
            self.solver = previous;
            self.seconds = stop - 1;
        })
    }

    /// Return every scientific sample, independently of display cadence.
    pub fn finish(self) -> Result<Trajectory, Error> {
        self.record(|_| Ok(()))
    }

    fn record(
        mut self,
        mut observe: impl FnMut(&Run) -> Result<(), Error>,
    ) -> Result<Trajectory, Error> {
        let mut samples = vec![self.sample()?];
        observe(&self)?;
        while self.seconds < END {
            samples.push(self.advance()?);
            observe(&self)?;
        }
        Ok(Trajectory {
            hypothesis: self.stage.hypothesis(),
            evidence: self.stage.evidence(),
            revision: self.study.revision().to_owned(),
            stage: self.stage,
            scenario: self.scenario,
            solver: self.solver.options(),
            stats: self.solver.stats(),
            samples,
            ledger: self.network.ledger(self.solver.state())?,
        })
    }

    pub fn checkpoint(&self) -> Result<String, Error> {
        let state = SavedRun {
            hypothesis: self.stage.hypothesis().into(),
            revision: self.study.revision().into(),
            stage: self.stage,
            scenario: self.scenario,
            resolution: self.resolution,
            allocation: self.allocation,
            seconds: self.seconds,
            solver: self.solver.checkpoint(),
        };
        let payload = serde_json::to_string(&state).map_err(checkpoint_error)?;
        let digest = format!("{:x}", Sha256::digest(payload.as_bytes()));
        serde_json::to_string(&Envelope { digest, payload }).map_err(checkpoint_error)
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Envelope {
    digest: String,
    payload: String,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct SavedRun {
    hypothesis: String,
    revision: String,
    stage: Stage,
    scenario: Scenario,
    resolution: Resolution,
    allocation: Allocation,
    seconds: u32,
    solver: Checkpoint,
}
fn checkpoint_error(error: impl ToString) -> Error {
    Error::InvalidCheckpoint {
        reason: error.to_string(),
    }
}

impl Study {
    pub fn restore(&self, bytes: &str) -> Result<Run, Error> {
        if bytes.len() > 64 * 1024 {
            return Err(checkpoint_error("record exceeds 64 KiB"));
        }
        let envelope: Envelope = serde_json::from_str(bytes).map_err(checkpoint_error)?;
        if envelope.digest != format!("{:x}", Sha256::digest(envelope.payload.as_bytes())) {
            return Err(checkpoint_error("digest mismatch"));
        }
        let saved: SavedRun = serde_json::from_str(&envelope.payload).map_err(checkpoint_error)?;
        if saved.revision != self.revision()
            || saved.hypothesis != saved.stage.hypothesis()
            || (saved.stage.carbon_partition()
                && !matches!(saved.allocation, Allocation::Reference))
            || saved.seconds > END
        {
            return Err(checkpoint_error("incompatible model, hypothesis or time"));
        }
        let mut run = self.prepare(
            saved.stage,
            saved.scenario,
            saved.resolution,
            saved.allocation,
        )?;
        let solver = Solver::restore(saved.solver).map_err(failed_at(saved.seconds))?;
        if solver.options() != run.solver.options()
            || solver.scales() != run.solver.scales()
            || solver.nonnegative() != FINITE
            || solver.time() != f64::from(saved.seconds)
        {
            return Err(checkpoint_error("incompatible solver configuration"));
        }
        let system = Dynamics {
            network: &run.network,
            model: &self.0,
            scenario: saved.scenario,
        };
        system.validate(solver.time(), solver.state())?;
        run.network.ledger(solver.state())?;
        run.solver = solver;
        run.seconds = saved.seconds;
        run.sample()?;
        Ok(run)
    }
}

pub fn verify() -> Result<Verification, Error> {
    vita_solver::verify().map_err(failed_at(0))
}
#[cfg(test)]
mod tests;
