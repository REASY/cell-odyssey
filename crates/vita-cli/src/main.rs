//! Machine-readable native entry point. Errors go to stderr with a failing status.
use serde::Serialize;
use std::io::{self, Write};
use std::process::ExitCode;
use std::{env, fs};
use vita_engine::{Error, Scenario, Stage, Study};

const USAGE: &str = "vita-cli audit [MATRIX.tsv OBSERVATIONS.tsv] | verify | run <m1|m2|m3|m5|m6|m7|m8|m9> <control|interruption> | compare | calibrate | homeostasis | supply | onset | lower | recovery | lineage | regulation | <regulated|cell|population> <control|interruption|starvation|refeed>";
const INPUT_LIMIT: u64 = 2 * 1024 * 1024;

#[derive(Serialize, Debug)]
#[serde(tag = "code")]
enum Failure {
    InvalidEncoding {
        position: usize,
        bytes: Vec<u8>,
    },
    Usage {
        usage: &'static str,
    },
    ReadInput {
        path: String,
        reason: String,
    },
    WriteOutput {
        reason: String,
    },
    #[serde(untagged)]
    Engine(Box<Error>),
}
impl From<Error> for Failure {
    fn from(error: Error) -> Self {
        Self::Engine(Box::new(error))
    }
}

fn read(path: &str) -> Result<Vec<u8>, Failure> {
    use std::io::Read;
    let err = |e: io::Error| Failure::ReadInput {
        path: path.to_owned(),
        reason: e.to_string(),
    };
    let mut bytes = Vec::new();
    let n = fs::File::open(path)
        .map_err(err)?
        .take(INPUT_LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    if n as u64 > INPUT_LIMIT {
        return Err(Failure::ReadInput {
            path: path.into(),
            reason: "input exceeds 2 MiB".into(),
        });
    }
    Ok(bytes)
}

fn report(value: &impl Serialize) -> Result<(), Failure> {
    let mut output = io::BufWriter::new(io::stdout().lock());
    let write = |e: io::Error| Failure::WriteOutput {
        reason: e.to_string(),
    };
    serde_json::to_writer(&mut output, value).map_err(|e| Failure::WriteOutput {
        reason: e.to_string(),
    })?;
    writeln!(output)
        .and_then(|()| output.flush())
        .map_err(write)
}

fn execute() -> Result<(), Failure> {
    let usage = || Failure::Usage { usage: USAGE };
    let args = env::args_os()
        .skip(1)
        .enumerate()
        .map(|(position, arg)| {
            arg.into_string()
                .map_err(|original| Failure::InvalidEncoding {
                    position,
                    bytes: original.into_encoded_bytes(),
                })
        })
        .collect::<Result<Vec<_>, _>>()?;
    let args = args.iter().map(String::as_str).collect::<Vec<_>>();
    match args.as_slice() {
        ["audit"] => report(Study::bundled()?.audit()),
        ["audit", matrix, observations] => {
            report(Study::load(&read(matrix)?, &read(observations)?)?.audit())
        }
        ["verify"] => report(&vita_engine::verify()?),
        ["run", stage, scenario] => {
            let stage = stage.parse::<Stage>()?;
            let scenario = scenario.parse::<Scenario>()?;
            report(&Study::bundled()?.start(stage, scenario)?.finish()?)
        }
        ["lineage"] => report(&Study::bundled()?.lineage()?),
        ["regulation"] => report(&Study::bundled()?.regulation()?),
        ["population", experiment] => {
            let experiment = experiment.parse()?;
            report(
                &Study::bundled()?
                    .regulated_cell(experiment)?
                    .population()?
                    .cpu()?,
            )
        }
        ["regulated", experiment] => {
            let experiment = experiment.parse()?;
            report(&Study::bundled()?.regulated_cell(experiment)?)
        }
        ["cell", experiment] => {
            let experiment = experiment.parse()?;
            report(&Study::bundled()?.cell(experiment)?)
        }
        ["recovery"] => report(&Study::bundled()?.recovery()?),
        ["lower"] => report(&Study::bundled()?.lower()?),
        ["onset"] => report(&Study::bundled()?.onset()?),
        ["supply"] => report(&Study::bundled()?.supply()?),
        ["homeostasis"] => report(&Study::bundled()?.homeostasis()?),
        ["calibrate"] => report(&Study::bundled()?.calibrate()?),
        ["compare"] => report(&Study::bundled()?.compare()?),
        ["--help"] | ["-h"] => report(&serde_json::json!({"usage":USAGE})),
        _ => Err(usage()),
    }
}

fn main() -> ExitCode {
    match execute() {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            let mut stderr = io::stderr().lock();
            if let Err(error) = serde_json::to_writer(&mut stderr, &failure) {
                let _ = writeln!(stderr, "{failure:?} (report failed: {error})");
            }
            let _ = writeln!(stderr);
            ExitCode::FAILURE
        }
    }
}
