//! Biological animation source shared by the whole-cell and molecular views.
//! A pull returns one committed second. A failed projection rolls back the
//! solver and never changes the lineage seed or advances the stream cursor.
use super::{
    CellExperiment, Division, END, Error, Frame, LineageReport, LiveCell, PacketBounds, Serialize,
    State, Study, lineage::Capacities, packet_bounds,
};

pub struct SceneStream {
    live: LiveCell,
    started: bool,
    finished: bool,
    capacities: Option<Capacities>,
}

#[derive(Serialize)]
pub struct SceneFrame {
    state: Frame,
    rates_umol_g0_s: Vec<f64>,
    turnover_umol_g0: Vec<f64>,
    pyruvate_import_umol_g0: f64,
    packets: PacketBounds,
    separated: bool,
    finished: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    lineage: Option<LineageReport>,
}
impl Study {
    pub fn scene(&self, experiment: CellExperiment) -> Result<SceneStream, Error> {
        Ok(SceneStream {
            live: self.live(experiment)?,
            started: false,
            finished: false,
            capacities: None,
        })
    }
}
impl SceneStream {
    pub fn manifest(&self) -> Result<Vec<crate::ReactionInfo>, Error> {
        self.live
            .run
            .reaction_manifest()
            .map_err(|err| self.live.failed(err))
    }
    fn project(&self) -> Result<SceneFrame, Error> {
        let run = &self.live.run;
        let y = run.solver.state();
        let ledger = run.network.ledger(y)?;
        let state = Frame::read(run, self.live.experiment, &[], &ledger)?;
        let rates_umol_g0_s = run.reaction_rates_umol_g_s()?;
        let packets = packet_bounds(&State::read(y))?;
        let separated = state.checkpoints.ready();
        let mut lineage = None;
        if separated {
            let pair = Division::partition(&state, &ledger)?;
            if self.live.experiment == CellExperiment::Control {
                let capacities = self.capacities.ok_or(Error::Protocol {
                    reason: "steady-feed founder missing 80 s capacities",
                })?;
                lineage = Some(LineageReport::project(
                    run.study.revision(),
                    capacities,
                    &pair,
                    true,
                )?);
            }
        }
        Ok(SceneFrame {
            state,
            rates_umol_g0_s,
            // Same compiled order as the signed instantaneous rates. Absolute
            // extents give reaction markers a phase through rate reversals.
            turnover_umol_g0: run
                .network
                .reactions
                .iter()
                .map(|r| ledger.absolute_extents_umol_g[r.id])
                .collect(),
            pyruvate_import_umol_g0: ledger.net_extents_umol_g["T01"],
            packets,
            separated,
            finished: separated || run.seconds == END,
            lineage,
        })
    }
    pub fn next_frame(&mut self) -> Result<SceneFrame, Error> {
        if self.finished {
            return Err(Error::Complete {
                seconds: self.live.run.seconds,
            });
        }
        let previous = self.started.then(|| self.live.run.solver.clone());
        if self.started {
            self.live
                .run
                .advance()
                .map_err(|cause| self.live.failed(cause))?;
        }
        let frame = self
            .project()
            .map_err(|cause| self.live.failed(cause))
            .inspect_err(|_| {
                if let Some(solver) = previous {
                    self.live.run.solver = solver;
                    self.live.run.seconds -= 1;
                }
            })?;
        if self.live.run.seconds == 80 && self.live.experiment == CellExperiment::Control {
            self.capacities = Some(Capacities::read(&frame.state));
        }
        self.started = true;
        self.finished = frame.finished;
        Ok(frame)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_partition_projection_rolls_back_the_complete_step() -> Result<(), Error> {
        let mut stream = Study::bundled()?.scene(CellExperiment::Control)?;
        let manifest = stream.manifest()?;
        assert_eq!(manifest.len(), 61);
        for seconds in 0..351 {
            let frame = stream.next_frame()?;
            assert_eq!(frame.state.chemistry_per_initial_g.seconds, seconds);
            assert!(!frame.finished && !frame.separated && frame.lineage.is_none());
            assert_eq!(frame.rates_umol_g0_s.len(), manifest.len());
            assert_eq!(frame.turnover_umol_g0.len(), manifest.len());
        }
        let checkpoint = stream.live.run.solver.state().to_vec();
        let saved = stream.capacities.take();
        assert!(matches!(
            stream.next_frame(),
            Err(Error::CellFailure {
                experiment: CellExperiment::Control,
                seconds: 351,
                ..
            })
        ));
        assert_eq!(stream.live.run.seconds, 350);
        assert_eq!(stream.live.run.solver.state(), checkpoint);
        stream.capacities = saved;
        let terminal = stream.next_frame()?;
        assert!(terminal.finished && terminal.separated && terminal.lineage.is_some());
        assert!(matches!(
            stream.next_frame(),
            Err(Error::Complete { seconds: 351 })
        ));
        Ok(())
    }
}
