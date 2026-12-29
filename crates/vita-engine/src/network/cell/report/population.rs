//! A short, conditional population experiment. Freeze boundary exchanges
//! over the preceding 5 seconds and linearize the two net sinks at 80 s.
//! Affinity in inlet strength lets 64 f64 solves verify every GPU voxel.
use super::super::spatial::{GLUCOSE_CONDUCTANCE, N, OXYGEN_CONDUCTANCE};
use super::{CellReport, Error, INITIAL_VOLUME, Serialize, comparison::at};

const GROUPS: usize = 32;
const INLETS: usize = 32;
const CELLS: usize = GROUPS * INLETS;
const STEPS: usize = 128;
const DT: f64 = 0.001;
const LANES: usize = 4;
const LEN: usize = CELLS * N * LANES;
const TOLERANCE: f64 = 0.00008;

#[derive(Serialize)]
pub struct PopulationReport {
    schema: &'static str,
    backend: &'static str,
    cells: usize,
    steps: usize,
    start_s: u32,
    duration_s: f64,
    max_scaled_difference: f64,
    glucose_umol_g0_range: [f64; 2],
    oxygen_umol_g0_range: [f64; 2],
    mean_glucose_umol_g0: f64,
    mean_oxygen_umol_g0: f64,
}

pub struct Population {
    // One pair of dimensionless concentrations per voxel.
    initial: [[f64; 2]; N],
    scales: [f64; 2],
    params: [f64; 8],
}
fn mobility(group: usize) -> f64 {
    0.8 + 0.4 * group as f64 / (GROUPS - 1) as f64
}
fn feed(inlet: usize) -> f64 {
    0.75 + 0.5 * inlet as f64 / (INLETS - 1) as f64
}
fn source(i: usize, lane: usize) -> bool {
    if lane == 0 {
        i.is_multiple_of(3)
    } else {
        i < 9
    }
}
fn sink(i: usize, lane: usize) -> bool {
    if lane == 0 {
        i % 3 == 2
    } else {
        (12..15).contains(&i)
    }
}

impl CellReport {
    pub fn population(&self) -> Result<Population, Error> {
        if self.regulation.is_none() {
            return Err(Error::Protocol {
                reason: "population requires a regulated 3D trajectory",
            });
        }
        let a = at(self, 75)?;
        let b = at(self, 80)?;
        let missing = || Error::Protocol {
            reason: "population requires a regulated 3D trajectory",
        };
        let before = a.regulation.as_ref().ok_or_else(missing)?;
        let state = b.regulation.as_ref().ok_or_else(missing)?;
        let mut input = Population {
            initial: [[0.; 2]; N],
            scales: [0.; 2],
            params: [0.; 8],
        };
        for (lane, (old, new, extent, diffusion)) in [
            (
                &before.fields.glucose_umol_g0,
                &state.fields.glucose_umol_g0,
                state.glucose_uptake_umol_g0 - before.glucose_uptake_umol_g0,
                GLUCOSE_CONDUCTANCE,
            ),
            (
                &before.fields.oxygen_umol_g0,
                &state.fields.oxygen_umol_g0,
                state.oxygen_uptake_umol_g0 - before.oxygen_uptake_umol_g0,
                OXYGEN_CONDUCTANCE,
            ),
        ]
        .into_iter()
        .enumerate()
        {
            let sum = new.iter().sum::<f64>();
            let mean = sum / N as f64;
            let removal = (extent - sum + old.iter().sum::<f64>()) / 5.;
            let available = new
                .iter()
                .enumerate()
                .filter(|(i, _)| sink(*i, lane))
                .map(|(_, n)| n)
                .sum::<f64>();
            let diffusion = DT * diffusion / (b.volume_fl.0 / INITIAL_VOLUME).powf(2. / 3.);
            if !(mean > 0.
                && available > 0.
                && 6. * diffusion * 1.2 + DT * removal.max(0.) / available < 1.)
            {
                return Err(Error::Protocol {
                    reason: "population stencil exceeds stability bound",
                });
            }
            input.params[lane] = diffusion;
            input.params[2 + lane] = DT * extent / (5. * 9. * mean);
            input.params[4 + lane] = DT * removal / available;
            input.scales[lane] = mean;
            for (i, n) in new.iter().enumerate() {
                input.initial[i][lane] = n / mean;
            }
        }
        Ok(input)
    }
}
impl Population {
    pub fn inputs(&self) -> Vec<f32> {
        let mut data = Vec::with_capacity(LEN);
        for group in 0..GROUPS {
            for inlet in 0..INLETS {
                for n in self.initial {
                    data.extend_from_slice(&[
                        n[0] as f32,
                        n[1] as f32,
                        mobility(group) as f32,
                        feed(inlet) as f32,
                    ]);
                }
            }
        }
        data
    }
    pub fn coefficients(&self) -> Vec<f32> {
        self.params.map(|n| n as f32).to_vec()
    }
    pub fn steps(&self) -> usize {
        STEPS
    }

