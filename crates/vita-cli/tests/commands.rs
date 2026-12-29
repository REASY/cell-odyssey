use serde_json::Value;
use std::{error::Error, fs, process::Command};

#[test]
fn invalid_input_is_reported_on_stderr() -> Result<(), Box<dyn Error>> {
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .args(["run", "m4", "control"])
        .output()?;
    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    let report: Value = serde_json::from_slice(&output.stderr)?;
    assert_eq!(report["code"], "InvalidStage");
    assert_eq!(report["value"], "m4");
    Ok(())
}

#[test]
fn removed_proton_preserves_reaction_and_signed_residuals_in_cli() -> Result<(), Box<dyn Error>> {
    let source = include_str!("../../../docs/science/data/r1-stoichiometry.tsv");
    let column = source
        .lines()
        .next()
        .ok_or("no header")?
        .split('\t')
        .position(|id| id == "R06")
        .ok_or("missing R06")?;
    let broken = source
        .lines()
        .map(|line| {
            let mut fields = line.split('\t').collect::<Vec<_>>();
            if fields[0] == "H.c" {
                fields[column] = "0";
            }
            fields.join("\t")
        })
        .collect::<Vec<_>>()
        .join("\n");
    let path = std::env::temp_dir().join(format!("innercosmos-cli-r06-{}.tsv", std::process::id()));
    let mut f = fs::File::create_new(&path)?;
    std::io::Write::write_all(&mut f, broken.as_bytes())?;
    drop(f);
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("audit")
        .arg(&path)
        .arg(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../docs/science/data/r1-observations.tsv"
        ))
        .output();
    fs::remove_file(path)?;
    let output = output?;
    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    let report: Value = serde_json::from_slice(&output.stderr)?;
    assert_eq!(report["code"], "AuditFailed");
    let error = report["cause"]["issues"]
        .as_array()
        .ok_or("missing evidence")?
        .iter()
        .find(|row| row["code"] == "UnbalancedReaction")
        .ok_or("missing reaction failure")?;
    assert_eq!(error["reaction"], "R06");
    assert_eq!(error["residuals"]["H"], -1);
    assert_eq!(error["residuals"]["charge"], -1);
    Ok(())
}

#[test]
fn score_the_frozen_hypothesis_even_when_it_fails() -> Result<(), Box<dyn Error>> {
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("compare")
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(report["observed_response"]["first_minimum_s"], 80);
    assert_eq!(
        report["observed"]
            .as_array()
            .ok_or("missing observed")?
            .len(),
        19
    );
    assert_eq!(
        report["m3_additional_assays"]
            .as_array()
            .ok_or("missing assays")?
            .len(),
        224
    );
    assert_eq!(
        report["m3_sensitivity"]
            .as_array()
            .ok_or("missing sensitivity")?
            .len(),
        2
    );
    assert!(
        report["decision"]
            .as_str()
            .ok_or("missing decision")?
            .contains("Reject")
    );
    let scores = report["comparisons"]
        .as_array()
        .ok_or("missing comparisons")?;
    assert_eq!(scores.len(), 3);
    assert_eq!(scores[2]["sampled_response"]["first_minimum_s"], 160);
    assert!(
        report["refinement_max_abs_change"]["atp"]
            .as_f64()
            .ok_or("no refinement")?
            < 1e-5
    );
    for score in scores {
        assert!(
            score["max_control_atp_drift"]
                .as_f64()
                .ok_or("no control")?
                < 1e-7
        );
        for scenario in ["control", "interruption"] {
            assert!(
                score[scenario]["energy_residual_mj_g"]
                    .as_f64()
                    .ok_or("no energy check")?
                    .abs()
                    < 1e-4
            );
            assert!(
                score[scenario]["max_row_residual_umol_g"]
                    .as_f64()
                    .ok_or("no mass check")?
                    < 1e-8
            );
        }
    }
    Ok(())
}

