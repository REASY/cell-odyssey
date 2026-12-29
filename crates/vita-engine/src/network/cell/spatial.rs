//! Two 3×3×3 finite volume meshes. Only 26 degrees of freedom per species.
//! The final voxel is the remainder of the audited chemical row. Each port
//! distributes one event across its support. The logarithmic activity of
//! that event is the mean of the local log activities on the same support.
use super::{Network, Pool, SLOTS, TrialError};
use serde::Serialize;

pub(super) const GLUCOSE_CONDUCTANCE: f64 = 60.;
pub(super) const OXYGEN_CONDUCTANCE: f64 = 75.;
pub(super) const N: usize = 27;
pub(in crate::network) const EXTRA: usize = 2 * (N - 1);
const GLUCOSE_FACE: [usize; 9] = [0, 3, 6, 9, 12, 15, 18, 21, 24];
const GLYCOLYSIS: [usize; 9] = [2, 5, 8, 11, 14, 17, 20, 23, 26];
const OXYGEN_FACE: [usize; 9] = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const MITOCHONDRIA: [usize; 3] = [12, 13, 14];

#[derive(Serialize)]
pub(super) struct Fields {
    pub(super) glucose_umol_g0: [f64; N],
    pub(super) oxygen_umol_g0: [f64; N],
}

fn slice(y: &[f64]) -> &[f64] {
    &y[y.len() - SLOTS - EXTRA..y.len() - SLOTS]
}
pub(in crate::network) fn initialize(y: &mut Vec<f64>) {
    for pool in [Pool::Glucose, Pool::Oxygen] {
        y.extend_from_slice(&[y[pool as usize] / 27.; N - 1]);
    }
}

fn unpack(total: f64, stored: &[f64]) -> [f64; N] {
    let mut out = [0.; N];
    out[..N - 1].copy_from_slice(stored);
    out[N - 1] = total - stored.iter().sum::<f64>();
    out
}

impl Fields {
    pub(super) fn read(y: &[f64]) -> Self {
        let (g, o) = slice(y).split_at(N - 1);
        Self {
            glucose_umol_g0: unpack(y[Pool::Glucose as usize], g),
            oxygen_umol_g0: unpack(y[Pool::Oxygen as usize], o),
        }
    }
    pub(super) fn check(&self) -> Result<(), TrialError> {
        for (species, ns) in [
            ("Glc.c", &self.glucose_umol_g0),
            ("O2.c", &self.oxygen_umol_g0),
        ] {
            for (voxel, &amount) in ns.iter().enumerate() {
                if !amount.is_finite() || amount <= 0. {
                    return Err(TrialError::Domain(format!(
                        "{species} voxel {voxel} has {amount} µmol/g0"
                    )));
                }
            }
        }
        Ok(())
    }
    pub(super) fn layers(&self) -> [f64; 3] {
        let mut layers = [0.; 3];
        for (i, n) in self.glucose_umol_g0.iter().enumerate() {
            layers[i % 3] += n;
        }
        layers
    }
    pub(super) fn entropy(&self) -> f64 {
        [&self.glucose_umol_g0, &self.oxygen_umol_g0]
            .into_iter()
            .map(|ns| {
                let mean = ns.iter().sum::<f64>() / 27.;
                ns.iter().map(|n| n * (n / mean).ln()).sum::<f64>()
            })
            .sum()
    }
    pub(super) fn activities(&self, net: &Network, v: f64) -> [f64; 4] {
        let at = |n: &[f64; N], pool: Pool, sites: &[usize]| {
            let mean = sites.iter().map(|&j| n[j].ln()).sum::<f64>() / sites.len() as f64;
            mean.exp() * 27. / (net.initial[pool as usize] * v)
        };
        [
            at(&self.glucose_umol_g0, Pool::Glucose, &GLUCOSE_FACE),
            at(&self.glucose_umol_g0, Pool::Glucose, &GLYCOLYSIS),
            at(&self.oxygen_umol_g0, Pool::Oxygen, &OXYGEN_FACE),
            at(&self.oxygen_umol_g0, Pool::Oxygen, &MITOCHONDRIA),
        ]
    }
    pub(super) fn rates(&self, dy: &mut [f64], v: f64) -> f64 {
        let start = dy.len() - SLOTS - EXTRA;
        let mut entropy = 0.;
        for (k, (ns, source, sink, pool, entry, conductance)) in [
            (
                &self.glucose_umol_g0,
                &GLUCOSE_FACE[..],
                &GLYCOLYSIS[..],
                Pool::Glucose,
                Pool::BathGlucose,
                GLUCOSE_CONDUCTANCE,
            ),
            (
                &self.oxygen_umol_g0,
                &OXYGEN_FACE[..],
                &MITOCHONDRIA[..],
                Pool::Oxygen,
                Pool::BathOxygen,
                OXYGEN_CONDUCTANCE,
            ),
        ]
        .into_iter()
        .enumerate()
        {
            let mut derivative = [0.; N];
            let supply = -dy[entry as usize];
            for &j in source {
                derivative[j] += supply / source.len() as f64;
            }
            for &j in sink {
                derivative[j] += (dy[pool as usize] - supply) / sink.len() as f64;
            }
            entropy += diffuse(ns, &mut derivative, conductance / v.powf(2. / 3.));
            let offset = start + k * (N - 1);
            dy[offset..offset + N - 1].copy_from_slice(&derivative[..N - 1]);
        }
        entropy
    }
}

fn diffuse(n: &[f64; N], d: &mut [f64; N], k: f64) -> f64 {
    let mut entropy = 0.;
    for i in 0..N {
        for stride in [1, 3, 9] {
            if (i / stride) % 3 == 2 {
                continue;
            }
            let j = i + stride;
            let flux = k * (n[i] - n[j]);
            d[i] -= flux;
            d[j] += flux;
            entropy += flux * (n[i] / n[j]).ln();
        }
    }
    entropy
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn center_has_six_neighbors_no_wrap_and_no_creation() {
        let mut n = [1.; N];
        n[13] = 2.;
        let mut d = [0.; N];
        assert!(diffuse(&n, &mut d, 1.) > 0.);
        assert_eq!(d[13], -6.);
        for j in [4, 10, 12, 14, 16, 22] {
            assert_eq!(d[j], 1.);
        }
        assert_eq!(d.iter().sum::<f64>(), 0.);
        let mut corner = [1.; N];
        corner[2] = 2.;
        let mut d = [0.; N];
        diffuse(&corner, &mut d, 1.);
        assert_eq!((d[2], d[3]), (-3., 0.));
        assert_eq!(diffuse(&[1.; N], &mut [0.; N], 1.), 0.);
    }
}
