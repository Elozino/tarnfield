import { z } from 'zod';

export const CheckResultSchema = z.enum(['pass', 'refer', 'decline', 'unknown']);
export const CheckResult = CheckResultSchema.enum;
export type CheckResult = z.infer<typeof CheckResultSchema>;

export interface Check {
  id: string;
  label: string;
  result: CheckResult;
  detail: string;
}

export const FindingKindSchema = z.enum(['conflict', 'suspicious', 'note']);
export const FindingKind = FindingKindSchema.enum;
export type FindingKind = z.infer<typeof FindingKindSchema>;

export interface Finding {
  kind: FindingKind;
  summary: string;
  documentId: string;
  quote: string;
  proven: boolean;
}

/** What an agent can recommend, and what a person can decide. */
export const ActionSchema = z.enum(['quote', 'decline', 'refer']);
export const Action = ActionSchema.enum;
export type Action = z.infer<typeof ActionSchema>;
