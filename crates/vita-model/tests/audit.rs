use serde_json::{Value, json};
use std::error::Error;
use vita_model::{Model, ModelError};

const MATRIX: &str = include_str!("../../../docs/science/data/r1-stoichiometry.tsv");
const OBS: &str = include_str!("../../../docs/science/data/r1-observations.tsv");
type Test = Result<(), Box<dyn Error>>;

fn load() -> Result<Model, Box<dyn Error>> {
    Ok(Model::load(MATRIX.as_bytes(), OBS.as_bytes())?)
}
fn edit(state: &str, reaction: &str, n: &str) -> Result<(String, usize, usize), Box<dyn Error>> {
    let mut table: Vec<Vec<_>> = MATRIX.lines().map(|l| l.split('\t').collect()).collect();
    let col = table[0]
        .iter()
        .position(|&name| name == reaction)
        .ok_or("missing reaction")?;
    let row = table
        .iter()
        .position(|r| r[0] == state)
        .ok_or("missing state")?;
    table[row][col] = n;
    Ok((
        table
            .iter()
            .map(|r| r.join("\t"))
            .collect::<Vec<_>>()
            .join("\n"),
        row + 1,
        col + 1,
    ))
}
fn failure(matrix: &[u8], obs: &[u8]) -> Result<Value, Box<dyn Error>> {
    let err = Model::load(matrix, obs)
        .err()
        .ok_or("corrupt data accepted")?;
    Ok(serde_json::to_value(err)?)
}
#[test]
fn exact_audit_and_signed_forced_extents() -> Test {
    let model = load()?;
    let report = serde_json::to_value(model.audit())?;
    assert_eq!(
        report["matrix_sha256"],
        "29f71799e3fe37e1ae0cc8644ea04d4a76f6fbecc9884963ea876bc6a9b1ab4d"
    );
    let m = &report["matrix"];
    assert_eq!(m["rows"], 119);
    assert_eq!(m["columns"], 102);
    assert_eq!(m["rank"], 93);
    assert_eq!(m["nonzeros"], 391);
    assert_eq!(m["left_nullity"], 26);
    assert_eq!(m["right_nullity"], 9);
    assert_eq!(
        m["max_absolute_residuals"],
        json!({"C":0,"H":0,"O":0,"N":0,"P":0,"S":0,"Mg":0,"K":0,"Cl":0,"X":0,"Y":0,"charge":0})
    );
    assert_eq!(
        m["matrix_charge_per_extent"],
        json!({"W01":0,"W02":0,"W03":-2,"W04":-8,"W05":10,"W06":1,"W07":0,"W08":1})
    );
    assert_eq!(m["adenylate_change_per_extent"], json!({"R02":-1,"R10":1}));
    // Independent expected coefficients from §15.5, including solvent.
    assert_eq!(
        m["net_reactions"],
        json!({
            "glycolysis":{"Glc.c":-1,"ADP.c":-2,"Pi.c":-2,"NADox.c":-2,"Pyr.c":2,"ATP.c":2,"NADH.c":2,"H.c":2,"W.c":2},
            "fermentation":{"Glc.c":-1,"ADP.c":-2,"Pi.c":-2,"H.c":-2,"EtOH.c":2,"CO2.c":2,"ATP.c":2,"W.c":2},
            "pentose_phosphates":{"G6P.c":-3,"NADPox.c":-6,"W.c":-3,"F6P.c":2,"GAP.c":1,"CO2.c":3,"NADPH.c":6,"H.c":6},
            "glycogen_cycle":{"ATP.c":-1,"W.c":-1,"ADP.c":1,"Pi.c":1,"H.c":1},
            "tca":{"AcCoA.m":-1,"W.m":-2,"NADox.m":-3,"ADP.m":-1,"Pi.m":-1,"Q.i":-1,"CoA.m":1,"CO2.m":2,"NADH.m":3,"H.m":2,"ATP.m":1,"QH2.i":1},
            "atp_delivery":{"ADP.c":-3,"Pi.c":-3,"H.c":-16,"ATP.c":3,"W.m":3,"H.m":13}
        })
    );
    assert!(model.project(&[("W05", 1), ("W05", -1)])?.is_empty());
    assert!(matches!(
        model.project(&[("ATP.m", 1)]),
        Err(ModelError::UnknownReaction { .. })
    ));
    assert!(matches!(
        model.project(&[("W05", i32::MAX)]),
        Err(ModelError::ExtentOverflow { .. })
    ));
    Ok(())
}

