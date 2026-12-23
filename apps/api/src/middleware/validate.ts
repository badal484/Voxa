import type { z } from 'zod';
import { fromZodError } from '../lib/errors.js';

/** Parse untrusted input with a shared schema; throws a 422 with field errors on failure. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw fromZodError(result.error);
  return result.data;
}
