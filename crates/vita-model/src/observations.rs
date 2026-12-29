//! Import the frozen V1 selection by (figure, source line). Labels alone
//! cannot distinguish both Figure 4 baseline glycogen records.
use crate::Issue;
use crate::IssueCode;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

const ARCHIVE: &str = include_str!("../../../docs/science/data/r1-observations.tsv");
const V1_DIGEST: &str = "0af63a8cfae871ffdeee17229ed3c4a870c23fee667fe6e9f1f8e997e02fc82e";
const FIELDS: [&str; 10] = [
    "figure",
    "source_line",
    "time",
    "time_unit",
    "state",
    "replicate",
    "observable",
    "value",
    "sd",
    "unit",
];

#[derive(Debug, Clone, Copy)]
struct DryAmount(f64);
#[derive(Debug, Clone, Copy, Serialize)]
struct Concentration(f64);

#[derive(Debug, Clone, Serialize)]
pub struct GlucoseSample {
    seconds: u32,
    #[serde(rename = "mol_m3")]
    bath: Concentration,
    #[serde(rename = "sd_mol_m3")]
    sd: Concentration,
    source_line: u32,
}
impl GlucoseSample {
    pub fn seconds(&self) -> u32 {
        self.seconds
    }
    pub fn mol_m3(&self) -> f64 {
        self.bath.0
    }
    pub fn sd_mol_m3(&self) -> f64 {
        self.sd.0
    }
    pub fn source_line(&self) -> u32 {
        self.source_line
    }
}

#[derive(Debug)]
pub struct Metabolite {
    figure: String,
    source_line: u32,
    seconds: u32,
    observable: String,
    replicate: String,
    amount: DryAmount,
}
impl Metabolite {
    pub fn figure(&self) -> &str {
        &self.figure
    }
    pub fn source_line(&self) -> u32 {
        self.source_line
    }
    pub fn seconds(&self) -> u32 {
        self.seconds
    }
    pub fn observable(&self) -> &str {
        &self.observable
    }
    pub fn replicate(&self) -> &str {
        &self.replicate
    }
    pub fn umol_g(&self) -> f64 {
        self.amount.0
    }
}

#[derive(Debug)]
pub struct Assay {
    seconds: u32,
    replicate: String,
    atp: Option<DryAmount>,
    adp: Option<DryAmount>,
    amp: Option<DryAmount>,
    imp: Option<DryAmount>,
    inosine: Option<DryAmount>,
    hx: Option<DryAmount>,
    archived_sum: Option<DryAmount>,
    archived_charge: Option<f64>,
    source_lines: BTreeMap<String, u32>,
}
impl Assay {
    /// Original Figure 6a source line for an observed field. A missing
    /// entry is distinct from a measured zero.
    pub fn source_line(&self, observable: &str) -> Option<u32> {
        self.source_lines.get(observable).copied()
    }
    pub fn seconds(&self) -> u32 {
        self.seconds
    }
    pub fn replicate(&self) -> &str {
        &self.replicate
    }
    pub fn atp(&self) -> Option<f64> {
        self.atp.map(|v| v.0)
    }
    pub fn adp(&self) -> Option<f64> {
        self.adp.map(|v| v.0)
    }
    pub fn amp(&self) -> Option<f64> {
        self.amp.map(|v| v.0)
    }
    pub fn imp(&self) -> Option<f64> {
        self.imp.map(|v| v.0)
    }
    pub fn inosine(&self) -> Option<f64> {
        self.inosine.map(|v| v.0)
    }
    pub fn hx(&self) -> Option<f64> {
        self.hx.map(|v| v.0)
    }
    pub fn archived_sum(&self) -> Option<f64> {
        self.archived_sum.map(|v| v.0)
    }
    pub fn archived_charge(&self) -> Option<f64> {
        self.archived_charge
    }
}

