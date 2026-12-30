import { z } from 'zod';

export const IdSchema = z.uuid('This link does not lead to a submission.');

/** Why a person did something. Always asked for, and always kept. */
export const ReasonSchema = z
  .string()
  .trim()
  .min(10, 'Give a reason of at least 10 characters.')
  .max(4000);