#[test]
fn corrupted_r06_and_wrong_bath_unit_fail_together() -> Test {
    let (matrix, line, column) = edit("H.c", "R06", "0")?;
    let obs = OBS.replacen("µmol/L", "µmol/gDMB", 1);
    let failure = failure(matrix.as_bytes(), obs.as_bytes())?;
    let issue = &failure["issues"][0];
    assert_eq!(issue["code"], "UnbalancedReaction");
    assert_eq!(issue["line"], line);
    assert_eq!(issue["column"], column);
    assert_eq!(issue["reaction"], "R06");
    assert_eq!(issue["residuals"], json!({"H":-1,"charge":-1}));
    assert!(
        failure["issues"]
            .as_array()
            .is_some_and(|list| list.iter().any(|v| v["code"] == "UnitMismatch"))
    );
    Ok(())
}

#[test]
fn reversed_leak_is_balanced_but_fails_topology() -> Test {
    let mut table: Vec<Vec<_>> = MATRIX.lines().map(|l| l.split('\t').collect()).collect();
    let col = table[0]
        .iter()
        .position(|&id| id == "W08")
        .ok_or("missing W08")?;
    for row in &mut table {
        if row[0] == "H.c" {
            row[col] = "1";
        }
        if row[0] == "H.m" {
            row[col] = "-1";
        }
    }
    let text = table
        .iter()
        .map(|r| r.join("\t"))
        .collect::<Vec<_>>()
        .join("\n");
    let failure = failure(text.as_bytes(), OBS.as_bytes())?;
    assert_eq!(failure["issues"][0]["reaction"], "W08");
    assert_eq!(failure["issues"][0]["code"], "InvalidTopology");
    Ok(())
}

#[test]
fn reordering_does_not_reassign_identities() -> Test {
    let mut lines = MATRIX.lines();
    let header = lines.next().ok_or("missing header")?;
    let text = std::iter::once(header)
        .chain(lines.rev())
        .collect::<Vec<_>>()
        .join("\n");
    let m = Model::load(text.as_bytes(), OBS.as_bytes())?;
    let original = load()?;
    assert_eq!(m.revision(), original.revision());
    assert_eq!(
        serde_json::to_value(m.audit())?["matrix"],
        serde_json::to_value(original.audit())?["matrix"]
    );
    assert_eq!(m.project(&[("W05", 3)])?, original.project(&[("W05", 3)])?);
    Ok(())
}

#[test]
fn malformed_records_and_units_do_not_suppress_independent_reports() -> Test {
    for (from, to, code) in [
        ("ADP.c", "ADP.p", "InvalidTopology"),
        ("ADP.c", "ABC.c", "UnknownSpecies"),
        ("ADP.c", "ATP.c", "DuplicateState"),
        ("ADP.c", "ADP.unknown", "UnknownCompartment"),
        ("G00", "R06", "DuplicateReaction"),
        ("G00", "???", "UnknownReaction"),
        ("C10H12N5O10P2", "C100H12N5O10P2", "FormulaMismatch"),
        ("C10H12N5O10P2\t-3", "C10H12N5O10P2\t-4", "ChargeMismatch"),
    ] {
        let text = MATRIX.replacen(from, to, 1);
        assert!(
            failure(text.as_bytes(), OBS.as_bytes())?["issues"]
                .as_array()
                .is_some_and(|list| list.iter().any(|v| v["code"] == code)),
            "missing {code}"
        );
    }
    assert_eq!(failure(&[0xff], b"")?["count"], 2);
    let (text, _, _) = edit("H.c", "R06", "0.00")?;
    assert_eq!(
        failure(text.as_bytes(), OBS.as_bytes())?["issues"][0]["code"],
        "InvalidCoefficient"
    );
    Ok(())
}