#[derive(Debug, Serialize)]
pub struct ObservationReport {
    pub rows: usize,
    pub records_by_figure: BTreeMap<String, usize>,
    source_units_by_figure: BTreeMap<String, BTreeSet<String>>,
    pub glucose_knots: usize,
    pub assay_times: usize,
    pub assay_replicates: usize,
    pub complete_triples: usize,
    adenylates: Vec<Summary>,
    glucose: Vec<GlucoseSample>,
    gases: Vec<GasRate>,
    redox_ratios: Vec<Ratio>,
}

#[derive(Debug, Serialize)]
struct Ratio {
    source_line: u32,
    seconds: u32,
    observable: String,
    replicate: String,
    value: f64,
}

#[derive(Debug, Serialize)]
struct GasRate {
    source_line: u32,
    minutes: f64,
    observable: String,
    mmol_l_h: f64,
    sd_mmol_l_h: f64,
}

#[derive(Debug, Serialize)]
struct Summary {
    seconds: u32,
    replicates: Vec<String>,
    mean_atp_umol_g: f64,
    sample_sd_atp_umol_g: Option<f64>,
    mean_adenylates_umol_g: f64,
    mean_charge: f64,
}

#[derive(Debug)]
pub(super) struct Observations {
    pub(super) glucose: Vec<GlucoseSample>,
    pub(super) assays: Vec<Assay>,
    pub(super) metabolites: Vec<Metabolite>,
    pub(super) report: ObservationReport,
}

// A glucose stamp in this selection is a whole minute or a tenth. Convert
// the exact decimal stamp once. Gas observations retain their signed clock.
fn glucose_seconds(minutes: &str) -> Option<u32> {
    let (whole, tenths) = minutes.split_once('.').unwrap_or((minutes, "0"));
    let digit = tenths.parse::<u32>().ok()?;
    if tenths.len() != 1 || digit > 9 {
        return None;
    }
    whole
        .parse::<u32>()
        .ok()?
        .checked_mul(60)?
        .checked_add(6 * digit)
}

fn number(raw: &str) -> Option<f64> {
    raw.parse::<f64>()
        .ok()
        .filter(|v| v.is_finite() && *v >= 0.)
}

fn fields(raw: &str) -> Option<[&str; 10]> {
    let mut iter = raw.split('\t');
    let mut row = [""; 10];
    for field in &mut row {
        *field = iter.next()?;
    }
    iter.next().is_none().then_some(row)
}

pub(super) fn parse(text: &str, issues: &mut Vec<Issue>) -> Option<Observations> {
    // An edited reference file must not silently redefine V1 on rebuild.
    let digest = format!("{:x}", Sha256::digest(ARCHIVE.as_bytes()));
    if digest != V1_DIGEST {
        issues.push(Issue::observation(
            IssueCode::InvalidArchive,
            1,
            1,
            "bundled V1 digest",
            &digest,
            V1_DIGEST,
        ));
        return None;
    }
    let start = issues.len();
    let mut lines = text.lines();
    let header = lines.next().unwrap_or_default();
    if fields(header) != Some(FIELDS) {
        issues.push(Issue::observation(
            IssueCode::InvalidHeader,
            1,
            1,
            "header",
            header,
            &FIELDS.join("\t"),
        ));
        return None;
    }
    let expected: BTreeMap<_, _> = ARCHIVE
        .lines()
        .skip(1)
        .filter_map(fields)
        .map(|r| ((r[0], r[1]), r))
        .collect();
    let mut seen = BTreeSet::new();
    let mut data = Vec::new();
    for (index, raw) in lines.enumerate() {
        let line = index + 2;
        let Some(row) = fields(raw) else {
            issues.push(Issue::observation(
                IssueCode::InvalidShape,
                line,
                1,
                "record",
                raw,
                "10 fields",
            ));
            continue;
        };
        let key = (row[0], row[1]);
        let Some(reference) = expected.get(&key) else {
            issues.push(Issue::observation(
                IssueCode::InvalidSelection,
                line,
                1,
                "figure/source_line",
                raw,
                "selected V1 figure and source line",
            ));
            continue;
        };
        if !seen.insert(key) {
            issues.push(Issue::observation(
                IssueCode::DuplicateRecord,
                line,
                2,
                "source_line",
                row[1],
                "unique within a figure",
            ));
            continue;
        }
        let before = issues.len();
        for (i, &actual) in row.iter().enumerate() {
            if actual != reference[i] {
                let code = match i {
                    3 | 9 => IssueCode::UnitMismatch,
                    2 | 7 | 8 => match actual.parse::<f64>() {
                        Ok(v) if !v.is_finite() => IssueCode::NonFiniteValue,
                        Ok(v) if v < 0. && (i != 2 || row[0] != "3c") => IssueCode::NegativeValue,
                        _ => IssueCode::InvalidValue,
                    },
                    _ => IssueCode::InvalidSelection,
                };
                issues.push(
                    Issue::observation(code, line, i + 1, FIELDS[i], actual, reference[i])
                        .record(row[0], row[1]),
                );
            }
        }
        if issues.len() == before {
            data.push(row);
        }
    }
    for key in expected.keys().filter(|key| !seen.contains(*key)) {
        issues.push(Issue::observation(
            IssueCode::MissingRecord,
            1,
            2,
            "figure/source_line",
            "",
            &format!("{} / {}", key.0, key.1),
        ));
    }
    if start != issues.len() {
        return None;
    }
    let result = collect(data);
    if result.is_none() {
        issues.push(Issue::observation(
            IssueCode::InvalidSelection,
            1,
            1,
            "archive",
            "invalid V1 selection",
            "1797 V1 rows, 19 glucose knots and 52 complete triples at 19 times",
        ));
    }
    result
}

