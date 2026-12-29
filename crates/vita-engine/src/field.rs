//! Fixed-grid, illustrative tracer. Independent of the R1 and life inventories.
//! Geometry, units, assumptions and stability bounds are in docs/field.md.
use serde::Serialize;
use thiserror::Error;

const H: f64 = 0.16;
const DT: f64 = 0.01;
type Cell = [f64; 4]; // µM substrate, bound, product, signed interval exchange
type Mesh = [u32; 9]; // six neighbours, inlet faces, outer faces, capacity in µM

fn inventory_evidence<S: serde::Serializer>(cell: &Cell, serializer: S) -> Result<S::Ok, S::Error> {
    use serde::ser::SerializeSeq;
    let mut lanes = serializer.serialize_seq(Some(cell.len()))?;
    for value in cell {
        if value.is_finite() {
            lanes.serialize_element(value)?;
        } else if value.is_nan() {
            lanes.serialize_element("NaN")?;
        } else if value.is_sign_negative() {
            lanes.serialize_element("-Infinity")?;
        } else {
            lanes.serialize_element("+Infinity")?;
        }
    }
    lanes.end()
}

#[derive(Debug, Error, Serialize)]
#[serde(tag = "code")]
pub enum FieldError {
    #[error("expected 1–64 whole steps from {start}")]
    InvalidSteps { start: u32 },
    #[error("expected {expected} field lanes, received {actual}")]
    FieldSize { expected: usize, actual: usize },
    #[error("invalid concentrations at step {step}, voxel {voxel} (µM): {values:?}")]
    InvalidInventory {
        step: u32,
        voxel: usize,
        #[serde(serialize_with = "inventory_evidence")]
        values: Cell,
    },
    #[error("step {step} GPU voxel {voxel}, lane {lane}: {error_um} µM discrepancy")]
    GpuMismatch {
        step: u32,
        voxel: usize,
        lane: usize,
        error_um: f64,
    },
    #[error("step {step} tracer drift {drift}, cumulative {residual} µM·µm³")]
    BalanceError {
        step: u32,
        drift: f64,
        residual: f64,
    },
}

#[derive(Clone, Copy)]
pub struct FieldControls {
    pub transport: bool,
    pub pulse: bool,
    pub processing: bool,
}

impl FieldControls {
    /// Shader parameters in transport, chemistry order. The bath is in µM.
    pub fn coefficients(self) -> [f64; 8] {
        let gate = if self.transport { DT } else { 0.0 };
        [
            0.24 * DT / (H * H),
            0.12 * DT / (H * H),
            4.0 * gate,
            2.0 * gate,
            0.8 * DT,
            0.4 * DT,
            if self.processing { 0.6 * DT } else { 0.0 },
            if self.pulse { 8.0 } else { 0.4 },
        ]
    }
}

#[derive(Debug, Default, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldReport {
    pub steps: u32,
    pub substrate: f64,
    pub bound: f64,
    pub product: f64,
    pub initial: f64,
    pub net_in: f64,
    pub residual: f64,
    pub max_gpu_error: f64,
}

struct Grid {
    positions: Vec<f32>,
    mesh: Vec<Mesh>,
    initial: Vec<Cell>,
}