#[test]
fn clocks_and_concentration_domains_are_distinct() -> Test {
    let model = load()?;
    assert!((model.glucose_at(102.)? - 0.0264).abs() < 1e-14);
    assert!((model.glucose_at(120.)? - 0.03294).abs() < 1e-14);
    assert!((model.glucose_at(540.)? - 0.1515).abs() < 1e-14);
    assert!(!model.assays().iter().any(|r| r.seconds() == 120));
    for seconds in [-1., 541., f64::INFINITY, f64::NAN] {
        assert!(matches!(
            model.glucose_at(seconds),
            Err(ModelError::OutOfRangeTime { .. })
        ));
    }
    Ok(())
}

#[test]
fn closed_port_components_and_sided_currents() -> Test {
    let model = load()?;
    let report = serde_json::to_value(model.audit())?;
    let m = &report["matrix"];
    assert_eq!(
        m["plasma_charge_per_extent"],
        json!({"D01":-1,"E08":1,"E09":1,"V01":1,"V03":1,"V04":-1})
    );
    assert_eq!(
        m["vacuole_charge_per_extent"],
        json!({"D02":2,"V02":-1,"V05":1,"V06":-1,"V09":-1})
    );

    // Exactly the conserved components for the closed-port R1 selection.
    // E.g. including free ATP alone in the ring total would fail on B04.
    let pools = &[
        "ATP.c MgATP.c ADP.c AMP.c ATP.m MgATP.m ADP.m IMP.c Ino.c Hx.c ASuc.c",
        "ATP.m MgATP.m ADP.m",
        "Mg.c MgATP.c",
        "Mg.m MgATP.m",
        "Bf.c HBf.c",
        "Bf.m HBf.m",
        "Bf.v HBf.v",
        "NADox.m NADH.m",
        "NADox.c NADH.c",
        "NADPox.c NADPH.c",
        "Q.i QH2.i",
        "CytO.p CytR.p",
        "GTP.c GDP.c",
        "UTP.c UDP.c UDG.c",
        "CoA.c AcCoA.c",
        "CoA.m AcCoA.m SucCoA.m",
    ];
    let header = MATRIX.lines().next().ok_or("header")?;
    for id in header.split('\t').skip(3) {
        let col = model.project(&[(id, 1)])?;
        for pool in pools {
            let sum: i32 = pool.split_whitespace().filter_map(|key| col.get(key)).sum();
            assert_eq!(sum, 0, "{id} changes {pool}");
        }
    }
    let inner = model.project(&[("W01", 2), ("W03", 2), ("W04", 1)])?;
    let outer = model.project(&[("W02", 2), ("W03", 2), ("W04", 1)])?;
    assert_eq!(inner["H.m"], -14);
    assert_eq!(inner["H.c"], 12);
    assert_eq!(outer["H.m"], -12);
    assert_eq!(outer["H.c"], 10);
    assert_eq!(inner["NADH.m"], -2);
    assert_eq!(outer["NADH.c"], -2);
    assert_eq!(inner["O2.m"], -1);
    assert!(!outer.contains_key("CytR.p"));
    Ok(())
}

#[test]
fn malformed_input_preserves_low_level_cause_and_prior_model() -> Test {
    let prior = load()?;
    let value = prior.glucose_at(120.)?;
    let err = Model::load(&[0xff], OBS.as_bytes())
        .err()
        .ok_or("invalid UTF-8 accepted")?;
    assert!(
        err.source()
            .and_then(Error::source)
            .is_some_and(|e| e.is::<std::str::Utf8Error>())
    );
    let (text, _, _) = edit("H.c", "R06", "1e-4")?;
    let err = Model::load(text.as_bytes(), OBS.as_bytes())
        .err()
        .ok_or("fractional coefficient accepted")?;
    assert!(
        err.source()
            .and_then(Error::source)
            .is_some_and(|e| e.is::<std::num::ParseIntError>())
    );
    assert_eq!(
        failure(&vec![0u8; 512 * 1024 + 1], OBS.as_bytes())?["issues"][0]["code"],
        "InputTooLarge"
    );
    assert_eq!(prior.glucose_at(120.)?, value);
    Ok(())
}
