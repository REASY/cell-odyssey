use super::*;
use std::error::Error as StdError;

type TestResult = Result<(), Box<dyn StdError>>;

fn near(a: f64, b: f64, limit: f64) {
    assert!((a - b).abs() <= limit, "{a} vs {b} exceed {limit}");
}

#[test]
fn a_measurement_is_not_a_command() -> TestResult {
    let study = Study::bundled()?;
    let observations = serde_json::to_value(study.observations())?;
    let times = observations.as_array().ok_or("expected time series")?;
    assert_eq!(times.len(), 19);
    assert_eq!(times[0]["replicates"], serde_json::json!(["A", "C"]));
    assert!(!times.iter().any(|row| row["seconds"] == 120));
    assert_ne!(times[0]["adenylates"], times[0]["archived_sum"]);
    let mut run = study.start(Stage::M3, Scenario::Interruption)?;
    for _ in 0..119 {
        run.advance()?;
    }
    let bytes = run.checkpoint()?;
    let mut restored = study.restore(&bytes)?;
    assert_eq!(run.sample()?, restored.sample()?);
    let event = run.advance()?;
    assert!(event.restart);
    near(event.glucose_umol_l, 32.94, 1e-12);
    assert_eq!(event, restored.advance()?);
    let next = run.advance()?;
    assert!(!next.restart);
    assert_eq!(next, restored.advance()?);
    assert_eq!(run.checkpoint()?, restored.checkpoint()?);
    Ok(())
}

#[test]
fn reject_corrupt_and_incompatible_restarts_without_replacing_live_run() -> TestResult {
    let study = Study::bundled()?;
    let mut live = study.start(Stage::M2, Scenario::Control)?;
    live.advance()?;
    let valid = live.checkpoint()?;
    let mut envelope: Envelope = serde_json::from_str(&valid)?;
    envelope.payload.push(' ');
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    let mut record: SavedRun = serde_json::from_str(&envelope.payload)?;
    record.stage = Stage::M1;
    envelope.payload = serde_json::to_string(&record)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    assert!(study.restore(&"x".repeat(65537)).is_err());
    assert_eq!(live.checkpoint()?, valid);
    Ok(())
}

#[test]
fn consumption_and_fermentation_share_one_balance() -> TestResult {
    let study = Study::bundled()?;
    let t = study.start(Stage::M1, Scenario::Interruption)?.finish()?;
    let start = t.samples[0];
    assert!(
        t.samples
            .iter()
            .all(|p| p.oxygen_used == 0.0 && p.membrane_mv.is_none())
    );
    for p in &t.samples {
        near(p.adenylates, start.adenylates, 1e-9);
        assert!(p.atp >= 0.0 && p.adp >= 0.0 && p.amp >= 0.0);
    }
    assert!(t.samples[160].atp < start.atp);
    let ledger = t.ledger;
    let v = &ledger.net_extents_umol_g;
    assert!(v["D03"] > 0.0 && v["F02"] > 0.0);
    let net = v["G07"] + v["G10"] + v["R01"] - v["G01"] - v["G03"] - v["D03"];
    near(net, t.samples[540].atp - start.atp, 1e-9);
    near(
        v["G06"] - v["F02"],
        ledger.amounts_umol_g["NADH.c"] - ledger.initial_umol_g["NADH.c"],
        1e-9,
    );
    near(v["E05"], ledger.reservoir_changes_umol_g["EtOH.e"], 1e-9);
    assert!(ledger.dissipation_mj_g > 0.0);
    Ok(())
}

