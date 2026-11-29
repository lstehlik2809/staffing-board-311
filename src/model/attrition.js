// An invented HR example for the same argument: 24 business units, 24 months of leavers.
// It is a re-creation of Marritt's own figures in "Dashboards without decisions" (a stable
// 1.0% monthly leaving rate; two units whose rate doubles in the last three months), with the
// two ways of judging a unit that he compares: an ordinary traffic light, and a control rule
// on the unit's own variation. Nothing here describes a real organisation.
//
// Leavers in a unit-month are binomial, so the limits are exact for this simulation. Real
// attrition is lumpier (reorganisations, clustered resignations), which widens honest limits.

import { makeRng, hashSeed } from './rng.js';

export const UNITS = 24;
export const MONTHS = 24;
export const RATE = 0.01;          // stable monthly leaving rate: about 12% a year
export const REAL_CHANGE = 2;      // units whose rate really doubles ...
export const CHANGE_MONTHS = 3;    // ... in the last three months
export const LIGHT = 0.2;          // traffic light: amber above 120% of the unit's average
export const BASELINE = 12;        // months in that average
export const FIRST_JUDGED = 12;    // judge months 12..23 (the first year is the baseline)

const NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWX'.split('').map((c) => `Unit ${c}`);

function binomial(rng, n, p) {
  let k = 0;
  for (let i = 0; i < n; i++) if (rng.uniform() < p) k++;
  return k;
}

export function simulateAttrition(seed) {
  const rng = makeRng(hashSeed('attrition', seed));
  const real = new Set();
  while (real.size < REAL_CHANGE) real.add(Math.floor(rng.uniform() * UNITS));
  const units = NAMES.map((name, u) => {
    const n = 400 + Math.round(rng.uniform() * 1600);        // headcount, held constant
    const leavers = Array.from({ length: MONTHS }, (_, m) => {
      const p = real.has(u) && m >= MONTHS - CHANGE_MONTHS ? 2 * RATE : RATE;
      return binomial(rng, n, p);
    });
    return { name, n, leavers, rate: leavers.map((x) => x / n), realChange: real.has(u) };
  });
  return { seed, units };
}

const sum = (a) => a.reduce((x, y) => x + y, 0);

/** Ordinary traffic light at month m: amber when the month is 20% above the unit's average of the 12 months before. */
export function lightAt(unit, m) {
  const avg = sum(unit.rate.slice(m - BASELINE, m)) / BASELINE;
  return unit.rate[m] > (1 + LIGHT) * avg;
}

/**
 * Control rule at month m: the last three months together against the unit's own upper limit,
 * calculated from the months before them (up to 18) with 3-sigma binomial limits.
 */
export function controlAt(unit, m) {
  const k = CHANGE_MONTHS;
  const from = Math.max(0, m - k + 1 - 18);
  const base = unit.leavers.slice(from, m - k + 1);
  const p = sum(base) / (base.length * unit.n);
  const x = sum(unit.leavers.slice(m - k + 1, m + 1));
  const mean = k * unit.n * p;
  const ucl = mean + 3 * Math.sqrt(k * unit.n * p * (1 - p));
  return { flagged: x > ucl, x, ucl };
}

/** Shewhart p-chart limits for one unit's monthly rate, from its first 21 months. */
export function chartLimits(unit) {
  const base = unit.leavers.slice(0, MONTHS - CHANGE_MONTHS);
  const p = sum(base) / (base.length * unit.n);
  const s = 3 * Math.sqrt((p * (1 - p)) / unit.n);
  return { center: p, lo: Math.max(0, p - s), hi: p + s };
}

export function judge(data) {
  const { units } = data;
  const months = [];
  for (let m = FIRST_JUDGED; m < MONTHS; m++) {
    const light = [], control = [];
    units.forEach((u, i) => {
      if (lightAt(u, m)) light.push(i);
      if (controlAt(u, m).flagged) control.push(i);
    });
    const stable = (i) => !units[i].realChange;
    months.push({
      m, light, control,
      lightFalse: light.filter(stable).length,
      controlFalse: control.filter(stable).length,
    });
  }
  const last = months[months.length - 1];
  const n = months.length;
  const real = units.map((u, i) => (u.realChange ? i : -1)).filter((i) => i >= 0);
  // the stable unit whose latest month looks worst on a tile: Marritt's red arrow on nothing
  let focal = -1, best = -Infinity;
  units.forEach((u, i) => {
    if (u.realChange) return;
    const rise = u.rate[MONTHS - 1] - u.rate[MONTHS - 2];
    if (rise > best) { best = rise; focal = i; }
  });
  return {
    months, last, real, focal,
    lightFalsePerMonth: sum(months.map((x) => x.lightFalse)) / n,
    controlFalsePerMonth: sum(months.map((x) => x.controlFalse)) / n,
    lightFoundReal: real.filter((i) => last.light.includes(i)).length,
    controlFoundReal: real.filter((i) => last.control.includes(i)).length,
  };
}
