//! Figure 4/5 whole-extract contrasts. Form sums within each extract before
//! differencing and summarizing. Only the balance audit uses GAP and BPG.
use crate::{Error, Ledger, Pool, Run, Study};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Quantity {
    G6p,
    Hex6p,
    Fbp,
    Dhap,
    Pg,
    Pep,
    Pyruvate,
    UdpGlucose,
    T6p,
    Nadh,
    PgPepPyruvate,
    PartialC3,
}
use Quantity::*;

const DIRECT: [(Quantity, &str); 10] = [
    (G6p, "glucose-6-phosphate (G6P)"),
    (Hex6p, "glucose-1-phosphate + fructose-6-phosphate (Hex6P)"),
    (Fbp, "fructose 1,6-bisphosphate (FBP)"),
    (Dhap, "dihydroxyacetone phosphate (DHAP)"),
    (Pg, "2/3-phosphoglyceric acid (2/3PG)"),
    (Pep, "phosphoenolpyruvic acid (PEP)"),
    (Pyruvate, "pyruvic acid (PYR)"),
    (UdpGlucose, "UDP-glucose"),
    (T6p, "trehalose-6-phosphate (T6P)"),
    (Nadh, "NADH"),
];

type Amounts = BTreeMap<Quantity, f64>;

#[derive(Debug, Serialize, Clone)]
pub(super) struct Levels {
    seconds: u32,
    g1p_umol_g: f64,
    f6p_umol_g: f64,
    pub(super) amounts_umol_g: Amounts,
}

#[derive(Debug, Serialize)]
pub(super) struct Observed {
    seconds: u32,
    convention: &'static str,
    stock_assumption: &'static str,
    pub(super) paired: BTreeMap<Quantity, Summary>,
    pub(super) joint: BTreeMap<Quantity, Summary>,
    limits: BTreeMap<Quantity, Vec<StockLimit>>,
}

#[derive(Debug, Serialize)]
pub(super) struct Summary {
    labels: Vec<String>,
    changes_in_label_order: Vec<f64>,
    n: usize,
    pub(super) mean_change: f64,
    pub(super) minimum_change: f64,
    pub(super) maximum_change: f64,
    sample_sd: Option<f64>,
}

#[derive(Debug, Serialize)]
struct StockLimit {
    label: String,
    initial_umol_g: f64,
    minimum_active_fraction_10_s: f64,
    minimum_active_fraction_full_series: f64,
    largest_drawdown_s: u32,
}

// Each measured hexose counts twice, trehalose phosphate four times.
// Only the transferred six-carbon part of UDP-glucose enters the tally.
fn derive(a: &mut Amounts) {
    if let (Some(pg), Some(pep), Some(pyr)) = (a.get(&Pg), a.get(&Pep), a.get(&Pyruvate)) {
        let lower = pg + pep + pyr;
        a.insert(PgPepPyruvate, lower);
        if [G6p, Hex6p, Fbp, UdpGlucose, T6p, Dhap]
            .iter()
            .all(|q| a.contains_key(q))
        {
            a.insert(
                PartialC3,
                2. * (a[&G6p] + a[&Hex6p] + a[&Fbp] + a[&UdpGlucose])
                    + 4. * a[&T6p]
                    + a[&Dhap]
                    + lower,
            );
        }
    }
}

pub(super) fn prediction(run: &Run) -> Result<Levels, Error> {
    let read = |p: Pool| run.solver.state()[p as usize];
    let g1p = read(Pool::G1p);
    let f6p = read(Pool::F6p);
    let mut amounts = Amounts::from([
        (G6p, read(Pool::G6p)),
        (Hex6p, g1p + f6p),
        (Fbp, read(Pool::Fbp)),
        (Dhap, read(Pool::Dhap)),
        (Pg, read(Pool::Pg2) + read(Pool::Pg3)),
        (Pep, read(Pool::Pep)),
        (Pyruvate, read(Pool::Pyruvate) + read(Pool::PyruvateM)),
        (UdpGlucose, read(Pool::Udg)),
        (T6p, read(Pool::T6p)),
        (Nadh, read(Pool::Nadh) + read(Pool::NadhM)),
    ]);
    derive(&mut amounts);
    if amounts.values().any(|x| !x.is_finite() || *x < 0.) {
        return Err(Error::Protocol {
            reason: "invalid onset assay projection",
        });
    }
    Ok(Levels {
        seconds: run.seconds,
        g1p_umol_g: g1p,
        f6p_umol_g: f6p,
        amounts_umol_g: amounts,
    })
}

