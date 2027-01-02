/**
 * Reads the outside of an Office file from before 2007: a small file system of folders and streams,
 * which Microsoft calls a compound file. What is in the streams is for others to read.
 *
 * It is strict, and runs before any library sees the file. The libraries trust the file's own map
 * of where each piece continues, so a map that leads in a circle would fill the server's memory.
 */
export interface Stream {
  /** With the folders it is in, from the top: "Macros/VBA/dir". */
  path: string;
  content: Buffer;
}

const HEADER = 512;
const SLOT = 4;
const MINI_SECTOR = 64;
const ENTRY = 128;
const MAP_SECTORS_IN_HEADER = 109;
/** Numbers from here up are not places: they mark a free sector, or the end of a stream. */
const FIRST_MARK = 0xff_ff_ff_fa;
const END = 0xff_ff_ff_fe;
const NOTHING = 0xff_ff_ff_ff;
/** Where things are in the header, and in each entry of the list of folders and streams. */
const At = {
  sectorShift: 0x1e,
  mapSectors: 0x2c,
  entries: 0x30,
  miniLimit: 0x38,
  miniMap: 0x3c,
  moreMap: 0x44,
  mapInHeader: 0x4c,
} as const;
const EntryAt = { nameLength: 64, type: 66, left: 68, right: 72, child: 76, start: 116, size: 120 };
const EntryType = { free: 0, folder: 1, stream: 2, root: 5 } as const;

interface Entry {
  name: string;
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

function check(isRight: boolean): asserts isRight {
  if (!isRight) throw new Error('This file is damaged.');
}

/** Every stream in the file. Throws when anything about its outside is not as it should be. */
export function streamsIn(file: Buffer): Stream[] {
  check(file.length > HEADER);
  const shift = file.readUInt16LE(At.sectorShift);
  check(shift === 9 || shift === 12);
  const size = 1 << shift;
  const sector = (place: number) => {
    const start = (place + 1) * size;
    check(start < file.length);
    return file.subarray(start, start + size);
  };

  const map = numbersIn(Buffer.concat(mapSectors(file, size, sector).map(sector)));
  checkMap(map);
  const claimed = new Set<number>();
  /** All of a stream, in order. No two streams may share a sector. */
  const read = (start: number) =>
    Buffer.concat(
      chain(map, start).map((place) => {
        check(!claimed.has(place));
        claimed.add(place);
        return sector(place);
      }),
    );

  const entries = entriesIn(read(file.readUInt32LE(At.entries)));
  const miniMap = numbersIn(read(file.readUInt32LE(At.miniMap)));
  checkMap(miniMap);
  const [root] = entries;
  check(root?.type === EntryType.root);
  const miniStream = read(root.start);
  const miniClaimed = new Set<number>();
  const readMini = (start: number) =>
    Buffer.concat(
      chain(miniMap, start).map((place) => {
        check(!miniClaimed.has(place) && place * MINI_SECTOR < miniStream.length);
        miniClaimed.add(place);
        return miniStream.subarray(place * MINI_SECTOR, (place + 1) * MINI_SECTOR);
      }),
    );

  const miniLimit = file.readUInt32LE(At.miniLimit);
  return placesOf(entries).map(({ entry, path }) => {
    if (entry.size === 0) return { path, content: Buffer.alloc(0) };
    const content = entry.size < miniLimit ? readMini(entry.start) : read(entry.start);
    check(content.length >= entry.size);
    return { path, content: content.subarray(0, entry.size) };
  });
}

/** Which sectors hold the map. The first 109 are named in the header, and the rest in a chain. */
function mapSectors(file: Buffer, size: number, sector: (place: number) => Buffer): number[] {
  const count = file.readUInt32LE(At.mapSectors);
  check(count * size <= file.length);
  const places = numbersIn(
    file.subarray(At.mapInHeader, At.mapInHeader + MAP_SECTORS_IN_HEADER * SLOT),
  );
  let more = file.readUInt32LE(At.moreMap);
  while (places.length < count && more < FIRST_MARK) {
    const next = numbersIn(sector(more));
    more = next.pop() ?? END;
    places.push(...next);
  }
  const used = places.slice(0, count);
  check(used.length === count && new Set(used).size === count);
  return used;
}

const numbersIn = (bytes: Buffer): number[] =>
  Array.from({ length: Math.floor(bytes.length / SLOT) }, (_, i) => bytes.readUInt32LE(i * SLOT));

/** Each slot of a map says where the piece after it is. Nothing may meet, or go in a circle. */
function checkMap(map: number[]) {
  const followed = new Set<number>();
  for (const next of map) {
    if (next >= FIRST_MARK) continue;
    check(next < map.length && !followed.has(next));
    followed.add(next);
  }
  // With no two leading to the same place, whatever no chain's start leads to is a circle.
  let reached = 0;
  for (let start = 0; start < map.length; start++) {
    if (!followed.has(start)) reached += chain(map, start).length;
  }
  check(reached === map.length);
}

/** Only for a start that `checkMap` has shown to end. */
function chain(map: number[], start: number): number[] {
  const places: number[] = [];
  for (let place = start; place < FIRST_MARK; place = map[place]!) {
    check(place < map.length && places.length <= map.length);
    places.push(place);
  }
  return places;
}

function entriesIn(list: Buffer): Entry[] {
  return Array.from({ length: Math.floor(list.length / ENTRY) }, (_, i) => {
    const entry = list.subarray(i * ENTRY, (i + 1) * ENTRY);
    const nameLength = entry.readUInt16LE(EntryAt.nameLength);
    check(nameLength <= EntryAt.nameLength);
    return {
      name: entry.toString('utf16le', 0, Math.max(nameLength - 2, 0)),
      type: entry.readUInt8(EntryAt.type),
      left: entry.readUInt32LE(EntryAt.left),
      right: entry.readUInt32LE(EntryAt.right),
      child: entry.readUInt32LE(EntryAt.child),
      start: entry.readUInt32LE(EntryAt.start),
      size: entry.readUInt32LE(EntryAt.size),
    };
  });
}

/** Walks the folders from the top. Every stream must be in one, and in only one. */
function placesOf(entries: Entry[]): { entry: Entry; path: string }[] {
  const streams: { entry: Entry; path: string }[] = [];
  const seen = new Set<number>();
  const waiting = [{ index: entries[0]!.child, folder: '' }];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { index, folder } = next;
    if (index === NOTHING) continue;
    const entry = entries[index];
    check(entry !== undefined && index > 0 && !seen.has(index));
    seen.add(index);
    const path = folder + entry.name;
    if (entry.type === EntryType.stream) streams.push({ entry, path });
    else check(entry.type === EntryType.folder);
    waiting.push({ index: entry.left, folder }, { index: entry.right, folder });
    if (entry.type === EntryType.folder) waiting.push({ index: entry.child, folder: `${path}/` });
  }
  const used = entries.filter(({ type }) => type !== EntryType.free);
  check(used.length === seen.size + 1);
  return streams;
}
