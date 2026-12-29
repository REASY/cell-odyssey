use serde::Serialize;
use std::collections::BTreeMap;
use thiserror::Error;

#[derive(Debug, Error, Serialize)]
#[serde(tag = "code")]
pub enum ModelError {
    #[error("{reaction} has unbalanced extension terms {residuals:?}")]
    UnbalancedExtension {
        reaction: &'static str,
        residuals: BTreeMap<&'static str, i64>,
    },
    #[error("{reaction} has unmapped extension state {state}")]
    UnknownExtensionState {
        reaction: &'static str,
        state: &'static str,
    },
    #[error("unknown R1 reaction {reaction}")]
    UnknownReaction { reaction: String },
    #[error("integer extent overflow in {reaction} for {state}")]
    ExtentOverflow { reaction: String, state: String },
    #[error("time {seconds} s falls outside the R1 forcing")]
    OutOfRangeTime { seconds: String },
}

#[derive(Debug, Serialize)]
pub struct AuditError {
    schema: &'static str,
    model_revision: &'static str,
    matrix_sha256: String,
    observations_sha256: String,
    count: usize,
    pub issues: Vec<Issue>,
}

impl std::fmt::Display for AuditError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "R1 input failed the scientific audit ({} issues)",
            self.issues.len()
        )
    }
}

impl std::error::Error for AuditError {
    // Error::source is linear. The structured report also retains every
    // independent issue, including those from the other input.
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        self.issues
            .first()
            .map(|issue| issue as &dyn std::error::Error)
    }
}

impl AuditError {
    pub(super) fn new(
        matrix_sha256: String,
        observations_sha256: String,
        issues: Vec<Issue>,
    ) -> Self {
        Self {
            schema: "vita.audit-error.v1",
            model_revision: super::REVISION,
            matrix_sha256,
            observations_sha256,
            count: issues.len(),
            issues,
        }
    }
}

/// Stable, machine-interpretable failure classes for the v1 audit.
#[derive(Clone, Copy, Debug, Serialize, Eq, PartialEq)]
pub enum IssueCode {
    ChargeMismatch,
    DuplicateReaction,
    DuplicateRecord,
    DuplicateState,
    FormulaMismatch,
    InputTooLarge,
    InvalidArchive,
    InvalidCoefficient,
    InvalidEncoding,
    InvalidHeader,
    InvalidNetReaction,
    InvalidSelection,
    InvalidShape,
    InvalidStructure,
    InvalidTopology,
    InvalidValue,
    MissingRecord,
    MissingState,
    NegativeValue,
    NonFiniteValue,
    StoichiometryMismatch,
    UnbalancedReaction,
    UnitMismatch,
    UnknownCompartment,
    UnknownReaction,
    UnknownSpecies,
    UnknownState,
}

#[derive(Debug, Error, Serialize)]
#[error(
    "{file} at line {line} column {column} ({field}) failed {code:?}, expected {expected}, received {actual}"
)]
pub struct Issue {
    pub code: IssueCode,
    #[serde(rename = "source")]
    file: &'static str,
    line: usize,
    column: usize,
    field: String,
    actual: String,
    truncated: bool,
    expected: String,
    #[source]
    #[serde(skip)]
    cause: Option<Box<dyn std::error::Error + Send + Sync>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cause_summary: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    figure: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    source_line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reaction: Option<String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    residuals: BTreeMap<&'static str, i64>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    implicated_rows: Vec<usize>,
}

impl Issue {
    pub(super) fn observation(
        code: IssueCode,
        line: usize,
        column: usize,
        field: &str,
        actual: &str,
        expected: &str,
    ) -> Self {
        Self::new(
            "r1-observations.tsv",
            code,
            line,
            column,
            field,
            actual,
            expected,
        )
    }
    pub(super) fn matrix(
        code: IssueCode,
        line: usize,
        column: usize,
        field: &str,
        actual: &str,
        expected: &str,
    ) -> Self {
        Self::new(
            "r1-stoichiometry.tsv",
            code,
            line,
            column,
            field,
            actual,
            expected,
        )
    }
    fn new(
        source: &'static str,
        code: IssueCode,
        line: usize,
        column: usize,
        field: &str,
        actual: &str,
        expected: &str,
    ) -> Self {
        let excerpt: String = actual.chars().take(96).collect();
        Self {
            code,
            file: source,
            line,
            column,
            field: field.chars().take(96).collect(),
            truncated: excerpt.len() != actual.len(),
            actual: excerpt,
            expected: expected.to_owned(),
            cause: None,
            cause_summary: None,
            figure: None,
            source_line: None,
            reaction: None,
            residuals: BTreeMap::new(),
            implicated_rows: Vec::new(),
        }
    }
    pub(super) fn reaction(mut self, id: &str) -> Self {
        self.reaction = Some(id.to_owned());
        self
    }
    pub(super) fn with_cause(
        mut self,
        err: impl std::error::Error + Send + Sync + 'static,
    ) -> Self {
        self.cause_summary = Some(err.to_string());
        self.cause = Some(Box::new(err));
        self
    }
    pub(super) fn record(mut self, figure: &str, source_line: &str) -> Self {
        self.figure = Some(figure.chars().take(16).collect());
        self.source_line = source_line.parse().ok();
        self
    }
    pub(super) fn balance(
        id: &str,
        column: usize,
        lines: Vec<usize>,
        residuals: BTreeMap<&'static str, i64>,
    ) -> Self {
        let mut issue = Self::matrix(
            IssueCode::UnbalancedReaction,
            lines.first().copied().unwrap_or(1),
            column,
            id,
            "nonzero",
            "zero residuals (products minus reactants)",
        )
        .reaction(id);
        issue.implicated_rows = lines;
        issue.residuals = residuals;
        issue
    }
}

pub(super) fn decode<'a>(
    source: &'static str,
    bytes: &'a [u8],
    issues: &mut Vec<Issue>,
) -> Option<&'a str> {
    // The frozen sources are each below 150 KiB. Bound the number of
    // independently reported records as well as raw input length.
    if bytes.len() > 512 * 1024 || bytes.iter().filter(|v| **v == b'\n').count() > 2048 {
        issues.push(Issue::new(
            source,
            IssueCode::InputTooLarge,
            1,
            1,
            "input",
            &bytes.len().to_string(),
            "at most 512 KiB and 2048 newlines",
        ));
        return None;
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => Some(text),
        Err(err) => {
            let prefix = &bytes[..err.valid_up_to()];
            let line = 1 + prefix.iter().filter(|v| **v == b'\n').count();
            let column = 1 + prefix
                .iter()
                .rev()
                .take_while(|v| **v != b'\n')
                .filter(|v| **v == b'\t')
                .count();
            issues.push(
                Issue::new(
                    source,
                    IssueCode::InvalidEncoding,
                    line,
                    column,
                    "input",
                    &err.to_string(),
                    "UTF-8",
                )
                .with_cause(err),
            );
            None
        }
    }
}
