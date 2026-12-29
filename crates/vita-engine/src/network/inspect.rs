//! Read-only M9 reaction view. The manifest and rates share compiled
//! reaction order. No solution offsets cross the host boundary.
use super::{EXTENTS, Reaction, projection};
use crate::{Error, Model, Run, Stage};
use serde::Serialize;
use vita_solver::System;

/// Positive rates follow the arrow, including for signed transport events.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct ReactionInfo {
    pub id: &'static str,
    pub equation: String,
}

impl Reaction {
    fn equation(&self, model: &Model) -> Result<String, Error> {
        if let Some((port, _)) = self.transfer {
            let source = port.source().label();
            return Ok(format!(
                "{source} → {} (unresolved)",
                source.trim_end_matches(".c")
            ));
        }
        // The audited net column includes RNA residues and external
        // reservoirs. Shared terms already cancel in the F1 projection.
        let mut left = Vec::new();
        let mut right = Vec::new();
        for (species, change) in projection(model, self.id)? {
            let n = change.unsigned_abs();
            let side = if change < 0 { &mut left } else { &mut right };
            side.push(if n == 1 {
                species
            } else {
                format!("{n} {species}")
            });
        }
        Ok(format!("{} → {}", left.join(" + "), right.join(" + ")))
    }
}

impl Run {
    fn inspected_reactions(&self) -> Result<&[Reaction], Error> {
        if self.stage() != Stage::M9 {
            return Err(Error::Protocol {
                reason: "the reaction view requires M9",
            });
        }
        Ok(&self.network.reactions)
    }

    /// Read once per run. Includes inactive-at-this-instant events at zero rate.
    pub fn reaction_manifest(&self) -> Result<Vec<ReactionInfo>, Error> {
        self.inspected_reactions()?
            .iter()
            .map(|r| {
                Ok(ReactionInfo {
                    id: r.id,
                    equation: r.equation(&self.study.0)?,
                })
            })
            .collect()
    }

    /// Signed net rates in µmol/(g dry biomass s) in reaction_manifest order.
    /// Evaluate the accepted state, never a trial step or an extent difference.
    pub fn reaction_rates_umol_g_s(&self) -> Result<Vec<f64>, Error> {
        let count = self.inspected_reactions()?.len();
        let y = self.solver.state();
        let mut dy = vec![0.; y.len()];
        self.dynamics().rhs(self.solver.time(), y, &mut dy)?;
        Ok(dy[EXTENTS..EXTENTS + count].to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Scenario, Study};
    use std::collections::BTreeMap;
    type TestResult = Result<(), Box<dyn std::error::Error>>;

    #[test]
    fn m9_manifest_covers_signed_reactions_and_receiving_pools() -> TestResult {
        let study = Study::bundled()?;
        let run = study.start(Stage::M9, Scenario::Interruption)?;
        let info = run.reaction_manifest()?;
        assert_eq!(
            info,
            study
                .start(Stage::M9, Scenario::Control)?
                .reaction_manifest()?
        );
        let equations: BTreeMap<_, _> = info.iter().map(|r| (r.id, r.equation.as_str())).collect();
        assert_eq!(info.len(), 61);
        assert_eq!(equations.len(), info.len());
        assert_eq!(equations["G00"], "Glc.e → Glc.c");
        assert_eq!(equations["U01"], "ATP.c → PPi.c + RNA_A.c");
        assert_eq!(equations["U02"], "RNA_A.c + W.c → AMP.c + H.c");
        assert_eq!(equations["transfer.Glc.c"], "Glc.c → Glc (unresolved)");
        assert_eq!(equations["transfer.Ald.c"], "Ald.c → Ald (unresolved)");
        assert_eq!(
            equations["W05"],
            "3 ADP.m + 10 H.c + 3 Pi.m → 3 ATP.m + 7 H.m + 3 W.m"
        );
        let rates: BTreeMap<_, _> = info
            .iter()
            .map(|r| r.id)
            .zip(run.reaction_rates_umol_g_s()?)
            .collect();
        assert!(rates["R01"] < 0.);
        assert_eq!(rates["N07"], 0.);
        Ok(())
    }

    #[test]
    fn accepted_rates_recover_the_stock_derivatives_without_mutation() -> TestResult {
        let study = Study::bundled()?;
        let mut run = study.start(Stage::M9, Scenario::Interruption)?;
        let info = run.reaction_manifest()?;
        for second in [0, 10, 130] {
            while run.seconds < second {
                run.advance()?;
            }
            let before = run.checkpoint()?;
            let values = run.reaction_rates_umol_g_s()?;
            assert_eq!(before, run.checkpoint()?);
            assert_eq!(info.len(), values.len());
            let rates: BTreeMap<_, _> = info.iter().map(|r| r.id).zip(values).collect();
            let sample = run.sample()?;
            assert_eq!(Some(rates["G07"]), sample.pgk_umol_g_s);
            assert_eq!(Some(rates["G10"]), sample.pyk_umol_g_s);
            assert_eq!(
                Some(rates["W01"] + rates["W02"]),
                sample.nadh_oxidation_umol_g_s
            );
            assert_eq!(
                Some(rates["T02"] + rates["F01"]),
                sample.pyruvate_consumption_umol_g_s
            );
            // Compare the separately compiled row ledger against pool derivatives.
            // This also checks the manifest's order for less prominent events.
            let state = run.solver.state();
            let mut dy = vec![0.; state.len()];
            run.dynamics().rhs(f64::from(second), state, &mut dy)?;
            for (row, derivative) in run.network.rows.iter().zip(dy) {
                let net: f64 = row
                    .iter()
                    .map(|&(j, n)| n * rates[run.network.reactions[j].id])
                    .sum();
                assert!((derivative - net).abs() < 1e-12);
            }
        }
        Ok(())
    }

    #[test]
    fn projection_rejects_other_stages_and_keeps_the_handle_usable() -> TestResult {
        let mut run = Study::bundled()?.start(Stage::M8, Scenario::Control)?;
        assert!(matches!(
            run.reaction_manifest(),
            Err(Error::Protocol { .. })
        ));
        assert!(matches!(
            run.reaction_rates_umol_g_s(),
            Err(Error::Protocol { .. })
        ));
        assert_eq!(run.advance()?.seconds, 1);
        Ok(())
    }
}