#[test]
fn respiratory_charge_tracks_actual_extents_and_finite_carriers() -> TestResult {
    let study = Study::bundled()?;
    let mut run = study.start(Stage::M2, Scenario::Interruption)?;
    for _ in 0..540 {
        run.advance()?;
    }
    let current = run.sample()?;
    assert!(matches!(
        run.advance(),
        Err(Error::Complete { seconds: 540 })
    ));
    assert_eq!(current, run.sample()?);
    let ledger = run.network.ledger(run.solver.state())?;
    let v = &ledger.net_extents_umol_g;
    assert!(v["W04"] > 0.0 && v["W05"] > 0.0 && v["W06"] > 0.0 && v["W08"] > 0.0);
    near(
        ledger.inward_charge_umol_g,
        -2.0 * v["W03"] - 8.0 * v["W04"] + 10.0 * v["W05"] + v["W06"] + v["W08"],
        1e-8,
    );
    let change = |p: &str| ledger.amounts_umol_g[p] - ledger.initial_umol_g[p];
    near(
        change("QH2.i"),
        v["T08"] + v["W01"] + v["W02"] - v["W03"],
        1e-9,
    );
    near(change("CytR.p"), 2.0 * v["W03"] - 4.0 * v["W04"], 1e-9);
    for (a, b) in [
        ("Q.i", "QH2.i"),
        ("CytO.p", "CytR.p"),
        ("NADox.m", "NADH.m"),
        ("ATP.m", "ADP.m"),
    ] {
        near(change(a) + change(b), 0.0, 1e-9);
    }
    assert!(ledger.max_balance_error_umol_g < 1e-8);
    Ok(())
}

#[test]
fn salvage_accounts_for_the_adenylate_deficit() -> TestResult {
    let study = Study::bundled()?;
    let run = study.start(Stage::M3, Scenario::Interruption)?.finish()?;
    let ledger = &run.ledger;
    let v = &ledger.net_extents_umol_g;
    let change = run.samples[540].adenylates - run.samples[0].adenylates;
    near(change, v["R10"] - v["R02"], 1e-9);
    let rings = ["IMP.c", "Ino.c", "Hx.c", "ASuc.c"]
        .iter()
        .map(|&k| ledger.amounts_umol_g[k] - ledger.initial_umol_g[k])
        .sum::<f64>();
    near(change + rings, 0.0, 1e-9);
    assert!(change.abs() > 1e-5);
    assert_eq!(run.samples.iter().filter(|s| s.restart).count(), 1);
    assert!(
        ledger
            .amounts_umol_g
            .values()
            .all(|n| n.is_finite() && *n >= 0.0)
    );
    assert!(
        ledger
            .net_extents_umol_g
            .iter()
            .all(|(id, q)| ledger.absolute_extents_umol_g[id] + 1e-8 >= q.abs())
    );
    Ok(())
}

#[test]
fn carbon_constrained_control_obeys_all_exchange_and_redox_balances() -> TestResult {
    let study = Study::bundled()?;
    let run = study.start(Stage::M5, Scenario::Control)?.finish()?;
    assert_eq!(run.hypothesis, carbon::HYPOTHESIS);
    let ledger = run.ledger;
    let rates = |id: &str| ledger.net_extents_umol_g[id] * 3.6 / f64::from(END);
    near(rates("G00"), 1.13, 1e-8);
    near(rates("E01"), 2.52, 1e-8);
    near(rates("E04"), 2.71, 1e-8);
    let u = rates("transfer.Glc.c");
    let a = rates("transfer.Ald.c");
    let p = rates("T02");
    near(6.0 * u + 2.0 * a, 4.07, 1e-8);
    // Glucose has 24 and acetaldehyde 10 electron equivalents.
    near(
        24.0 * rates("G00"),
        4.0 * rates("E01") + 24.0 * u + 10.0 * a,
        1e-8,
    );
    near(rates("W02"), p + a, 1e-8);
    near(rates("W04"), 3.0 * p + 0.5 * a, 1e-8);
    near(rates("W03"), 2.0 * rates("W04"), 1e-8);
    assert!(!ledger.net_extents_umol_g.contains_key("F02"));
    assert!(!ledger.net_extents_umol_g.contains_key("E05"));
    assert!(rates("D03") > 0.0);
    for (name, amount) in &ledger.amounts_umol_g {
        near(*amount, ledger.initial_umol_g[name], 1e-8);
    }
    Ok(())
}

