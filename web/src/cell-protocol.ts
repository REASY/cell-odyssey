import { z } from 'zod';
import { display } from './space/projection';
import { REVISION, END, BATCH } from './protocol';

export const experiment = z.enum(['control', 'interruption', 'starvation', 'refeed']);
const sequence = z.int().positive();
export const cellRequest = z.strictObject({
  v: z.literal(1),
  revision: z.literal(REVISION),
  sequence,
  model: z.enum(['reference', 'regulated', 'scene']),
  experiment,
});

const amount = z.number().nonnegative();
const seconds = z.int().min(0).max(END);
const voxels = z.array(amount).length(27);
const signal = amount.max(1);
const regulation = z
  .object({
    pma1_signal: signal,
    v_atpase_assembly_signal: signal,
    snf1: signal,
    pka: signal,
    torc1: signal,
    matrix_ph: z.number(),
    proton_motive_mv: z.number(),
    oxygen_reduced_umol_g0: z.number(),
    nadh_oxidized_umol_g0: z.number(),
    ribosomes_occupied: amount,
    ribosomes_free: amount,
    motors_busy: amount,
    motors_free: amount,
    fields: z.strictObject({ glucose_umol_g0: voxels, oxygen_umol_g0: voxels }),
    purines_umol_g0: z.object({
      adenylates: amount,
      imp: amount,
      inosine: amount,
      hypoxanthine: amount,
    }),
  })
  .refine(
    (s) =>
      Math.abs(s.ribosomes_occupied + s.ribosomes_free - 200000) < 1e-6 &&
      Math.abs(s.motors_busy + s.motors_free - 512) < 1e-6,
  );
const frame = z.object({
  regulation: regulation.optional(),
  chemistry_per_initial_g: z.object({
    seconds,
    membrane_mv: z.number(),
    glucose_umol_l: amount,
    rna_adenylate_umol_g: amount,
  }),
  atp_umol_per_current_g: amount,
  observed_atp_umol_g: amount.nullable(),
  cytosolic_ph: z.number().min(4).max(9),
  vacuolar_ph: z.number().min(3).max(9),
  glucose_outer_middle_inner_umol_g0: z.tuple([amount, amount, amount]),
  synthase_atp_umol_g0: z.number(),
  exchanged_atp_umol_g0: z.number(),
  atp_balance_umol_g0: z.object({
    glycolytic_investment: z.number(),
    glycolytic_payoff: z.number(),
  }),
  work_atp_umol_g0: z.object({
    pma1: amount,
    v_atpase: amount,
    motor: amount,
    translation: amount,
  }),
  receiver_umol_c_g0: z.object({ damaged_protein: amount }),
  fused_umol_c_g0: amount,
  dry_mass_pg: amount.positive(),
  turgor_mpa: amount,
  volume_fl: amount.positive(),
  bud_fl: amount.positive(),
  replication_fraction: amount.max(1),
  checkpoints: z.strictObject({
    replication_complete: z.boolean(),
    sufficient_incorporation: z.boolean(),
    bud_expanded: z.boolean(),
    membrane_supplied: z.boolean(),
    energy_available: z.boolean(),
  }),
});
const study = z
  .object({
    schema: z.enum(['vita.cell.v1', 'vita.regulated.v1']),
    revision: z.literal(REVISION),
    experiment,
    samples: z
      .array(frame)
      .min(2)
      .max(END + 1),
    outcome: z.object({
      division_observed: z.boolean(),
      first_nonnegative_matrix_mv_s: seconds.nullable(),
      atp_mae_umol_g: amount.nullable(),
    }),
  })
  .refine(({ samples, schema }) =>
    samples.every((s) => Boolean(s.regulation) === (schema === 'vita.regulated.v1')),
  )
  .refine(({ samples }) =>
    samples.every((s, i) =>
      i === 0
        ? s.chemistry_per_initial_g.seconds === 0
        : s.chemistry_per_initial_g.seconds > samples[i - 1]!.chemistry_per_initial_g.seconds,
    ),
  );
export type CellStudy = z.infer<typeof study>;
const issue = z.strictObject({ code: z.string().max(100), detail: z.string().max(4096) });
const pair = z.tuple([amount, amount]).refine(([lo, hi]) => lo <= hi);
const population = z.strictObject({
  schema: z.literal('vita.population.v1'),
  backend: z.enum(['cpu', 'webgpu']),
  cells: z.literal(1024),
  steps: z.literal(128),
  start_s: z.literal(80),
  duration_s: z.literal(0.128),
  max_scaled_difference: amount.max(0.00008),
  glucose_umol_g0_range: pair,
  oxygen_umol_g0_range: pair,
  mean_glucose_umol_g0: amount,
  mean_oxygen_umol_g0: amount,
});
const lineageTime = z.int().nonnegative();
const birth = z.looseObject({
  id: z.int().positive(),
  generation: z.int().min(0).max(3),
  seconds: lineageTime,
  body: z.looseObject({ carbon_fmol: amount.positive() }),
});
const lineage = z.looseObject({
  schema: z.literal('vita.lineage.v1'),
  revision: z.literal(REVISION),
  founder_separation_s: seconds,
  cycles: z
    .array(
      z
        .looseObject({
          birth,
          start_s: lineageTime,
          replication_complete_s: lineageTime,
          division_s: lineageTime,
        })
        .refine(
          (c) =>
            c.birth.seconds < c.start_s &&
            c.start_s < c.replication_complete_s &&
            c.replication_complete_s < c.division_s,
        ),
    )
    .length(7),
  final_generation: z.array(birth).length(8),
  carbon_residual_fmol: z.number().min(-1e-8).max(1e-8),
});
export type Lineage = z.infer<typeof lineage>;

