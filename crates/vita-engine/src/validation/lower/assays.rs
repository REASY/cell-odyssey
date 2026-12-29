//! Matched Figure 4/5 endpoint contrasts. Keep the frozen measurements
//! separate from the counterfactual effect of a common recovery factor.
use crate::{
    Error, Study,
    validation::{Analyte, Targets, targets},
};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum Quantity {
    Pg,
    Pep,
    Pyruvate,
    Lower,
    Nadh,
    NadTotal,
}
use Quantity::*;

pub(super) const CHECKS: [Quantity; 5] = [Pg, Pep, Pyruvate, Lower, Nadh];
type Amounts = BTreeMap<Quantity, f64>;

#[derive(Debug, Serialize)]
pub(super) struct Observed {
    convention: &'static str,
    sensitivity: &'static str,
    by_culture: BTreeMap<String, Culture>,
    ten_second_changes_umol_g: BTreeMap<Quantity, Summary>,
    ten_second_pg_pep_change_umol_g: Summary,
    ten_second_pyruvate_fraction_change: Summary,
    ten_second_nadh_fraction_change: Summary,
}

#[derive(Debug, Serialize)]
struct Summary {
    labels: Vec<String>,
    n: usize,
    mean_change: f64,
    minimum_change: f64,
    maximum_change: f64,
    sample_sd: Option<f64>,
}

#[derive(Debug, Serialize)]
struct Culture {
    baseline: Extract,
    at_10_s: FollowUp,
    at_20_s: FollowUp,
}

#[derive(Debug, Serialize)]
struct Extract {
    amounts_umol_g: Amounts,
    pg_pep_umol_g: f64,
    pyruvate_fraction: f64,
    nad_oxidized_umol_g: Option<f64>,
    nadh_fraction: Option<f64>,
    nadh_over_nad_oxidized: Option<f64>,
    nadp_total_umol_g: Option<f64>,
}

#[derive(Debug, Serialize)]
struct FollowUp {
    extract: Extract,
    change_umol_g: Amounts,
    implied_imbalances_umol_g_s: Imbalances,
    pg_pep_change_umol_g: f64,
    pyruvate_fraction_change: f64,
    nadh_fraction_change: Option<f64>,
    k_for_no_change: Amounts,
    k_preserving_nad: Option<f64>,
    k_preserving_nadp: Option<f64>,
    change_at_nad_k_umol_g: Option<Amounts>,
}

/// Relative to PGK, all three downstream average rates are determined
/// under the active stoichiometry. The common offset remains unobserved.
#[derive(Debug, Serialize)]
struct Imbalances {
    enolase_minus_pgk: f64,
    pyk_minus_pgk: f64,
    consumption_minus_pgk: f64,
    minimum_maximum_departure_from_common_rate: f64,
    nadh_oxidation_minus_production: Option<f64>,
}

impl Imbalances {
    fn from_changes(change: &Amounts, elapsed_s: u32) -> Self {
        let t = f64::from(elapsed_s);
        let enolase_minus_pgk = -change[&Pg] / t;
        let pyk_minus_pgk = -(change[&Pg] + change[&Pep]) / t;
        let consumption_minus_pgk = -change[&Lower] / t;
        let offsets = [enolase_minus_pgk, pyk_minus_pgk, consumption_minus_pgk];
        // PGK itself supplies the fourth offset, zero. The best common
        // rate is the midpoint of the extreme rates, for signed fluxes.
        let max = offsets.into_iter().fold(0., f64::max);
        let min = offsets.into_iter().fold(0., f64::min);
        Self {
            enolase_minus_pgk,
            pyk_minus_pgk,
            consumption_minus_pgk,
            minimum_maximum_departure_from_common_rate: (max - min) / 2.,
            nadh_oxidation_minus_production: change.get(&Nadh).map(|h| -h / t),
        }
    }
}

#[derive(Debug, Serialize)]
pub(super) struct Bounds {
    pub(super) shared_error_umol_g: f64,
    pub(super) shared_k: f64,
    pub(super) pg_pep_error_umol_g: f64,
    pub(super) pg_pep_k: f64,
    pub(super) pyruvate_k: f64,
    pub(super) separate_error_umol_g: f64,
}

