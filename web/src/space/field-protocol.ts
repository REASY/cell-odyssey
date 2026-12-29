import { z } from 'zod';

export const controls = z.strictObject({
  transport: z.boolean(),
  pulse: z.boolean(),
  processing: z.boolean(),
});
export const count = z.int().min(1).max(64);
const index = z.int().min(0).max(0xffff_ffff);
const amount = z.number().nonnegative();
const diagnostics = z.strictObject({
  substrate: amount,
  bound: amount,
  product: amount,
  initial: amount,
  netIn: z.number(),
  residual: z.number(),
  maxGpuError: amount,
});
export const report = diagnostics.extend({ steps: index });

export const request = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('load'), sequence: z.literal(0) }),
  z.strictObject({
    op: z.literal('advance'),
    sequence: index,
    start: index,
    steps: count,
    reset: z.boolean(),
    controls,
  }),
]);

const vector = z
  .instanceof(Float32Array)
  .refine((a) => a.buffer instanceof ArrayBuffer && a.buffer.byteLength === a.byteLength);
const mobile = {
  steps: index,
  sequence: index,
  diagnostics,
  backend: z.enum(['cpu', 'webgpu']),
  fallbackReason: z.string().nullable(),
  substrate: vector,
  bound: vector,
  product: vector,
};
export const response = z.discriminatedUnion('kind', [
  z.strictObject({
    ...mobile,
    kind: z.literal('ready'),
    positions: vector,
    sites: vector,
    inlet: z
      .instanceof(Uint8Array)
      .refine((a) => a.buffer instanceof ArrayBuffer && a.byteLength === a.buffer.byteLength),
    bath: z.strictObject({ high: amount, low: amount }),
  }),
  z.strictObject({ ...mobile, kind: z.literal('advanced') }),
  z.strictObject({
    kind: z.literal('failure'),
    sequence: index,
    steps: index,
    code: z.string().min(1).max(64),
    detail: z.string().max(4096),
  }),
]);
export type FieldRequest = z.infer<typeof request>;
export type FieldResponse = z.infer<typeof response>;
