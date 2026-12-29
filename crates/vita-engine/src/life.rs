//! M17, one illustrative budding cycle. Its minute clock and resource ledger
//! are independent of the R1 reaction engine. See docs/life.md.
use serde::Serialize;
use std::str::FromStr;
use thiserror::Error;

// Integer material quanta per unit of maternal structural mass. Even at
// u32::MAX minutes, admitted mass is bounded by 12,000 * u32::MAX.
const MOTHER: u64 = 1_000_000;
const BUD_START: u64 = 30_000;
const BUD_READY: u64 = 512_000;
const STORED: u64 = 54_000;
const CAPACITY: u64 = 90_000;
const MAX_GROWTH: u64 = 6_600;
// Damage and protection are dimensionless scores in basis points.
const FULL: u64 = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Environment {
    Rich,
    Limited,
    Starved,
    Oxidative,
}

impl FromStr for Environment {
    type Err = LifeError;
    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value {
            "rich" => Ok(Self::Rich),
            "limited" => Ok(Self::Limited),
            "starved" => Ok(Self::Starved),
            "oxidative" => Ok(Self::Oxidative),
            _ => Err(LifeError::InvalidEnvironment {
                value: value.to_owned(),
            }),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LifePhase {
    Budding,
    Segregating,
    Separating,
    Divided,
    Dead,
}

#[derive(Debug, Error, Serialize)]
#[serde(tag = "code")]
pub enum LifeError {
    #[error("unknown M17 environment {value}")]
    InvalidEnvironment { value: String },
    #[error("M17 clock exhausted at {minutes} min")]
    LifeClock { minutes: u32 },
    #[error("M17 inventory at {minutes} min has {accounted} quanta for {available} available")]
    LifeBalance {
        minutes: u32,
        accounted: u64,
        available: u64,
    },
}

#[derive(Debug, Serialize, PartialEq)]
pub struct LifeSample {
    pub schema: &'static str,
    pub minutes: u32,
    pub environment: Environment,
    pub phase: LifePhase,
    pub progress: f64,
    pub bud_radius: f64,
    pub nucleus: f64,
    pub separation: f64,
    pub damage: f64,
    pub adaptation: f64,
    pub reserve: f64,
    pub energy: f64,
    pub mother_mass: f64,
    pub bud_mass: f64,
    pub reserve_mass: f64,
    pub imported_mass: f64,
    pub waste_mass: f64,
    pub mass_error: f64,
}

#[derive(Clone, Copy)]
struct Inventory {
    bud: u64,
    reserve: u64,
    inherited: u64,
    imported: u64,
    spent: u64,
}

impl Inventory {
    fn available(self) -> u64 {
        MOTHER + BUD_START + STORED + self.imported
    }
    fn accounted(self) -> u64 {
        MOTHER + self.bud + self.reserve + self.inherited + self.spent
    }

    // Maintenance, defence and repair can draw down stored material.
    // Use fresh supply first. Only admitted material enters the ledger.
    fn pay(&mut self, fresh: &mut u64, cost: u64) -> u64 {
        let uptake = cost.min(*fresh);
        let drawn = (cost - uptake).min(self.reserve);
        *fresh -= uptake;
        self.imported += uptake;
        self.reserve -= drawn;
        self.spent += uptake + drawn;
        uptake + drawn
    }

    fn build(&mut self, fresh: u64, damage: u64) {
        // Every four new quanta require one additional quantum of work.
        let growth = (MAX_GROWTH * (FULL - damage) / FULL)
            .min(fresh * 4 / 5)
            .min(BUD_READY - self.bud);
        let work = growth.div_ceil(4);
        let stored = (fresh - growth - work).min(CAPACITY - self.reserve);
        self.imported += growth + work + stored;
        self.bud += growth;
        self.spent += work;
        self.reserve += stored;
        if self.bud == BUD_READY {
            self.inherited = self.reserve * self.bud / (MOTHER + self.bud);
            self.reserve -= self.inherited;
        }
    }
}

#[derive(Clone)]
pub struct Life {
    minutes: u32,
    environment: Environment,
    inventory: Inventory,
    damage: u64,
    adaptation: u64,
    energy: f64,
}

impl Default for Life {
    fn default() -> Self {
        Self {
            minutes: 0,
            environment: Environment::Rich,
            inventory: Inventory {
                bud: BUD_START,
                reserve: STORED,
                inherited: 0,
                imported: 0,
                spent: 0,
            },
            damage: 0,
            adaptation: 0,
            energy: 1.,
        }
    }
}

impl Life {
    pub fn new() -> Self {
        Self::default()
    }

    /// Advance one minute, or keep a terminal pair or failed cell available
    /// for inspection. A rejected step leaves the live inventory unchanged.
    pub fn advance(&mut self, environment: Environment) -> Result<LifeSample, LifeError> {
        if self.damage == FULL || self.inventory.bud == BUD_READY {
            return Ok(self.sample());
        }
        let mut next = self.clone();
        next.minutes = self.minutes.checked_add(1).ok_or(LifeError::LifeClock {
            minutes: self.minutes,
        })?;
        next.environment = environment;
        next.step();
        let accounted = next.inventory.accounted();
        let available = next.inventory.available();
        if accounted != available {
            return Err(LifeError::LifeBalance {
                minutes: next.minutes,
                accounted,
                available,
            });
        }
        *self = next;
        Ok(self.sample())
    }

    fn step(&mut self) {
        let (offer, stress, target): (u64, u64, u64) = match self.environment {
            Environment::Rich => (12_000, 10, 0),
            Environment::Limited => (6_800, 30, 4_000),
            Environment::Starved => (0, 100, 6_500),
            Environment::Oxidative => (8_300, 500, FULL),
        };
        let stock = &mut self.inventory;
        let mut fresh = offer * (2 * FULL - self.damage) / (2 * FULL);
        let maintenance = 2_400 + stock.bud / 640 + self.adaptation / 10;
        let full_budget = maintenance + MAX_GROWTH + MAX_GROWTH.div_ceil(4);
        let backed = fresh + stock.reserve.min(maintenance.saturating_sub(fresh));
        self.energy = backed.min(full_budget) as f64 / full_budget as f64;
        let paid = stock.pay(&mut fresh, maintenance);
        if self.adaptation < target {
            let induction = (target - self.adaptation).div_ceil(12);
            self.adaptation += stock.pay(&mut fresh, induction);
        } else {
            self.adaptation -= (self.adaptation - target).div_ceil(28);
        }
        let injury = stress * (2 * FULL - self.adaptation) / (2 * FULL);
        self.damage += injury + 400 * (maintenance - paid) / maintenance;
        let repair = self.damage.min(170).min((fresh + stock.reserve) / 10);
        let used = stock.pay(&mut fresh, 10 * repair);
        self.damage = (self.damage - used / 10).min(FULL);
        stock.build(fresh, self.damage);
    }

    pub fn sample(&self) -> LifeSample {
        let s = self.inventory;
        let progress = (s.bud - BUD_START) as f64 / (BUD_READY - BUD_START) as f64;
        let phase = if self.damage == FULL {
            LifePhase::Dead
        } else if s.bud == BUD_READY {
            LifePhase::Divided
        } else if progress >= 0.90 {
            LifePhase::Separating
        } else if progress >= 0.65 {
            LifePhase::Segregating
        } else {
            LifePhase::Budding
        };
        let mass = |q: u64| q as f64 / MOTHER as f64;
        LifeSample {
            schema: "vita.life.v1",
            minutes: self.minutes,
            environment: self.environment,
            phase,
            progress,
            bud_radius: mass(s.bud).cbrt(),
            nucleus: ((progress - 0.65) / 0.25).clamp(0., 1.),
            separation: ((progress - 0.90) / (1. - 0.90)).clamp(0., 1.),
            damage: self.damage as f64 / FULL as f64,
            adaptation: self.adaptation as f64 / FULL as f64,
            reserve: (s.reserve + s.inherited) as f64 / CAPACITY as f64,
            energy: self.energy,
            mother_mass: mass(MOTHER),
            bud_mass: mass(s.bud),
            reserve_mass: mass(s.reserve + s.inherited),
            imported_mass: mass(s.imported),
            waste_mass: mass(s.spent),
            mass_error: mass(s.accounted()) - mass(s.available()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Environment::{Limited, Oxidative, Rich, Starved};

    fn check_ledger(sample: &LifeSample) {
        let held = sample.mother_mass + sample.bud_mass + sample.reserve_mass;
        assert!((1.084 + sample.imported_mass - held - sample.waste_mass).abs() < 1e-12);
        assert_eq!(sample.mass_error, 0.);
        for ratio in [
            sample.progress,
            sample.bud_radius,
            sample.nucleus,
            sample.separation,
            sample.damage,
            sample.adaptation,
            sample.reserve,
            sample.energy,
        ] {
            assert!((0.0..=1.).contains(&ratio));
        }
    }

    #[test]
    fn food_controls_growth_and_division_preserves_both_reserves() -> Result<(), LifeError> {
        for (food, minutes) in [(Rich, 74), (Limited, 182)] {
            let mut life = Life::new();
            let mut sample = life.sample();
            assert!((sample.bud_radius - 0.31).abs() < 0.001);
            let mut phases = vec![sample.phase];
            for t in 1..=minutes {
                let next = life.advance(food)?;
                check_ledger(&next);
                assert_eq!(next.minutes, t);
                assert!(next.progress > sample.progress);
                if sample.phase != next.phase {
                    phases.push(next.phase);
                }
                sample = next;
            }
            assert_eq!(
                phases,
                [
                    LifePhase::Budding,
                    LifePhase::Segregating,
                    LifePhase::Separating,
                    LifePhase::Divided
                ]
            );
            assert_eq!(
                (sample.progress, sample.nucleus, sample.separation),
                (1., 1., 1.)
            );
            assert!((sample.bud_radius - 0.8).abs() < 1e-12);
            let stock = life.inventory;
            assert!(stock.reserve > stock.inherited && stock.inherited > 0);
            assert_eq!(
                stock.inherited,
                (stock.reserve + stock.inherited) * 512 / 1512
            );
            assert_eq!(life.advance(Starved)?, sample);
        }
        Ok(())
    }

    #[test]
    fn injury_can_resolve_or_reach_irreversible_failure() -> Result<(), LifeError> {
        for (stress, failure_minute, rescue_minute) in [(Starved, 35, 97), (Oxidative, 92, 94)] {
            let mut life = Life::new();
            for _ in 0..20 {
                check_ledger(&life.advance(stress)?);
            }
            let injured = life.sample();
            assert!(injured.damage > 0. && injured.adaptation > 0.);
            if stress == Starved {
                assert_eq!(
                    (injured.reserve, injured.imported_mass, injured.progress),
                    (0., 0., 0.)
                );
            }
            let mut rescued = life.clone();
            for _ in 20..failure_minute {
                check_ledger(&life.advance(stress)?);
            }
            let failed = life.sample();
            assert_eq!(
                (failed.phase, failed.minutes),
                (LifePhase::Dead, failure_minute)
            );
            assert_eq!(life.advance(Rich)?, failed);
            for _ in 20..rescue_minute {
                check_ledger(&rescued.advance(Rich)?);
            }
            let pair = rescued.sample();
            assert_eq!(
                (pair.phase, pair.minutes),
                (LifePhase::Divided, rescue_minute)
            );
            assert_eq!(pair.damage, 0.);
            assert!(pair.adaptation < injured.adaptation);
        }
        Ok(())
    }

    #[test]
    fn changing_environments_preserves_budget_and_bounded_scores() -> Result<(), LifeError> {
        for offset in 0..4 {
            let mut life = Life::new();
            for i in 0..300 {
                let next = life.advance([Rich, Starved, Limited, Oxidative][(offset + i) % 4])?;
                check_ledger(&next);
            }
        }
        Ok(())
    }

    #[test]
    fn failed_checks_leave_the_previous_sample_unchanged() {
        let mut life = Life::new();
        life.inventory.spent += 1;
        let before = life.sample();
        assert!(matches!(
            life.advance(Rich),
            Err(LifeError::LifeBalance { minutes: 1, .. })
        ));
        assert_eq!(life.sample(), before);
        let mut life = Life {
            minutes: u32::MAX,
            ..Life::new()
        };
        let before = life.sample();
        assert!(matches!(
            life.advance(Starved),
            Err(LifeError::LifeClock { .. })
        ));
        assert_eq!(life.sample(), before);
    }
}
