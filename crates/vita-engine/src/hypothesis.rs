//! Frozen F1 hypothesis. See docs/experiment.md for units, evidence and limitations.
//! Index order stays private. The validated catalogue supplies every stoichiometric coefficient.
use crate::{
    Stage,
    carbon::{Partition, RS},
};

// The last block is the signed inventory of the reservoirs. All other rows are finite.
// Each chemical potential is relative to the reference state, in RT, before electrical work.
// Offsets are constructed test inputs, not formation energies for yeast.
macro_rules! pools {
    ($($id:ident => ($label:literal, $initial:expr, $potential:expr)),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        pub(super) enum Pool { $($id),+ }
        pub(super) const POOLS: &[Pool] = &[$(Pool::$id),+];
        impl Pool {
            pub(super) fn label(self) -> &'static str {
                match self { $(Self::$id => $label),+ }
            }
            fn reference(self) -> (f64, f64) {
                match self { $(Self::$id => ($initial, $potential)),+ }
            }
        }
    };
}

pools! {
    Glucose => ("Glc.c", 0.03, 1020.0),
    G6p => ("G6P.c", 8.146, 1038.0),
    F6p => ("F6P.c", 1.40, 1036.0),
    Fbp => ("FBP.c", 0.616, 1054.0),
    Dhap => ("DHAP.c", 0.364, 527.0),
    Gap => ("GAP.c", 0.2, 525.0),
    Bpg => ("BPG.c", 0.15, 456.0),
    Pg3 => ("PG3.c", 0.740, 430.0),
    Pg2 => ("PG2.c", 0.370, 428.0),
    Pep => ("PEP.c", 1.978, 426.0),
    Pyruvate => ("Pyr.c", 0.607, 400.0),
    Aldehyde => ("Ald.c", 0.2, 390.0),
    Ethanol => ("EtOH.c", 1.0, 450.0),
    Co2 => ("CO2.c", 0.6, 1.0),
    Phosphate => ("Pi.c", 12.0, 0.0),
    Atp => ("ATP.c", 7.433, 22.0),
    Adp => ("ADP.c", 1.64455, 0.0),
    Amp => ("AMP.c", 0.2751, -22.0),
    Nad => ("NADox.c", 2.635, 0.0),
    Nadh => ("NADH.c", 0.112, 65.0),
    PyruvateM => ("Pyr.m", 0.15, 400.0),
    Coa => ("CoA.m", 0.6, 0.0),
    Acetyl => ("AcCoA.m", 0.15, 323.0),
    Co2M => ("CO2.m", 0.30, 2.0),
    OaaM => ("OAA.m", 0.2, 0.0),
    Citrate => ("Cit.m", 13.0, 319.0),
    Isocitrate => ("Icit.m", 3.55, 314.0),
    AkgM => ("AKG.m", 0.8, 240.0),
    Succinyl => ("SucCoA.m", 0.2, 166.0),
    Succinate => ("Succ.m", 0.832, 142.0),
    FumarateM => ("Fum.m", 0.518 - 0.2, 80.0),
    MalateM => ("Mal.m", 7.415, 74.0),
    AtpM => ("ATP.m", 0.8, 19.48),
    AdpM => ("ADP.m", 0.277, 0.0),
    PhosphateM => ("Pi.m", 2.0, 0.0),
    NadM => ("NADox.m", 1.0, 0.0),
    NadhM => ("NADH.m", 0.060, 68.0),
    Quinone => ("Q.i", 0.6, 0.0),
    Quinol => ("QH2.i", 0.4, 58.0),
    Oxidized => ("CytO.p", 0.5, 0.0),
    Reduced => ("CytR.p", 0.5, 20.0),
    Oxygen => ("O2.c", 0.40, 2.0),
    OxygenM => ("O2.m", 0.25, 1.0),
    G1p => ("G1P.c", 0.394, 1035.0),
    Utp => ("UTP.c", 0.7, 17.0),
    Udp => ("UDP.c", 0.2, 0.0),
    Udg => ("UDG.c", 3.102, 1043.0),
    Ppi => ("PPi.c", 0.15, 4.0),
    T6p => ("T6P.c", 0.210, 2075.0),
    Trehalose => ("Tre.c", 143.90, 2050.0),
    Glycogen => ("Gly.c", 50.0, 1040.0),
    Imp => ("IMP.c", 0.0341, -21.997),
    Inosine => ("Ino.c", 0.0174, -26.0),
    Hx => ("Hx.c", 0.0124, -32.0),
    R1p => ("R1P.c", 0.1, 2.0),
    R5 => ("R5.c", 0.2, 0.0),
    Prpp => ("PRPP.c", 0.1, 24.0),
    Asp => ("Asp.c", 1.0, 100.0),
    Gtp => ("GTP.c", 0.8, 22.0),
    Gdp => ("GDP.c", 0.2, 0.0),
    ASuc => ("ASuc.c", 0.03, 100.003),
    Fumarate => ("Fum.c", 0.2, 122.0),
    Malate => ("Mal.c", 2.0, 122.0),
    Ammonium => ("NH4.c", 1.0, 0.0),
    Akg => ("AKG.c", 1.0, 90.0),
    Glu => ("Glu.c", 2.0, 150.0),
    Oaa => ("OAA.c", 0.3, 40.0),
    Nadp => ("NADPox.c", 0.1581, 0.0),
    Nadph => ("NADPH.c", 0.1813, 60.0),
    BathGlucose => ("Glc.e", 0.0, 1020.0 + std::f64::consts::LN_10),
    BathEthanol => ("EtOH.e", 0.0, 449.0),
    BathCo2 => ("CO2.e", 0.0, 0.0),
    BathOxygen => ("O2.e", 0.0, 3.0),
    Proton => ("H.c", 0.0, 0.0),
    ProtonM => ("H.m", 0.0, -0.5 * std::f64::consts::LN_10),
    Water => ("W.c", 0.0, 0.0),
    WaterM => ("W.m", 0.0, 0.0),
}

