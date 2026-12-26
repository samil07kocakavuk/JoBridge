export function formatScoreOutOfTen(score) {
  const num = Math.max(0, Math.min(100, Number(score) || 0)) / 10;
  return num.toFixed(1).replace(/\.0$/, '');
}

export function scoreNumberStyle(score) {
  const ratio = Math.max(0, Math.min(100, Number(score) || 0)) / 100;
  return { '--score-hue': String(Math.round(ratio * 138)) };
}
