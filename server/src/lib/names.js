/** Collapses internal whitespace and trims outer whitespace from a full name string. */
export function normalizeFullName(fullName) {
  return String(fullName ?? '').trim().split(/\s+/).filter(Boolean).join(' ');
}

/** Returns true when the normalized name contains at least two word tokens with letters. */
export function hasFirstAndLastName(fullName) {
  const parts = normalizeFullName(fullName).split(' ').filter(Boolean);
  return parts.length >= 2 && parts.every((part) => /\p{L}/u.test(part));
}

/**
 * Splits a full name into first, optional additional/middle, and last names:
 * - 1 word: firstName only
 * - 2 words: firstName = word 1, additionalName = '', lastName = word 2
 * - 3+ words: firstName = first word, additionalName = middle words joined by spaces, lastName = last word
 */
export function splitFullName(fullName) {
  const parts = normalizeFullName(fullName).split(' ').filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: parts[0] ?? '', additionalName: '', lastName: '' };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], additionalName: '', lastName: parts[1] };
  }
  return {
    firstName: parts[0],
    additionalName: parts.slice(1, -1).join(' '),
    lastName: parts[parts.length - 1]
  };
}