impl Extract {
    fn read(study: &Study, rows: &Targets, label: &str, t: u32) -> Result<Self, Error> {
        let get = |a| rows.get(&t)?.get(&a)?.get(label).copied();
        let (Some(pg), Some(pep), Some(pyr)) =
            (get(Analyte::Pg2And3), get(Analyte::Pep), get(Analyte::Pyr))
        else {
            return Err(Error::Protocol {
                reason: "incomplete Figure 4 lower glycolytic extract",
            });
        };
        let lower = pg + pep + pyr;
        let mut amounts = Amounts::from([(Pg, pg), (Pep, pep), (Pyruvate, pyr), (Lower, lower)]);
        let nad = get(Analyte::Nad);
        if let Some((ox, red)) = nad.zip(get(Analyte::Nadh)) {
            amounts.insert(Nadh, red);
            amounts.insert(NadTotal, red + ox);
        }
        if amounts.values().any(|x| !x.is_finite() || *x <= 0.) {
            return Err(Error::Protocol {
                reason: "undefined lower glycolytic recovery ratio",
            });
        }
        let cofactor = |name| {
            study
                .0
                .metabolites()
                .iter()
                .find(|m| {
                    m.figure() == "5"
                        && m.seconds() == t
                        && m.replicate() == label
                        && m.observable() == name
                })
                .map(|m| m.umol_g())
        };
        Ok(Self {
            pg_pep_umol_g: pg + pep,
            pyruvate_fraction: pyr / lower,
            nad_oxidized_umol_g: nad,
            nadh_fraction: amounts.get(&Nadh).map(|h| h / amounts[&NadTotal]),
            nadh_over_nad_oxidized: nad
                .filter(|x| *x > 0.)
                .zip(get(Analyte::Nadh))
                .map(|(ox, h)| h / ox),
            nadp_total_umol_g: cofactor("NADP+")
                .zip(cofactor("NADPH"))
                .map(|(ox, h)| ox + h),
            amounts_umol_g: amounts,
        })
    }

    fn compare(&self, later: Extract, elapsed_s: u32) -> FollowUp {
        let paired = |f: fn(f64, f64) -> f64| {
            self.amounts_umol_g
                .iter()
                .filter_map(|(&q, &x)| Some((q, f(x, *later.amounts_umol_g.get(&q)?))))
                .collect::<Amounts>()
        };
        let k_for_no_change = paired(|x, y| x / y);
        let k_preserving_nad = k_for_no_change.get(&NadTotal).copied();
        let change_at_nad_k_umol_g = k_preserving_nad.map(|k| {
            k_for_no_change
                .keys()
                .map(|&q| (q, k * later.amounts_umol_g[&q] - self.amounts_umol_g[&q]))
                .collect()
        });
        let change_umol_g = paired(|x, y| y - x);
        FollowUp {
            implied_imbalances_umol_g_s: Imbalances::from_changes(&change_umol_g, elapsed_s),
            change_umol_g,
            pg_pep_change_umol_g: later.pg_pep_umol_g - self.pg_pep_umol_g,
            pyruvate_fraction_change: later.pyruvate_fraction - self.pyruvate_fraction,
            nadh_fraction_change: later
                .nadh_fraction
                .zip(self.nadh_fraction)
                .map(|(y, x)| y - x),
            k_for_no_change,
            k_preserving_nad,
            change_at_nad_k_umol_g,
            k_preserving_nadp: self
                .nadp_total_umol_g
                .zip(later.nadp_total_umol_g)
                .filter(|(_, y)| *y > 0.)
                .map(|(x, y)| x / y),
            extract: later,
        }
    }
}

