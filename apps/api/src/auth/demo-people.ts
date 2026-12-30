import { type Person, Role } from '@tarnfield/shared';

/** Stand-ins for Tarnfield's own staff sign-in. */
export const DEMO_PEOPLE: Person[] = [
  { id: 'ama', name: 'Ama Boateng', role: Role.assistant },
  { id: 'leon', name: 'Leon Fisk', role: Role.underwriter },
  { id: 'nadia', name: 'Nadia Rahman', role: Role.underwriter },
  { id: 'victor', name: 'Victor Osei', role: Role.manager },
  { id: 'helen', name: 'Helen Marsh', role: Role.cuo },
  { id: 'board', name: 'Ruth Adler', role: Role.board },
  { id: 'imran', name: 'Imran Qureshi', role: Role.compliance },
];
