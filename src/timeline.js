export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (t) => t * t * (3 - 2 * t);

/* ---------- Timeline: what the house looks like at each section ---------- */
const bare = { walls: 0, roof: 0, plaster: 0, skim: 0, ceil: 0, paint: 0, pave: 0, ext: 0, dusk: 0, scaf: 0 };
const done = { walls: 1, roof: 1, plaster: 1, skim: 1, ceil: 1, paint: 1, pave: 1, ext: 1, dusk: 0, scaf: 0 };
const cam = (az, el, dist, ty = 1.4) => ({ az, el, dist, ty });
const keys = [
  { at: 0, ...done, ...cam(0.62, 0.3, 28) },
  { at: 0.42, ...bare, ...cam(0.72, 0.42, 26) },
  { at: 1, ...bare, walls: 1, scaf: 1, ...cam(0.6, 0.3, 23) },
  { at: 2, ...bare, walls: 1, scaf: 1, roof: 1, ...cam(0.95, 0.5, 24, 2) },
  { at: 3, ...bare, walls: 1, scaf: 1, roof: 1, plaster: 1, ...cam(0.42, 0.2, 21, 1.9) },
  { at: 4, ...bare, walls: 1, scaf: 1, roof: 0.4, plaster: 1, skim: 1, ceil: 0.62, ...cam(0.5, 0.92, 22, 2.3) },
  { at: 5, ...done, pave: 0, ext: 0, ...cam(0.55, 0.24, 22, 1.7) },
  { at: 6, ...done, ext: 0, ...cam(0.36, 0.44, 26, 1.7) },
  { at: 7, ...done, ...cam(0.74, 0.3, 26.5) },
  { at: 8, ...done, dusk: 1, ...cam(0.66, 0.24, 26) },
  { at: 9, ...done, dusk: 1, ...cam(0.5, 0.2, 26) },
];
export function sample(s) {
  let i = keys.findIndex((k) => k.at > s);
  if (i < 1) i = i === 0 ? 1 : keys.length - 1;
  const a = keys[i - 1], b = keys[i], raw = clamp((s - a.at) / (b.at - a.at)), r = {};
  // The build finishes a little before the section is centred, then holds while you read.
  const work = clamp((raw - 0.06) / 0.8), move = smooth(raw);
  for (const k in a) r[k] = a[k] + (b[k] - a[k]) * (k in cam(0, 0, 0) ? move : work);
  return r;
}
