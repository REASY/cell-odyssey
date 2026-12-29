//! Conditional mass-balance tests on Figure 6a. No inferred multiplier changes
//! the data, a kinetic rate or the chemical inventory.
use crate::{Error, Stage, Study, purine::Limits};
use serde::Serialize;
use std::collections::BTreeMap;
use vita_model::Assay;

#[derive(Debug, Serialize)]
pub(super) struct AssayAudit {
    evidence: &'static str,
    assumptions: &'static str,
    interpretation: &'static str,
    sensitivity: &'static str,
    normalization: Normalization,
    missing: Vec<Missing>,
    limits: Limits,
    by_culture: BTreeMap<String, Culture>,
}

#[derive(Debug, Default, Serialize)]
struct Normalization {
    matched_triples: usize,
    amp_slope_through_origin: f64,
    max_abs_sum_fit_error_umol_g: f64,
    max_abs_sum_discrepancy_umol_g: f64,
    max_abs_charge_discrepancy: f64,
    max_abs_charge_error_using_archived_sum: f64,
}

#[derive(Debug, Serialize)]
struct Missing {
    replicate: String,
    seconds: u32,
    absent: Vec<&'static str>,
}

#[derive(Debug, Serialize)]
struct Culture {
    complete: Vec<Extract>,
    component_basis: Series,
    archived_basis: Series,
}

#[derive(Debug, Serialize)]
struct Extract {
    seconds: u32,
    atp_adp_amp_umol_g: f64,
    archived_sum_umol_g: f64,
    imp_ino_hx_umol_g: f64,
}

impl Extract {
    fn matched(a: &Assay) -> Option<Self> {
        Some(Self {
            seconds: a.seconds(),
            atp_adp_amp_umol_g: a.atp()? + a.adp()? + a.amp()?,
            archived_sum_umol_g: a.archived_sum()?,
            imp_ino_hx_umol_g: a.imp()? + a.inosine()? + a.hx()?,
        })
    }
}

#[derive(Debug, Serialize)]
struct Series {
    minimum_cumulative_absolute_transfer_umol_g: f64,
    successive: Vec<Window>,
    from_zero: Vec<Window>,
}

#[derive(Debug, Serialize)]
struct Window {
    start_s: u32,
    end_s: u32,
    measured_decrease_umol_g: f64,
    signed_minimum_transfer_umol_g: f64,
    minimum_absolute_mean_rate_umol_g_s: f64,
    nearest_mass_ratio: f64,
    nearest_recovery_ratio: f64,
}

fn normalization(rows: &[Assay]) -> Result<Normalization, Error> {
    let matched = rows
        .iter()
        .filter_map(|a| {
            Some((
                a.atp()? + a.adp()?,
                a.amp()?,
                a.atp()? + 0.5 * a.adp()?,
                a.archived_sum()?,
                a.archived_charge()?,
            ))
        })
        .collect::<Vec<_>>();
    let xy = matched
        .iter()
        .map(|(pair, amp, _, sum, _)| amp * (sum - pair))
        .sum::<f64>();
    let xx = matched.iter().map(|x| x.1 * x.1).sum::<f64>();
    if xx <= 0.0 || matched.iter().any(|x| x.3 <= 0.0 || x.0 + x.1 <= 0.) {
        return Err(Error::Protocol {
            reason: "undefined Figure 6a normalization",
        });
    }
    let slope = xy / xx;
    let mut summary = Normalization {
        matched_triples: matched.len(),
        amp_slope_through_origin: slope,
        ..Normalization::default()
    };
    for (pair, amp, numerator, sum, charge) in matched {
        let update = |peak: &mut f64, error: f64| *peak = peak.max(error.abs());
        update(
            &mut summary.max_abs_sum_fit_error_umol_g,
            sum - pair - slope * amp,
        );
        update(
            &mut summary.max_abs_sum_discrepancy_umol_g,
            sum - pair - amp,
        );
        update(
            &mut summary.max_abs_charge_discrepancy,
            charge - numerator / (pair + amp),
        );
        update(
            &mut summary.max_abs_charge_error_using_archived_sum,
            charge - numerator / sum,
        );
    }
    Ok(summary)
}

