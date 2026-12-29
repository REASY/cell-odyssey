# M17 · One illustrative budding cycle

**What the model asks.** Can one cell finish an existing bud while paying for upkeep, protection and repair from a finite supply? Set the environment for each simulated minute. A late return to rich conditions can lead to a different outcome from an early return.

**Evidence boundary.** All numerical constants, environmental levels, timing and thresholds below are design assumptions. The [Rust model](../crates/vita-engine/src/life.rs) is a separate experiment from [M9](lower.md). It has its own clock, initial state and material ledger. It consumes no R1 assays or metabolic fluxes. Its energy index cannot be interpreted as ATP, adenylate charge or measured chemical work. The death threshold denotes failure of this particular model. It predicts no yeast survival time.

## Biological motivation

- [Single-cell measurements of unequal division](https://pmc.ncbi.nlm.nih.gov/articles/PMC2109951/) show that the bud accounts for most volume increase during budding. M17 holds maternal structure fixed and gives all new structure to the bud. It starts after commitment and omits unbudded growth.
- [Nuclear and spindle imaging](https://pmc.ncbi.nlm.nih.gov/articles/PMC25399/) distinguishes movement through the neck from later cell separation. M17 uses size markers for this order. It cannot predict spindle position, chromosome inheritance, checkpoint failure or septum mechanics.
- [Yeast storage carbohydrate experiments](https://pubmed.ncbi.nlm.nih.gov/9882651/) motivate tracking a finite reserve under changing carbon availability. M17 combines reserves into one material pool. Trehalose and glycogen have no separately resolved concentrations or kinetics here.
- [Transient oxidative stress adaptation](https://pubmed.ncbi.nlm.nih.gov/7872770/) and [memory of acquired resistance](https://pmc.ncbi.nlm.nih.gov/articles/PMC3454879/) motivate a protective state that takes resources to build and decays when the challenge eases. A single shared protection score, damage score and repair process replace many distinct mechanisms. The assumed cross-protection between environments has no calibration.

## Material and time

One million indivisible material quanta represent the original mother's structural mass. The public mass fields are fractions or multiples of that mass. A quantum represents a generic dry-resource equivalent. The ledger tracks neither individual elements nor water, oxygen, heat or chemical energy. Work transfers material to a cumulative spent-material inventory, reported as `waste_mass`. It makes no prediction about the species in that inventory.

At minute zero, the mother has 1,000,000 structural quanta, the attached bud 30,000 and the shared reserve 54,000 of a possible 90,000. Damage and protection start at zero. Initial conditions are rich. Every committed minute must satisfy the following exact integer identity.

$$
1{,}084{,}000 + I = 1{,}000{,}000 + B + R_m + R_d + W
$$

Here $I$ is cumulative admitted material, $B$ is bud structure, $R_m$ is shared reserve before division and maternal reserve afterwards, $R_d$ is reserve assigned to the daughter, and $W$ is cumulative spent material. Unused supply stays outside. Each payment draws on current supply first and then reserves. Only fresh supply can make new structure. Neither damage nor protection is an additional material stock.

## One minute of the model

Damage $D$ and protection $A$ range from 0 to 10,000 basis points. The environment defines an offered amount $F$ in quanta per minute, a challenge $S$ in damage points per minute and a protection target $T$ in points.

| Environment | $F$ | $S$ | $T$ |
|---|---:|---:|---:|
| `rich` | 12,000 | 10 | 0 |
| `limited` | 6,800 | 30 | 4,000 |
| `starved` | 0 | 100 | 6,500 |
| `oxidative` | 8,300 | 500 | 10,000 |

1. Available fresh material is $f=\lfloor F(20000-D)/20000\rfloor$. Attempt to pay upkeep $m=2400+\lfloor B/640\rfloor+\lfloor A/10\rfloor$. Record the payment $p$. The `energy` index is the fraction of $m+8250$ covered before payment by $f$ plus reserves available for the upkeep shortfall, capped at one. The 8,250 covers maximal new structure and its overhead. This index deliberately excludes repair and induction costs.
2. If $A<T$, attempt to purchase $\lceil(T-A)/12\rceil$ protection points at one quantum each. Otherwise lose $\lceil(A-T)/28\rceil$ points. Persistent protection reduces subsequent injury but increases future upkeep.
3. Add $\lfloor S(20000-A)/20000\rfloor + \lfloor400(m-p)/m\rfloor$ damage points, using the updated protection. Repair up to 170 points at ten quanta each, using only fully funded repairs. A remaining damage score at or above 10,000 ends the cycle in `dead`. Damage is capped at 10,000.
4. With $f'$ remaining fresh quanta, grow by the least of $\lfloor6600(10000-D)/10000\rfloor$, $\lfloor4f'/5\rfloor$ and $512000-B$. A gain of $g$ costs $g$ structural quanta plus $\lceil g/4\rceil$ spent quanta. Store any remaining fresh material up to reserve capacity.
5. At 512,000 bud quanta, assign $\lfloor R_m B/(1000000+B)\rfloor$ of the reserve to the daughter and subtract exactly that amount from the mother. The public `reserve_mass` is their combined reserve. Both structures remain in the ledger. The `divided` and `dead` states retain their last sample, even if the environment changes. A new instance starts a fresh cycle.

**Geometry and staging.** Progress is $(B-30000)/482000$. For equal structural density and spherical shapes, the bud-to-mother radius ratio is $(B/1000000)^{1/3}$, about 0.31 initially and 0.80 at division. The reserve contributes no separate volume. The stage changes from `budding` to `segregating` at 65% progress and to `separating` at 90%. The `nucleus` and `separation` indices interpolate linearly from zero to one across the corresponding intervals. They describe assumed staging, independently of rendering.

## Reproducible checks

The [Wasm boundary](../crates/vita-wasm/src/lib.rs) returns owned `vita.life.v1` JSON samples. `new Life()` creates an independent cycle. `sample()` reads it, `advance(environment)` commits one minute, and `free()` releases the handle. For [Cell cycle playback](../web/src/space/cycle-motion.ts), `preview(environment)` computes the same step on a copy. Both preview and invalid input leave the cycle unchanged. Interpolated poses are only used for display.

| Environment history | Computed terminal state | Model minute |
|---|---|---:|
| Rich throughout | Divided | 74 |
| Limited throughout | Divided | 182 |
| Starved throughout | Dead | 35 |
| Oxidative throughout | Dead | 92 |
| Starved for 20 minutes, then rich | Divided | 97 |
| Oxidative for 20 minutes, then rich | Divided | 94 |

These deterministic regression targets check the implementation. Biological validation would require independent measurements of resource uptake, paired cell sizes, reserve inventories, stress recovery and reproductive viability in the same conditions. The present model cannot follow a second generation or establish that either separated cell can reproduce again.

```sh
cargo test --locked -p vita-engine --lib life::tests
cargo test --locked -p vita-wasm --lib life_
cargo check --locked -p vita-wasm --target wasm32-unknown-unknown
```
