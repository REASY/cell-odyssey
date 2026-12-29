//! Immutable R1 model. Both hosts enter through [Model::load]. The private
//! catalogue retains the Chapter 14 sides, including those pooled in F1.
//!
//! Glucose per gram dry biomass cannot be substituted for a bath sample.
//!
//! ```compile_fail
//! use vita_model::{GlucoseSample, Metabolite};
//! fn bath(sample: &GlucoseSample) -> f64 { sample.mol_m3() }
//! fn wrong_basis(amount: &Metabolite) -> f64 { bath(amount) }
//! ```
//!
//! Public projection resolves catalogue IDs at the boundary. A model-local
//! offset cannot cross that boundary as a reaction name.
//!
//! ```compile_fail
//! fn wrong_id(model: &vita_model::Model, offset: usize) {
//!     let _ = model.project(&[(offset, 1)]);
//! }
//! ```
mod catalogue;
mod chemistry;
mod diagnostics;
mod observations;
mod rna;
pub use rna::RnaEvent;

pub use chemistry::MatrixReport;
pub use diagnostics::{AuditError, Issue, IssueCode, ModelError};
pub use observations::{Assay, GlucoseSample, Metabolite, ObservationReport};

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

const REVISION: &str = "r1-f1-v1";

// A revision names the reviewed chemistry and frozen V1 selection. Input
// digests preserve byte identity even when rows are reordered.
#[derive(Debug, Serialize)]
pub struct AuditReport {
    schema: &'static str,
    model_revision: &'static str,
    matrix_sha256: String,
    observations_sha256: String,
    pub matrix: MatrixReport,
    pub observations: ObservationReport,
}

#[derive(Debug)]
pub struct Model {
    chemistry: chemistry::Matrix,
    assays: Vec<Assay>,
    metabolites: Vec<Metabolite>,
    glucose: Vec<GlucoseSample>,
    report: AuditReport,
}

impl Model {
    /// Audit both sources independently. A failed import publishes diagnostics
    /// only and cannot change any already active model.
    pub fn load(matrix: &[u8], observations: &[u8]) -> Result<Self, AuditError> {
        let mut issues = Vec::new();
        let chemistry = diagnostics::decode("r1-stoichiometry.tsv", matrix, &mut issues)
            .and_then(|text| chemistry::parse(text, &mut issues));
        let data = diagnostics::decode("r1-observations.tsv", observations, &mut issues)
            .and_then(|text| observations::parse(text, &mut issues));
        let matrix_sha256 = format!("{:x}", Sha256::digest(matrix));
        let observations_sha256 = format!("{:x}", Sha256::digest(observations));
        match (chemistry, data) {
            (Some((chemistry, matrix)), Some(data)) if issues.is_empty() => Ok(Self {
                chemistry,
                metabolites: data.metabolites,
                assays: data.assays,
                glucose: data.glucose,
                report: AuditReport {
                    schema: "vita.audit.v1",
                    model_revision: REVISION,
                    matrix_sha256,
                    observations_sha256,
                    matrix,
                    observations: data.report,
                },
            }),
            _ => Err(AuditError::new(matrix_sha256, observations_sha256, issues)),
        }
    }
    /// Immutable evidence. Numerical consistency does not certify a fitted trajectory.
    pub fn audit(&self) -> &AuditReport {
        &self.report
    }
    pub fn revision(&self) -> &str {
        self.report.model_revision
    }
    /// Counts per audited reference species, including carriers and bath rows.
    pub fn carbon_numbers(&self) -> impl Iterator<Item = (&str, i16)> {
        self.chemistry.carbon_numbers()
    }
    /// Charge numbers for the independent matrix inventory balance in §15.4.
    /// Labels include the domain, so no private row offset escapes.
    pub fn matrix_charges(&self) -> impl Iterator<Item = (&str, i16)> {
        self.chemistry.matrix_charges()
    }
    /// Figure 6a by sample including incomplete records.
    pub fn assays(&self) -> &[Assay] {
        &self.assays
    }
    /// Figures 4 and 5 on the dry-mass basis, excluding dimensionless ratios.
    pub fn metabolites(&self) -> &[Metabolite] {
        &self.metabolites
    }
    /// Pooled bath data, sorted by physical time. The series carries its
    /// original source lines and converted standard deviations.
    pub fn glucose(&self) -> &[GlucoseSample] {
        &self.glucose
    }

    /// Piecewise-linear 2b forcing in mol/m³. The feed restart is an
    /// intervention between observations. Never extrapolate the series.
    pub fn glucose_at(&self, seconds: f64) -> Result<f64, ModelError> {
        if (0.0..=540.0).contains(&seconds) {
            let hi = self
                .glucose
                .partition_point(|s| f64::from(s.seconds()) < seconds);
            if let Some(b) = self.glucose.get(hi) {
                if seconds == f64::from(b.seconds()) {
                    return Ok(b.mol_m3());
                }
                if let Some(a) = hi.checked_sub(1).and_then(|i| self.glucose.get(i)) {
                    let w =
                        (seconds - f64::from(a.seconds())) / f64::from(b.seconds() - a.seconds());
                    return Ok(a.mol_m3() + w * (b.mol_m3() - a.mol_m3()));
                }
            }
        }
        Err(ModelError::OutOfRangeTime {
            seconds: seconds.to_string(),
        })
    }

    /// Signed linear combination of *written* events. Return nonzero
    /// products-minus-reactants coefficients by stable state name.
    pub fn project(&self, events: &[(&str, i32)]) -> Result<BTreeMap<String, i32>, ModelError> {
        self.chemistry.project(events)
    }
}
