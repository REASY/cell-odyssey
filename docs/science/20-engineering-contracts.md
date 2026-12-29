# 20 · Engineering contracts

**Scope.** These requirements apply to every InnerCosmos change, starting with the [M0 input audit](19-engineering.md). They cover Rust, the Wasm boundary, the TypeScript host and their tests. The names below describe proposed interfaces. The current Rust workspace establishes lint enforcement before simulator implementation.

## 20.1 Deep modules

Give each module a small public interface for completing a meaningful task. Keep the decisions that make that task correct together behind the interface. This applies [John Ousterhout's distinction between deep and shallow modules](https://web.stanford.edu/~ouster/cgi-bin/aposd.php), especially Chapter 4. Measure depth by how much the caller can safely leave to the module. File size and method count are poor proxies.

| Responsibility | What the caller requests | What the module owns |
|---|---|---|
| Model import | Load an audited model from a named source | Decoding, canonical units, stable names, reference resolution, elemental and charge checks, indexing and a complete failure report. |
| Experiment preparation | Bind an experiment to an audited model | Parameter coverage, permitted hypotheses, clocks, compartment allocation and feasible initial conditions. An audit can succeed while preparation fails. |
| Simulation run | Advance to a physical stop or return a bounded progress result | Trial state, solver choice, constraints, event order, rollback, resource competition and atomic publication of accepted steps. |
| Observation | Sample a named assay at an accepted time and event side | Compartment selection, recovery, pooling, dry-mass conversion, missing observations and links to the original evidence. |
| Persistence | Restore a compatible run | Format, integrity, revision, state consistency, continuation guarantees and replacement of a live run only after success. |

**Shallow design to reject.** If both the CLI and worker must call a decoder, fix units, resolve names, check charge and remember to build a matrix in that order, both callers own part of the model invariant. A new format or validation rule then requires coordinated host changes.

**Required design.** Both hosts invoke the same model import operation. Its success value proves those checks have passed. Its failure value identifies the bad records. Keep the individual stages private and test them where appropriate. The CLI and Wasm adapters may stay small because their distinct work is handling I/O and translating the protocol.

**Review test.** Replace the TSV reader or BDF backend on paper. Identify which callers must change. Changes to format-specific diagnostics or numerics belong to the owner. If a caller has to repeat a physical check, implement a missing recovery step or manipulate internal indices, move that responsibility behind the interface. Expose the evidence required for independent scientific review.

## 20.2 Domain types and identifiers

Public operations accept types that encode what their values mean. Constructors establish invariants. Every subsequent operation must preserve those invariants or return a named error. Use private fields, checked constructors and [fallible conversions](https://doc.rust-lang.org/std/convert/trait.TryFrom.html). An alias for a primitive provides no protection against exchanging two quantities with the same representation.

| Proposed type | Invariant and scope |
|---|---|
| `SpeciesId`, `CompartmentId`, `ReactionId` | Distinct identity spaces. Parse canonical tokens against their declared catalogues. A syntactically valid unknown key cannot select a reaction. |
| `StateId` | Resolved chemical form and location. ATP.c and ATP.m have distinct inventories. MgATP.c is a separate bound form. A total recovered by an assay is an observable. |
| `StateIndex`, `ReactionIndex` | Private dense offsets issued by one compiled model. Keep them inside that owner. Never persist bare indices or accept an offset from a caller as an identity. |
| `ModelRevision`, `RunId`, `Generation` | Scope stable references to the declared model and mutable handles to the live run. A restore invalidates prior generations. Reject a handle from a different run even when its offset exists. |
| `AmountMol`, `ExtentMol`, `RateMolPerSecond` | Accepted molecular amounts are finite and nonnegative. Net extents and reversible rates are finite and signed. A withdrawal that would overdraw inventory fails atomically. |
| `AccessibleVolume`, `MembraneArea` | A concentration denominator must be finite and strictly positive. A zero-volume face has its own representation. It cannot supply a dissolved volume. |
| `ObservationTime`, `ScheduledTime`, `StepDuration` | Source observations may precede the intervention. Scheduled offsets must fit the declared clock. An integration duration is finite and positive. Wall time cannot substitute for biological time. |

### Construction and arithmetic

Use checked operations for arithmetic that can overflow, produce a non-finite value or violate a bound. Model evidence status and measurement availability explicitly. Zero, missing, unresolved and below detection have different consequences. Never assign a default of zero to an absent measurement.

Keep contiguous numeric arrays private where the solver needs them. Associate each array with its layout, scale and model owner. Trial coordinates can leave the admissible region during a nonlinear solve. They acquire the status of an accepted state only after the [step checks](19-engineering.md) pass. Avoid public mutable slices, unchecked setters or deserialization paths that can create invalid values.

**Evidence for review.** Include compile-failure tests for mismatched IDs and units. Test same-kind IDs from different models, stale generations, non-finite values, signed fluxes and zero-volume faces at runtime. Reordering the model rows must preserve the scientific results keyed by stable identities.

## 20.3 Parse at the boundary

At the exact point where external or untrusted data enter a component, convert them once into an invariant-preserving domain value or return structured failure evidence. Retain the proof in the type, following [Alexis King's parsing principle](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/). Raw buffers, wire records and partially resolved references stay private to the receiving adapter.

| Entry point | Owner and proof required before use |
|---|---|
| CLI, environment and configuration | The native host parses arguments into a command with a valid mode, source locations and output policy. Forward scientific input bytes intact to the shared Rust model importer. |
| TSV and manifest | The importer checks encoding, headers, version, shape, tokens, finite numbers, units, bounds and cross-record consistency. Preserve original file, row, column, source unit and transformation as provenance. |
| Browser and worker | TypeScript receives external messages as `unknown`. Decode the envelope into a discriminated command, bound lengths before allocation and check version, sequence and generation. Generated TypeScript types alone cannot establish runtime validity. |
| Wasm entry | Rust accepts only checked handles and typed requests past this adapter. Resolve IDs against the active model and enforce scientific invariants. The host carries opaque model bytes without interpreting the chemistry. |
| Saved run or external numerical library | The receiving module checks the versioned representation or trial layout, required bounds and compatibility with the current state. A file digest proves neither chemical balance nor a feasible restart. |
| [Compute result](21-gpu-compute.md) | Match the pending job, revision, device generation and byte layout. Rust decodes scaled values into a bounded field trial. Only the engine can commit it. |
| Presentation input | Validate layout, byte count, field validity and slot ownership before reading a transferred buffer. Reject malformed or stale snapshots without mutating the run. |

### Parse once per trust boundary

A private importer may need several passes to resolve forward references and global balances. Only a complete success value crosses its public boundary. Keep invalid raw records for diagnostics within that boundary. In Rust, decode a private wire form and use checked conversion. Where [Serde conversion attributes](https://serde.rs/container-attrs.html) are appropriate, make sure they preserve record identity and typed failures. Avoid deriving a public deserializer that bypasses constructors.

A new trust boundary establishes its own guarantees. TypeScript checks message framing. Rust owns model meaning. Inside one trusted component, pass the already resolved types through the call chain. Recheck facts that can change, such as available stock, device validity and run generation, at the operation that depends on them.

**R1 test.** The [experimental glucose sample](18-integration.md) at 1.7 min and 26.4 µmol/L enters as an observation at 102 s and 0.0264 mol m⁻³. The source row and original units remain available. A dry-mass measurement at the same time cannot enter this bath field. Replaying the typed observation must leave both numbers unchanged.

## 20.4 Named errors and failure evidence

Each module owns a named, exhaustive set of failures for its operations. Use Rust result types with domain error variants and stable, versioned codes on the wire. TypeScript decodes the corresponding discriminated union. A caller can decide whether to retry, correct input, disable presentation or stop without parsing a human message.

| Proposed error | Evidence specific to the failure | Required outcome |
|---|---|---|
| `UnknownSpecies` | Source, record, field, attempted token and catalogue revision | Reject import. Keep the unresolved token distinct from a resolved ID. |
| `UnitMismatch` | Field, supplied unit, expected quantity and source location | Reject the incompatible observation before conversion. |
| `UnbalancedReaction` | Reaction ID, signed element and charge residuals, implicated records and reference convention | Reject the model and report independent violations in stable order. |
| `StaleRunHandle` | Request ID, supplied and current run identity and generation | Reject the request without changing the active run. |
| `InventoryOverdraw` | State ID, available and requested amounts, units, competing transfers and attempted interval | Roll back. A continuous trial may retry within policy. A conflicting discrete command fails. |
| `SolverFailure` | Backend, cause, last accepted time, attempted step, iteration count, scaled residual and retry history where available | Preserve the accepted state. Report a numerical failure after admissible retries are exhausted. |
| `DeviceLost` | Device role, generation, operation, job if any and cause | Retire affected resources. Replay interrupted compute work on CPU. |
| `InvalidComputeResult` | Job, kernel, precision, field, interval, failed bound, units and residual | Reject the trial. Record the cause even after CPU recovery. |

### Transporting evidence

At the point of failure capture the typed facts that only the owner knows. Add operation, input or model revision, run identity, event sequence and time as they become available. Preserve lower-level Rust causes through [Error::source](https://doc.rust-lang.org/std/error/trait.Error.html#method.source). When translating across a process or language boundary, encode the stable code, stage, relevant typed fields, units, recovery decision and ordered cause summaries. Preserve unknown remote codes as reported failures. Bound diagnostic excerpts and record truncation. Represent non-finite input as a tagged offending token.

The CLI writes the machine-readable report before returning a failing [ExitCode](https://doc.rust-lang.org/std/process/struct.ExitCode.html). The worker sends a failure with the matching request sequence. If reporting itself fails, retain the original failure and attach the delivery failure. A summary string may accompany the evidence. It cannot replace it.

**Acceptance example.** Remove the product proton from R06 in a copy of the [reaction matrix](14-reactions.md). Both hosts must return `UnbalancedReaction` with reaction R06, hydrogen residual −1 and charge residual −1 in products-minus-reactants convention. Require the same source coordinates and model revision after serialization. No model or partial sample can be published. Test recovery decisions by code independently of message text.

## 20.5 Lint enforcement and review

**Workspace policy.** The repository pins Rust 1.101.0 with Clippy and rustfmt in `rust-toolchain.toml`. The root Cargo manifest defines lint levels. Every member must declare `workspace = true` under its own `[lints]` table. [Cargo inheritance](https://doc.rust-lang.org/cargo/reference/workspaces.html#the-lints-table) is explicit. The [lower priority](https://doc.rust-lang.org/cargo/reference/manifest.html#the-lints-section) of `clippy::all` keeps general findings at warning level while allowing the named restrictions to take precedence.

| Enforcement area | Denied rules |
|---|---|
| Rust | `unsafe_code`, `unreachable_pub`, `unused_must_use` |
| Error paths | `exit`, `expect_used`, `map_err_ignore`, `panic`, `unwrap_used` |
| Incomplete or diagnostic code | `dbg_macro`, `debug_assert_with_mut_call`, `todo`, `unimplemented` |
| Numeric and time operations | `cast_possible_wrap`, `invalid_upcast_comparisons`, `unchecked_time_subtraction` |
| Resource use | `large_futures`, `large_stack_arrays`, `large_stack_frames`, `large_types_passed_by_value` |
| Disallowed calls | `disallowed_methods`. The project list covers direct process exit and abort so hosts can finish reporting a failure. |

The [Clippy method list](https://doc.rust-lang.org/clippy/lint_configuration.html#disallowed-methods) is configured in `clippy.toml`. The project also disables the [exported API exemption](https://doc.rust-lang.org/clippy/lint_configuration.html#avoid-breaking-exported-api) so checks such as passing large values apply to public interfaces. The shared check enumerates packages through [Cargo metadata](https://doc.rust-lang.org/cargo/commands/cargo-metadata.html), rejects missing inheritance, checks formatting and runs Clippy on native targets and Wasm libraries. It treats unknown and renamed lints as errors. Run `python3 scripts/check-rust.py` from the repository root.

### Evidence required for a change

1. **Module depth.** Identify the invariant and its one owner. Show the simplest caller and which decisions it no longer has to make. Reject public operations that leak required sequencing.
2. **Domain identity.** For a new quantity or identifier show its legal states, construction paths, unit or scope and one prohibited substitution. Include a negative test.
3. **Boundary parsing.** Identify exactly where untrusted bytes or values become domain inputs. Exercise malformed, missing and out-of-range cases and verify failure leaves prior state intact.
4. **Failure evidence.** Demonstrate that a representative named error survives each relevant adapter. Assert fields, causes and recovery outcome, including the absence of unintended mutation.

Apply the same policy to production code, examples and tests. Fix violations at their source. Lint success alone cannot prove module depth, correct physical units, complete failure evidence or the absence of runtime panics. Those properties require design review and behavioural tests.

## 20.6 Commit messages

Every commit in this repository must follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), including amended and squashed commits.

Write the subject as `<type>: <description>` or `<type>(<scope>): <description>`. Use `feat` for a new feature, `fix` for a bug fix and a descriptive type such as `docs`, `test`, `refactor` or `build` for other changes. The optional scope names the affected component, as in `fix(renderer): smooth nucleus motion`.

Separate an optional body or footer from the preceding text with a blank line. Mark a breaking change with `!` immediately before the colon, as in `feat(wasm)!: change the checkpoint format`, or explain it in a `BREAKING CHANGE: <description>` footer.