fn collect(data: Vec<[&str; 10]>) -> Option<Observations> {
    let mut glucose = Vec::new();
    let mut assays = BTreeMap::new();
    let mut metabolites = Vec::new();
    let mut gases = Vec::new();
    let mut redox_ratios = Vec::new();
    let mut counts = BTreeMap::new();
    let mut units = BTreeMap::new();
    let rows = data.len();
    for [fig, source, time, _, _, label, obs, raw, sd, unit] in data {
        let source_line = source.parse::<u32>().ok()?;
        let value = number(raw)?;
        *counts.entry(fig.to_owned()).or_default() += 1;
        units
            .entry(fig.to_owned())
            .or_insert_with(BTreeSet::new)
            .insert(unit.to_owned());
        match fig {
            "2b" => glucose.push(GlucoseSample {
                seconds: glucose_seconds(time)?,
                bath: Concentration(value / 1000.),
                sd: Concentration(number(sd)? / 1000.),
                source_line,
            }),
            "3c" => gases.push(GasRate {
                source_line,
                minutes: time
                    .parse::<f64>()
                    .ok()
                    .filter(|m| (-1.0..=9.0).contains(m))?,
                observable: obs.to_owned(),
                mmol_l_h: value,
                sd_mmol_l_h: number(sd)?,
            }),
            "4" | "5" if unit == "µmol/gDMB" => metabolites.push(Metabolite {
                figure: fig.into(),
                source_line,
                seconds: time.parse().ok()?,
                observable: obs.into(),
                replicate: label.into(),
                amount: DryAmount(value),
            }),
            // Keep derived diagnostics distinct from the amount series.
            "5" if unit == "1" => redox_ratios.push(Ratio {
                source_line,
                seconds: time.parse().ok()?,
                observable: obs.into(),
                replicate: label.into(),
                value,
            }),
            "6a" => {
                let seconds = time.parse::<u32>().ok()?;
                let assay = assays.entry((seconds, label)).or_insert_with(|| Assay {
                    seconds,
                    replicate: label.into(),
                    atp: None,
                    adp: None,
                    amp: None,
                    imp: None,
                    inosine: None,
                    hx: None,
                    archived_sum: None,
                    archived_charge: None,
                    source_lines: BTreeMap::new(),
                });
                if assay.source_lines.insert(obs.into(), source_line).is_some() {
                    return None;
                }
                let slot = match obs {
                    "adenosine triphosphate" => &mut assay.atp,
                    "adenosine diphosphate" => &mut assay.adp,
                    "adenosine monophosphate" => &mut assay.amp,
                    "inosine monophosphate" => &mut assay.imp,
                    "inosine" => &mut assay.inosine,
                    "hypoxanthine" => &mut assay.hx,
                    "ATP + ADP + AMP" => &mut assay.archived_sum,
                    "adenylate energy charge" if value <= 1. => {
                        if assay.archived_charge.replace(value).is_some() {
                            return None;
                        }
                        continue;
                    }
                    _ => return None,
                };
                if slot.replace(DryAmount(value)).is_some() {
                    return None;
                }
            }
            _ => return None,
        }
    }
    glucose.sort_by_key(GlucoseSample::seconds);
    gases.sort_by_key(|g| g.source_line);
    redox_ratios.sort_by_key(|r| r.source_line);
    metabolites.sort_by(|a, b| (&a.figure, a.source_line).cmp(&(&b.figure, b.source_line)));
    let assays: Vec<_> = assays.into_values().collect();
    let adenylates = summaries(&assays)?;
    let complete_triples = adenylates.iter().map(|s| s.replicates.len()).sum::<usize>();
    if rows != 1797
        || glucose.len() != 19
        || glucose.first()?.seconds() != 0
        || glucose.last()?.seconds() != 540
        || glucose.windows(2).any(|w| w[0].seconds() >= w[1].seconds())
        || complete_triples != 52
        || adenylates.len() != 19
    {
        return None;
    }
    let report = ObservationReport {
        rows,
        records_by_figure: counts,
        source_units_by_figure: units,
        glucose_knots: glucose.len(),
        glucose: glucose.clone(),
        assay_times: adenylates.len(),
        assay_replicates: assays.len(),
        complete_triples,
        adenylates,
        gases,
        redox_ratios,
    };
    Some(Observations {
        glucose,
        assays,
        metabolites,
        report,
    })
}

