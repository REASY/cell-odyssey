use crate::encode;
use vita_engine::FieldControls;
use wasm_bindgen::prelude::*;

#[derive(Default)]
#[wasm_bindgen]
pub struct Tracer(vita_engine::Tracer);

#[wasm_bindgen]
impl Tracer {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }
    pub fn positions(&self) -> Vec<f32> {
        self.0.positions().to_vec()
    }
    pub fn mesh(&self) -> Vec<u32> {
        self.0.mesh().to_vec()
    }
    pub fn values(&self) -> Vec<f32> {
        self.0.values()
    }
    pub fn report(&self) -> Result<String, String> {
        encode(&self.0.report())
    }
    pub fn reset(&mut self) {
        self.0.reset();
    }
    pub fn coefficients(transport: bool, pulse: bool, processing: bool) -> Vec<f32> {
        FieldControls {
            transport,
            pulse,
            processing,
        }
        .coefficients()
        .map(|x| x as f32)
        .to_vec()
    }
    pub fn advance(
        &mut self,
        steps: f64,
        transport: bool,
        pulse: bool,
        processing: bool,
        gpu: Option<Vec<f32>>,
    ) -> Result<(), String> {
        if steps.fract() != 0.0 || !(1.0..=64.0).contains(&steps) {
            return Err(
                serde_json::json!({"code":"InvalidSteps","start":self.0.report().steps})
                    .to_string(),
            );
        }
        self.0
            .advance(
                steps as u32,
                FieldControls {
                    transport,
                    pulse,
                    processing,
                },
                gpu.as_deref(),
            )
            .map_err(|cause| encode(&cause).unwrap_or_else(|e| e))?;
        Ok(())
    }
}
