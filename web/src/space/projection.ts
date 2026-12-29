import { z } from 'zod';
import { BATCH, response } from '../protocol';

// Only the explorer consumes this envelope. The lab's paired records and
// single-arm sample schemas remain the authorities for the accepted stocks.
export const manifest = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(64),
      equation: z.string().min(1).max(512),
    }),
  )
  .min(1)
  .max(128)
  .refine(
    (rows) => new Set(rows.map((r) => r.id)).size === rows.length,
    'Duplicate reaction identity',
  );
export const vector = z
  .instanceof(Float64Array)
  .refine(
    (values) =>
      values.buffer instanceof ArrayBuffer &&
      values.byteLength === values.buffer.byteLength &&
      values.length > 0 &&
      values.length <= 128 &&
      values.every(Number.isFinite),
    'Invalid signed reaction rates',
  );
// This split is solely for labelling the net column in the scene. The
// authoritative chemical stoichiometry remains in Rust.
const side = z.array(z.string().min(1).max(20)).min(1).max(6).readonly();
const sides = z.tuple([side, side]).readonly();
export const display = manifest.transform((rows, ctx) =>
  rows.map((row, i) => {
    const result = sides.safeParse(row.equation.split(' → ').map((s) => s.split(' + ')));
    if (!result.success) {
      ctx.addIssue({
        code: 'custom',
        path: [i, 'equation'],
        message: 'Invalid reaction labels for ' + row.id,
      });
      return z.NEVER;
    }
    return { ...row, sides: result.data };
  }),
);
export type DisplayManifest = z.output<typeof display>;
export const projection = z.strictObject({
  reply: response,
  manifest: display.optional(),
  rates: z.array(z.strictObject({ control: vector, interruption: vector })).max(BATCH),
});

export type Manifest = z.infer<typeof manifest>;
export type Projection = z.input<typeof projection>;
