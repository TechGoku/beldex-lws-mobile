// A wallet address is ~95-106 characters with no natural breaks, which makes
// it hard to compare by eye. For review it is shown in groups of four, with
// the leading and trailing groups marked: those are what people actually check
// against the address they were given.

export const ADDRESS_GROUP = 4;
// Groups marked at each end (2 groups = 8 leading characters, and the last
// 5-8 characters depending on how the length divides).
export const MARKED_GROUPS = 2;

export interface AddressChunk {
  text: string;
  marked: boolean;
}

export function chunkAddress(address: string): AddressChunk[] {
  const clean = String(address ?? "").trim();
  if (!clean) return [];
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += ADDRESS_GROUP) {
    groups.push(clean.slice(i, i + ADDRESS_GROUP));
  }
  return groups.map((text, i) => ({
    text,
    marked: i < MARKED_GROUPS || i >= groups.length - MARKED_GROUPS,
  }));
}