impl Observed {
    pub(super) fn read(study: &Study) -> Result<Self, Error> {
        let rows = targets(study);
        let mut by_culture = BTreeMap::new();
        for label in ["A", "B", "C"] {
            let read = |t| Extract::read(study, &rows, label, t);
            let baseline = read(0)?;
            by_culture.insert(
                label.to_owned(),
                Culture {
                    at_10_s: baseline.compare(read(10)?, 10),
                    at_20_s: baseline.compare(read(20)?, 20),
                    baseline,
                },
            );
        }
        let summarize = |get: &dyn Fn(&FollowUp) -> Option<f64>| -> Result<Summary, Error> {
            let (labels, values): (Vec<_>, Vec<_>) = by_culture
                .iter()
                .filter_map(|(label, c)| Some((label.clone(), get(&c.at_10_s)?)))
                .unzip();
            let Some(&first) = values.first() else {
                return Err(Error::Protocol {
                    reason: "no matched lower glycolytic measurement",
                });
            };
            let count = values.iter().fold(0., |n, _| n + 1.);
            let mean = values.iter().sum::<f64>() / count;
            Ok(Summary {
                labels,
                n: values.len(),
                mean_change: mean,
                minimum_change: values.iter().copied().fold(first, f64::min),
                maximum_change: values.iter().copied().fold(first, f64::max),
                sample_sd: (count > 1.).then(|| {
                    (values.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (count - 1.)).sqrt()
                }),
            })
        };
        let mut ranges = BTreeMap::new();
        for q in CHECKS.into_iter().chain([NadTotal]) {
            ranges.insert(q, summarize(&|r| r.change_umol_g.get(&q).copied())?);
        }
        Ok(Self {
            convention: "V1 Figures 4 and 5. Follow-up minus same-culture baseline. PG sums 2PG and 3PG. Lower sums PG, PEP and pyruvate. Compute fractions of lower carbon and total NAD within extracts before pairing. No redox data for A.",
            sensitivity: "k multiplies the follow-up alone. A common scale preserves within-extract ratios. Applying the NAD-preserving scale to carbon also assumes shared recovery across assays. Model bounds minimize the largest absolute 10 s discrepancy with a common k or separate pyruvate scaling. Zero k denotes a limiting value only. No corrections enter the model.",
            ten_second_changes_umol_g: ranges,
            ten_second_pg_pep_change_umol_g: summarize(&|s| Some(s.pg_pep_change_umol_g))?,
            ten_second_pyruvate_fraction_change: summarize(&|s| Some(s.pyruvate_fraction_change))?,
            ten_second_nadh_fraction_change: summarize(&|s| s.nadh_fraction_change)?,
            by_culture,
        })
    }

    pub(super) fn contains(&self, q: Quantity, change: f64) -> bool {
        let range = &self.ten_second_changes_umol_g[&q];
        (range.minimum_change..=range.maximum_change).contains(&change)
    }

    pub(super) fn recovery_bounds(
        &self,
        predicted: &BTreeMap<Quantity, f64>,
    ) -> Result<BTreeMap<String, Bounds>, Error> {
        let mut result = BTreeMap::new();
        for (label, c) in &self.by_culture {
            let pair = |q| {
                let change =
                    predicted
                        .get(&q)
                        .filter(|x| x.is_finite())
                        .ok_or(Error::Protocol {
                            reason: "missing finite lower glycolytic prediction",
                        })?;
                Ok::<_, Error>((
                    c.baseline.amounts_umol_g[&q] + change,
                    c.at_10_s.extract.amounts_umol_g[&q],
                ))
            };
            let points = [pair(Pg)?, pair(Pep)?, pair(Pyruvate)?];
            let (shared_k, shared_error_umol_g) = minimax(&points);
            let (pg_pep_k, pg_pep_error_umol_g) = minimax(&points[..2]);
            let (pyruvate_k, pyr_error) = minimax(&points[2..]);
            result.insert(
                label.clone(),
                Bounds {
                    shared_error_umol_g,
                    shared_k,
                    pg_pep_k,
                    pg_pep_error_umol_g,
                    pyruvate_k,
                    separate_error_umol_g: pg_pep_error_umol_g.max(pyr_error),
                },
            );
        }
        Ok(result)
    }
}