fn summarize(deltas: &BTreeMap<&str, Amounts>, q: Quantity, joint: bool) -> Result<Summary, Error> {
    let mut labels = Vec::new();
    let mut values = Vec::new();
    for (label, row) in deltas {
        if (!joint || DIRECT.iter().all(|(field, _)| row.contains_key(field)))
            && let Some(&value) = row.get(&q)
        {
            labels.push((*label).to_owned());
            values.push(value);
        }
    }
    let n = values.len();
    let Some(&first) = values.first() else {
        return Err(Error::Protocol {
            reason: "no matched onset culture",
        });
    };
    let count = values.iter().fold(0., |n, _| n + 1.);
    let mean_change = values.iter().sum::<f64>() / count;
    let sample_sd = (n > 1).then(|| {
        (values
            .iter()
            .map(|x| (x - mean_change).powi(2))
            .sum::<f64>()
            / (count - 1.))
            .sqrt()
    });
    Ok(Summary {
        labels,
        n,
        mean_change,
        sample_sd,
        minimum_change: values.iter().copied().fold(first, f64::min),
        maximum_change: values.iter().copied().fold(first, f64::max),
        changes_in_label_order: values,
    })
}

pub(super) fn observed(study: &Study) -> Result<Observed, Error> {
    let mut cultures = BTreeMap::<_, BTreeMap<u32, Amounts>>::new();
    for record in study.0.metabolites() {
        let Some(&(q, _)) = DIRECT.iter().find(|(_, name)| *name == record.observable()) else {
            continue;
        };
        let row = cultures
            .entry(record.replicate())
            .or_default()
            .entry(record.seconds())
            .or_default();
        if row.insert(q, record.umol_g()).is_some() {
            return Err(Error::Protocol {
                reason: "ambiguous onset culture label",
            });
        }
    }
    let mut deltas = BTreeMap::new();
    let mut limits = BTreeMap::<_, Vec<StockLimit>>::new();
    for (label, mut rows) in cultures {
        for row in rows.values_mut() {
            derive(row);
        }
        let Some((base, after)) = rows.get(&0).zip(rows.get(&10)) else {
            continue;
        };
        let mut changes = Amounts::new();
        for (&q, &x) in base {
            if let Some(&y) = after.get(&q) {
                changes.insert(q, y - x);
            }
        }
        deltas.insert(label, changes);
        for (q, _) in DIRECT {
            let Some((&x, &y)) = base.get(&q).zip(after.get(&q)) else {
                continue;
            };
            if x <= 0. {
                return Err(Error::Protocol {
                    reason: "undefined active fraction at zero inventory",
                });
            }
            let mut minimum = x;
            let mut largest_drawdown_s = 0;
            for (&t, row) in &rows {
                if let Some(&amount) = row.get(&q)
                    && amount < minimum
                {
                    minimum = amount;
                    largest_drawdown_s = t;
                }
            }
            limits.entry(q).or_default().push(StockLimit {
                label: label.to_owned(),
                initial_umol_g: x,
                minimum_active_fraction_10_s: (1. - y / x).max(0.),
                minimum_active_fraction_full_series: 1. - minimum / x,
                largest_drawdown_s,
            });
        }
    }
    let mut paired = BTreeMap::new();
    let mut joint = BTreeMap::new();
    for q in DIRECT
        .map(|entry| entry.0)
        .into_iter()
        .chain([PgPepPyruvate, PartialC3])
    {
        paired.insert(q, summarize(&deltas, q, false)?);
        joint.insert(q, summarize(&deltas, q, true)?);
    }
    Ok(Observed {
        seconds: 10,
        convention: "Figure 4/5 changes from zero in µmol/g dry mass. Hex6P is G1P + F6P. PG is 2PG + 3PG. Partial C3 equivalents count 2(G6P + Hex6P + FBP + UDP-glucosyl) + 4 T6P + DHAP + PG + PEP + whole pyruvate. Joint requires every direct measurement at both times.",
        stock_assumption: "Lower bounds assume an unchanged inaccessible amount, fixed mass and exact recovery. Each culture uses its own observed baseline and available samples. A pooled bound cannot specify a compartment or isomer.",
        paired,
        joint,
        limits,
    })
}

