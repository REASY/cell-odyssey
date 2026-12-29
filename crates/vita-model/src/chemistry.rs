//! Build the sparse F1 matrix from the supplied TSV. The independent sided
//! catalogue detects balanced transpositions that an atom audit cannot see.
use crate::IssueCode;
use crate::{
    Issue, ModelError,
    catalogue::{EVENTS, FORMS},
};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

const ELEMENTS: [&str; 12] = [
    "C", "H", "O", "N", "P", "S", "K", "Cl", "Mg", "X", "Y", "charge",
];
type Composition = [i16; 12];

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
struct ReactionId(&'static str);
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
struct SpeciesId(&'static str);
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
enum Domain {
    Bath,
    Cytosol,
    Face,
    Matrix,
    InnerMembrane,
    Vacuole,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
struct StateId {
    species: SpeciesId,
    domain: Domain,
}
#[derive(Clone, Copy, Debug)]
struct Row(usize);

impl Domain {
    fn parse(s: &str) -> Option<Self> {
        match s {
            "e" => Some(Self::Bath),
            "c" => Some(Self::Cytosol),
            "p" => Some(Self::Face),
            "m" => Some(Self::Matrix),
            "i" => Some(Self::InnerMembrane),
            "v" => Some(Self::Vacuole),
            _ => None,
        }
    }
}
impl StateId {
    fn parse(text: &str) -> Result<Self, IssueCode> {
        let (token, side) = text.split_once('.').ok_or(IssueCode::UnknownState)?;
        let species = FORMS
            .iter()
            .find(|f| f.0 == token)
            .ok_or(IssueCode::UnknownSpecies)?;
        Ok(Self {
            species: SpeciesId(species.0),
            domain: Domain::parse(side).ok_or(IssueCode::UnknownCompartment)?,
        })
    }
    fn pooled(self) -> Self {
        match (self.domain, self.species.0) {
            (Domain::Face, "CytO" | "CytR") => self,
            (Domain::Face, _) => Self {
                domain: Domain::Cytosol,
                ..self
            },
            _ => self,
        }
    }
    fn label(self) -> String {
        let domain = match self.domain {
            Domain::Bath => "e",
            Domain::Cytosol => "c",
            Domain::Face => "p",
            Domain::Matrix => "m",
            Domain::InnerMembrane => "i",
            Domain::Vacuole => "v",
        };
        format!("{}.{domain}", self.species.0)
    }
}

#[derive(Debug)]
struct State {
    id: StateId,
    label: String,
    line: usize,
    composition: Composition,
    changed: bool,
}
#[derive(Debug)]
struct Column {
    id: ReactionId,
    source_column: usize,
    terms: Vec<(Row, i16)>,
    changes: Vec<usize>,
}

#[derive(Debug)]
pub(super) struct Matrix {
    states: Vec<State>,
    columns: Vec<Column>,
}

#[derive(Debug, Serialize)]
pub struct MatrixReport {
    pub rows: usize,
    pub columns: usize,
    pub nonzeros: usize,
    pub rank: usize,
    left_nullity: usize,
    right_nullity: usize,
    convention: &'static str,
    max_absolute_residuals: BTreeMap<&'static str, i64>,
    matrix_charge_per_extent: BTreeMap<&'static str, i64>,
    vacuole_charge_per_extent: BTreeMap<&'static str, i64>,
    plasma_charge_per_extent: BTreeMap<&'static str, i64>,
    adenylate_change_per_extent: BTreeMap<&'static str, i64>,
    net_reactions: BTreeMap<&'static str, BTreeMap<String, i32>>,
}

impl Matrix {
    pub(super) fn check_rna(
        &self,
        event: crate::RnaEvent,
        terms: &BTreeMap<&'static str, i32>,
    ) -> Result<(), ModelError> {
        // Same element and charge ordering as all V1 reference species.
        const RESIDUE: Composition = [10, 11, 6, 5, 1, 0, 0, 0, 0, 0, 0, -1];
        let mut balance = [0_i64; ELEMENTS.len()];
        for (&state, &change) in terms {
            let composition = if state == crate::RnaEvent::RESIDUE {
                RESIDUE
            } else {
                self.states
                    .iter()
                    .find(|s| s.label == state)
                    .ok_or(ModelError::UnknownExtensionState {
                        reaction: event.id(),
                        state,
                    })?
                    .composition
            };
            for (total, count) in balance.iter_mut().zip(composition) {
                *total += i64::from(change) * i64::from(count);
            }
        }
        if balance.iter().any(|&x| x != 0) {
            let residuals = ELEMENTS
                .into_iter()
                .zip(balance)
                .filter(|(_, v)| *v != 0)
                .collect();
            return Err(ModelError::UnbalancedExtension {
                reaction: event.id(),
                residuals,
            });
        }
        Ok(())
    }
    pub(super) fn carbon_numbers(&self) -> impl Iterator<Item = (&str, i16)> {
        self.states
            .iter()
            .map(|s| (s.label.as_str(), s.composition[0]))
    }

    pub(super) fn matrix_charges(&self) -> impl Iterator<Item = (&str, i16)> {
        self.states
            .iter()
            .filter(|s| s.id.domain == Domain::Matrix)
            .map(|s| (s.label.as_str(), s.composition[11]))
    }

    pub(super) fn project(
        &self,
        events: &[(&str, i32)],
    ) -> Result<BTreeMap<String, i32>, ModelError> {
        let mut result = BTreeMap::new();
        for &(id, extent) in events {
            let column = self.columns.iter().find(|c| c.id.0 == id).ok_or_else(|| {
                ModelError::UnknownReaction {
                    reaction: id.chars().take(96).collect(),
                }
            })?;
            for &(row, n) in &column.terms {
                let state = &self.states[row.0].label;
                let value = result.entry(state.clone()).or_insert(0_i32);
                *value = i32::from(n)
                    .checked_mul(extent)
                    .and_then(|part| value.checked_add(part))
                    .ok_or_else(|| ModelError::ExtentOverflow {
                        reaction: id.into(),
                        state: state.clone(),
                    })?;
            }
        }
        result.retain(|_, v| *v != 0);
        Ok(result)
    }
}

fn composition(mut text: &str, charge: i16) -> Option<Composition> {
    if text.is_empty() {
        return None;
    }
    let mut atoms = [0; 12];
    while !text.is_empty() {
        // Match multi-letter symbols before their prefixes (Cl vs C).
        let index = ELEMENTS[..11]
            .iter()
            .rposition(|name| text.starts_with(name))?;
        text = &text[ELEMENTS[index].len()..];
        let digits = text.bytes().take_while(u8::is_ascii_digit).count();
        if atoms[index] != 0 || text.starts_with('0') {
            return None;
        }
        atoms[index] = if digits == 0 {
            1
        } else {
            text[..digits].parse::<i16>().ok()?
        };
        text = &text[digits..];
    }
    atoms[11] = charge;
    Some(atoms)
}

/// Build all expected coordinates from the pre-pooling events. Keep the
/// domain on the key even for chemically identical molecules.
type Reference = BTreeMap<StateId, BTreeMap<ReactionId, i16>>;
fn reference() -> Result<Reference, IssueCode> {
    let mut expected = Reference::new();
    for &(reaction, terms) in EVENTS {
        for &(state, n) in terms {
            let id = StateId::parse(state)?.pooled();
            *expected
                .entry(id)
                .or_default()
                .entry(ReactionId(reaction))
                .or_default() += n;
        }
    }
    Ok(expected)
}

fn parse_header(header: &str, issues: &mut Vec<Issue>) -> Option<Vec<Column>> {
    let fields: Vec<_> = header.split('\t').collect();
    if fields.len() != EVENTS.len() + 3 || fields[..3] != ["state", "formula", "charge"] {
        issues.push(Issue::matrix(
            IssueCode::InvalidHeader,
            1,
            1,
            "header",
            header,
            "state, formula, charge, 102 reaction IDs",
        ));
        return None;
    }
    let mut columns = Vec::new();
    let mut seen = BTreeSet::new();
    for (offset, &field) in fields.iter().enumerate().skip(3) {
        if let Some(&(name, _)) = EVENTS.iter().find(|e| e.0 == field) {
            if seen.insert(name) {
                columns.push(Column {
                    id: ReactionId(name),
                    source_column: offset + 1,
                    terms: Vec::new(),
                    changes: Vec::new(),
                });
            } else {
                issues.push(
                    Issue::matrix(
                        IssueCode::DuplicateReaction,
                        1,
                        offset + 1,
                        "reaction",
                        field,
                        "distinct reaction ID",
                    )
                    .reaction(name),
                )
            }
        } else {
            issues.push(Issue::matrix(
                IssueCode::UnknownReaction,
                1,
                offset + 1,
                "reaction",
                field,
                "Chapter 14 reaction ID",
            ));
        }
    }
    (columns.len() == EVENTS.len()).then_some(columns)
}

fn read_state(fields: &[&str], line: usize, id: StateId, issues: &mut Vec<Issue>) -> Option<State> {
    let (_, formula, z) = FORMS.iter().find(|entry| entry.0 == id.species.0)?;
    let charge = fields[2].parse::<i16>().ok();
    let changed = formula != &fields[1] || charge != Some(*z);
    if formula != &fields[1] {
        issues.push(Issue::matrix(
            IssueCode::FormulaMismatch,
            line,
            2,
            fields[0],
            fields[1],
            formula,
        ));
    }
    if charge != Some(*z) {
        issues.push(Issue::matrix(
            IssueCode::ChargeMismatch,
            line,
            3,
            fields[0],
            fields[2],
            &z.to_string(),
        ));
    }
    Some(State {
        id,
        label: fields[0].into(),
        line,
        composition: composition(fields[1], charge?)?,
        changed,
    })
}

pub(super) fn parse(text: &str, issues: &mut Vec<Issue>) -> Option<(Matrix, MatrixReport)> {
    let mut lines = text.lines();
    let columns = parse_header(lines.next().unwrap_or_default(), issues)?;
    let mut matrix = Matrix {
        states: Vec::new(),
        columns,
    };
    let expected = reference()
        .map_err(|code| {
            issues.push(Issue::matrix(
                code,
                1,
                1,
                "catalogue",
                "invalid",
                "known sided event",
            ))
        })
        .ok()?;
    let mut seen = BTreeSet::new();
    let mut differences = Vec::new();
    let mut complete = true;
    for (offset, line) in lines.enumerate() {
        let number = offset + 2;
        let cells: Vec<_> = line.split('\t').collect();
        if cells.len() != EVENTS.len() + 3 {
            issues.push(Issue::matrix(
                IssueCode::InvalidShape,
                number,
                1,
                "fields",
                &cells.len().to_string(),
                "105",
            ));
            continue;
        }
        let id = match StateId::parse(cells[0]) {
            Err(code) => {
                issues.push(Issue::matrix(
                    code,
                    number,
                    1,
                    "state",
                    cells[0],
                    "known R1 state",
                ));
                continue;
            }
            Ok(id) => id,
        };
        let Some(expected_row) = expected.get(&id) else {
            issues.push(Issue::matrix(
                IssueCode::InvalidTopology,
                number,
                1,
                "state",
                cells[0],
                "F1 state at its declared location",
            ));
            continue;
        };
        if !seen.insert(id) {
            issues.push(Issue::matrix(
                IssueCode::DuplicateState,
                number,
                1,
                "state",
                cells[0],
                "one row per state",
            ));
            continue;
        }
        let Some(state) = read_state(&cells, number, id, issues) else {
            continue;
        };
        let row = Row(matrix.states.len());
        matrix.states.push(state);
        for col in &mut matrix.columns {
            let value = cells[col.source_column - 1];
            let n = match value.parse::<i16>() {
                Ok(n) => n,
                Err(err) => {
                    issues.push(
                        Issue::matrix(
                            IssueCode::InvalidCoefficient,
                            number,
                            col.source_column,
                            cells[0],
                            value,
                            "signed integer",
                        )
                        .reaction(col.id.0)
                        .with_cause(err),
                    );
                    complete = false;
                    continue;
                }
            };
            if n != 0 {
                col.terms.push((row, n))
            }
            let reference = expected_row.get(&col.id).copied().unwrap_or_default();
            if n != reference {
                col.changes.push(number);
                differences.push(
                    Issue::matrix(
                        IssueCode::StoichiometryMismatch,
                        number,
                        col.source_column,
                        cells[0],
                        value,
                        &reference.to_string(),
                    )
                    .reaction(col.id.0),
                );
            }
        }
    }
    for missing in expected.keys().filter(|id| !seen.contains(id)) {
        issues.push(Issue::matrix(
            IssueCode::MissingState,
            1,
            1,
            "state",
            "missing",
            &missing.label(),
        ));
    }
    if !complete || matrix.states.len() != expected.len() {
        issues.extend(differences);
        return None;
    }
    let report = matrix.audit(issues);
    // Prioritize signed chemical evidence over the individual changed cells.
    issues.extend(differences);
    if !issues.is_empty() {
        return None;
    }
    Some((matrix, report?))
}

impl Matrix {
    fn audit(&self, issues: &mut Vec<Issue>) -> Option<MatrixReport> {
        let mut maxima = [0_i64; 12];
        let mut inward = BTreeMap::new();
        let mut adenylates = BTreeMap::new();
        let mut vacuole = BTreeMap::new();
        let mut plasma = BTreeMap::new();
        for col in &self.columns {
            let mut residuals = [0_i64; 12];
            let mut current = 0;
            let mut count = 0;
            let mut vacuole_current = 0;
            let mut cell_current = 0;
            let mut affected = col.changes.clone();
            for &(row, n) in &col.terms {
                let state = &self.states[row.0];
                if state.changed {
                    affected.push(state.line)
                }
                let amount = i64::from(n);
                for (sum, atom) in residuals.iter_mut().zip(state.composition) {
                    // Each of at most 119 terms is a product of two i16 values.
                    *sum += amount * i64::from(atom);
                }
                let charge = amount * i64::from(state.composition[11]);
                match state.id.domain {
                    Domain::Matrix => current += charge,
                    Domain::Vacuole => vacuole_current += charge,
                    // Count inward charge by the opposite change in the bath.
                    Domain::Bath => cell_current -= charge,
                    _ => {}
                }
                if matches!(state.id.species.0, "ATP" | "MgATP" | "ADP" | "AMP") {
                    count += amount;
                }
            }
            if current != 0 || col.id.0.starts_with('W') {
                inward.insert(col.id.0, current);
            }
            if vacuole_current != 0 {
                vacuole.insert(col.id.0, vacuole_current);
            }
            if cell_current != 0 {
                plasma.insert(col.id.0, cell_current);
            }
            if count != 0 {
                adenylates.insert(col.id.0, count);
            }
            for (max, v) in maxima.iter_mut().zip(residuals) {
                *max = (*max).max(v.abs());
            }
            if residuals.iter().any(|v| *v != 0) {
                affected.sort_unstable();
                affected.dedup();
                let failed = ELEMENTS
                    .into_iter()
                    .zip(residuals)
                    .filter(|(_, v)| *v != 0)
                    .collect();
                issues.push(Issue::balance(
                    col.id.0,
                    col.source_column,
                    affected,
                    failed,
                ));
            } else if !col.changes.is_empty() {
                issues.push(
                    Issue::matrix(
                        IssueCode::InvalidTopology,
                        col.changes[0],
                        col.source_column,
                        "F1 projection",
                        col.id.0,
                        "exact sided event",
                    )
                    .reaction(col.id.0),
                );
            }
        }
        if !issues.is_empty() {
            return None;
        }
        let mut dense = vec![vec![0_i128; self.columns.len()]; self.states.len()];
        for (j, col) in self.columns.iter().enumerate() {
            for &(row, n) in &col.terms {
                dense[row.0][j] = i128::from(n);
            }
        }
        let rank = integer_rank(dense);
        let rows = self.states.len();
        let columns = self.columns.len();
        let nonzeros = self.columns.iter().map(|col| col.terms.len()).sum();
        if (rows, columns, nonzeros, rank) != (119, 102, 391, Some(93)) {
            issues.push(Issue::matrix(
                IssueCode::InvalidStructure,
                1,
                1,
                "rows,columns,nonzeros,rank",
                &format!("{rows},{columns},{nonzeros},{rank:?}"),
                "119,102,391,93",
            ));
            return None;
        }
        let mut net_reactions = BTreeMap::new();
        for &(name, events) in NET_EVENTS {
            match self.project(events) {
                Ok(net) => {
                    net_reactions.insert(name, net);
                }
                Err(cause) => {
                    issues.push(Issue::matrix(
                        IssueCode::InvalidNetReaction,
                        1,
                        1,
                        name,
                        &cause.to_string(),
                        "valid event",
                    ));
                    return None;
                }
            }
        }
        let rank = rank?;
        Some(MatrixReport {
            rows,
            columns,
            rank,
            nonzeros,
            left_nullity: rows - rank,
            right_nullity: columns - rank,
            convention: "products minus reactants, mol per mol event, charge in elementary units",
            max_absolute_residuals: ELEMENTS.into_iter().zip(maxima).collect(),
            matrix_charge_per_extent: inward,
            vacuole_charge_per_extent: vacuole,
            plasma_charge_per_extent: plasma,
            adenylate_change_per_extent: adenylates,
            net_reactions,
        })
    }
}

// Fraction-free elimination over the integers. Every division in the Bareiss
// recurrence must be exact. No floating rank tolerance or modular aliasing.
fn integer_rank(mut a: Vec<Vec<i128>>) -> Option<usize> {
    let mut rank = 0;
    let mut divisor = 1;
    for j in 0..a.first()?.len() {
        let Some(pivot) = (rank..a.len()).find(|&i| a[i][j] != 0) else {
            continue;
        };
        a.swap(rank, pivot);
        let (top, bottom) = a.split_at_mut(rank + 1);
        let lead = &top[rank];
        for row in bottom {
            for k in j + 1..lead.len() {
                let n = row[k]
                    .checked_mul(lead[j])?
                    .checked_sub(row[j].checked_mul(lead[k])?)?;
                if n.checked_rem(divisor)? != 0 {
                    return None;
                }
                row[k] = n.checked_div(divisor)?;
            }
            row[j] = 0;
        }
        divisor = lead[j];
        rank += 1;
    }
    Some(rank)
}

// Independent inputs for the six forced-extents identities in §15.5.
type Forced = (&'static str, &'static [(&'static str, i32)]);
#[rustfmt::skip]
const NET_EVENTS:&[Forced]=&[
    ("glycolysis",&[("G01",1),("G02",1),("G03",1),("G04",1),("G05",1),("G06",2),("G07",2),("G08",2),("G09",2),("G10",2)]),
    ("fermentation",&[("G01",1),("G02",1),("G03",1),("G04",1),("G05",1),("G06",2),("G07",2),("G08",2),("G09",2),("G10",2),("F01",2),("F02",2)]),
    ("pentose_phosphates",&[("P01",3),("P02",3),("P03",3),("P04",1),("P05",2),("P06",1),("P07",1),("P08",1)]),
    ("glycogen_cycle",&[("S02",1),("S06",1),("S07",1),("S08",1),("S09",1)]),
    ("tca",&[("T03",1),("T04",1),("T05",1),("T06",1),("T07",1),("T08",1),("T09",1),("T10",1)]),
    ("atp_delivery",&[("W05",1),("W06",3),("W07",3)]),
];
