use std::error::Error;

use vita_solver::{
    Checkpoint, Method, Options, Progress, Solver, SolverError, System, TrialError, bound_pair,
};

// Derivative of signed port extent is the negative of the inventory rate.
struct Transfer(f64);
impl System for Transfer {
    fn rhs(&self, _t: f64, _y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        dy.copy_from_slice(&[self.0, -self.0]);
        Ok(())
    }
    fn validate(&self, _t: f64, y: &[f64]) -> Result<(), TrialError> {
        if (y[0] + y[1] - 1.0).abs() > 1e-10 {
            return Err(TrialError::Invariant("inventory plus export".into()));
        }
        Ok(())
    }
}

fn start(method: Method) -> Result<Solver, SolverError> {
    Solver::new(
        0.,
        vec![1., 0.],
        1,
        vec![1.; 2],
        Options {
            method,
            initial_step: 1.,
            max_step: 1.,
            ..Options::default()
        },
    )
}

#[test]
fn all_stages_share_the_same_extents_and_hard_stops() -> Result<(), SolverError> {
    for method in [Method::Explicit, Method::Implicit] {
        let mut run = start(method)?;
        for stop in [0.000000001, 0.5, 1.0, 1.125, 2.0] {
            assert_eq!(run.advance(&Transfer(0.5), stop, 64)?, Progress::Reached);
            assert_eq!(run.time(), stop);
            assert!((run.state()[0] - (1.0 + stop / 2.)).abs() < 1e-10);
            assert!((run.state()[1] + stop / 2.).abs() < 1e-10);
        }
        // The forcing changes exactly on this boundary.
        let old = run.checkpoint();
        assert_eq!(run.advance(&Transfer(-0.5), 2., 64)?, Progress::Reached);
        assert_eq!(run.checkpoint(), old);
        assert_eq!(run.advance(&Transfer(-0.5), 3., 64)?, Progress::Reached);
        assert!((run.state()[0] - 1.5).abs() < 1e-10);
    }
    Ok(())
}

#[test]
fn invalid_jump_and_rejected_trial_are_atomic() -> Result<(), SolverError> {
    let mut run = start(Method::Explicit)?;
    let before = run.checkpoint();
    assert!(matches!(
        run.apply_jump(&Transfer(0.0), &[-0.6 - 0.6, 1.2]),
        Err(SolverError::State {
            source: TrialError::Negative { .. },
            ..
        })
    ));
    assert!(matches!(
        run.apply_jump(&Transfer(0.0), &[0.0, 1.0]),
        Err(SolverError::State {
            source: TrialError::Invariant(_),
            ..
        })
    ));
    assert_eq!(run.checkpoint(), before);
    assert_eq!(run.advance(&Transfer(-1.2), 1., 1)?, Progress::Pending);
    assert_eq!(run.time(), 0.);
    assert_eq!(run.stats().rejected, 1);
    assert_eq!(run.state(), &[1., 0.]);
    assert_eq!(run.advance(&Transfer(-1.2), 1., 1)?, Progress::Pending);
    assert_eq!(run.time(), 0.5);
    assert!((run.state()[0] - 0.4).abs() < 1e-12);
    Ok(())
}

#[test]
fn invalid_checkpoint_layout_and_controller_are_rejected() -> Result<(), Box<dyn Error>> {
    let run = start(Method::Implicit)?;
    for (field, value) in [
        ("version", serde_json::json!(2)),
        ("time_s", serde_json::json!(-1.)),
        ("nonnegative", serde_json::json!(5)),
        ("next_step", serde_json::json!(2.)),
    ] {
        let mut wire = serde_json::to_value(run.checkpoint())?;
        wire[field] = value;
        assert!(Solver::restore(serde_json::from_value(wire)?).is_err());
    }
    let mut wire = serde_json::to_value(run.checkpoint())?;
    wire["scales"][0] = 0.0.into();
    assert!(Solver::restore(serde_json::from_value(wire)?).is_err());
    let mut wire = serde_json::to_value(run.checkpoint())?;
    wire["unexpected"] = true.into();
    assert!(serde_json::from_value::<Checkpoint>(wire).is_err());
    Ok(())
}

#[test]
fn failure_evidence_survives_suspension_and_serialization() -> Result<(), Box<dyn Error>> {
    struct Undefined;
    impl System for Undefined {
        fn rhs(&self, _t: f64, _y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
            dy[0] = 1.; // missing derivative deliberately
            Ok(())
        }
    }
    let mut run = start(Method::Implicit)?;
    let budget = run.options().max_rejections;
    for _ in 1..budget {
        assert_eq!(run.advance(&Undefined, 1., 1)?, Progress::Pending);
        run = Solver::restore(serde_json::from_slice(&serde_json::to_vec(
            &run.checkpoint(),
        )?)?)?;
    }
    let Err(error) = run.advance(&Undefined, 1., 1) else {
        return Err("missing derivative accepted".into());
    };
    assert!(error.source().is_some());
    let wire = serde_json::to_value(&error)?;
    assert_eq!(wire["code"], "Rejected");
    assert_eq!(wire["evidence"]["source"]["code"], "NonFinite");
    assert_eq!(wire["evidence"]["source"]["evidence"]["token"], "NaN");
    assert_eq!(wire["evidence"]["last_trial_evaluations"], 1);
    assert_eq!(wire["evidence"]["last_trial_iterations"], 0);
    assert_eq!(wire["evidence"]["rejections"], budget);
    assert_eq!(run.stats().accepted, 0);
    assert_eq!(run.stats().rejected, u64::from(budget));
    assert_eq!(run.state(), &[1., 0.]);
    Ok(())
}