type Sample = (u32, f64);

fn reachable(limits: &Limits, seconds: u32) -> (f64, f64) {
    let initial = limits.initial_asuc_umol_g;
    let travel = limits.maximum_absolute_rate_umol_g_s * f64::from(seconds);
    (
        (initial - travel).max(0.),
        initial + travel.min(limits.maximum_inventory_gain_umol_g),
    )
}

// The unobserved ASuc amount x can move only inside [0,U] at |dx/dt| <= R.
// At each sample the minimum accumulated absolute transfer conditional on x is
// cost + distance(x, [lo,hi]) on the reachable domain. For a measured fall d,
// shift that optimal interval by the rate-limited d. The unavoidable excess is
// |d-shift|. Restricting the shifted interval to [0,U] adds the separation of
// the intervals if disjoint. This retains one shared ASuc path across windows.
fn series(data: &[Sample], limits: &Limits) -> Series {
    let upper = limits.initial_asuc_umol_g + limits.maximum_inventory_gain_umol_g;
    let allowance = |dt| limits.maximum_absolute_rate_umol_g_s * f64::from(dt);
    let window = |(start_s, start): Sample, (end_s, end): Sample| {
        let dt = end_s - start_s;
        let cap = allowance(dt);
        let (low, high) = reachable(limits, start_s);
        let fall = start - end;
        let residual = fall - fall.clamp(-cap.min(high), cap.min(upper - low));
        // Solve start - ratio × end = nearest permitted change in ASuc.
        let ratio = 1. + residual / end;
        Window {
            start_s,
            end_s,
            measured_decrease_umol_g: fall,
            signed_minimum_transfer_umol_g: residual,
            minimum_absolute_mean_rate_umol_g_s: residual.abs() / f64::from(dt),
            nearest_mass_ratio: ratio,
            nearest_recovery_ratio: 1. / ratio,
        }
    };
    let first = data[0];
    let (mut lo, mut hi) = reachable(limits, first.0);
    let mut cost = 0.;
    let mut successive = Vec::new();
    for pair in data.windows(2) {
        let w = window(pair[0], pair[1]);
        let cap = allowance(w.end_s - w.start_s);
        let shift = w.measured_decrease_umol_g.clamp(-cap, cap);
        lo += shift;
        hi += shift;
        cost += (w.measured_decrease_umol_g - shift).abs() + (-hi).max(lo - upper).max(0.);
        lo = lo.clamp(0., upper);
        hi = hi.clamp(0., upper);
        successive.push(w);
    }
    let from_zero = data
        .iter()
        .skip(1)
        .filter(|_| first.0 == 0)
        .map(|&s| window(first, s))
        .collect();
    Series {
        minimum_cumulative_absolute_transfer_umol_g: cost,
        successive,
        from_zero,
    }
}

