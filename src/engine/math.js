export const PI = Math.PI;

export const clamp = (e, t, n) => Math.max(t, Math.min(n, e));

export function interpolate(e, t) {
  if (!e.length || t < e[0][0] - 1e-9 || t > e.at(-1)[0] + 1e-9) {
    return null;
  }
  t = clamp(t, e[0][0], e.at(-1)[0]);
  const n = e.findIndex((e) => e[0] >= t);
  if (n === 0) {
    return e[0][1];
  }
  const [a, i] = e[n - 1];
  const [s, o] = e[n];
  return i + ((t - a) * (o - i)) / (s - a);
}
