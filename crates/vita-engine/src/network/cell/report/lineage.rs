//! Long-time projection conditional on sustained balanced feed. Integrate
//! extensive carbon and biosynthetic work, starting with the separated
//! daughter of the regulated run. No recycling of a late-bud trajectory.
use super::{CellExperiment, DRY_C, Error, GENOME, INITIAL_MASS, Study};
use serde::Serialize;

const COPY: f64 = GENOME * INITIAL_MASS.0 * 0.001; // fmol carbon
const SPAN: u32 = 60;
const DEPTH: u8 = 3;
const PROTEIN_SHARE: f64 = 0.50;
const MEMBRANE_SHARE: f64 = 0.12;
const WALL_SHARE: f64 = 0.18;
const UNIT_COST: f64 = PROTEIN_SHARE * 4. / 4.5 + (MEMBRANE_SHARE + WALL_SHARE) * 2.;
const DNA_COST: f64 = 0.4;
const MOTOR_COST: f64 = (MEMBRANE_SHARE + WALL_SHARE) * super::super::STEPS_PER_C;

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(transparent)]
struct CellId(u32);
#[derive(Clone, Copy, Serialize)]
#[serde(transparent)]
struct Seconds(u32);

#[derive(Clone, Copy, Serialize)]
struct Body {
    carbon_fmol: f64,
    protein_fmol_c: f64,
    membrane_fmol_c: f64,
    wall_fmol_c: f64,
    genome_fmol_c: f64,
}
impl Body {
    fn check(self, id: CellId, t: Seconds) -> Result<(), Error> {
        let rest = self.carbon_fmol
            - self.protein_fmol_c
            - self.membrane_fmol_c
            - self.wall_fmol_c
            - self.genome_fmol_c;
        if [
            rest,
            self.protein_fmol_c,
            self.membrane_fmol_c,
            self.wall_fmol_c,
            self.genome_fmol_c,
        ]
        .iter()
        .any(|&n| !n.is_finite() || n < 0.)
        {
            return Err(Error::LineageBalance {
                cell: id.0,
                seconds: t.0,
                residual_fmol_c: rest,
            });
        }
        Ok(())
    }
    fn split(self, id: CellId, t: Seconds) -> Result<(Self, Self), Error> {
        self.check(id, t)?;
        if (self.genome_fmol_c - 2. * COPY).abs() > 1e-10 {
            return Err(Error::LineageBalance {
                cell: id.0,
                seconds: t.0,
                residual_fmol_c: self.genome_fmol_c - 2. * COPY,
            });
        }
        let d = Self {
            carbon_fmol: 0.4 * self.carbon_fmol,
            protein_fmol_c: 0.4 * self.protein_fmol_c,
            membrane_fmol_c: 0.4 * self.membrane_fmol_c,
            wall_fmol_c: 0.4 * self.wall_fmol_c,
            genome_fmol_c: COPY,
        };
        let m = Self {
            carbon_fmol: self.carbon_fmol - d.carbon_fmol,
            protein_fmol_c: self.protein_fmol_c - d.protein_fmol_c,
            membrane_fmol_c: self.membrane_fmol_c - d.membrane_fmol_c,
            wall_fmol_c: self.wall_fmol_c - d.wall_fmol_c,
            genome_fmol_c: COPY,
        };
        m.check(id, t)?;
        d.check(id, t)?;
        Ok((m, d))
    }
}

#[derive(Serialize)]
struct Birth {
    id: CellId,
    parent: Option<CellId>,
    generation: u8,
    seconds: Seconds,
    body: Body,
}
#[derive(Serialize)]
struct GrowthPoint {
    seconds: Seconds,
    carbon_fmol: f64,
    bud_carbon_fmol: f64,
    replication_fraction: f64,
    construction_atp_fmol: f64,
}
#[derive(Serialize)]
struct Cycle {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    growth: Vec<GrowthPoint>,
    birth: Birth,
    start_s: Seconds,
    replication_complete_s: Seconds,
    division_s: Seconds,
    predivision: Body,
    bud_volume_fl: f64,
    carbon_incorporated_fmol: f64,
    construction_atp_fmol: f64,
    mother: CellId,
    daughter: CellId,
}

#[derive(Serialize, Clone, Copy)]
pub(super) struct Capacities {
    net_carbon_per_s: f64,
    protein_c_per_c_s: f64,
    cargo_c_per_c_s: f64,
    growth_atp_per_c_s: f64,
}
#[derive(Serialize)]
pub struct LineageReport {
    schema: &'static str,
    revision: String,
    evidence: &'static str,
    founder_separation_s: u32,
    capacities: Capacities,
    cycles: Vec<Cycle>,
    final_generation: Vec<Birth>,
    carbon_residual_fmol: f64,
}

