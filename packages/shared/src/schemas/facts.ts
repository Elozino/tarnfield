import { z } from 'zod';
import { type BusinessClass, BusinessClassSchema } from './rules.js';

export const ScalarFieldSchema = z.enum([
  'insuredName',
  'businessDescription',
  'effectiveDate',
  'annualRevenue',
  'statedTotalValue',
  'financialTrend',
  'yearsInBusiness',
]);
export const ScalarField = ScalarFieldSchema.enum;
export type ScalarField = z.infer<typeof ScalarFieldSchema>;

export const LocationFieldSchema = z.enum([
  'address',
  'insuredValue',
  'yearBuilt',
  'construction',
  'sprinklers',
]);
export const LocationField = LocationFieldSchema.enum;
export type LocationField = z.infer<typeof LocationFieldSchema>;
export type Field = ScalarField | LocationField;

export const FIELD_LABEL: Record<Field, string> = {
  insuredName: 'Business name',
  businessDescription: 'What the business does',
  effectiveDate: 'Cover starts',
  annualRevenue: 'Annual revenue',
  statedTotalValue: 'Total value stated by the broker',
  financialTrend: 'Financial trend',
  yearsInBusiness: 'Years in business',
  address: 'Address',
  insuredValue: 'Insured value',
  yearBuilt: 'Year built',
  construction: 'Construction',
  sprinklers: 'Sprinklers',
};

export const MONEY_FIELDS: readonly Field[] = ['annualRevenue', 'statedTotalValue', 'insuredValue'];
export const NUMBER_FIELDS: readonly Field[] = [...MONEY_FIELDS, 'yearBuilt', 'yearsInBusiness'];
export const REQUIRED_SCALARS: readonly ScalarField[] = [
  'insuredName',
  'businessDescription',
  'effectiveDate',
  'annualRevenue',
];
export const REQUIRED_LOCATION: readonly LocationField[] = ['address', 'insuredValue', 'yearBuilt'];

export const LossHistorySchema = z.enum(['claims_listed', 'stated_none', 'not_provided']);
export const LossHistory = LossHistorySchema.enum;
export type LossHistory = z.infer<typeof LossHistorySchema>;

export const FinancialTrendSchema = z.enum(['growing', 'steady', 'declining']);
export const FinancialTrend = FinancialTrendSchema.enum;
export type FinancialTrend = z.infer<typeof FinancialTrendSchema>;

/**
 * What the reading agent returns. Lists of found facts rather than nullable fields: a fact that
 * is not in the documents is simply absent, so there is nothing to fill with a guess.
 */
const found = { value: z.string(), documentId: z.string(), quote: z.string() };
export const ExtractionSchema = z.object({
  facts: z.array(z.object({ field: ScalarFieldSchema, ...found })),
  locations: z.array(
    z.object({
      name: z.string(),
      facts: z.array(z.object({ field: LocationFieldSchema, ...found })),
    }),
  ),
  lossHistory: LossHistorySchema,
  lossHistoryDocumentId: z.string(),
  lossHistoryQuote: z.string(),
  losses: z.array(
    z.object({
      date: z.string(),
      kind: z.string(),
      amount: z.string(),
      documentId: z.string(),
      quote: z.string(),
    }),
  ),
  businessClass: BusinessClassSchema,
  businessClassReason: z.string(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** proven: its quote is in the document. unproven: it is not. confirmed: a person set it. */
export const FactStatusSchema = z.enum(['proven', 'unproven', 'confirmed']);
export const FactStatus = FactStatusSchema.enum;
export type FactStatus = z.infer<typeof FactStatusSchema>;

export interface Fact {
  path: string;
  field: Field;
  label: string;
  value: string;
  documentId: string | null;
  quote: string | null;
  status: FactStatus;
  confirmedBy?: string;
}
export interface PreparedLocation {
  name: string;
  facts: Partial<Record<LocationField, Fact>>;
}
export interface Loss {
  date: string;
  kind: string;
  amount: string;
  documentId: string;
  quote: string;
  proven: boolean;
}
export interface PreparedFacts {
  scalars: Partial<Record<ScalarField, Fact>>;
  locations: PreparedLocation[];
  losses: Loss[];
  lossHistory: LossHistory;
  classId: BusinessClass;
  classReason: string;
}
export interface Gap {
  path: string;
  label: string;
}
