//! Browser boundary. Run handles stay opaque and every result is an owned copy.
mod field;
pub use field::Tracer;
use serde::Serialize;
use std::cell::OnceCell;
use vita_engine::{Error, Run, Scenario, Stage, Study};
use wasm_bindgen::prelude::*;

thread_local! {
    static STUDY:OnceCell<Result<Study,String>>=const {OnceCell::new()};
}

fn failure(error: Error) -> String {
    serde_json::to_string(&error).unwrap_or_else(|cause|
        serde_json::json!({"code":"ReportFailure","message":cause.to_string(),"original":error.to_string()}).to_string())
}
fn study() -> Result<Study, String> {
    STUDY.with(|slot| {
        slot.get_or_init(|| Study::bundled().map_err(failure))
            .clone()
    })
}
fn encode(record: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(record).map_err(|e| {
        serde_json::json!({"code":"ReportFailure","message":e.to_string()}).to_string()
    })
}

#[wasm_bindgen]
pub struct Simulation {
    run: Run,
}

#[wasm_bindgen]
impl Simulation {
    #[wasm_bindgen(constructor)]
    pub fn new(stage: &str, scenario: &str) -> Result<Self, String> {
        let stage = stage.parse::<Stage>().map_err(failure)?;
        let scenario = scenario.parse::<Scenario>().map_err(failure)?;
        Ok(Self {
            run: study()?.start(stage, scenario).map_err(failure)?,
        })
    }

    pub fn identity(&self) -> Result<String, String> {
        encode(
            &serde_json::json!({"stage":self.run.stage(),"scenario":self.run.scenario(),
            "revision":self.run.study().revision(),"hypothesis":self.run.stage().hypothesis(),
            "seconds":self.run.sample().map_err(failure)?.seconds}),
        )
    }

    pub fn sample(&self) -> Result<String, String> {
        encode(&self.run.sample().map_err(failure)?)
    }
    pub fn advance(&mut self) -> Result<String, String> {
        encode(&self.run.advance().map_err(failure)?)
    }
    pub fn reaction_manifest(&self) -> Result<String, String> {
        encode(&self.run.reaction_manifest().map_err(failure)?)
    }
    /// A fresh Float64Array, in manifest order for the current accepted sample.
    pub fn reaction_rates_umol_g_s(&self) -> Result<Vec<f64>, String> {
        self.run.reaction_rates_umol_g_s().map_err(failure)
    }
    pub fn observations(&self) -> Result<String, String> {
        encode(&self.run.study().observations())
    }
    pub fn checkpoint(&self) -> Result<String, String> {
        self.run.checkpoint().map_err(failure)
    }
    pub fn restore(checkpoint: &str) -> Result<Self, String> {
        Ok(Self {
            run: study()?.restore(checkpoint).map_err(failure)?,
        })
    }
}

#[wasm_bindgen]
pub fn synthetic_check() -> Result<String, String> {
    let solver = vita_engine::verify().map_err(failure)?;
    encode(&serde_json::json!({"ok":solver.passed,"solver":solver}))
}

#[wasm_bindgen]
pub fn audit() -> Result<String, String> {
    encode(study()?.audit())
}

/// Bounded batch on a dedicated worker. The same domain parser and
/// serializer are used for the native reference report.
#[wasm_bindgen]
pub fn coupled_cell(experiment: &str) -> Result<String, String> {
    let experiment = experiment
        .parse::<vita_engine::CellExperiment>()
        .map_err(failure)?;
    encode(&study()?.cell(experiment).map_err(failure)?)
}

#[wasm_bindgen]
pub fn lineage() -> Result<String, String> {
    encode(&study()?.lineage().map_err(failure)?)
}

#[wasm_bindgen]
pub fn regulated_cell(experiment: &str) -> Result<String, String> {
    let experiment = experiment
        .parse::<vita_engine::CellExperiment>()
        .map_err(failure)?;
    encode(&study()?.regulated_cell(experiment).map_err(failure)?)
}

#[wasm_bindgen]
pub fn recovery() -> Result<String, String> {
    encode(&study()?.recovery().map_err(failure)?)
}

/// One illustrative M17 cycle. Starting or advancing it never loads R1.
#[wasm_bindgen]
#[derive(Default)]
pub struct Life {
    cycle: vita_engine::Life,
}

fn life_failure(error: vita_engine::LifeError) -> String {
    encode(&error).unwrap_or_else(|report| report)
}

#[wasm_bindgen]
impl Life {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn sample(&self) -> Result<String, String> {
        encode(&self.cycle.sample())
    }

    /// Calculate the next minute for rendering without committing a change of medium or inventory.
    pub fn preview(&self, environment: &str) -> Result<String, String> {
        Self {
            cycle: self.cycle.clone(),
        }
        .advance(environment)
    }