impl Capacities {
    fn cycle(&self, birth: Birth, record: bool) -> Result<Cycle, Error> {
        let id = birth.id;
        let mut body = birth.body;
        body.check(id, birth.seconds)?;
        let initial = body.carbon_fmol;
        let mut now = birth.seconds;
        let mut start = None;
        let mut replicated = None;
        let mut incoming = 0.;
        let mut spent = 0.;
        let mut bud = 0.;
        let mut growth = Vec::new();
        let rate = self
            .net_carbon_per_s
            .min(self.protein_c_per_c_s / PROTEIN_SHARE)
            .min(self.cargo_c_per_c_s / (MEMBRANE_SHARE + WALL_SHARE));
        for _ in 0..2880 {
            let stock = body.carbon_fmol;
            let budget = self.growth_atp_per_c_s * stock * f64::from(SPAN);
            let copying = start.is_some() && replicated.is_none();
            let dna_share = if copying { 0.03 } else { 0. };
            let gain = (rate * stock * f64::from(SPAN))
                .min(budget / (UNIT_COST + MOTOR_COST + DNA_COST * dna_share))
                .min(2. * initial - stock);
            let copy = (gain * dna_share).min((2. * COPY - body.genome_fmol_c).max(0.));
            let charge = gain * (UNIT_COST + MOTOR_COST) + copy * DNA_COST;
            if !gain.is_finite() || gain < 0. || charge > budget + 1e-10 {
                return Err(Error::Protocol {
                    reason: "lineage biosynthetic budget invalid",
                });
            }
            incoming += gain;
            spent += charge;
            // At Start a small fraction of existing maternal material is
            // recruited to the bud. All subsequent expansion goes to it.
            if start.is_some() {
                bud += gain;
            }
            body.carbon_fmol += gain;
            body.genome_fmol_c += copy;
            body.protein_fmol_c += PROTEIN_SHARE * gain;
            body.membrane_fmol_c += MEMBRANE_SHARE * gain;
            body.wall_fmol_c += WALL_SHARE * gain;
            now = Seconds(now.0.checked_add(SPAN).ok_or(Error::Protocol {
                reason: "lineage clock overflow",
            })?);
            body.check(id, now)?;
            if start.is_none() && body.carbon_fmol >= 1.25 * initial {
                start = Some(now);
                bud = body.carbon_fmol - 1.2 * initial;
            }
            if replicated.is_none() && body.genome_fmol_c >= 2. * COPY - 1e-12 {
                replicated = Some(now);
            }
            if record {
                growth.push(GrowthPoint {
                    seconds: now,
                    carbon_fmol: body.carbon_fmol,
                    bud_carbon_fmol: bud,
                    replication_fraction: (body.genome_fmol_c / COPY - 1.).clamp(0., 1.),
                    construction_atp_fmol: spent,
                });
            }
            if let (Some(start_s), Some(replication_complete_s)) = (start, replicated)
                && body.carbon_fmol >= 2. * initial - 1e-10
                && bud >= 0.55 * initial
                && body.wall_fmol_c - birth.body.wall_fmol_c >= 0.17 * initial
                && body.membrane_fmol_c - birth.body.membrane_fmol_c >= 0.11 * initial
            {
                return Ok(Cycle {
                    growth,
                    birth,
                    start_s,
                    replication_complete_s,
                    division_s: now,
                    predivision: body,
                    bud_volume_fl: bud * super::INITIAL_VOLUME / (INITIAL_MASS.0 * DRY_C * 0.001),
                    carbon_incorporated_fmol: incoming,
                    construction_atp_fmol: spent,
                    mother: CellId(id.0 * 2),
                    daughter: CellId(id.0 * 2 + 1),
                });
            }
        }
        Err(Error::LineageStall {
            cell: id.0,
            seconds: now.0,
        })
    }
}
impl Study {
    pub fn lineage(&self) -> Result<LineageReport, Error> {
        self.regulated_cell(CellExperiment::Control)?.lineage()
    }
}
impl super::CellReport {
    pub fn lineage(&self) -> Result<LineageReport, Error> {
        if self.regulation.is_none() || self.experiment != CellExperiment::Control {
            return Err(Error::Protocol {
                reason: "lineage needs a regulated steady-feed founder",
            });
        }
        let s = super::comparison::at(self, 80)?;
        let pair = self.division.as_ref().ok_or(Error::Protocol {
            reason: "no regulated founder daughter",
        })?;
        LineageReport::project(&self.revision, Capacities::read(s), pair, false)
    }
}
impl Capacities {
    pub(super) fn read(s: &super::Frame) -> Self {
        let denom = DRY_C * 80.;
        let work = &s.work_atp_umol_g0;
        Self {
            net_carbon_per_s: (s.dry_mass_pg.0 / INITIAL_MASS.0 - 1.) / 80.,
            protein_c_per_c_s: (work.translation * 4.5 / 4. - s.turnover_umol_c_g0) / denom,
            cargo_c_per_c_s: (s.fused_umol_c_g0 - s.recycled_umol_c_g0) / denom,
            growth_atp_per_c_s: (work.translation + work.secretion + work.replication + work.motor)
                / denom,
        }
    }
}
impl LineageReport {
    pub(super) fn project(
        revision: &str,
        capacities: Capacities,
        pair: &super::Division,
        record: bool,
    ) -> Result<Self, Error> {
        let founder = &pair.daughter;
        let base = founder.dry_mass_pg.0 * DRY_C * 0.001;
        let protein = founder.material_fmol_c["protein"].0 + founder.material_fmol_c["damaged"].0;
        let body = Body {
            carbon_fmol: base,
            protein_fmol_c: protein,
            membrane_fmol_c: founder.material_fmol_c["new_membrane"].0,
            wall_fmol_c: founder.material_fmol_c["new_wall"].0,
            genome_fmol_c: founder.material_fmol_c["genomic"].0,
        };
        let mut births = vec![Birth {
            id: CellId(1),
            parent: None,
            generation: 0,
            seconds: Seconds(0),
            body,
        }];
        let mut cycles = Vec::new();
        for generation in 1..=DEPTH {
            let mut next = Vec::new();
            for birth in births {
                let cycle = capacities.cycle(birth, record)?;
                let (m, d) = cycle.predivision.split(cycle.birth.id, cycle.division_s)?;
                for (id, body) in [(cycle.mother, m), (cycle.daughter, d)] {
                    next.push(Birth {
                        id,
                        body,
                        generation,
                        parent: Some(cycle.birth.id),
                        seconds: cycle.division_s,
                    });
                }
                cycles.push(cycle);
            }
            births = next;
        }
        let residual = births.iter().map(|b| b.body.carbon_fmol).sum::<f64>()
            - base
            - cycles
                .iter()
                .map(|c| c.carbon_incorporated_fmol)
                .sum::<f64>();
        if !residual.is_finite() || residual.abs() > 1e-8 {
            return Err(Error::LineageBalance {
                cell: 1,
                seconds: 0,
                residual_fmol_c: residual,
            });
        }
        Ok(LineageReport {
            schema: "vita.lineage.v1",
            revision: revision.to_owned(),
            evidence: "Balanced-feed projection from a regulated daughter. Constant specific capacities. Tree depth counts divisions. No R1 extrapolation of chemical pools or survival.",
            founder_separation_s: pair.seconds,
            capacities,
            cycles,
            final_generation: births,
            carbon_residual_fmol: residual,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn birth_to_birth_tree_preserves_material_and_rejects_a_single_genome() -> Result<(), Error> {
        let tree = Study::bundled()?.lineage()?;
        assert_eq!((tree.cycles.len(), tree.final_generation.len()), (7, 8));
        assert!(tree.carbon_residual_fmol.abs() < 1e-8);
        for cycle in &tree.cycles {
            let b = &cycle.birth;
            assert!(
                b.seconds.0 < cycle.start_s.0
                    && cycle.start_s.0 < cycle.replication_complete_s.0
                    && cycle.replication_complete_s.0 < cycle.division_s.0
            );
            assert!(cycle.construction_atp_fmol > 0.);
            assert!(matches!(
                b.body.split(b.id, b.seconds),
                Err(Error::LineageBalance { .. })
            ));
            let children: Vec<_> = tree
                .cycles
                .iter()
                .map(|c| &c.birth)
                .chain(&tree.final_generation)
                .filter(|c| c.parent.is_some_and(|p| p.0 == b.id.0))
                .collect();
            assert_eq!(children.len(), 2);
            assert!(children.iter().all(|c| c.seconds.0 == cycle.division_s.0
                && c.body.genome_fmol_c == COPY
                && c.generation == b.generation + 1));
            assert!(
                (children.iter().map(|c| c.body.carbon_fmol).sum::<f64>()
                    - cycle.predivision.carbon_fmol)
                    .abs()
                    < 1e-10
            );
            assert!(children[0].body.carbon_fmol > children[1].body.carbon_fmol);
        }
        Ok(())
    }
}