fn cytosol() -> Grid {
    // One layer of permanent exterior padding prevents wraps at the grid edges.
    const OUTSIDE: u32 = u32::MAX;
    const SOLID: u32 = u32::MAX - 1;
    let mut index = vec![OUTSIDE; 34 * 34 * 34];
    let mut cells = Vec::new();
    for k in 1..=32 {
        for j in 1..=32 {
            for i in 1..=32 {
                let [x, y, z] = [i, j, k].map(|a| (a as f64 - 16.5) * H);
                if (x / 2.55).powi(2) + (y / 2.28).powi(2) + (z / 2.22).powi(2) > 1.0 {
                    continue;
                }
                let id = i + 34 * (j + 34 * k);
                if (x + 0.73).powi(2) + (y - 0.42).powi(2) + (z - 0.18).powi(2) <= 0.79_f64.powi(2)
                    || (x - 0.87).powi(2) + (y + 0.56).powi(2) + (z - 0.04).powi(2)
                        <= 0.78_f64.powi(2)
                {
                    index[id] = SOLID;
                } else {
                    index[id] = cells.len() as u32;
                    cells.push((id, x, y, z));
                }
            }
        }
    }
    let mut mesh = Vec::with_capacity(cells.len());
    let mut initial = Vec::with_capacity(cells.len());
    let mut positions = Vec::with_capacity(cells.len() * 3);
    for (id, x, y, z) in cells {
        let mut faces = [0; 9];
        for (d, j) in [id + 1, id - 1, id + 34, id - 34, id + 1156, id - 1156]
            .into_iter()
            .enumerate()
        {
            let neighbour = index[j];
            faces[d] = if neighbour >= SOLID {
                index[id]
            } else {
                neighbour
            };
            faces[7] += u32::from(neighbour == OUTSIDE);
        }
        if x < -1.6 && z > 0.0 {
            faces[6] = faces[7];
        }
        if (x + 1.53).powi(2) + (y + 0.57).powi(2) + (z - 0.86).powi(2) <= 0.60_f64.powi(2)
            || (x - 0.58).powi(2) + (y - 0.91).powi(2) + (z - 0.81).powi(2) <= 0.64_f64.powi(2)
        {
            faces[8] = 4;
        }
        mesh.push(faces);
        positions.extend([x as f32, y as f32, z as f32]);
        let d2 = (x + 1.92).powi(2) + (y - 0.05).powi(2) + (z - 0.86).powi(2);
        let s = (0.2 + 6.0 * (-d2 / (2.0 * 0.42_f64.powi(2))).exp()) as f32;
        initial.push([f64::from(s), 0.0, 0.0, 0.0]);
    }
    Grid {
        positions,
        mesh,
        initial,
    }
}

fn trial(mesh: &[Mesh], source: &[Cell], rates: [f64; 8], steps: u32) -> Vec<Cell> {
    let [ds, dp, inlet, outlet, on, off, process, bath] = rates;
    let mut current = source.to_vec();
    for row in &mut current {
        row[3] = 0.0;
    }
    let mut next = vec![[0.0; 4]; source.len()];
    for _ in 0..steps {
        for (i, local) in mesh.iter().enumerate() {
            let [s, c, p, q] = current[i];
            let (mut lap_s, mut lap_p) = (0.0, 0.0);
            for &j in &local[..6] {
                let neighbour = current[j as usize];
                lap_s += neighbour[0] - s;
                lap_p += neighbour[2] - p;
            }
            let uptake = inlet * f64::from(local[6]) * (bath - s);
            let loss = outlet * f64::from(local[7]) * p;
            let available = s + ds * lap_s + uptake;
            let free = f64::from(local[8]) - c;
            let bind = on * available * free / (1.0 + on * (available + free));
            let release = off * c;
            let convert = process * c;
            next[i] = [
                available - bind + release,
                c + bind - release - convert,
                p + dp * lap_p - loss + convert,
                q + uptake - loss,
            ];
        }
        std::mem::swap(&mut current, &mut next);
    }
    current
}

/// An opaque accepted state. A caller may supply a GPU trial but never an initial
/// inventory or mesh. A rejected candidate leaves the entire experiment unchanged.
pub struct Tracer {
    grid: Grid,
    values: Vec<Cell>,
    report: FieldReport,
}

impl Default for Tracer {
    fn default() -> Self {
        let grid = cytosol();
        let initial = grid.initial.iter().map(|row| row[0]).sum::<f64>() * H.powi(3);
        let report = FieldReport {
            initial,
            substrate: initial,
            ..FieldReport::default()
        };
        Self {
            values: grid.initial.clone(),
            grid,
            report,
        }
    }
}

