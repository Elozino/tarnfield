import { z } from 'zod';
import { ReasonSchema } from './common.js';

export const BusinessClassSchema = z.enum([
  'office',
  'retail',
  'warehouse',
  'self_storage',
  'light_manufacturing',
  'printing',
  'machine_shop',
  'cold_storage',
  'hospitality',
  'food_processing',
  'explosives',
  'chemical_manufacturing',
  'unknown',
]);
export const BusinessClass = BusinessClassSchema.enum;
export type BusinessClass = z.infer<typeof BusinessClassSchema>;

export const AppetiteSchema = z.enum(['wanted', 'borderline', 'declined']);
export const Appetite = AppetiteSchema.enum;
export type Appetite = z.infer<typeof AppetiteSchema>;

const money = z.number().positive().max(1_000_000_000);

export const RulesSchema = z
  .object({
    classes: z.array(
      z.object({
        id: BusinessClassSchema,
        label: z.string().min(1),
        appetite: AppetiteSchema,
        /** Stand-in rates, used only for the indicative premium. */
        propertyRatePer100: z.number().min(0).max(100),
        liabilityRatePer1000: z.number().min(0).max(100),
      }),
    ),
    maxBuildingAgeYears: z.number().int().min(1).max(300),
    repeatedClaimsCount: z.number().int().min(1).max(50),
    claimsWindowYears: z.number().int().min(1).max(20),
    valueMismatchPercent: z.number().min(0).max(50),
    /** The most annual premium each role can approve. The board has no limit. */
    premiumLimits: z.object({ underwriter: money, manager: money, cuo: money }),
    /** Optional second limit, on what the property is worth. Off when null. */
    insuredValueLimit: money.nullable(),
  })
  .refine(({ premiumLimits: l }) => l.underwriter < l.manager && l.manager < l.cuo, {
    message: 'Each premium limit must be higher than the one before it.',
    path: ['premiumLimits'],
  })
  .refine((r) => new Set(r.classes.map((c) => c.id)).size === BusinessClassSchema.options.length, {
    message: 'Every business type must appear once.',
    path: ['classes'],
  });
export type Rules = z.infer<typeof RulesSchema>;

const cls = (id: BusinessClass, label: string, appetite: Appetite, p: number, l: number) => ({
  id,
  label,
  appetite,
  propertyRatePer100: p,
  liabilityRatePer1000: l,
});

export const DEFAULT_RULES: Rules = {
  classes: [
    cls('office', 'Offices', 'wanted', 0.12, 0.6),
    cls('retail', 'Retail', 'wanted', 0.18, 1.2),
    cls('warehouse', 'Warehousing and distribution', 'wanted', 0.2, 0.9),
    cls('self_storage', 'Self storage', 'wanted', 0.15, 0.8),
    cls('light_manufacturing', 'Light manufacturing', 'wanted', 0.28, 1.4),
    cls('printing', 'Commercial printing', 'wanted', 0.3, 1.3),
    cls('machine_shop', 'Machine shops', 'wanted', 0.3, 1.8),
    cls('cold_storage', 'Cold storage', 'wanted', 0.32, 1.1),
    cls('hospitality', 'Hotels', 'wanted', 0.24, 2.2),
    cls('food_processing', 'Food processing', 'wanted', 0.38, 2.0),
    cls('explosives', 'Explosives and fireworks', 'declined', 2, 12),
    cls('chemical_manufacturing', 'Chemical manufacturing', 'declined', 1.2, 8),
    cls('unknown', 'Not in the guide', 'borderline', 0.4, 2.5),
  ],
  maxBuildingAgeYears: 50,
  repeatedClaimsCount: 2,
  claimsWindowYears: 5,
  valueMismatchPercent: 1,
  premiumLimits: { underwriter: 100_000, manager: 250_000, cuo: 5_000_000 },
  insuredValueLimit: null,
};

/** `basedOn` is the version being edited, so two people cannot overwrite each other. */
export const ChangeRulesSchema = z.object({
  rules: RulesSchema,
  reason: ReasonSchema,
  basedOn: z.number().int(),
});
export type ChangeRulesInput = z.infer<typeof ChangeRulesSchema>;

export interface RulesView {
  rules: Rules;
  version: number;
  history: { version: number; reason: string; author: string; createdAt: string }[];
}