pub(super) fn assess(study: &Study) -> Result<AssayAudit, Error> {
    let limits = Limits::reference(study, Stage::M5)?;
    let rows = study.0.assays();
    let mut groups = BTreeMap::<_, Vec<Extract>>::new();
    let mut missing = Vec::new();
    for a in rows {
        let replicate = a.replicate().to_owned();
        let seconds = a.seconds();
        let fields = [
            ("ATP", a.atp()),
            ("ADP", a.adp()),
            ("AMP", a.amp()),
            ("IMP", a.imp()),
            ("Ino", a.inosine()),
            ("Hx", a.hx()),
            ("archived_sum", a.archived_sum()),
            ("archived_charge", a.archived_charge()),
        ];
        let absent: Vec<_> = fields
            .iter()
            .filter(|f| f.1.is_none())
            .map(|f| f.0)
            .collect();
        if !absent.is_empty() {
            missing.push(Missing {
                replicate: replicate.clone(),
                seconds,
                absent,
            });
        }
        if let Some(extract) = Extract::matched(a) {
            groups.entry(replicate).or_default().push(extract);
        }
    }
    let mut by_culture = BTreeMap::new();
    for (label, mut complete) in groups {
        complete.sort_by_key(|x| x.seconds);
        let compute = |basis: fn(&Extract) -> f64| {
            let data: Vec<_> = complete
                .iter()
                .map(|x| (x.seconds, basis(x) + x.imp_ino_hx_umol_g))
                .collect();
            if data.is_empty()
                || data.iter().any(|s| s.1 <= 0.)
                || data.windows(2).any(|w| w[0].0 >= w[1].0)
            {
                return Err(Error::Protocol {
                    reason: "invalid matched Figure 6a series",
                });
            }
            Ok(series(&data, &limits))
        };
        by_culture.insert(
            label,
            Culture {
                component_basis: compute(|x| x.atp_adp_amp_umol_g)?,
                archived_basis: compute(|x| x.archived_sum_umol_g)?,
                complete,
            },
        );
    }
    Ok(AssayAudit {
        evidence: "DataverseNL 10.34894/LOOQ71 V1, Figure 6a, non-adapted 0–540 s. Regress archived sum minus ATP and ADP on AMP. The archived basis tests reporting sensitivity only.",
        assumptions: "Exact matched observations, fixed mass and quantitative recovery. Only ASuc can absorb changes internally subject to M5 inventory and rate limits. A later first complete extract permits any reachable ASuc amount.",
        interpretation: "Positive signed transfer leaves the tracked purines. Negative enters. Windows are separate bounds. The cumulative minimum shares one ASuc path. Other chemistry may tighten it. Neither the pathway nor an assay correction is identified.",
        sensitivity: "Nearest follow-up to start ratio eliminating the interval residual by rescaling all six measurements. Vary only the mass denominator or only common recovery while keeping the M5 limits fixed.",
        normalization: normalization(rows)?,
        missing,
        limits,
        by_culture,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn near(x: f64, target: f64) {
        assert!((x - target).abs() < 1e-10, "{x} vs {target}");
    }

    #[test]
    fn frozen_subset_retains_both_measurement_bases() -> Result<(), Error> {
        let audit = assess(&Study::bundled()?)?;
        let n = audit.normalization;
        assert_eq!(n.matched_triples, 52);
        near(n.amp_slope_through_origin, 0.824498821338);
        near(n.max_abs_sum_fit_error_umol_g, 0.000130442048);
        near(n.max_abs_charge_error_using_archived_sum, 0.000055513315);
        assert_eq!(audit.missing.len(), 11);
        let cultures = audit.by_culture;
        assert_eq!(
            ["A", "B", "C"].map(|r| cultures[r].complete.len()),
            [10, 17, 19]
        );
        assert!(cultures["A"].component_basis.from_zero.is_empty());
        let c = &cultures["C"];
        let w = &c.component_basis.from_zero[6];
        assert_eq!((w.start_s, w.end_s), (0, 80));
        near(w.signed_minimum_transfer_umol_g, 1.5885);
        near(w.nearest_mass_ratio, 1.259262281704);
        near(w.nearest_recovery_ratio, 0.794115741041);
        near(
            c.archived_basis.from_zero[6].signed_minimum_transfer_umol_g,
            1.6287,
        );
        near(
            c.component_basis
                .minimum_cumulative_absolute_transfer_umol_g,
            7.5356,
        );
        Ok(())
    }

    #[test]
    fn windows_cannot_spend_the_same_storage_twice() {
        let limits = Limits {
            initial_asuc_umol_g: 0.,
            maximum_inventory_gain_umol_g: 1.,
            maximum_absolute_rate_umol_g_s: 1.,
        };
        let s = series(&[(0, 4.), (1, 3.), (2, 2.), (3, 5.)], &limits);
        near(s.successive[0].signed_minimum_transfer_umol_g, 0.);
        near(s.successive[1].signed_minimum_transfer_umol_g, 0.);
        near(s.successive[2].signed_minimum_transfer_umol_g, -2.);
        near(s.minimum_cumulative_absolute_transfer_umol_g, 3.);
    }
}