impl Tracer {
    pub fn positions(&self) -> &[f32] {
        &self.grid.positions
    }
    pub fn mesh(&self) -> &[u32] {
        self.grid.mesh.as_flattened()
    }
    pub fn values(&self) -> Vec<f32> {
        self.values
            .as_flattened()
            .iter()
            .map(|&x| x as f32)
            .collect()
    }
    pub fn report(&self) -> FieldReport {
        self.report
    }
    pub fn reset(&mut self) {
        self.values.clone_from(&self.grid.initial);
        let initial = self.report.initial;
        self.report = FieldReport {
            initial,
            substrate: initial,
            ..FieldReport::default()
        };
    }

    pub fn advance(
        &mut self,
        steps: u32,
        controls: FieldControls,
        gpu: Option<&[f32]>,
    ) -> Result<FieldReport, FieldError> {
        let start = self.report.steps;
        let step = start
            .checked_add(steps)
            .filter(|_| (1..=64).contains(&steps))
            .ok_or(FieldError::InvalidSteps { start })?;
        let expected = self.values.len() * 4;
        if let Some(raw) = gpu
            && raw.len() != expected
        {
            return Err(FieldError::FieldSize {
                expected,
                actual: raw.len(),
            });
        }
        let cpu = trial(
            &self.grid.mesh,
            &self.values,
            controls.coefficients(),
            steps,
        );
        let report = self.measure(step, &cpu, None)?;
        let (values, report) = if let Some(raw) = gpu {
            let candidate: Vec<Cell> = raw
                .as_chunks::<4>()
                .0
                .iter()
                .map(|v| v.map(f64::from))
                .collect();
            let checked = self.measure(step, &candidate, Some(&cpu))?;
            (candidate, checked)
        } else {
            (cpu, report)
        };
        self.values = values;
        self.report = report;
        Ok(report)
    }