pub(super) const FINITE: usize = Pool::BathGlucose as usize;
pub(super) const COUNT: usize = POOLS.len();

impl Pool {
    pub(super) fn potential(self, stage: Stage) -> f64 {
        match (self, stage) {
            (Self::Amp, s) if s.reserves() => -21.997,
            _ => self.reference().1,
        }
    }

    pub(super) fn initial(self, stage: Stage) -> f64 {
        use Pool::*;
        let original = self.reference().0;
        match (self, stage) {
            (Atp | Adp | Nad | Nadh | Pyruvate, Stage::M1) => {
                let other = match self {
                    Atp => AtpM,
                    Adp => AdpM,
                    Nad => NadM,
                    Nadh => NadhM,
                    _ => PyruvateM,
                };
                original + other.reference().0
            }
            (_, Stage::M1) if (self as usize) >= PyruvateM as usize => 0.0,
            (_, Stage::M2) if (self as usize) >= G1p as usize => 0.0,
            _ => original,
        }
    }
}

/// Reference turnover in µmol per gram dry biomass per second. Net fixes
/// the initial *signed* flux, Exchange fixes a one-way rate at equilibrium.
#[derive(Clone, Copy, Debug)]
pub(super) enum Turnover {
    Net(f64),
    Exchange(f64),
}

/// Joint sensitivity cases, not fitted probability draws. Rebalance each
/// control independently before applying its identical perturbation.
#[derive(Clone, Copy, Debug, Default, serde::Serialize, serde::Deserialize)]
pub(super) enum Allocation {
    Low,
    #[default]
    Reference,
    High,
}

impl Allocation {
    pub(super) fn factor(self) -> f64 {
        match self {
            Self::Low => 0.5,
            Self::Reference => 1.0,
            Self::High => 1.5,
        }
    }

    pub(super) fn initial(self, stage: Stage) -> [f64; COUNT] {
        let mut y = std::array::from_fn(|i| POOLS[i].initial(stage));
        for (c, m) in [
            (Pool::Atp, Pool::AtpM),
            (Pool::Adp, Pool::AdpM),
            (Pool::Nadh, Pool::NadhM),
        ] {
            let delta = y[m as usize] * (self.factor() - 1.0);
            y[c as usize] -= delta;
            y[m as usize] += delta;
        }
        y[Pool::Phosphate as usize] *= self.factor();
        y
    }
}