    fn solve(&self, group: usize, inlet: usize) -> [[f64; 2]; N] {
        let mut n = self.initial;
        for _ in 0..STEPS {
            let prev = n;
            for i in 0..N {
                for lane in 0..2 {
                    let old = prev[i][lane];
                    let mut lap = 0.;
                    for stride in [1, 3, 9] {
                        if !(i / stride).is_multiple_of(3) {
                            lap += prev[i - stride][lane] - old;
                        }
                        if (i / stride) % 3 != 2 {
                            lap += prev[i + stride][lane] - old;
                        }
                    }
                    let mut x = old + self.params[lane] * mobility(group) * lap;
                    if source(i, lane) {
                        x += self.params[2 + lane] * feed(inlet);
                    }
                    if sink(i, lane) {
                        x -= self.params[4 + lane] * old;
                    }
                    n[i][lane] = x;
                }
            }
        }
        n
    }
    pub fn cpu(&self) -> Result<PopulationReport, Error> {
        self.evaluate(None)
    }
    pub fn check_gpu(&self, trial: &[f32]) -> Result<PopulationReport, Error> {
        self.evaluate(Some(trial))
    }
    fn evaluate(&self, trial: Option<&[f32]>) -> Result<PopulationReport, Error> {
        if let Some(values) = trial
            && values.len() != LEN
        {
            return Err(Error::PopulationLayout {
                expected: LEN,
                actual: values.len(),
            });
        }
        let mut worst = 0_f64;
        let mut min = [f64::INFINITY; 2];
        let mut max = [0_f64; 2];
        let mut mean = [0.; 2];
        for group in 0..GROUPS {
            let low = self.solve(group, 0);
            let high = self.solve(group, INLETS - 1);
            for inlet in 0..INLETS {
                let cell = group * INLETS + inlet;
                let t = inlet as f64 / (INLETS - 1) as f64;
                let mut sum = [0.; 2];
                for i in 0..N {
                    let offset = (cell * N + i) * LANES;
                    let expected = [
                        low[i][0] + t * (high[i][0] - low[i][0]),
                        low[i][1] + t * (high[i][1] - low[i][1]),
                        mobility(group),
                        feed(inlet),
                    ];
                    for (j, &reference) in expected.iter().enumerate() {
                        let value = trial.map_or(reference, |data| f64::from(data[offset + j]));
                        let diff = (value - reference).abs();
                        if !value.is_finite()
                            || value < 0.
                            || !reference.is_finite()
                            || reference < 0.
                            || diff > TOLERANCE
                        {
                            return Err(Error::PopulationTrial {
                                cell,
                                voxel: i,
                                lane: j,
                                reference,
                                observed: value.to_string(),
                                tolerance: TOLERANCE,
                            });
                        }
                        worst = worst.max(diff);
                        if j < 2 {
                            sum[j] += value * self.scales[j];
                        }
                    }
                }
                for j in 0..2 {
                    min[j] = min[j].min(sum[j]);
                    max[j] = max[j].max(sum[j]);
                    mean[j] += sum[j] / CELLS as f64;
                }
            }
        }
        Ok(PopulationReport {
            schema: "vita.population.v1",
            backend: if trial.is_some() { "webgpu" } else { "cpu" },
            cells: CELLS,
            steps: STEPS,
            start_s: 80,
            duration_s: STEPS as f64 * DT,
            max_scaled_difference: worst,
            glucose_umol_g0_range: [min[0], max[0]],
            oxygen_umol_g0_range: [min[1], max[1]],
            mean_glucose_umol_g0: mean[0],
            mean_oxygen_umol_g0: mean[1],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn affine_reference_covers_interior_inlets_and_rejects_bad_readback() -> Result<(), Error> {
        let batch = Population {
            initial: std::array::from_fn(|i| [1. + i as f64 / 27., 1.]),
            scales: [0.1, 0.2],
            params: [0.06, 0.075, 0.002, 0.003, 0.005, 0.001, 0., 0.],
        };
        let mut values = batch.inputs();
        assert!(matches!(
            batch.check_gpu(&values[4..]),
            Err(Error::PopulationLayout { .. })
        ));
        assert!(matches!(
            batch.check_gpu(&values),
            Err(Error::PopulationTrial { .. })
        ));
        for cell in 0..CELLS {
            let direct = batch.solve(cell / INLETS, cell % INLETS);
            for (i, xy) in direct.iter().enumerate() {
                let offset = (cell * N + i) * LANES;
                values[offset] = xy[0] as f32;
                values[offset + 1] = xy[1] as f32;
            }
        }
        let cpu = batch.cpu()?;
        let gpu = batch.check_gpu(&values)?;
        assert!((cpu.mean_glucose_umol_g0 - gpu.mean_glucose_umol_g0).abs() < 1e-6);
        assert!((cpu.mean_oxygen_umol_g0 - gpu.mean_oxygen_umol_g0).abs() < 1e-6);
        values[LEN - 1] = f32::NAN;
        assert!(matches!(
            batch.check_gpu(&values),
            Err(Error::PopulationTrial {
                cell: 1023,
                voxel: 26,
                lane: 3,
                ..
            })
        ));
        Ok(())
    }
}