    fn measure(
        &self,
        step: u32,
        values: &[Cell],
        reference: Option<&[Cell]>,
    ) -> Result<FieldReport, FieldError> {
        let mut max_gpu_error = self.report.max_gpu_error;
        let mut sums = [0.0; 4];
        for (voxel, &cell) in values.iter().enumerate() {
            if !cell.iter().all(|x| x.is_finite())
                || cell[..3].iter().any(|x| *x < 0.0)
                || cell[1] > f64::from(self.grid.mesh[voxel][8])
            {
                return Err(FieldError::InvalidInventory {
                    step,
                    voxel,
                    values: cell,
                });
            }
            for lane in 0..4 {
                if let Some(cpu) = reference {
                    let target = cpu[voxel][lane];
                    let error_um = (cell[lane] - target).abs();
                    if error_um > 3e-5 + 3e-5 * target.abs() {
                        return Err(FieldError::GpuMismatch {
                            step,
                            voxel,
                            lane,
                            error_um,
                        });
                    }
                    if lane < 3 {
                        max_gpu_error = max_gpu_error.max(error_um);
                    }
                }
                sums[lane] += cell[lane];
            }
        }
        let [substrate, bound, product, exchange] = sums.map(|x| x * H.powi(3));
        let total = substrate + bound + product;
        let initial = self.report.initial;
        let net_in = self.report.net_in + exchange;
        let residual = total - initial - net_in;
        let drift = residual - self.report.residual;
        let tol = if reference.is_some() { 3e-6 } else { 1e-10 };
        if drift.abs() > tol * initial.max(total)
            || (reference.is_some() && residual.abs() > 3e-5 * initial)
        {
            return Err(FieldError::BalanceError {
                step,
                drift,
                residual,
            });
        }
        Ok(FieldReport {
            steps: step,
            substrate,
            bound,
            product,
            initial,
            net_in,
            residual,
            max_gpu_error,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const OPEN: FieldControls = FieldControls {
        transport: true,
        pulse: true,
        processing: true,
    };

    #[test]
    fn constant_impulse_and_turnover() -> Result<(), &'static str> {
        let grid = cytosol();
        let rates = FieldControls {
            transport: false,
            ..OPEN
        }
        .coefficients();
        let mut source = vec![[0.0, 0.0, 1.0, 0.0]; grid.mesh.len()];
        assert_eq!(trial(&grid.mesh, &source, rates, 16), source);
        let center = grid
            .mesh
            .iter()
            .enumerate()
            .position(|(n, f)| f[8] == 0 && !f[..6].contains(&(n as u32)))
            .ok_or("interior")?;
        source.fill([0.0; 4]);
        source[center] = [1.0, 0.0, 1.0, 0.0];
        let out = trial(&grid.mesh, &source, rates, 1);
        assert!((out[center][0] - (1.0 - 6.0 * 0.09375)).abs() < 1e-12);
        assert!((out[center][2] - (1.0 - 6.0 * 0.046875)).abs() < 1e-12);
        for &n in &grid.mesh[center][..6] {
            let [s, c, p, _] = out[n as usize];
            assert!((s + c - 0.09375).abs() < 1e-12 && (p - 0.046875).abs() < 1e-12);
        }
        let site = grid
            .mesh
            .iter()
            .position(|v| v[8] == 4)
            .ok_or("binding site")?;
        source.fill([0.0; 4]);
        source[site][1] = 4.0;
        let out = trial(&grid.mesh, &source, rates, 1);
        for (v, want) in out[site].iter().zip([0.016, 3.96, 0.024, 0.0]) {
            assert!((v - want).abs() < 1e-12);
        }
        Ok(())
    }

    #[test]
    fn time_refinement_at_640_ms() {
        let grid = cytosol();
        let [coarse, mid, fine] = [1, 2, 4].map(|factor| {
            let mut rates = OPEN.coefficients();
            for v in &mut rates[..7] {
                *v /= f64::from(factor);
            }
            trial(&grid.mesh, &grid.initial, rates, 64 * factor)
        });
        let error = |x: &[Cell], y: &[Cell]| {
            x.iter()
                .zip(y)
                .flat_map(|(a, b)| (0..3).map(move |i| (a[i] - b[i]).abs()))
                .fold(0.0, f64::max)
        };
        assert!((error(&coarse, &mid) - 0.0151861953).abs() < 1e-8);
        assert!((error(&mid, &fine) - 0.0076072278).abs() < 1e-8);
    }

    #[test]
    fn inventory_error_keeps_nonfinite_tokens_and_numeric_lanes()
    -> Result<(), Box<dyn std::error::Error>> {
        let mut tracer = Tracer::default();
        let mut forged = tracer.values();
        forged[..4].copy_from_slice(&[f32::NAN, f32::INFINITY, f32::NEG_INFINITY, -0.5]);
        let error = tracer
            .advance(1, OPEN, Some(&forged))
            .err()
            .ok_or("accepted nonfinite lanes")?;
        assert_eq!(
            serde_json::to_value(error)?,
            serde_json::json!({
                "code": "InvalidInventory", "step": 1, "voxel": 0,
                "values": ["NaN", "+Infinity", "-Infinity", -0.5]
            })
        );
        assert_eq!(tracer.report().steps, 0);
        Ok(())
    }

    #[test]
    fn failed_trial_preserves_accepted_state() -> Result<(), FieldError> {
        let mut tracer = Tracer::default();
        tracer.advance(1, OPEN, None)?;
        let before = tracer.values();
        for steps in [0, 65, u32::MAX] {
            assert!(matches!(
                tracer.advance(steps, OPEN, None),
                Err(FieldError::InvalidSteps { .. })
            ));
        }
        let mut forged = before.clone();
        forged[0] = -1.0;
        assert!(matches!(
            tracer.advance(1, OPEN, Some(&forged)),
            Err(FieldError::InvalidInventory { voxel: 0, .. })
        ));
        assert_eq!(before, tracer.values());
        assert_eq!(tracer.report().steps, 1);
        Ok(())
    }
}
