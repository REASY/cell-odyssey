//! Alternative readings of the first nine minutes of R1. The internal
//! clock always uses seconds, including for the rounded Figure 2b stamps.
use crate::{Error, Model};
use serde::Serialize;
use std::collections::BTreeMap;
use vita_model::ModelError;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Profile {
    #[default]
    Literal,
    Nominal,
    EarlyLow,
    EarlyHigh,
    NonAdapted,
}

pub(crate) const ALL: [Profile; 5] = [
    Profile::Literal,
    Profile::Nominal,
    Profile::EarlyLow,
    Profile::EarlyHigh,
    Profile::NonAdapted,
];

// Union of the original Figure 4 glucose schedules. Only the adapted
// series in the deposit contains glucose at 10, 30 and 50 seconds.
const NOMINAL: [u32; 19] = [
    0, 10, 20, 30, 40, 50, 60, 80, 100, 130, 160, 190, 220, 250, 300, 350, 400, 470, 540,
];

#[derive(Debug, Clone, Serialize)]
pub(crate) struct Bath {
    profile: Profile,
    source: &'static str,
    assumption: &'static str,
    anchor_2b_line: u32,
    knots: Vec<Knot>,
}

#[derive(Debug, Clone, Serialize)]
struct Knot {
    seconds: u32,
    mol_m3: f64,
    source_lines: Vec<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reported_seconds: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    sd_mol_m3: Option<f64>,
}

fn invalid(seconds: u32, reason: &'static str) -> Error {
    Error::CalibrationSample {
        analyte: "extracellular glucose",
        seconds,
        reason,
    }
}

impl Bath {
    pub(crate) fn new(model: &Model, profile: Profile) -> Result<Self, Error> {
        let anchor = model
            .glucose()
            .first()
            .ok_or(invalid(0, "missing Figure 2b baseline"))?;
        if anchor.seconds() != 0 || !anchor.mol_m3().is_finite() || anchor.mol_m3() <= 0. {
            return Err(invalid(0, "invalid Figure 2b baseline in mol/m³"));
        }
        let (source, knots) = if profile == Profile::NonAdapted {
            (
                "Figure 4 non-adapted extracellular glucose, lines in A, B, C order. Figure 2b supplies the baseline.",
                non_adapted(model, anchor.mol_m3())?,
            )
        } else {
            (
                "Figure 2b merged histories, mean and SD",
                pooled(model, profile)?,
            )
        };
        let assumption = match profile {
            Profile::Literal => "Interpret minute stamps literally.",
            Profile::Nominal => "Assign means to the nominal Figure 4 sampling schedule.",
            Profile::EarlyLow => "Use nominal times and subtract one reported SD only at 10 s.",
            Profile::EarlyHigh => "Use nominal times and add one reported SD only at 10 s.",
            Profile::NonAdapted => {
                "Assume constant dry biomass per volume within each culture. Scale the Figure 2b baseline by the mean of three within-culture ratios to time zero."
            }
        };
        validate(&knots)?;
        Ok(Self {
            profile,
            source,
            assumption,
            anchor_2b_line: anchor.source_line(),
            knots,
        })
    }

    /// Piecewise-linear concentration in mol/m³. Preserve the order of
    /// operations in Model::glucose_at for exact literal replay.
    pub(crate) fn concentration(&self, t: f64) -> Result<f64, ModelError> {
        if (0.0..=f64::from(crate::END)).contains(&t) {
            let hi = self.knots.partition_point(|k| f64::from(k.seconds) < t);
            if let Some(b) = self.knots.get(hi) {
                if t == f64::from(b.seconds) {
                    return Ok(b.mol_m3);
                }
                if let Some(a) = hi.checked_sub(1).and_then(|i| self.knots.get(i)) {
                    let w = (t - f64::from(a.seconds)) / f64::from(b.seconds - a.seconds);
                    return Ok(a.mol_m3 + w * (b.mol_m3 - a.mol_m3));
                }
            }
        }
        Err(ModelError::OutOfRangeTime {
            seconds: t.to_string(),
        })
    }
}

fn validate(knots: &[Knot]) -> Result<(), Error> {
    if knots.first().map(|k| k.seconds) != Some(0)
        || knots.last().map(|k| k.seconds) != Some(crate::END)
    {
        return Err(invalid(0, "glucose curve must span 0 to 540 s"));
    }
    let mut previous = None;
    for k in knots {
        if previous.is_some_and(|s| s >= k.seconds) {
            return Err(invalid(k.seconds, "glucose times must increase strictly"));
        }
        // Reservoir work uses ln(activity). A zero bath needs a different boundary law.
        if !k.mol_m3.is_finite() || k.mol_m3 <= 0. {
            return Err(invalid(
                k.seconds,
                "glucose must be finite and positive in mol/m³",
            ));
        }
        previous = Some(k.seconds);
    }
    Ok(())
}

fn pooled(model: &Model, profile: Profile) -> Result<Vec<Knot>, Error> {
    if model.glucose().len() != NOMINAL.len() {
        return Err(invalid(0, "expected 19 Figure 2b glucose samples"));
    }
    model
        .glucose()
        .iter()
        .zip(NOMINAL)
        .map(|(sample, nominal)| {
            let reported = sample.seconds();
            // Check compatibility with rounding to the nearest tenth of a minute.
            if reported != (nominal + 3) / 6 * 6 {
                return Err(invalid(
                    reported,
                    "Figure 2b time incompatible with nominal schedule",
                ));
            }
            let mol_m3 = match (profile, nominal) {
                (Profile::EarlyLow, 10) => sample.mol_m3() - sample.sd_mol_m3(),
                (Profile::EarlyHigh, 10) => sample.mol_m3() + sample.sd_mol_m3(),
                _ => sample.mol_m3(),
            };
            Ok(Knot {
                seconds: if profile == Profile::Literal {
                    reported
                } else {
                    nominal
                },
                mol_m3,
                source_lines: vec![sample.source_line()],
                reported_seconds: Some(reported),
                sd_mol_m3: Some(sample.sd_mol_m3()),
            })
        })
        .collect()
}