fn summaries(assays: &[Assay]) -> Option<Vec<Summary>> {
    let mut groups = BTreeMap::new();
    for a in assays {
        if let (Some(atp), Some(adp), Some(amp)) = (a.atp(), a.adp(), a.amp()) {
            let sum = atp + adp + amp;
            if sum <= 0.0 {
                return None;
            }
            let charge = (atp + 0.5 * adp) / sum;
            groups
                .entry(a.seconds)
                .or_insert_with(Vec::new)
                .push((&a.replicate, atp, sum, charge));
        }
    }
    let mut result = Vec::new();
    for (seconds, group) in groups {
        let count = f64::from(u32::try_from(group.len()).ok()?);
        let mean_atp = group.iter().map(|p| p.1).sum::<f64>() / count;
        result.push(Summary {
            seconds,
            replicates: group.iter().map(|p| p.0.clone()).collect(),
            mean_atp_umol_g: mean_atp,
            sample_sd_atp_umol_g: (count > 1.).then(|| {
                let squares = group.iter().map(|p| (p.1 - mean_atp).powi(2)).sum::<f64>();
                (squares / (count - 1.)).sqrt()
            }),
            mean_adenylates_umol_g: group.iter().map(|p| p.2).sum::<f64>() / count,
            mean_charge: group.iter().map(|p| p.3).sum::<f64>() / count,
        });
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_only_projection_reproduces_chapter_18() -> Result<(), &'static str> {
        let mut issues = vec![];
        let obs = parse(ARCHIVE, &mut issues).ok_or("valid data rejected")?;
        assert!(issues.is_empty());
        assert_eq!(obs.report.rows, 1797);
        assert_eq!(obs.report.records_by_figure["4"], 1030);
        assert_eq!(obs.report.assay_replicates, 57);
        assert_eq!(obs.report.complete_triples, 52);
        assert_eq!(obs.report.adenylates.len(), 19);
        assert_eq!(obs.report.gases.len(), 20);
        assert_eq!(
            obs.report.gases.iter().filter(|g| g.minutes < 0.).count(),
            2
        );
        let knot = obs
            .glucose
            .iter()
            .find(|g| g.seconds() == 102)
            .ok_or("missing knot")?;
        assert!((knot.mol_m3() - 0.0264).abs() < 1e-14);
        assert!((knot.sd_mol_m3() - 0.0107).abs() < 1e-14);
        assert_eq!(knot.source_line(), 11);
        let glycogen = obs
            .metabolites
            .iter()
            .filter(|m| {
                m.observable() == "glycogen (glucose equivalents)"
                    && m.replicate() == "A"
                    && m.seconds() == 0
            })
            .map(|m| (m.source_line(), m.umol_g()))
            .collect::<Vec<_>>();
        assert_eq!(glycogen, [(1228, 301.8), (1246, 324.)]);
        assert!(
            obs.metabolites
                .iter()
                .all(|m| !m.observable().contains(" / "))
        );
        let baseline_b = obs
            .assays
            .iter()
            .find(|a| a.seconds() == 0 && a.replicate() == "B")
            .ok_or("missing B")?;
        assert_eq!(baseline_b.atp(), None);
        assert_eq!(baseline_b.archived_sum(), None);
        assert_eq!(baseline_b.archived_charge(), Some(0.9184));
        let table = &obs.report.adenylates;
        assert_eq!(table[0].replicates, ["A", "C"]);
        assert!(!table.iter().any(|r| r.seconds == 120));
        for (time, mean, sd, sum, charge) in [
            (0, 8.233, 0.987, 10.430, 0.881),
            (80, 3.194, 0.554, 5.292, 0.757),
            (100, 3.553, 0.112, 6.337, 0.730),
            (130, 3.589, 0.226, 6.969, 0.682),
            (160, 3.453, 0.052, 6.290, 0.718),
            (540, 5.967, 1.009, 7.732, 0.868),
        ] {
            let row = table
                .iter()
                .find(|r| r.seconds == time)
                .ok_or("missing summary")?;
            assert!((row.mean_atp_umol_g - mean).abs() < 0.000501);
            assert!((row.sample_sd_atp_umol_g.ok_or("missing SD")? - sd).abs() < 0.000501);
            assert!((row.mean_adenylates_umol_g - sum).abs() < 0.000501);
            assert!((row.mean_charge - charge).abs() < 0.000501);
        }
        Ok(())
    }

    #[test]
    fn v1_identity_validation_reports_the_offending_cell() -> Result<(), Box<dyn std::error::Error>>
    {
        for (from, to, code, column) in [
            ("145.5", "NaN", "NonFiniteValue", 8),
            ("145.5", "inf", "NonFiniteValue", 8),
            ("145.5", "145.6", "InvalidValue", 8),
            ("12.7", "-1", "NegativeValue", 9),
            ("pooled", "non-adapted", "InvalidSelection", 5),
            ("µmol/L", "µmol/gDMB", "UnitMismatch", 10),
            ("\tmin\t", "\ts\t", "UnitMismatch", 4),
        ] {
            let mut issues = vec![];
            assert!(parse(&ARCHIVE.replacen(from, to, 1), &mut issues).is_none());
            let issue = serde_json::to_value(issues.first().ok_or("missing issue")?)?;
            assert_eq!(issue["code"], code);
            assert_eq!(issue["line"], 2);
            assert_eq!(issue["column"], column);
        }
        let first = ARCHIVE.lines().nth(1).ok_or("missing first row")?;
        for (bad, code) in [
            (format!("{ARCHIVE}{first}\n"), "DuplicateRecord"),
            (
                ARCHIVE.replacen(&format!("{first}\n"), "", 1),
                "MissingRecord",
            ),
            (ARCHIVE.replacen(first, "2b\t3", 1), "InvalidShape"),
        ] {
            let mut issues = vec![];
            assert!(parse(&bad, &mut issues).is_none());
            assert!(
                issues
                    .iter()
                    .any(|i| serde_json::to_value(i.code).is_ok_and(|value| value == code))
            );
        }
        Ok(())
    }
}