#[test]
fn carbon_boundary_preserves_failure_evidence_and_does_not_supply_reactants() -> TestResult {
    let bad = carbon::Exchange {
        co2: 2.0,
        ..carbon::RS
    };
    let Err(
        failure @ Error::InfeasibleExchange {
            quantity: "aldehyde_transfer",
            ..
        },
    ) = bad.partition()
    else {
        return Err("expected rejected carbon split".into());
    };
    let record = serde_json::to_value(failure)?;
    assert_eq!(record["code"], "InfeasibleExchange");
    near(
        record["mmol_g_h"].as_f64().ok_or("missing rate")?,
        -1.04,
        1e-12,
    );
    let study = Study::bundled()?;
    let mut live = study.start(Stage::M5, Scenario::Interruption)?;
    for _ in 0..119 {
        live.advance()?;
    }
    let bytes = live.checkpoint()?;
    let mut resumed = study.restore(&bytes)?;
    assert_eq!(live.advance()?, resumed.advance()?);
    let trajectory = live.finish()?;
    let ledger = &trajectory.ledger;
    for id in ["transfer.Glc.c", "transfer.Ald.c"] {
        assert!(ledger.net_extents_umol_g[id] > 0.0);
        near(
            ledger.net_extents_umol_g[id],
            ledger.absolute_extents_umol_g[id],
            1e-10,
        );
    }
    let mut envelope: Envelope = serde_json::from_str(&bytes)?;
    let mut record: SavedRun = serde_json::from_str(&envelope.payload)?;
    record.hypothesis = HYPOTHESIS.into();
    envelope.payload = serde_json::to_string(&record)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    Ok(())
}

#[test]
fn m6_cycles_pay_once_and_track_purines_at_every_stop() -> TestResult {
    let study = Study::bundled()?;
    let m5 = study.start(Stage::M5, Scenario::Control)?.finish()?;
    let control = study.start(Stage::M6, Scenario::Control)?.finish()?;
    let old = &m5.ledger.net_extents_umol_g;
    let v = &control.ledger.net_extents_umol_g;
    let turnover = homeostasis::turnover::Experiment::REPLAY.turnover() * f64::from(END);
    near(v["U01"], turnover, 1e-8);
    near(v["U02"], turnover, 1e-8);
    near(v["D03"] + 2. * turnover, old["D03"], 1e-8);
    near(v["R01"] + turnover, old["R01"], 1e-8);
    near(v["S09"] - turnover, old["S09"], 1e-8);
    assert!(
        m5.samples
            .iter()
            .all(|s| s.rna_adenylate_umol_g.is_none() && s.purine_balance_error_umol_g.is_none())
    );

    let mut run = study.start(Stage::M6, Scenario::Interruption)?;
    let mut investment = 0.;
    for t in 1..=END {
        let sample = run.advance()?;
        let stock = sample.rna_adenylate_umol_g.ok_or("RNA missing")?;
        assert!(stock > 0.);
        near(
            sample
                .purine_balance_error_umol_g
                .ok_or("balance missing")?,
            0.,
            1e-8,
        );
        if [10, 80, 120, 220, 540].contains(&t) {
            let ledger = run.network.ledger(run.solver.state())?;
            let flux = &ledger.net_extents_umol_g;
            let delta = |id: &str| ledger.amounts_umol_g[id] - ledger.initial_umol_g[id];
            near(delta("RNA_A.c"), flux["U01"] - flux["U02"], 1e-8);
            near(
                sample.adenylates - control.samples[0].adenylates
                    + delta("RNA_A.c")
                    + delta("ASuc.c")
                    + delta("IMP.c")
                    + delta("Ino.c")
                    + delta("Hx.c"),
                0.,
                1e-8,
            );
            // Independent ATP change from the matrix, including both sides of W06.
            let mut projected = -flux["U01"];
            for (&id, &extent) in flux {
                if matches!(id, "U01" | "U02" | "transfer.Glc.c" | "transfer.Ald.c") {
                    continue;
                }
                let col = study.0.project(&[(id, 1)])?;
                let count: i32 = ["ATP.c", "ATP.m"]
                    .iter()
                    .filter_map(|name| col.get(*name))
                    .sum();
                projected += f64::from(count) * extent;
            }
            near(projected, sample.atp - control.samples[0].atp, 1e-8);
            if t == 80 {
                investment = (v["G01"] + v["G03"]) * 80. / 540. - flux["G01"] - flux["G03"];
                let lost = (v["G07"] + v["G10"] + v["T07"] + 3. * v["W05"]) * 80. / 540.
                    - flux["G07"]
                    - flux["G10"]
                    - flux["T07"]
                    - 3. * flux["W05"];
                near(lost, 4.735951, 1e-6);
                assert!(investment > lost && projected > 0.);
            }
        }
    }
    near(investment, 8.190590, 1e-6);
    Ok(())
}

