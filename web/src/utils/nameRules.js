/** Collapses whitespace and splits a person's full name into word tokens. */
export function getFullNameParts(raw) {
  return String(raw ?? '').trim().split(/\s+/).filter(Boolean);
}

/** Normalizes a full name string by trimming and collapsing whitespace. */
export function normalizeFullName(raw) {
  return getFullNameParts(raw).join(' ');
}

/** Returns true when a full name contains at least two word tokens with letters. */
export function hasFirstAndLastName(raw) {
  const parts = getFullNameParts(raw);
  return parts.length >= 2 && parts.every((part) => /\p{L}/u.test(part));
}