// Minimize max_i |k y_i - x_i|, x = measured baseline + predicted change.
// All y are strictly positive. The upper envelope of the increasing lines
// intersects that of the decreasing lines at an opposite-sign pair, possibly
// i=j. The nonnegative boundary k=0 covers infeasible negative targets.
fn minimax(points: &[(f64, f64)]) -> (f64, f64) {
    let worst = |k: f64| {
        points
            .iter()
            .map(|&(x, y)| (k * y - x).abs())
            .fold(0., f64::max)
    };
    let mut best = (0., worst(0.));
    for (i, &(x, y)) in points.iter().enumerate() {
        for &(a, b) in &points[i..] {
            let k = (x + a) / (y + b);
            if k > 0. && k.is_finite() {
                let error = worst(k);
                if error < best.1 {
                    best = (k, error);
                }
            }
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(value: f64, expected: f64) {
        assert!((value - expected).abs() < 1e-10, "{value} vs {expected}");
    }

    #[test]
    fn ratios_precede_pairing_and_missing_cultures_are_excluded() -> Result<(), Error> {
        let o = Observed::read(&Study::bundled()?)?;
        assert_eq!(o.ten_second_changes_umol_g[&Lower].labels, ["A", "B", "C"]);
        assert_eq!(o.ten_second_changes_umol_g[&Nadh].labels, ["B", "C"]);
        close(
            o.ten_second_changes_umol_g[&Lower].mean_change,
            -0.47753333333333,
        );
        close(o.ten_second_pg_pep_change_umol_g.mean_change, -0.1925);
        close(
            o.ten_second_nadh_fraction_change.mean_change,
            -0.01386484755174,
        );
        close(o.ten_second_changes_umol_g[&NadTotal].mean_change, 0.32355);
        assert!(o.contains(Pep, -0.05));
        assert!(!o.contains(Pep, 0.));
        assert!(!o.contains(Pep, f64::NAN));
        assert_eq!(o.by_culture["A"].at_10_s.k_preserving_nad, None);
        let c = &o.by_culture["C"];
        close(c.at_20_s.change_umol_g[&Nadh], 0.0026);
        let ten = &c.at_10_s.implied_imbalances_umol_g_s;
        close(ten.enolase_minus_pgk, 0.01691);
        close(ten.pyk_minus_pgk, 0.02782);
        close(ten.consumption_minus_pgk, 0.07289);
        close(ten.minimum_maximum_departure_from_common_rate, 0.036445);
        let twenty = &o.by_culture["A"].at_20_s.implied_imbalances_umol_g_s;
        close(
            twenty.minimum_maximum_departure_from_common_rate,
            0.3321 / 40.,
        );
        let adjusted = c
            .at_10_s
            .change_at_nad_k_umol_g
            .as_ref()
            .ok_or(Error::Protocol {
                reason: "missing NAD sensitivity",
            })?;
        close(adjusted[&NadTotal], 0.);
        close(adjusted[&Nadh], -0.042617663131);
        close(adjusted[&Lower], -1.079779655141);
        Ok(())
    }

    #[test]
    fn free_pyruvate_scale_leaves_a_two_analyte_lower_bound() -> Result<(), Error> {
        let observed = Observed::read(&Study::bundled()?)?;
        let no_change = Amounts::from([(Pg, 0.), (Pep, 0.), (Pyruvate, 0.)]);
        let bounds = observed.recovery_bounds(&no_change)?;
        for (key, common, separate) in [
            ("A", 0.195437139, 0.044346921),
            ("B", 0.07983792366, 0.01083221709),
            ("C", 0.374202063674, 0.077590355086),
        ] {
            close(bounds[key].shared_error_umol_g, common);
            close(bounds[key].separate_error_umol_g, separate);
        }
        assert!(observed.recovery_bounds(&Amounts::new()).is_err());
        // If the predicted decline exceeds this culture's entire baseline,
        // even an independent nonnegative correction cannot fit pyruvate.
        let mut depleted = no_change;
        depleted.insert(Pyruvate, -0.8);
        let relaxed = observed.recovery_bounds(&depleted)?;
        assert_eq!(relaxed["B"].pyruvate_k, 0.);
        close(relaxed["B"].separate_error_umol_g, 0.8 - 0.5763);
        assert_eq!(minimax(&[(-2., 1.)]), (0., 2.));
        assert_eq!(minimax(&[(1., 2.), (2., 4.)]), (0.5, 0.));
        Ok(())
    }
}