#[test]
fn refit_uses_the_frozen_carbon_split_and_never_selects_on_atp() -> Result<(), Box<dyn Error>> {
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("calibrate")
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: Value = serde_json::from_slice(&output.stdout)?;
    let fit = &report["fit"];
    assert_eq!(report["hypothesis"], "r1-f1-carbon-v1");
    assert_eq!(fit["grid"].as_array().ok_or("grid")?.len(), 5);
    assert_eq!(fit["selected_relative_k"], 0.2);
    assert_eq!(fit["selected_omitting_culture"]["C"], 1.0);
    let replay = &report["replay"];
    assert_eq!(replay["training_carbon"]["pairs"], 96);
    assert_eq!(replay["recovery_carbon"]["pairs"], 119);
    assert_eq!(replay["training_carbon"], fit["grid"][1]["training"]);
    assert_eq!(
        replay["opposite_atp_direction_before_restart_s"],
        fit["training_seconds"]
    );
    assert_eq!(
        replay["assessment"]["sampled_response"]["first_minimum_s"],
        190
    );
    assert_eq!(report["observed_response"]["first_minimum_s"], 80);
    let variants = report["mechanism_comparisons"]
        .as_array()
        .ok_or("variants")?;
    assert_eq!(variants.len(), 3);
    for v in variants.iter().chain([
        replay,
        &report["restart_knot_sensitivity"],
        &report["alternative_scale_sensitivity"],
    ]) {
        if v["redistribution"] == "closed" {
            let total = v["assessment"]["interruption"]["final_sample"]["adenylates"]
                .as_f64()
                .ok_or("missing adenylates")?;
            assert!((total - 10.42965).abs() < 1e-8);
        }
        for key in ["control_ledger", "interruption_ledger"] {
            let ledger = &v[key];
            assert!(
                ledger["carbon"]["carbon_residual_umol_g"]
                    .as_f64()
                    .ok_or("carbon")?
                    .abs()
                    < 1e-8
            );
            assert!(
                ledger["energy_residual_mj_g"]
                    .as_f64()
                    .ok_or("energy")?
                    .abs()
                    < 1e-4
            );
        }
    }
    assert!(
        report["refinement_max_abs_change"]["atp"]
            .as_f64()
            .ok_or("refinement")?
            < 1e-5
    );
    assert_eq!(
        report["purine_audit"]["matched"]
            .as_array()
            .ok_or("diagnostic")?
            .len(),
        18
    );
    Ok(())
}

#[test]
fn homeostasis_exposes_assay_sensitivity_and_keeps_failed_mechanisms() -> Result<(), Box<dyn Error>>
{
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("homeostasis")
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(report["schema"], "vita.homeostasis.v1");
    assert_eq!(report["assay"]["normalization"]["matched_triples"], 52);
    let limits = &report["constraints"];
    for (key, want) in [
        ("six_component_loss_umol_g", 3.9885),
        ("archived_basis_loss_umol_g", 4.0287),
        ("nicotinamide_gain_umol_g", 0.043),
        ("minimum_asp_fraction_for_inventory_alone", 0.065),
        ("unexplained_after_asuc_and_rna_umol_g", 1.28863213),
    ] {
        assert!(
            (limits[key].as_f64().ok_or("missing bound")? - want).abs() < 1e-7,
            "{key}"
        );
    }
    let reference = &report["replay"];
    assert_eq!(reference["experiment"], "persistent_load");
    assert_eq!(
        reference["assessment"]["sampled_response"]["first_minimum_s"],
        220
    );
    let variants = report["alternatives"]
        .as_array()
        .ok_or("missing alternatives")?;
    assert_eq!(variants.len(), 5);
    for v in variants.iter().chain([reference]) {
        assert_eq!(
            v["opposite_direction_seconds"],
            serde_json::json!([10, 20, 30, 40, 50, 60, 80, 100])
        );
        assert!(
            v["maximum_purine_error_umol_g"]
                .as_f64()
                .ok_or("purine bound")?
                < 1e-8
        );
        assert!(
            v["control_maximum_pool_drift_umol_g"]
                .as_f64()
                .ok_or("control drift")?
                < 1e-7
        );
        for arm in ["control", "interruption"] {
            let ledger = &v[format!("{arm}_ledger")];
            assert!(
                ledger["carbon"]["carbon_residual_umol_g"]
                    .as_f64()
                    .ok_or("carbon")?
                    .abs()
                    < 1e-8
            );
            assert!(
                ledger["energy_residual_mj_g"]
                    .as_f64()
                    .ok_or("energy")?
                    .abs()
                    < 1e-4
            );
            let budget = v[format!("{arm}_budget")].as_array().ok_or("budget")?;
            assert_eq!(budget.len(), 19);
            assert!(budget.iter().all(|x| x["seconds"] != 120));
        }
    }
    assert!(
        report["refinement_max_atp_umol_g"]
            .as_f64()
            .ok_or("refinement")?
            < 1e-5
    );
    assert!(
        report["decision"]
            .as_str()
            .ok_or("decision")?
            .contains("Withhold")
    );
    Ok(())
}

