import { BuildingType } from './schemas/rules.js';
import { STATE_NAMES } from './states.js';

/**
 * Reads the state and the type of building out of what a document says. Code does this, not an
 * agent, so correcting an address or a construction type corrects the check as well.
 */

const withZip = /[,\s]+([A-Z]{2})(?:[,\s]+\d{5}(?:-\d{4})?)?[.\s]*$/;

/** The state at the end of a US address, or null when it is not clear. */
export function stateOf(address: string): string | null {
  const code = withZip.exec(address)?.[1];
  if (code && code in STATE_NAMES) return code;
  const text = address.toLowerCase();
  // The longest name first, so West Virginia is not taken for Virginia.
  const [found] = Object.entries(STATE_NAMES)
    .filter(([, name]) => new RegExp(`[,\\s]${name.toLowerCase()}[\\s,.\\d-]*$`).test(text))
    .toSorted(([, one], [, other]) => other.length - one.length);
  return found?.[0] ?? null;
}

/** In order: "steel frame" is steel, and "wood joisted masonry" burns like wood. */
const BUILDING_WORDS: [RegExp, BuildingType][] = [
  [/wood|timber|log\b/i, BuildingType.wood],
  [/steel|metal/i, BuildingType.steel],
  [/concrete|tilt/i, BuildingType.concrete],
  [/masonry|brick|block|stone/i, BuildingType.masonry],
  [/\bframe\b/i, BuildingType.wood],
];

export const buildingTypeOf = (construction: string): BuildingType | null =>
  BUILDING_WORDS.find(([words]) => words.test(construction))?.[1] ?? null;
