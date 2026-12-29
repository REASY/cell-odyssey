//! Independent projections of cumulative net extents. Never approximate an
//! extent by multiplying an instantaneous display rate by elapsed time.
use super::assays::Quantity::{self, *};
use crate::{Error, Ledger, Run, Sample, homeostasis::Budget};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(super) struct Snapshot {
    pub(super) sample: Sample,
    pub(super) change_umol_g: BTreeMap<Quantity, f64>,
    pg_pep_change_umol_g: f64,
    pyruvate_fraction_change: f64,
    nadh_fraction_change: f64,
    bpg_change_umol_g: f64,
    pyruvate_consumed_umol_g: f64,
    nadh_produced_umol_g: f64,
    nadh_oxidized_umol_g: f64,
    net_extents_umol_g: BTreeMap<&'static str, f64>,
    atp_budget_umol_g: Budget,
    pub(super) maximum_residual_umol_g: f64,
}

impl Snapshot {
    pub(super) fn read(run: &Run) -> Result<Self, Error> {
        let ledger = run.network.ledger(run.solver.state())?;
        let a = &ledger.amounts_umol_g;
        let b = &ledger.initial_umol_g;
        let change = |id: &str| a[id] - b[id];
        let v = &ledger.net_extents_umol_g;
        let pg = change("PG2.c") + change("PG3.c");
        let pep = change("PEP.c");
        let pyr = change("Pyr.c") + change("Pyr.m");
        let h = change("NADH.c") + change("NADH.m");
        let total = h + change("NADox.c") + change("NADox.m");
        let pyr0 = b["Pyr.c"] + b["Pyr.m"];
        let l0 = b["PG2.c"] + b["PG3.c"] + b["PEP.c"] + pyr0;
        let h0 = b["NADH.c"] + b["NADH.m"];
        let nad0 = b["NADox.c"] + b["NADox.m"] + h0;
        let lower = pg + pep + pyr;
        if l0 + lower <= 0. || nad0 + total <= 0. {
            return Err(Error::Protocol {
                reason: "empty lower carbon or NAD(H) inventory",
            });
        }
        Ok(Self {
            sample: run.sample()?,
            change_umol_g: BTreeMap::from([
                (Pg, pg),
                (Pep, pep),
                (Pyruvate, pyr),
                (Lower, lower),
                (Nadh, h),
                (NadTotal, total),
            ]),
            pg_pep_change_umol_g: pg + pep,
            pyruvate_fraction_change: (pyr0 + pyr) / (l0 + lower) - pyr0 / l0,
            nadh_fraction_change: (h0 + h) / (nad0 + total) - h0 / nad0,
            bpg_change_umol_g: change("BPG.c"),
            pyruvate_consumed_umol_g: v["F01"] + v["T02"],
            nadh_produced_umol_g: v["G06"] + v["T02"] + v["T05"] + v["T06"] + v["T10"],
            nadh_oxidized_umol_g: v["W01"] + v["W02"],
            net_extents_umol_g: [
                "G06", "G07", "G08", "G09", "G10", "F01", "T01", "T02", "T05", "T06", "T10", "W01",
                "W02",
            ]
            .into_iter()
            .map(|id| (id, v[id]))
            .collect(),
            atp_budget_umol_g: Budget::from_ledger(run, &ledger)?,
            maximum_residual_umol_g: audit(&ledger, run.seconds)?,
        })
    }
}

fn audit(ledger: &Ledger, seconds: u32) -> Result<f64, Error> {
    let delta = |id: &str| ledger.amounts_umol_g[id] - ledger.initial_umol_g[id];
    let v = &ledger.net_extents_umol_g;
    let pg = delta("PG2.c") + delta("PG3.c");
    let pep = delta("PEP.c");
    let pyr = delta("Pyr.c") + delta("Pyr.m");
    let mut largest = 0_f64;
    for (quantity, change, projected) in [
        ("BPG.c", delta("BPG.c"), v["G06"] - v["G07"]),
        ("PG", pg, v["G07"] - v["G09"]),
        ("PEP", pep, v["G09"] - v["G10"]),
        ("Pyr.c", delta("Pyr.c"), v["G10"] - v["F01"] - v["T01"]),
        ("Pyr.m", delta("Pyr.m"), v["T01"] - v["T02"]),
        (
            "PG + PEP + Pyr",
            pg + pep + pyr,
            v["G07"] - v["F01"] - v["T02"],
        ),
        ("NADH.c", delta("NADH.c"), v["G06"] - v["W02"]),
        (
            "NADH.m",
            delta("NADH.m"),
            v["T02"] + v["T05"] + v["T06"] + v["T10"] - v["W01"],
        ),
        ("NAD total.c", delta("NADox.c") + delta("NADH.c"), 0.),
        ("NAD total.m", delta("NADox.m") + delta("NADH.m"), 0.),
    ] {
        let residual = (change - projected).abs();
        if !residual.is_finite() || residual > 1e-8 {
            return Err(Error::SupplyBalance {
                seconds,
                quantity,
                change_umol_g: change,
                projected_umol_g: projected,
            });
        }
        largest = largest.max(residual);
    }
    Ok(largest)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Scenario, Stage, Study};

    #[test]
    fn detects_compartment_errors_hidden_by_whole_cell_totals() -> Result<(), Error> {
        let run = Study::bundled()?.start(Stage::M9, Scenario::Interruption)?;
        for (id, expected) in [("T01", "Pyr.c"), ("W02", "NADH.c"), ("G09", "PG")] {
            let mut ledger = run.network.ledger(run.solver.state())?;
            ledger.net_extents_umol_g.insert(id, 0.1);
            assert!(matches!(audit(&ledger, 10),
                Err(Error::SupplyBalance { seconds: 10, quantity, .. }) if quantity == expected));
        }
        Ok(())
    }
}