fn non_adapted(model: &Model, anchor: f64) -> Result<Vec<Knot>, Error> {
    let mut rows = BTreeMap::new();
    for sample in model
        .metabolites()
        .iter()
        .filter(|s| s.figure() == "4" && s.observable() == "extracellular glucose")
    {
        let key = (sample.seconds(), sample.replicate());
        if rows.insert(key, sample).is_some() {
            return Err(invalid(key.0, "duplicate Figure 4 glucose record"));
        }
    }
    let mut knots = Vec::with_capacity(16);
    for seconds in NOMINAL.into_iter().filter(|s| !matches!(s, 10 | 30 | 50)) {
        let mut sum = 0.;
        let mut lines = Vec::with_capacity(3);
        for label in ["A", "B", "C"] {
            let baseline = rows
                .get(&(0, label))
                .ok_or(invalid(0, "missing Figure 4 glucose baseline"))?;
            let sample = rows
                .get(&(seconds, label))
                .ok_or(invalid(seconds, "missing Figure 4 glucose record"))?;
            if baseline.umol_g() <= 0. {
                return Err(invalid(0, "Figure 4 glucose baseline must be positive"));
            }
            // The dry-mass units cancel here, before any conversion to
            // a bath concentration. Give each culture equal weight.
            sum += sample.umol_g() / baseline.umol_g();
            lines.push(sample.source_line());
        }
        knots.push(Knot {
            seconds,
            mol_m3: anchor * (sum / 3.),
            source_lines: lines,
            reported_seconds: None,
            sd_mol_m3: None,
        });
    }
    if rows.len() != 3 * knots.len() {
        return Err(invalid(0, "unexpected Figure 4 glucose records"));
    }
    Ok(knots)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Study;

    #[test]
    fn literal_matches_v1_even_between_knots() -> Result<(), Error> {
        let study = Study::bundled()?;
        let bath = Bath::new(&study.0, Profile::default())?;
        for tick in 0..=4 * crate::END {
            let t = f64::from(tick) / 4.;
            assert_eq!(bath.concentration(t)?, study.0.glucose_at(t)?);
        }
        Ok(())
    }

    #[test]
    fn early_shift_affects_one_nominal_knot_only() -> Result<(), Error> {
        let study = Study::bundled()?;
        let nominal = Bath::new(&study.0, Profile::Nominal)?;
        for (profile, at_ten) in [
            (Profile::Nominal, 0.1199),
            (Profile::EarlyLow, 0.1126),
            (Profile::EarlyHigh, 0.1272),
        ] {
            let bath = Bath::new(&study.0, profile)?;
            assert_eq!(bath.knots.len(), NOMINAL.len());
            for (knot, t) in bath.knots.iter().zip(NOMINAL) {
                assert_eq!(knot.seconds, t);
                if t == 10 {
                    assert_eq!(knot.reported_seconds, Some(12));
                    assert_eq!(knot.source_lines, [4]);
                    assert!((knot.mol_m3 - at_ten).abs() < 1e-14);
                } else {
                    assert_eq!(knot.mol_m3, nominal.concentration(f64::from(t))?);
                }
            }
            assert!((bath.concentration(130.)? - 0.0373).abs() < 1e-14);
        }
        Ok(())
    }

    #[test]
    fn culture_ratios_precede_averaging_and_interpolation() -> Result<(), Error> {
        let study = Study::bundled()?;
        let bath = Bath::new(&study.0, Profile::NonAdapted)?;
        let at_twenty = 0.1455 * (9.2467 / 12.3757 + 9.6979 / 14.6188 + 8.3853 / 14.1674) / 3.;
        assert_eq!(bath.knots.len(), 16);
        assert!(
            bath.knots
                .iter()
                .all(|k| k.source_lines.len() == 3 && !matches!(k.seconds, 10 | 30 | 50))
        );
        assert!((bath.concentration(20.)? - at_twenty).abs() < 1e-14);
        assert!((bath.concentration(10.)? - (0.1455 + at_twenty) / 2.).abs() < 1e-14);
        Ok(())
    }

    #[test]
    fn reject_extrapolation_and_invalid_knots() -> Result<(), Error> {
        let study = Study::bundled()?;
        for profile in ALL {
            let bath = Bath::new(&study.0, profile)?;
            assert_eq!(bath.concentration(0.)?, study.0.glucose_at(0.)?);
            assert!(bath.concentration(540.)? > 0.);
            for t in [f64::NAN, f64::NEG_INFINITY, -0.001, 540.001, f64::INFINITY] {
                assert!(matches!(
                    bath.concentration(t),
                    Err(ModelError::OutOfRangeTime { .. })
                ));
            }
            let mut knots = bath.knots;
            for value in [f64::NAN, f64::INFINITY, -0.001, 0.] {
                knots[1].mol_m3 = value;
                assert!(matches!(
                    validate(&knots),
                    Err(Error::CalibrationSample { .. })
                ));
            }
            knots[1].mol_m3 = 0.1;
            validate(&knots)?;
            knots[1].seconds = 0;
            assert!(matches!(
                validate(&knots),
                Err(Error::CalibrationSample { seconds: 0, .. })
            ));
        }
        Ok(())
    }
}
