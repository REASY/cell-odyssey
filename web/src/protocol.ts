import { z } from 'zod';

export const END = 540;
export const BATCH = 8;
export const REVISION = 'r1-f1-v1';
const ILLUSTRATIVE = 'r1-f1-illustrative-v1';
const CARBON = 'r1-f1-carbon-v1';
const TURNOVER = 'r1-f1-turnover-v1';
const SUPPLY = 'r1-f1-supply-v1';
const ONSET = 'r1-f1-onset-v1';
const LOWER = 'r1-f1-lower-v1';
const legacyStage = z.enum(['m1', 'm2', 'm3']);
export const STAGE = z.enum([...legacyStage.options, 'm5', 'm6', 'm7', 'm8', 'm9']);
export type Stage = z.infer<typeof STAGE>;
export function hypothesis(stage: Stage) {
  if (stage === 'm9') return LOWER;
  if (stage === 'm8') return ONSET;
  if (stage === 'm7') return SUPPLY;
  if (stage === 'm6') return TURNOVER;
  return stage === 'm5' ? CARBON : ILLUSTRATIVE;
}
export function illustrative(stage: Stage) {
  return hypothesis(stage) === ILLUSTRATIVE;
}
const model = {
  stage: STAGE,
  hypothesis: z.enum([ILLUSTRATIVE, CARBON, TURNOVER, SUPPLY, ONSET, LOWER]),
};
function compatible(data: { stage: Stage; hypothesis: string }) {
  return data.hypothesis === hypothesis(data.stage);
}
export const channels = {
  atp: 'ATP',
  adp: 'ADP',
  amp: 'AMP',
  adenylates: 'Total adenylates',
  energy_charge: 'Energy charge',
} as const;
export type Channel = keyof typeof channels;
const seconds = z.int().min(0).max(END).brand<'AcceptedSeconds'>();
const amounts = {
  seconds,
  atp: z.number().nonnegative(),
  adp: z.number().nonnegative(),
  amp: z.number().nonnegative(),
  adenylates: z.number().positive(),
  energy_charge: z.number().min(0).max(1),
};
export const observation = z.object({
  ...amounts,
  replicates: z.array(z.string().max(16)).min(1).max(32),
  archived_sum: z.number().nullable(),
  archived_charge: z.number().nullable(),
});
export const observations = z.array(observation).length(19);
export type Observation = z.infer<typeof observation>;
export const sample = z.strictObject({
  ...amounts,
  glucose_umol_l: z.number().nonnegative(),
  oxygen_used: z.number(),
  ethanol: z.number(),
  membrane_mv: z.number().nullable(),
  restart: z.boolean(),
});
const turnoverSample = sample.extend({
  rna_adenylate_umol_g: z.number().nonnegative(),
  purine_balance_error_umol_g: z.number().finite(),
});
const supplySample = turnoverSample.extend({
  net_atp_supply_umol_g_s: z.number().finite(),
  cytosolic_pi_umol_g: z.number().nonnegative(),
  nadh_umol_g: z.number().nonnegative(),
});
const onsetSample = supplySample.extend({
  glucose_uptake_umol_g_s: z.number().finite(),
  g6p_umol_g: z.number().nonnegative(),
  fbp_umol_g: z.number().nonnegative(),
  pyruvate_umol_g: z.number().nonnegative(),
});
const lowerSample = onsetSample.extend({
  pg_umol_g: z.number().nonnegative(),
  pep_umol_g: z.number().nonnegative(),
  pgk_umol_g_s: z.number().finite(),
  pyk_umol_g_s: z.number().finite(),
  pyruvate_consumption_umol_g_s: z.number().finite(),
  nadh_production_umol_g_s: z.number().finite(),
  nadh_oxidation_umol_g_s: z.number().finite(),
});
function paired<T extends z.ZodType>(schema: T) {
  return z.strictObject({ interruption: schema, control: schema });
}
function sameTime({
  interruption,
  control,
}: {
  interruption: z.infer<typeof sample>;
  control: z.infer<typeof sample>;
}) {
  return interruption.seconds === control.seconds;
}
const commonPair = paired(sample).refine(sameTime, 'Different simulation times');
const turnoverPair = paired(turnoverSample).refine(sameTime, 'Different simulation times');
const supplyPair = paired(supplySample).refine(sameTime, 'Different simulation times');
const onsetPair = paired(onsetSample).refine(sameTime, 'Different simulation times');
const lowerPair = paired(lowerSample).refine(sameTime, 'Different simulation times');
export function pairFor(stage: Stage) {
  if (stage === 'm9') return lowerPair;
  if (stage === 'm8') return onsetPair;
  if (stage === 'm7') return supplyPair;
  return stage === 'm6' ? turnoverPair : commonPair;
}
const pair = z.union([commonPair, turnoverPair, supplyPair, onsetPair, lowerPair]);
export type Pair = z.infer<typeof pair>;
export function isLower(row: Pair): row is z.infer<typeof lowerPair> {
  return 'pg_umol_g' in row.interruption;
}
export function isOnset(row: Pair): row is z.infer<typeof onsetPair | typeof lowerPair> {
  return 'glucose_uptake_umol_g_s' in row.interruption;
}
function matchingPair(stage: Stage, row: Pair) {
  // The strict union guarantees identical fields on both arms.
  if (isLower(row)) return stage === 'm9';
  if (isOnset(row)) return stage === 'm8';
  if ('net_atp_supply_umol_g_s' in row.interruption) return stage === 'm7';
  if ('rna_adenylate_umol_g' in row.interruption) return stage === 'm6';
  return pairFor(stage) === commonPair;
}
const token = z.string().min(1).max(65536);
// M1–M3 originally stored their hypothesis only inside the two Rust records.
// Preserve that wire format and require an explicit tag on subsequent envelopes.
const checkpoints = { seconds, interruption: token, control: token };
export const saved = z.discriminatedUnion('stage', [
  z.strictObject({ ...checkpoints, stage: legacyStage }),
  z.strictObject({ ...checkpoints, stage: z.literal('m5'), hypothesis: z.literal(CARBON) }),
  z.strictObject({ ...checkpoints, stage: z.literal('m6'), hypothesis: z.literal(TURNOVER) }),
  z.strictObject({ ...checkpoints, stage: z.literal('m7'), hypothesis: z.literal(SUPPLY) }),
  z.strictObject({ ...checkpoints, stage: z.literal('m8'), hypothesis: z.literal(ONSET) }),
  z.strictObject({ ...checkpoints, stage: z.literal('m9'), hypothesis: z.literal(LOWER) }),
]);
export type Saved = z.infer<typeof saved>;