pub(super) struct Reference {
    pub(super) rates: Vec<(&'static str, Turnover)>,
    pub(super) partition: Option<Partition>,
}

pub(super) fn pathways(stage: Stage, allocation: Allocation) -> Result<Reference, crate::Error> {
    let partition = stage
        .carbon_partition()
        .then(|| RS.partition())
        .transpose()?;
    use Turnover::*;
    let glucose = partition.map_or(RS.glucose, |p| p.glycolysis) / 3.6;
    let oxidative = if stage == Stage::M1 {
        0.0
    } else if let Some(p) = partition {
        p.oxidative_pyruvate / 3.6
    } else {
        RS.oxygen / (3.6 * 3.0)
    };
    let decarboxylation = 2.0 * glucose - oxidative;
    let additional_nadh = partition.map_or(0.0, |p| p.residual_aldehyde / 3.6);
    let (tre, glycogen, salvage) = if stage.reserves() {
        (
            0.03 * allocation.factor(),
            0.02 * allocation.factor(),
            0.001,
        )
    } else {
        (0.0, 0.0, 0.0)
    };
    let mut flux = vec![
        ("G00", Net(RS.glucose / 3.6)),
        ("G01", Net(glucose + 2.0 * tre)),
        ("G02", Net(glucose)),
        ("G03", Net(glucose)),
        ("G04", Net(glucose)),
        ("G05", Net(glucose)),
        ("F01", Net(decarboxylation)),
        ("F02", Net(decarboxylation)),
        ("E05", Net(decarboxylation)),
        ("E04", Net(decarboxylation + 3.0 * oxidative)),
    ];
    if partition.is_some() {
        flux.retain(|(id, _)| !matches!(*id, "F02" | "E05"));
    }
    for id in ["G06", "G07", "G08", "G09", "G10"] {
        flux.push((id, Net(2.0 * glucose)));
    }
    let mut demand = 2.0 * glucose - 3.0 * tre - glycogen - 2.0 * salvage;
    if stage != Stage::M1 {
        let p = oxidative;
        for id in [
            "T01", "T02", "T03", "T04", "T05", "T06", "T07", "T08", "T09", "T10",
        ] {
            flux.push((id, Net(p)));
        }
        // 36 pumped charge equivalents per oxidized pyruvate.
        // Reserve two for leak, one for exporting substrate-level ATP.
        // Each extra cytosolic NADH contributes six charge equivalents.
        let rotations = (33.0 * p + 6.0 * additional_nadh) / 13.0;
        let oxygen = 3.0 * p + 0.5 * additional_nadh;
        let delivery = 3.0 * rotations + p;
        demand += delivery;
        flux.extend([
            ("W01", Net(4.0 * p)),
            ("W02", Net(p + additional_nadh)),
            ("W03", Net(6.0 * p + additional_nadh)),
            ("W04", Net(oxygen)),
            ("W05", Net(rotations)),
            ("W06", Net(delivery)),
            ("W07", Net(delivery)),
            ("W08", Net(2.0 * p)),
            ("E01", Net(oxygen)),
            ("E02", Net(oxygen)),
            ("E03", Net(3.0 * p)),
        ]);
    }
    if stage.reserves() {
        flux.extend([
            ("S01", Net(tre)),
            ("S02", Net(tre + glycogen)),
            ("S03", Net(tre)),
            ("S04", Net(tre)),
            ("S05", Net(tre)),
            ("S06", Net(glycogen)),
            ("S07", Net(glycogen)),
            ("S08", Net(tre + glycogen)),
            ("S09", Net(tre + glycogen + salvage)),
            ("R01", Net(-salvage)),
            ("R02", Exchange(0.012)),
            ("R03", Net(salvage)),
            ("R04", Net(salvage)),
            ("R05", Net(salvage)),
            ("R06", Net(salvage)),
            ("R07", Net(salvage)),
            ("R08", Exchange(0.005)),
            ("R09", Exchange(0.04)),
            ("R10", Exchange(0.005)),
            ("N05", Exchange(0.012)),
            ("N06", Exchange(0.01)),
            ("N07", Exchange(0.01)),
        ]);
    } else {
        flux.push(("R01", Exchange(0.35)));
    }
    flux.push(("D03", Net(demand)));
    Ok(Reference {
        rates: flux,
        partition,
    })
}
