//! Apply the same whole-extract observation operator to each measured culture
//! and simulated state. Pair first, including all terms of sums and fractions.
use crate::{
    Error, Run, Study,
    validation::{Analyte, Targets, targets},
};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
enum Quantity {
    FbpUmolG,
    PepUmolG,
    PgPepUmolG,
    PgPepPyruvateUmolG,
    PyruvateUmolG,
    TrehaloseUmolG,
    NadhUmolG,
    NadTotalUmolG,
    NadhFraction,
}

impl Quantity {
    const ALL: [Self; 9] = [
        Self::FbpUmolG,
        Self::PepUmolG,
        Self::PgPepUmolG,
        Self::PgPepPyruvateUmolG,
        Self::PyruvateUmolG,
        Self::TrehaloseUmolG,
        Self::NadhUmolG,
        Self::NadTotalUmolG,
        Self::NadhFraction,
    ];

    fn level(self, get: impl Fn(Analyte) -> Option<f64>) -> Option<f64> {
        use Analyte::*;
        match self {
            Self::FbpUmolG => get(Fbp),
            Self::PepUmolG => get(Pep),
            Self::PgPepUmolG => Some(get(Pg2And3)? + get(Pep)?),
            Self::PgPepPyruvateUmolG => Some(get(Pg2And3)? + get(Pep)? + get(Pyr)?),
            Self::PyruvateUmolG => get(Pyr),
            Self::TrehaloseUmolG => get(Trehalose),
            Self::NadhUmolG => get(Nadh),
            Self::NadTotalUmolG => Some(get(Nad)? + get(Nadh)?),
            Self::NadhFraction => {
                let reduced = get(Nadh)?;
                let total = get(Nad)? + reduced;
                if total > 0. {
                    Some(reduced / total)
                } else {
                    None
                }
            }
        }
    }
}

#[derive(Debug, Serialize)]
pub(super) struct Contrast {
    seconds: u32,
    quantity: Quantity,
    labels: Vec<String>,
    n: usize,
    mean_change: Option<f64>,
    sample_sd: Option<f64>,
}

#[derive(Debug, Serialize)]
pub(super) struct Projection {
    seconds: u32,
    #[serde(flatten)]
    levels: BTreeMap<Quantity, Option<f64>>,
}

pub(super) fn prediction(run: &Run) -> Projection {
    let levels = Quantity::ALL
        .into_iter()
        .map(|q| (q, q.level(|a| Some(a.project(run)))))
        .collect();
    Projection {
        seconds: run.seconds,
        levels,
    }
}

fn paired(rows: &Targets, seconds: u32, quantity: Quantity) -> Result<Contrast, Error> {
    let Some((base, end)) = rows.get(&0).zip(rows.get(&seconds)) else {
        return Err(Error::Protocol {
            reason: "missing Figure 4/5 observation time",
        });
    };
    let cultures: BTreeSet<_> = base.values().flat_map(|r| r.keys()).collect();
    let mut labels = Vec::new();
    let mut changes = Vec::new();
    let mut count = 0.;
    for label in cultures {
        let initial = quantity.level(|a| base.get(&a)?.get(label).copied());
        let later = quantity.level(|a| end.get(&a)?.get(label).copied());
        if let Some((x, y)) = initial.zip(later) {
            labels.push(label.clone());
            changes.push(y - x);
            count += 1.;
        }
    }
    let n = changes.len();
    let mean_change = (n > 0).then(|| changes.iter().sum::<f64>() / count);
    let sample_sd = mean_change.filter(|_| n > 1).map(|mean| {
        let squared = changes.iter().map(|x| (x - mean).powi(2)).sum::<f64>();
        (squared / (count - 1.)).sqrt()
    });
    Ok(Contrast {
        seconds,
        quantity,
        labels,
        n,
        mean_change,
        sample_sd,
    })
}

pub(super) fn observed(study: &Study) -> Result<Vec<Contrast>, Error> {
    let rows = targets(study);
    let mut result = Vec::new();
    for seconds in [10, 80, 100] {
        for quantity in Quantity::ALL {
            result.push(paired(&rows, seconds, quantity)?);
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Scenario, Stage};
    use Quantity::*;

    #[test]
    fn matched_changes_and_missing_samples() -> Result<(), Error> {
        let data = observed(&Study::bundled()?)?;
        assert_eq!(data.len(), 27);
        assert_eq!(
            data.iter()
                .find(|row| row.quantity == FbpUmolG && row.seconds == 80)
                .map(|row| row.n),
            Some(0)
        );
        let at = |t, q| {
            data.iter()
                .find(|c| c.seconds == t && c.quantity == q)
                .ok_or(Error::Protocol {
                    reason: "missing contrast",
                })
        };
        let missing = at(10, TrehaloseUmolG)?;
        assert_eq!(
            (missing.n, missing.mean_change, missing.sample_sd),
            (0, None, None)
        );
        for (t, q, expected, sd) in [
            (10, PgPepUmolG, -0.1925, 0.078757158405),
            (80, PgPepPyruvateUmolG, -0.4946, 0.138734350469),
            (80, TrehaloseUmolG, -4.62385, 3.643226268707),
            (80, NadhFraction, -0.020941711836, 0.002261319109),
            (100, NadTotalUmolG, -0.0846, 0.015697770542),
        ] {
            let row = at(t, q)?;
            assert_eq!(
                row.labels,
                if t == 10 {
                    vec!["A", "B", "C"]
                } else {
                    vec!["B", "C"]
                }
            );
            assert!(
                row.mean_change
                    .is_some_and(|v| (v - expected).abs() < 1e-10)
            );
            assert!(row.sample_sd.is_some_and(|v| (v - sd).abs() < 1e-10));
        }
        Ok(())
    }

    #[test]
    fn projections_are_levels_and_use_both_compartments() -> Result<(), Box<dyn std::error::Error>>
    {
        let study = Study::bundled()?;
        let run = study.start(Stage::M6, Scenario::Interruption)?;
        let values = serde_json::to_value(prediction(&run))?;
        assert_eq!(values["seconds"], 0);
        for (key, level) in [
            ("pg_pep_pyruvate_umol_g", 3.845),
            ("nad_total_umol_g", 3.807),
            ("nadh_fraction", 0.172 / 3.807),
        ] {
            assert!((values[key].as_f64().ok_or("missing level")? - level).abs() < 1e-12);
        }
        assert_eq!(NadhFraction.level(|_| Some(0.)), None);
        Ok(())
    }
}