const id = z.int().nonnegative();
const header = {
  v: z.literal(1),
  run: z.uuid().brand<'RunId'>(),
  generation: id.brand<'Generation'>(),
  sequence: id.brand<'RequestSequence'>(),
};
export const operation = z.enum(['load', 'advance', 'step', 'pause', 'save', 'restore', 'cancel']);
const commandBase = z.strictObject({ ...header, ack: seconds.nullable() });
export const command = z.discriminatedUnion('op', [
  commandBase.extend({ op: z.literal('load'), stage: STAGE }),
  commandBase.extend({ op: z.literal('restore'), data: saved }),
  commandBase.extend({ op: z.enum(['advance', 'step', 'pause', 'save', 'cancel']) }),
]);
export type Command = z.infer<typeof command>;

// Each slot carries the two latest five-channel points and a byte per validity flag.
export const fields = Object.keys(channels) as Channel[];
export const layout = 'r1-f32-atp-adp-amp-sum-charge-x2-v1';
const WIDTH = 2 * fields.length;
export const SIZE = WIDTH * (Float32Array.BYTES_PER_ELEMENT + 1);
export function pack(buffer: ArrayBuffer, row: Pair): void {
  const values = new Float32Array(buffer, 0, WIDTH);
  const mask = new Uint8Array(buffer, values.byteLength);
  let i = 0;
  for (const arm of [row.interruption, row.control]) {
    for (const field of fields) {
      values[i] = arm[field];
      mask[i] = Number.isFinite(values[i]) ? 1 : 0;
      i++;
    }
  }
}
export const picture = z.object({ op: z.literal('display') });
const slot = {
  slot: z.int().min(0).max(2),
  layout: z.literal(layout),
  buffer: z.instanceof(ArrayBuffer).refine((b) => b.byteLength === SIZE),
};
export const release = z.strictObject({ ...header, op: z.literal('release'), ...slot });
export const display = z
  .strictObject({
    ...header,
    op: z.literal('display'),
    ...slot,
    seconds,
    ...model,
  })
  .refine(compatible, 'Display hypothesis differs from stage')
  .refine((frame) => {
    const values = new Float32Array(frame.buffer, 0, WIDTH);
    const mask = new Uint8Array(frame.buffer, values.byteLength);
    return mask.every((m, i) => m === 0 || (m === 1 && Number.isFinite(values[i])));
  });
export type Display = z.infer<typeof display>;
export const response = z.discriminatedUnion('kind', [
  z
    .strictObject({
      ...header,
      op: operation,
      kind: z.literal('result'),
      ...model,
      records: z.array(pair).max(BATCH),
      status: z.enum(['ready', 'running', 'paused', 'complete', 'cancelled']),
      observations: observations.optional(),
      data: saved.optional(),
      verification: z
        .object({ ok: z.literal(true) })
        .passthrough()
        .optional(),
    })
    .refine(compatible, 'Run hypothesis differs from stage')
    .refine(
      (msg) => msg.records.every((row) => matchingPair(msg.stage, row)),
      'Sample fields differ from stage',
    )
    .refine(
      (msg) => (msg.op === 'save' ? msg.data?.stage === msg.stage : msg.data === undefined),
      'Checkpoint does not match the requested run',
    ),
  z.strictObject({
    ...header,
    op: z.string().max(32),
    kind: z.literal('failure'),
    seconds: seconds.nullable(),
    code: z.string().max(100),
    detail: z.string().max(4096),
  }),
]);
export type Response = z.input<typeof response>;
export type Result = Extract<z.infer<typeof response>, { kind: 'result' }>;

export function diagnostic(cause: unknown, fallback: string) {
  let code = fallback;
  const detail = cause instanceof Error ? cause.name + ' ' + cause.message : String(cause);
  try {
    const external = z.object({ code: z.string().max(100) }).parse(JSON.parse(detail));
    code = external.code;
  } catch {
    /* A JS exception or transport failure. */
  }
  return { code, detail: detail.length > 4096 ? detail.slice(0, 4080) + '… [truncated]' : detail };
}
