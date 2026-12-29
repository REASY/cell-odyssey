//! Single-threaded CPU comparison for the standalone WebGPU experiment.
//! Inputs stay in Wasm between calls. Pack B again on each product.
use wasm_bindgen::prelude::*;

#[derive(Debug, thiserror::Error)]
enum InputError {
    #[error(
        "InvalidShape: expected 1..=2048 rows and columns and 1..=16384 inner entries, got {0}x{1}x{2}"
    )]
    Shape(usize, usize, usize),
    #[error("InvalidLength: {0} has {1} elements, expected {2}")]
    Length(&'static str, usize, usize),
    #[error(
        "UnsupportedValue: {0}[{1}] = {2} outside the finite zero or exponent -450..=450 domain"
    )]
    Value(&'static str, usize, f64),
}

#[derive(Clone, Copy)]
struct Shape {
    rows: usize,
    inner: usize,
    columns: usize,
}

impl Shape {
    fn checked(rows: usize, inner: usize, columns: usize) -> Result<Self, InputError> {
        if !(1..=2048).contains(&rows)
            || !(1..=2048).contains(&columns)
            || !(1..=16384).contains(&inner)
        {
            return Err(InputError::Shape(rows, inner, columns));
        }
        Ok(Self {
            rows,
            inner,
            columns,
        })
    }
}

fn validate(name: &'static str, data: &[f64], length: usize) -> Result<(), InputError> {
    if data.len() != length {
        return Err(InputError::Length(name, data.len(), length));
    }
    for (index, &value) in data.iter().enumerate() {
        let exponent = (value.to_bits() >> 52) & 2047;
        if value != 0.0 && !(573..=1473).contains(&exponent) {
            return Err(InputError::Value(name, index, value));
        }
    }
    Ok(())
}

/// Reusable, row-major dense binary64 product. No dependency on the simulator.
#[wasm_bindgen]
pub struct Product {
    shape: Shape,
    a: Vec<f64>,
    b: Vec<f64>,
    out: Vec<f64>,
    panel: Vec<[f64; 8]>,
}

impl Product {
    fn checked(shape: Shape, a: Vec<f64>, b: Vec<f64>) -> Result<Self, InputError> {
        validate("A", &a, shape.rows * shape.inner)?;
        validate("B", &b, shape.inner * shape.columns)?;
        Ok(Self {
            shape,
            a,
            b,
            out: vec![0.0; shape.rows * shape.columns],
            panel: vec![[0.; 8]; shape.inner],
        })
    }
}

#[wasm_bindgen]
impl Product {
    #[wasm_bindgen(constructor)]
    pub fn new(
        rows: usize,
        inner: usize,
        columns: usize,
        a: Vec<f64>,
        b: Vec<f64>,
    ) -> Result<Product, JsError> {
        Ok(Self::checked(Shape::checked(rows, inner, columns)?, a, b)?)
    }

    pub fn simd(&self) -> bool {
        cfg!(all(target_arch = "wasm32", target_feature = "simd128"))
    }

    pub fn multiply(&mut self) {
        let Shape {
            rows: m,
            inner: k,
            columns: n,
        } = self.shape;
        self.out.fill(0.);
        for col in (0..n).step_by(8) {
            let width = (n - col).min(8);
            for (dst, src) in self.panel.iter_mut().zip(self.b.chunks_exact(n)) {
                dst[..width].copy_from_slice(&src[col..col + width]);
            }
            for row in (0..m).step_by(4) {
                let height = (m - row).min(4);
                let left = &self.a[row * k..(row + height) * k];
                let right = &mut self.out[row * n..(row + height) * n];
                #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
                if height == 4 && width == 8 {
                    tile(&self.panel, left, right, col, n);
                    continue;
                }
                for (a, c) in left.chunks_exact(k).zip(right.chunks_exact_mut(n)) {
                    for (x, b) in a.iter().zip(&self.panel) {
                        for (y, z) in c[col..col + width].iter_mut().zip(b) {
                            *y += x * z;
                        }
                    }
                }
            }
        }
    }

    pub fn result(&self) -> Vec<f64> {
        self.out.clone()
    }
}

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
#[inline(always)]
fn tile(panel: &[[f64; 8]], a: &[f64], c: &mut [f64], col: usize, n: usize) {
    use core::arch::wasm32::{f64x2, f64x2_add, f64x2_extract_lane, f64x2_mul, f64x2_splat};
    let k = panel.len();
    let mut sums = [[f64x2_splat(0.); 4]; 4];
    for (p, b) in panel.iter().enumerate() {
        let lanes = [
            f64x2(b[0], b[1]),
            f64x2(b[2], b[3]),
            f64x2(b[4], b[5]),
            f64x2(b[6], b[7]),
        ];
        for (i, row) in sums.iter_mut().enumerate() {
            let x = f64x2_splat(a[i * k + p]);
            for (s, y) in row.iter_mut().zip(lanes) {
                *s = f64x2_add(*s, f64x2_mul(x, y));
            }
        }
    }
    for (row, values) in c.chunks_exact_mut(n).zip(sums) {
        for (pair, z) in row[col..col + 8]
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .zip(values)
        {
            pair[0] = f64x2_extract_lane::<0>(z);
            pair[1] = f64x2_extract_lane::<1>(z);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rectangular_tails_and_reuse() -> Result<(), InputError> {
        let mut p = Product::checked(
            Shape::checked(5, 2, 9)?,
            (1..=10).map(f64::from).collect(),
            (0..18).map(f64::from).collect(),
        )?;
        for _ in 0..2 {
            p.multiply();
            assert_eq!(p.result()[0], 18.0);
            assert_eq!(p.result()[44], 242.0);
        }
        Ok(())
    }

    #[test]
    fn rejects_bad_domains() {
        assert!(matches!(
            Shape::checked(1, 16385, 1),
            Err(InputError::Shape(..))
        ));
        assert!(matches!(
            validate("B", &[1.], 2),
            Err(InputError::Length("B", 1, 2))
        ));
        for value in [f64::INFINITY, f64::NAN, f64::MIN_POSITIVE, f64::MAX] {
            assert!(matches!(
                validate("A", &[-0., value], 2),
                Err(InputError::Value("A", 1, _))
            ));
        }
    }
}
