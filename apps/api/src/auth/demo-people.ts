import { type Account, Role } from '@tarnfield/shared';

/** Stand-ins for Tarnfield's own staff sign-in. */
export const DEMO_PEOPLE: Account[] = [
  { id: 'ama', email: 'ama@tarnfield.example', name: 'Ama Boateng', role: Role.assistant },
  { id: 'leon', email: 'leon@tarnfield.example', name: 'Leon Fisk', role: Role.underwriter },
  { id: 'nadia', email: 'nadia@tarnfield.example', name: 'Nadia Rahman', role: Role.underwriter },
  { id: 'victor', email: 'victor@tarnfield.example', name: 'Victor Osei', role: Role.manager },
  { id: 'helen', email: 'helen@tarnfield.example', name: 'Helen Marsh', role: Role.cuo },
  { id: 'board', email: 'ruth@tarnfield.example', name: 'Ruth Adler', role: Role.board },
  { id: 'imran', email: 'imran@tarnfield.example', name: 'Imran Qureshi', role: Role.compliance },
];
