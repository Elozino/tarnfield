import { z } from 'zod';

export const RoleSchema = z.enum([
  'assistant',
  'compliance',
  'underwriter',
  'manager',
  'cuo',
  'board',
]);
export const Role = RoleSchema.enum;
export type Role = z.infer<typeof RoleSchema>;

/** The roles that can quote, decline or refer, from least to most senior. */
export const DecidingRoleSchema = RoleSchema.extract(['underwriter', 'manager', 'cuo', 'board']);
export type DecidingRole = z.infer<typeof DecidingRoleSchema>;

export interface Person {
  id: string;
  name: string;
  role: Role;
}

/** Someone who signs in with an email address. */
export interface Account extends Person {
  email: string;
}

export const SignInSchema = z.object({
  email: z.string().trim().toLowerCase().max(200),
  password: z.string().max(200),
});
export type SignInInput = z.infer<typeof SignInSchema>;

export interface Session {
  person: Person | null;
  /** A fixed script is standing in for Claude. */
  scripted: boolean;
  aiReady: boolean;
}