#[test]
fn m7_exports_free_pi_and_signed_supply_without_double_counting_tca() -> Result<(), Box<dyn Error>>
{
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .args(["run", "m7", "interruption"])
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let run: Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(run["hypothesis"], "r1-f1-supply-v1");
    let samples = run["samples"].as_array().ok_or("missing samples")?;
    assert_eq!(samples.len(), 541);
    assert_eq!(samples[0]["cytosolic_pi_umol_g"], 6.);
    assert_eq!(run["ledger"]["initial_umol_g"]["Pi.c"], 12.);
    assert_eq!(run["ledger"]["initial_umol_g"]["Cit.m"], 13.);
    assert_eq!(run["ledger"]["immobile_umol_g"]["Cit.m"], 9.75);
    assert!(
        samples[540]["net_atp_supply_umol_g_s"]
            .as_f64()
            .is_some_and(|r| r < 0.)
    );
    Ok(())
}

#[test]
fn onset_crosses_all_profiles_and_preserves_the_failed_comparisons() -> Result<(), Box<dyn Error>> {
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("onset")
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(report["schema"], "vita.onset.v1");
    assert_eq!(report["hypothesis"], "r1-f1-onset-v1");
    assert_eq!(report["within_all_four_ranges"], 0);
    assert_eq!(
        report["observed"]["joint"]["partial_c3"]["labels"],
        serde_json::json!(["B", "C"])
    );
    let cases = report["cases"].as_array().ok_or("missing cases")?;
    assert_eq!(cases.len(), 60);
    for case in cases {
        assert_eq!(
            cases.iter().filter(|x| x["plan"] == case["plan"]).count(),
            1
        );
        assert_eq!(case["early_carbon"]["pairs"], 96);
        assert_eq!(case["recovery_carbon"]["pairs"], 119);
        assert!(
            case["control_maximum_terminal_drift_umol_g"]
                .as_f64()
                .is_some_and(|v| v < 1e-8)
        );
        assert!(
            case["maximum_inventory_residual_umol_c3_g"]
                .as_f64()
                .is_some_and(|v| v < 1e-8)
        );
        assert_eq!(
            case["ten_seconds"]["outside_observed_range"]
                .as_array()
                .ok_or("missing comparisons")?
                .len(),
            4
        );
        assert!(
            case["ten_seconds"]["interruption"]["atp_budget_umol_g"]["atp_umol_g"]
                .as_f64()
                .is_some_and(|v| v > 8.233)
        );
    }
    let replay = cases
        .iter()
        .find(|c| c["plan"] == report["replay"])
        .ok_or("missing replay")?;
    assert_eq!(
        replay["opposite_atp_direction_s"],
        serde_json::json!([10, 20, 30, 40])
    );
    let difference = &report["refinement_max_absolute_difference"];
    assert!(difference["atp_umol_g"].as_f64().is_some_and(|d| d < 1e-6));
    assert!(
        difference["net_atp_supply_umol_g_s"]
            .as_f64()
            .is_some_and(|d| d < 1e-5)
    );
    assert_eq!(report["m6"]["stage"], "m6");
    assert_eq!(report["m7"]["stage"], "m7");
    let legacy = cases.iter().find(|c| c["plan"] == serde_json::json!({
        "profile":"literal","kinetics":{"bind_g6p":false,"pgi_near_equilibrium":false,"pfk":"baseline"}
    })).ok_or("missing baseline")?;
    assert_eq!(legacy["ten_seconds"], report["m6"]["ten_seconds"]);
    assert_eq!(
        legacy["assessment"]["residuals"],
        report["m6"]["assessment"]["residuals"]
    );
    Ok(())
}