#[test]
fn turnover_rejects_incompatible_checkpoint_and_infeasible_load() -> TestResult {
    use homeostasis::turnover::{Cycle, Experiment};
    let study = Study::bundled()?;
    let mut run = study.start(Stage::M6, Scenario::Interruption)?;
    for _ in 0..119 {
        run.advance()?;
    }
    let original = run.checkpoint()?;
    let mut resumed = study.restore(&original)?;
    assert_eq!(resumed.advance()?, run.advance()?);
    assert!(run.sample()?.restart);
    let mut envelope: Envelope = serde_json::from_str(&original)?;
    let mut record: SavedRun = serde_json::from_str(&envelope.payload)?;
    record.hypothesis = Stage::M5.hypothesis().to_owned();
    envelope.payload = serde_json::to_string(&record)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    assert!(matches!(
        Cycle::new(Experiment::REPLAY, 0, 1, 0.2),
        Err(Error::InfeasibleDemand { .. })
    ));
    let cycle = Cycle::new(Experiment::REPLAY, 0, 1, 2.)?;
    assert!(matches!(
        cycle.stock(&[0., 45.]),
        Err(TrialError::Invariant(_))
    ));
    Ok(())
}

#[test]
fn m7_binding_active_inventories_and_restart_are_consistent() -> TestResult {
    let study = Study::bundled()?;
    let mut run = study.start(Stage::M7, Scenario::Interruption)?;
    let start = run.sample()?;
    assert_eq!(start.cytosolic_pi_umol_g, Some(6.));
    let ledger = run.network.ledger(run.solver.state())?;
    assert_eq!(ledger.immobile_umol_g.len(), 3);
    for p in [Pool::Citrate, Pool::Isocitrate, Pool::MalateM] {
        let total = ledger.initial_umol_g[p.label()];
        near(ledger.immobile_umol_g[p.label()], 0.75 * total, 1e-12);
        near(run.solver.state()[p as usize], 0.25 * total, 1e-12);
    }
    for _ in 0..119 {
        let sample = run.advance()?;
        let y = run.solver.state();
        let free = sample.cytosolic_pi_umol_g.ok_or("missing free Pi")?;
        let bound = y[Pool::Phosphate as usize] - free;
        assert!((0.0..=12.0).contains(&bound));
        near(bound * 6., free * (12. - bound), 1e-10);
        near(
            sample.nadh_umol_g.ok_or("missing NADH")?,
            y[Pool::Nadh as usize] + y[Pool::NadhM as usize],
            1e-12,
        );
    }
    let checkpoint = run.checkpoint()?;
    let mut resumed = study.restore(&checkpoint)?;
    assert_eq!(resumed.advance()?, run.advance()?);
    assert!(run.sample()?.restart);
    let mut envelope: Envelope = serde_json::from_str(&checkpoint)?;
    let mut saved: SavedRun = serde_json::from_str(&envelope.payload)?;
    saved.hypothesis = Stage::M6.hypothesis().into();
    envelope.payload = serde_json::to_string(&saved)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    // Signed rates can be negative, including after feed restart.
    assert!(
        run.finish()?
            .samples
            .iter()
            .any(|s| s.net_atp_supply_umol_g_s.is_some_and(|v| v < 0.))
    );
    Ok(())
}