// Independent reduction of the active stoichiometry. Internal isomerizations,
// payoff reactions and transfer between pyruvate compartments cancel.
pub(super) fn audit(ledger: &Ledger, seconds: u32) -> Result<f64, Error> {
    let get = |map: &BTreeMap<&'static str, f64>, id: &str| {
        map.get(id).copied().ok_or(Error::Protocol {
            reason: "missing onset ledger entry",
        })
    };
    let d = |id: &str| -> Result<f64, Error> {
        Ok(get(&ledger.amounts_umol_g, id)? - get(&ledger.initial_umol_g, id)?)
    };
    let extent = |id: &str| get(&ledger.net_extents_umol_g, id);
    let change = 2. * (d("G6P.c")? + d("F6P.c")? + d("G1P.c")? + d("FBP.c")? + d("UDG.c")?)
        + 4. * d("T6P.c")?
        + d("DHAP.c")?
        + d("GAP.c")?
        + d("BPG.c")?
        + d("PG2.c")?
        + d("PG3.c")?
        + d("PEP.c")?
        + d("Pyr.c")?
        + d("Pyr.m")?;
    let projected = 2. * extent("G01")?
        - extent("F01")?
        - extent("T02")?
        - 2. * (extent("S06")? - extent("S07")?)
        - 4. * extent("S04")?;
    let residual = change - projected;
    if !residual.is_finite() || residual.abs() > 1e-8 {
        return Err(Error::SupplyBalance {
            seconds,
            quantity: "partial C3 + GAP + BPG",
            change_umol_g: change,
            projected_umol_g: projected,
        });
    }
    Ok(residual)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Scenario, Stage};
    fn near(value: f64, expected: f64) {
        assert!((value - expected).abs() < 1e-10, "{value} vs {expected}");
    }

    #[test]
    fn comparisons_share_labels_before_aggregation() -> Result<(), Error> {
        let assay = observed(&Study::bundled()?)?;
        assert_eq!(assay.paired[&G6p].labels, ["A", "B", "C"]);
        assert!(assay.joint.values().all(|row| row.labels == ["B", "C"]));
        near(assay.joint[&G6p].mean_change, -0.45015);
        near(assay.paired[&Hex6p].mean_change, -0.082533333333333);
        let joint = &assay.joint[&PartialC3];
        near(joint.changes_in_label_order[0], -1.7581);
        near(joint.changes_in_label_order[1], -2.6551);
        near(joint.minimum_change, -2.6551);
        near(joint.maximum_change, -1.7581);
        near(joint.mean_change, -2.2066);
        near(
            joint.sample_sd.ok_or(Error::Protocol {
                reason: "missing SD",
            })?,
            0.897 / 2f64.sqrt(),
        );
        let b = &assay.limits[&Fbp][0];
        assert_eq!((b.label.as_str(), b.largest_drawdown_s), ("B", 160));
        near(b.minimum_active_fraction_10_s, 0.0961 / 0.5622);
        near(b.minimum_active_fraction_full_series, 1. - 0.1269 / 0.5622);
        Ok(())
    }

    #[test]
    fn whole_extract_projection_and_extent_audit() -> Result<(), Error> {
        let mut run = Study::bundled()?.start(Stage::M7, Scenario::Interruption)?;
        let base = prediction(&run)?;
        near(base.amounts_umol_g[&Hex6p], 1.794);
        near(base.amounts_umol_g[&PartialC3], 32.365);
        for _ in 0..10 {
            run.advance()?;
        }
        let mut ledger = run.network.ledger(run.solver.state())?;
        near(audit(&ledger, 10)?, 0.);
        ledger.amounts_umol_g.insert("GAP.c", 1.);
        assert!(matches!(
            audit(&ledger, 10),
            Err(Error::SupplyBalance { seconds: 10, .. })
        ));
        Ok(())
    }
}
