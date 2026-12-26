const AVATAR_PALETTE = [
  { bg: '#e8eef5', fg: '#325275', darkBg: 'rgba(92, 134, 184, 0.22)', darkFg: '#9ab9df' }, // slate blue
  { bg: '#e6f0ec', fg: '#1f6f54', darkBg: 'rgba(84, 166, 137, 0.22)', darkFg: '#7bc4a9' }, // sage green
  { bg: '#eceaf4', fg: '#534785', darkBg: 'rgba(138, 126, 196, 0.22)', darkFg: '#b4aadf' }, // muted indigo
  { bg: '#f4ebe9', fg: '#96473d', darkBg: 'rgba(196, 114, 104, 0.22)', darkFg: '#df9b93' }, // muted terracotta
  { bg: '#e5f0f2', fg: '#28606d', darkBg: 'rgba(92, 164, 179, 0.22)', darkFg: '#85c2cf' }, // calm teal
  { bg: '#f2eee6', fg: '#786240', darkBg: 'rgba(182, 154, 108, 0.22)', darkFg: '#cbb289' }, // warm stone
  { bg: '#f1eaf0', fg: '#6d4567', darkBg: 'rgba(168, 118, 160, 0.22)', darkFg: '#caa0c3' }, // dusty plum
  { bg: '#eaedf0', fg: '#495663', darkBg: 'rgba(128, 144, 160, 0.22)', darkFg: '#a3b3c2' }  // cool slate
];

export function getInitials(name, fallback = 'A') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return fallback;
  const raw =
    parts.length === 1
      ? parts[0].slice(0, 2)
      : `${parts[0][0]}${parts[parts.length - 1][0]}`;
  return raw.toLocaleUpperCase('tr-TR');
}

export function getAvatarStyle(name) {
  const seed = getInitials(name, 'A');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const swatch = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  return {
    '--avatar-bg': swatch.bg,
    '--avatar-fg': swatch.fg,
    '--avatar-dark-bg': swatch.darkBg,
    '--avatar-dark-fg': swatch.darkFg
  };
}