struct Decay;
impl System for Decay {
    fn rhs(&self, _t: f64, x: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
        dy[0] = -2. * x[0] * x[0];
        dy[1] = -dy[0];
        Ok(())
    }
}

#[test]
fn numerical_history_is_independent_of_yields_and_observation() -> Result<(), Box<dyn Error>> {
    for method in [Method::Explicit, Method::Implicit] {
        let mut plain = start(method)?;
        let mut observed = start(method)?;
        assert_eq!(plain.advance(&Decay, 1., 50_000)?, Progress::Reached);
        for i in 0..50_000 {
            let previous = observed.time();
            let status = observed.advance(&Decay, 1., 1)?;
            if previous < observed.time() {
                let mid = (previous + observed.time()) * 0.5;
                let sampled = observed.sample(&Decay, mid)?;
                assert!((sampled[0] - 1. / (1. + 2. * mid)).abs() < 1e-5);
                assert!((sampled[0] + sampled[1] - 1.).abs() < 1e-10);
            }
            if i % 7 == 0 {
                let bytes = serde_json::to_vec(&observed.checkpoint())?;
                observed = Solver::restore(serde_json::from_slice(&bytes)?)?;
            }
            if status == Progress::Reached {
                break;
            }
        }
        assert_eq!(
            serde_json::to_vec(&observed.checkpoint())?,
            serde_json::to_vec(&plain.checkpoint())?
        );
        assert!(observed.sample(&Decay, 0.0).is_err());
        assert!(observed.sample(&Decay, 1.01).is_err());
    }
    Ok(())
}

#[test]
fn stop_coincident_with_root_returns_event_once() -> Result<(), SolverError> {
    struct Switch;
    impl System for Switch {
        fn rhs(&self, t: f64, y: &[f64], dy: &mut [f64]) -> Result<(), TrialError> {
            Transfer(-1.).rhs(t, y, dy)
        }
        fn guard(&self, _t: f64, y: &[f64]) -> Result<Option<f64>, TrialError> {
            Ok(Some(y[0] - 0.75))
        }
    }
    let mut s = start(Method::Explicit)?;
    assert_eq!(s.advance(&Switch, 0.25, 2)?, Progress::Event);
    assert_eq!(s.time(), 0.25);
    assert_eq!(s.state(), [0.75, 0.25]);
    s.apply_jump(&Transfer(0.), &[0.1, -0.1])?;
    assert!(s.sample(&Switch, 0.24).is_err());
    assert_eq!(s.advance(&Transfer(0.), 0.25, 2)?, Progress::Reached);
    assert_eq!(s.stats().events, 1);
    assert_eq!(s.state(), [0.85, 0.15]);
    Ok(())
}

#[test]
fn malformed_inputs_cannot_create_a_run_or_move_the_clock() -> Result<(), SolverError> {
    assert!(Solver::new(0., vec![0.], 1, vec![0.], Options::default()).is_err());
    assert!(Solver::new(0., vec![f64::NAN], 0, vec![1.], Options::default()).is_err());
    assert!(Solver::new(0., vec![-0.01], 1, vec![1.], Options::default()).is_err());
    for invalid in [0., -1., f64::NAN, f64::INFINITY] {
        assert!(
            Solver::new(
                0.,
                vec![1.],
                1,
                vec![1.],
                Options {
                    max_step: invalid,
                    ..Options::default()
                }
            )
            .is_err()
        );
    }
    let mut run = start(Method::Explicit)?;
    let before = run.checkpoint();
    for t in [-1., f64::NAN, f64::INFINITY] {
        assert!(run.advance(&Transfer(0.), t, 4).is_err());
    }
    assert!(run.advance(&Transfer(0.), 1., 0).is_err());
    assert_eq!(run.checkpoint(), before);
    let mut late = Solver::new(1e16, vec![1., 0.], 1, vec![1.; 2], Options::default())?;
    assert!(matches!(
        late.advance(&Transfer(0.), 1e16 + 10., 1),
        Err(SolverError::NoProgress { .. })
    ));
    Ok(())
}

#[test]
fn binding_respects_totals_across_scales() -> Result<(), TrialError> {
    for s in [1e-290, 1e-20, 1., 1e200] {
        let q = bound_pair(2. * s, s, s)?;
        assert!((q / s - (2. - 2f64.sqrt())).abs() < 1e-14);
        assert_eq!(bound_pair(s, 2. * s, s)?, q);
    }
    assert_eq!(bound_pair(0., 1., 1.)?, 0.);
    assert!(bound_pair(-1., 1., 1.).is_err());
    assert!(bound_pair(1., 0., 0.).is_err());
    Ok(())
}