export type Condition = z.infer<typeof experiment>;
const cycle = z
  .object({
    birth,
    start_s: lineageTime,
    replication_complete_s: lineageTime,
    division_s: lineageTime,
    bud_volume_fl: amount.positive(),
    mother: z.int().positive(),
    daughter: z.int().positive(),
    growth: z
      .array(
        z.strictObject({
          seconds: lineageTime,
          carbon_fmol: amount.positive(),
          bud_carbon_fmol: amount,
          replication_fraction: signal,
          construction_atp_fmol: amount,
        }),
      )
      .min(1)
      .max(2880),
  })
  .refine(
    (c) =>
      c.birth.seconds < c.start_s &&
      c.start_s < c.replication_complete_s &&
      c.replication_complete_s < c.division_s &&
      c.growth.at(-1)!.seconds === c.division_s &&
      c.growth.at(-1)!.bud_carbon_fmol > 0 &&
      c.mother === 2 * c.birth.id &&
      c.daughter === c.mother + 1 &&
      c.growth.every(
        (g, i) =>
          g.seconds === c.birth.seconds + 60 * (i + 1) &&
          g.bud_carbon_fmol < g.carbon_fmol &&
          g.bud_carbon_fmol > 0 === g.seconds >= c.start_s &&
          (g.seconds < c.replication_complete_s || g.replication_fraction > 0.999999),
      ),
  );
export type SceneCycle = z.infer<typeof cycle>;
const tree = lineage
  .extend({ cycles: z.array(cycle).length(7) })
  .refine(({ cycles }) =>
    cycles.every(
      (c, i) =>
        c.birth.id === i + 1 &&
        c.birth.seconds === (i === 0 ? 0 : cycles[Math.floor((i - 1) / 2)]!.division_s),
    ),
  );
const packets = z
  .strictObject({
    fused: amount,
    docked_end: amount,
    transit_end: amount,
    packed: amount.max(Number.MAX_SAFE_INTEGER),
  })
  .refine(
    (p) =>
      p.fused <= p.docked_end &&
      p.docked_end <= p.transit_end &&
      p.transit_end <= p.packed &&
      p.packed - p.fused <= 4096,
  );
const sceneFrame = z
  .strictObject({
    state: frame.extend({
      regulation: regulation.safeExtend({
        glucose_uptake_umol_g0: z.number(),
        oxygen_uptake_umol_g0: z.number(),
      }),
      chemistry_per_initial_g: frame.shape.chemistry_per_initial_g.extend({
        energy_charge: signal,
        nadh_umol_g: amount,
      }),
      receiver_umol_c_g0: frame.shape.receiver_umol_c_g0.extend({
        active_protein: amount,
        golgi: amount,
        transit: amount,
        docked: amount,
      }),
      work_atp_umol_g0: frame.shape.work_atp_umol_g0.extend({
        total_d03: amount,
        repair: amount,
        replication: amount,
        secretion: amount,
        maintenance: amount,
      }),
      turnover_umol_c_g0: amount,
      recycled_umol_c_g0: amount,
      adaptation: signal,
      added_membrane_um2: amount,
      plasma_mv: z.number(),
      vacuole_mv: z.number(),
      repaired_umol_c_g0: amount,
    }),
    rates_umol_g0_s: z.array(z.number()).min(1).max(128),
    packets,
    turnover_umol_g0: z.array(amount).min(1).max(128),
    pyruvate_import_umol_g0: z.number(),
    separated: z.boolean(),
    finished: z.boolean(),
    lineage: tree.optional(),
  })
  .refine(
    (f) =>
      f.state.bud_fl < f.state.volume_fl &&
      f.separated === Object.values(f.state.checkpoints).every(Boolean) &&
      f.finished === (f.separated || f.state.chemistry_per_initial_g.seconds === END) &&
      Math.abs(
        f.state.regulation.motors_busy - 2 * (f.packets.transit_end - f.packets.docked_end),
      ) < 1e-6,
  );
export type SceneFrame = z.infer<typeof sceneFrame>;
export const sceneResponse = z.discriminatedUnion('kind', [
  cellRequest.extend({
    model: z.literal('scene'),
    kind: z.literal('scene'),
    manifest: display.optional(),
    offset: seconds,
    frames: z.array(sceneFrame).min(1).max(BATCH),
  }),
  cellRequest.extend({ model: z.literal('scene'), kind: z.literal('failure'), ...issue.shape }),
]);
export const cellResponse = z.discriminatedUnion('kind', [
  cellRequest.extend({
    kind: z.literal('result'),
    json: z.string().max(2_000_000),
    lineage: lineage.optional(),
    population: population.optional(),
    recovery: issue.optional(),
    software: z.boolean().optional(),
  }),
  cellRequest.extend({
    kind: z.literal('failure'),
    code: z.string().max(100),
    detail: z.string().max(4096),
  }),
]);

export function decodeCell(raw: string) {
  const report: unknown = JSON.parse(raw);
  const parsed = study.parse(report);
  return { parsed, report: report as Record<string, unknown> };
}