#[test]
fn m8_binds_once_preserves_control_and_restores_regulation() -> TestResult {
    let study = Study::bundled()?;
    let old = study.start(Stage::M6, Scenario::Control)?.finish()?;
    let new = study.start(Stage::M8, Scenario::Control)?.finish()?;
    assert_eq!(new.ledger.initial_umol_g, old.ledger.initial_umol_g);
    for (id, v) in &new.ledger.net_extents_umol_g {
        near(*v, old.ledger.net_extents_umol_g[id], 1e-8);
    }
    let mut run = study.start(Stage::M8, Scenario::Interruption)?;
    let initial = run.sample()?;
    let sites = initial.g6p_umol_g.ok_or("missing G6P")?;
    near(run.network.free_g6p(run.solver.state()), sites / 4., 1e-12);
    near(
        initial.glucose_uptake_umol_g_s.ok_or("missing G00")?,
        carbon::RS.glucose / 3.6,
        1e-12,
    );
    for _ in 0..10 {
        let sample = run.advance()?;
        let free = run.network.free_g6p(run.solver.state());
        let bound = sample.g6p_umol_g.ok_or("G6P")? - free;
        near(bound * sites / 12., free * (sites - bound), 1e-10);
    }
    let ten = run.sample()?;
    near(ten.glucose_umol_l, 121.308787, 1e-6);
    near(ten.atp, 8.292856, 1e-6);
    let saved = run.checkpoint()?;
    let mut restored = study.restore(&saved)?;
    for _ in 10..=120 {
        assert_eq!(restored.advance()?, run.advance()?);
    }
    let mut envelope: Envelope = serde_json::from_str(&saved)?;
    let mut data: serde_json::Value = serde_json::from_str(&envelope.payload)?;
    let memory = data["solver"]["state"]
        .as_array_mut()
        .and_then(|s| s.last_mut())
        .ok_or("PFK memory")?;
    *memory = serde_json::json!(1.5);
    envelope.payload = serde_json::to_string(&data)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidState{ cause: TrialError::Invariant(reason) }) if reason.contains("G03 PFK")));
    Ok(())
}

#[test]
fn lower_off_reproduces_m8_and_replay_rejects_mismatched_stage() -> TestResult {
    let study = Study::bundled()?;
    let m8 = study.start(Stage::M8, Scenario::Interruption)?.finish()?;
    let baseline = study
        .begin(
            Stage::M9,
            Scenario::Interruption,
            Resolution::Reference,
            Allocation::Reference,
            Network::lower(&study.0, LowerPlan::default())?,
        )?
        .finish()?;
    assert_eq!(
        baseline.ledger.net_extents_umol_g,
        m8.ledger.net_extents_umol_g
    );
    for (old, new) in m8.samples.iter().zip(&baseline.samples) {
        assert_eq!(old.atp, new.atp);
        assert_eq!(old.pyruvate_umol_g, new.pyruvate_umol_g);
        assert_eq!(old.nadh_umol_g, new.nadh_umol_g);
        assert!(old.pg_umol_g.is_none());
        assert!(new.pg_umol_g.is_some());
    }
    let mut run = study.start(Stage::M9, Scenario::Interruption)?;
    for _ in 0..10 {
        run.advance()?;
    }
    let ten = run.sample()?;
    near(ten.pg_umol_g.ok_or("PG")?, 1.11100177, 1e-7);
    near(ten.pep_umol_g.ok_or("PEP")?, 1.98553021, 1e-7);
    let checkpoint = run.checkpoint()?;
    let mut restored = study.restore(&checkpoint)?;
    for _ in 10..=120 {
        assert_eq!(restored.advance()?, run.advance()?);
    }
    let mut envelope: Envelope = serde_json::from_str(&checkpoint)?;
    let mut saved: SavedRun = serde_json::from_str(&envelope.payload)?;
    saved.stage = Stage::M8;
    envelope.payload = serde_json::to_string(&saved)?;
    envelope.digest = format!("{:x}", Sha256::digest(envelope.payload.as_bytes()));
    assert!(matches!(
        study.restore(&serde_json::to_string(&envelope)?),
        Err(Error::InvalidCheckpoint { .. })
    ));
    Ok(())
}
