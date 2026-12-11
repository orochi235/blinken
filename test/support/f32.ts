/** `p` with every number rounded to f32, as a shader patch holds its parameters. */
export const f32 = <T>(p: T): T =>
  Object.fromEntries(
    Object.entries(p as object).map(([k, v]) => [k, typeof v === 'number' ? Math.fround(v) : v]),
  ) as T;