    pub fn advance(&mut self, environment: &str) -> Result<String, String> {
        let environment = environment.parse().map_err(life_failure)?;
        encode(&self.cycle.advance(environment).map_err(life_failure)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn life_rejects_unknown_environment_without_advancing() -> Result<(), String> {
        let mut life = Life::new();
        let initial = life.sample()?;
        let invalid = life.advance("vacuum");
        assert_eq!(life.preview("vacuum"), invalid);
        let json =
            |text: &str| serde_json::from_str::<serde_json::Value>(text).map_err(|e| e.to_string());
        let error = invalid.err().ok_or("invalid environment was accepted")?;
        assert_eq!(
            json(&error)?,
            serde_json::json!({"code":"InvalidEnvironment", "value":"vacuum"})
        );
        assert_eq!(life.sample()?, initial);
        for (i, name) in ["rich", "limited", "starved", "oxidative"]
            .into_iter()
            .enumerate()
        {
            let before = life.sample()?;
            let preview = life.preview(name)?;
            assert_eq!(life.sample()?, before);
            let accepted = life.advance(name)?;
            assert_eq!(preview, accepted);
            let sample = json(&accepted)?;
            assert_eq!(sample["schema"], "vita.life.v1");
            assert_eq!(sample["minutes"], i + 1);
            assert_eq!(sample["environment"], name);
            assert_eq!(sample["mass_error"], 0.);
        }
        Ok(())
    }
}

#[cfg(test)]
mod coupled_tests {
    use super::*;
    #[test]
    fn invalid_experiment_retains_the_external_token() -> Result<(), Box<dyn std::error::Error>> {
        for failure in [
            coupled_cell("wrong").err(),
            regulated_cell("wrong").err(),
            RegulatedStudy::new("wrong").err(),
            LiveCell::new("wrong").err(),
            SceneStream::new("wrong").err(),
        ] {
            let failure = failure.ok_or("accepted bad cell experiment")?;
            let record: serde_json::Value = serde_json::from_str(&failure)?;
            assert_eq!(record["code"], "InvalidCellExperiment");
            assert_eq!(record["value"], "wrong");
        }
        Ok(())
    }
}

/// The host never supplies a field seed, a grid size or an integration clock.
#[wasm_bindgen]
pub struct RegulatedStudy {
    report: vita_engine::CellReport,
    batch: vita_engine::Population,
}

#[wasm_bindgen]
impl RegulatedStudy {
    #[wasm_bindgen(constructor)]
    pub fn new(experiment: &str) -> Result<Self, String> {
        let experiment = experiment
            .parse::<vita_engine::CellExperiment>()
            .map_err(failure)?;
        let report = study()?.regulated_cell(experiment).map_err(failure)?;
        let batch = report.population().map_err(failure)?;
        Ok(Self { report, batch })
    }
    pub fn report(&self) -> Result<String, String> {
        encode(&self.report)
    }
    pub fn lineage(&self) -> Result<String, String> {
        encode(&self.report.lineage().map_err(failure)?)
    }
    pub fn initial(&self) -> Vec<f32> {
        self.batch.inputs()
    }
    pub fn coefficients(&self) -> Vec<f32> {
        self.batch.coefficients()
    }
    pub fn steps(&self) -> usize {
        self.batch.steps()
    }
    pub fn reference(&self) -> Result<String, String> {
        encode(&self.batch.cpu().map_err(failure)?)
    }
    pub fn accept(&self, values: &[f32]) -> Result<String, String> {
        encode(&self.batch.check_gpu(values).map_err(failure)?)
    }
}

#[wasm_bindgen]
pub struct LiveCell(vita_engine::LiveCell);

#[wasm_bindgen]
impl LiveCell {
    #[wasm_bindgen(constructor)]
    pub fn new(experiment: &str) -> Result<Self, String> {
        let arm = experiment
            .parse::<vita_engine::CellExperiment>()
            .map_err(failure)?;
        Ok(Self(study()?.live(arm).map_err(failure)?))
    }
    pub fn sample(&self) -> Result<String, String> {
        encode(&self.0.sample().map_err(failure)?)
    }
    pub fn advance(&mut self) -> Result<String, String> {
        encode(&self.0.advance().map_err(failure)?)
    }
}

/// One solver and one chronological stream per selected experiment.
#[wasm_bindgen]
pub struct SceneStream(vita_engine::SceneStream);

#[wasm_bindgen]
impl SceneStream {
    #[wasm_bindgen(constructor)]
    pub fn new(experiment: &str) -> Result<Self, String> {
        let arm = experiment
            .parse::<vita_engine::CellExperiment>()
            .map_err(failure)?;
        Ok(Self(study()?.scene(arm).map_err(failure)?))
    }
    pub fn manifest(&self) -> Result<String, String> {
        encode(&self.0.manifest().map_err(failure)?)
    }
    pub fn next_frame(&mut self) -> Result<String, String> {
        encode(&self.0.next_frame().map_err(failure)?)
    }
}