#[test]
fn lower_reports_the_full_design_and_preserves_failed_recovery() -> Result<(), Box<dyn Error>> {
    let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
        .arg("lower")
        .output()?;
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    let report: Value = serde_json::from_slice(&output.stdout)?;
    assert_eq!(report["schema"], "vita.lower.v1");
    assert_eq!(report["hypothesis"], "r1-f1-lower-v1");
    assert_eq!(report["within_all_five_ranges"], 0);
    let cases = report["cases"].as_array().ok_or("M9 cases")?;
    assert_eq!(cases.len(), 16);
    let obs = &report["observed"]["ten_second_changes_umol_g"];
    assert_eq!(obs["nadh"]["n"], 2);
    assert_eq!(obs["lower"]["n"], 3);
    assert!(
        obs["pep"]["maximum_change"]
            .as_f64()
            .is_some_and(|x| x < 0.)
    );
    assert!(
        report["ten_second_ranges_umol_g"]["pep"]["minimum"]
            .as_f64()
            .is_some_and(|x| x > 0.)
    );
    for case in cases {
        assert_eq!(
            cases.iter().filter(|c| c["plan"] == case["plan"]).count(),
            1
        );
        assert_eq!(case["early_carbon"]["pairs"], 96);
        assert_eq!(case["recovery_carbon"]["pairs"], 119);
        assert_eq!(
            case["outside_observed_range_at_10_s"]
                .as_array()
                .ok_or("checks")?
                .len(),
            5
        );
        assert!(
            case["maximum_balance_residual_umol_g"]
                .as_f64()
                .is_some_and(|x| x < 1e-8)
        );
        assert!(
            case["control_maximum_terminal_drift_umol_g"]
                .as_f64()
                .is_some_and(|x| x < 1e-8)
        );
        let points = &case["interruption_by_second"];
        for t in ["8", "10", "12"] {
            assert!(
                points[t]["change_umol_g"]["pep"]
                    .as_f64()
                    .is_some_and(|x| x > 0.)
            );
        }
        assert_eq!(points["120"]["sample"]["restart"], true);
        assert_eq!(
            points["540"]["sample"],
            case["assessment"]["interruption"]["final_sample"]
        );
        for field in [
            "atp_umol_g",
            "nadh_umol_g",
            "pg_umol_g",
            "pep_umol_g",
            "pyruvate_umol_g",
        ] {
            assert!(
                case["refinement_max_absolute_difference"][field]
                    .as_f64()
                    .is_some_and(|x| x < 1e-6)
            );
        }
        let refined = case["refined_terminal_atp_umol_g"]
            .as_f64()
            .ok_or("refined ATP")?;
        if case["plan"]["pyruvate_saturation"] == true {
            assert!(refined < 0.3);
        } else {
            assert!(refined > 7.);
        }
        for label in ["A", "B", "C"] {
            let b = &case["recovery_bounds_at_10_s"][label];
            let shared = b["shared_error_umol_g"].as_f64().ok_or("shared recovery")?;
            let separate = b["separate_error_umol_g"]
                .as_f64()
                .ok_or("separate recovery")?;
            assert!(shared >= separate && separate > 0.);
        }
    }
    let replay = cases
        .iter()
        .find(|c| c["plan"] == report["replay"])
        .ok_or("M9 replay")?;
    assert_eq!(
        replay["opposite_atp_direction_s"],
        serde_json::json!([10, 20, 30, 40])
    );
    let ten = &replay["interruption_by_second"]["10"];
    let amount = |name: &str| ten[name].as_f64().ok_or("NADH extent");
    let net = amount("nadh_produced_umol_g")? - amount("nadh_oxidized_umol_g")?;
    assert!((net - ten["change_umol_g"]["nadh"].as_f64().ok_or("NADH")?).abs() < 1e-8);
    Ok(())
}

#[test]
fn malformed_cell_experiment_has_no_partial_report() -> Result<(), Box<dyn Error>> {
    for cmd in ["cell", "regulated", "population"] {
        let output = Command::new(env!("CARGO_BIN_EXE_vita-cli"))
            .args([cmd, "missing"])
            .output()?;
        assert!(!output.status.success() && output.stdout.is_empty());
        let report: Value = serde_json::from_slice(&output.stderr)?;
        assert_eq!(report["code"], "InvalidCellExperiment");
        assert_eq!(report["value"], "missing");
    }
    Ok(())
}
