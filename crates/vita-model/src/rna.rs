//! Optional M6 extension to the frozen catalogue. An internal adenosyl
//! residue has formula C10H11N5O6P and charge -1 in the R1 convention.
use crate::{Model, ModelError};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RnaEvent {
    Incorporation,
    Hydrolysis,
}

impl RnaEvent {
    pub const RESIDUE: &'static str = "RNA_A.c";
    pub fn id(self) -> &'static str {
        match self {
            Self::Incorporation => "U01",
            Self::Hydrolysis => "U02",
        }
    }
    fn column(self) -> BTreeMap<&'static str, i32> {
        match self {
            Self::Incorporation => {
                BTreeMap::from([("ATP.c", -1), ("PPi.c", 1), (Self::RESIDUE, 1)])
            }
            Self::Hydrolysis => {
                BTreeMap::from([(Self::RESIDUE, -1), ("W.c", -1), ("AMP.c", 1), ("H.c", 1)])
            }
        }
    }
}
impl Model {
    /// The two RNA events have their own audit. The V1 matrix digest and
    /// the dimensions reported by Model::audit refer only to the base model.
    pub fn rna_event(&self, event: RnaEvent) -> Result<BTreeMap<&'static str, i32>, ModelError> {
        let terms = event.column();
        self.chemistry.check_rna(event, &terms)?;
        Ok(terms)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn residue_cancels_and_missing_proton_fails_with_signed_evidence()
    -> Result<(), Box<dyn std::error::Error>> {
        let study = Model::load(
            include_bytes!("../../../docs/science/data/r1-stoichiometry.tsv"),
            include_bytes!("../../../docs/science/data/r1-observations.tsv"),
        )?;
        let mut sum = study.rna_event(RnaEvent::Incorporation)?;
        let mut hydrolysis = study.rna_event(RnaEvent::Hydrolysis)?;
        for (species, change) in &hydrolysis {
            *sum.entry(species).or_default() += change;
        }
        // U01 + U02 + S09 - R01 must be precisely two D03 events.
        let coupled = study.project(&[("S09", 1), ("R01", -1), ("D03", -2)])?;
        for (name, n) in &coupled {
            assert_eq!(sum.get(name.as_str()), Some(&-n));
        }
        for (name, n) in sum {
            assert_eq!(coupled.get(name).copied().unwrap_or_default(), -n);
        }
        hydrolysis.remove("H.c");
        let failure = study.chemistry.check_rna(RnaEvent::Hydrolysis, &hydrolysis);
        assert!(
            matches!(failure, Err(ModelError::UnbalancedExtension{reaction:"U02",residuals})
            if residuals.get("charge")==Some(&-1) && residuals.get("H")==Some(&-1))
        );
        Ok(())
    }
}
