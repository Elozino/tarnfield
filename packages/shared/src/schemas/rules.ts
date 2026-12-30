import { z } from 'zod';
import { STATE_NAMES } from '../states.js';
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

export const BuildingTypeSchema = z.enum(['steel', 'concrete', 'masonry', 'wood']);
export const BuildingType = BuildingTypeSchema.enum;
export type BuildingType = z.infer<typeof BuildingTypeSchema>;

export const StateSchema = z.string().regex(/^[A-Z]{2}$/);

/** The appetite guide and the approval limits. Tarnfield updates its guide every quarter. */
export const RulesSchema = z
  .object({
    classes: z.array(
      z.object({ id: BusinessClassSchema, label: z.string().min(1), appetite: AppetiteSchema }),
    ),
    buildingTypes: z.array(
      z.object({ id: BuildingTypeSchema, label: z.string().min(1), isAccepted: z.boolean() }),
    ),
    /** States where Tarnfield accepts buildings. */
    states: z.array(StateSchema).min(1, 'Accept at least one state.'),
    maxBuildingAgeYears: z.number().int().min(1).max(300),
    repeatedClaimsCount: z.number().int().min(1).max(50),
    claimsWindowYears: z.number().int().min(1).max(20),
    valueMismatchPercent: z.number().min(0).max(50),
    /** The most total insured value each role can quote. The chief has no limit. */
    insuredValueLimits: z.object({ underwriter: money, senior: money }),
  })
  .refine(({ insuredValueLimits: { underwriter, senior } }) => underwriter < senior, {
    message: 'The senior underwriter’s limit must be higher than the underwriter’s.',
    path: ['insuredValueLimits'],
  })
  .refine(({ classes }) => hasEach(classes, BusinessClassSchema.options), {
    message: 'Every business type must appear once.',
    path: ['classes'],
  })
  .refine(({ buildingTypes }) => hasEach(buildingTypes, BuildingTypeSchema.options), {
    message: 'Every building type must appear once.',
    path: ['buildingTypes'],
  });
export type Rules = z.infer<typeof RulesSchema>;

const hasEach = (rows: { id: string }[], ids: readonly string[]) =>
  rows.length === ids.length && new Set(rows.map(({ id }) => id)).size === ids.length;

const business = (id: BusinessClass, label: string, appetite: Appetite) => ({
  id,
  label,
  appetite,
});

/** The approval limits come from the client. The rest is our stand-in for its 22-page guide. */
export const DEFAULT_RULES: Rules = {
  classes: [
    business('office', 'Offices', 'wanted'),
    business('retail', 'Retail', 'wanted'),
    business('warehouse', 'Warehousing and distribution', 'wanted'),
    business('self_storage', 'Self storage', 'wanted'),
    business('light_manufacturing', 'Light manufacturing', 'wanted'),
    business('printing', 'Commercial printing', 'wanted'),
    business('machine_shop', 'Machine shops', 'wanted'),
    business('cold_storage', 'Cold storage', 'wanted'),
    business('hospitality', 'Hotels', 'wanted'),
    business('food_processing', 'Food processing', 'wanted'),
    business('explosives', 'Explosives and fireworks', 'declined'),
    business('chemical_manufacturing', 'Chemical manufacturing', 'declined'),
    business('unknown', 'Not in the guide', 'borderline'),
  ],
  buildingTypes: [
    { id: 'steel', label: 'Steel', isAccepted: true },
    { id: 'concrete', label: 'Concrete', isAccepted: true },
    { id: 'masonry', label: 'Masonry', isAccepted: true },
    { id: 'wood', label: 'Wood frame', isAccepted: false },
  ],
  // Every state but those with the most wind and wildfire losses, and the two far away.
  states: Object.keys(STATE_NAMES).filter(
    (state) => !['AK', 'CA', 'FL', 'HI', 'LA'].includes(state),
  ),
  maxBuildingAgeYears: 50,
  repeatedClaimsCount: 2,
  claimsWindowYears: 5,
  valueMismatchPercent: 1,
  insuredValueLimits: { underwriter: 10_000_000, senior: 50_000_000 },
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
