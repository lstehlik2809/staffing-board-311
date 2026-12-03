// The comparison Marritt asks for: the same data shown the ordinary way (a tile with an
// arrow, a traffic light) and with control limits, and a count of what each would have
// flagged. The ordinary rules are his, from "Dashboards without decisions" (Figure 3) and
// the first figure of the same article; they are common choices, not a straw man built to fail:
//   - a tile: this period against the same period last time, red when the change is large;
//   - a traffic light: amber when this period is more than 20% above the series' average.
// They are applied to the series the board already judges, with no extra data.

import { addDays } from './calendar.js';

export const TILE = { change: 0.10, label: '±10% against the same weekday last week' };
export const LIGHT = { above: 0.20, baseline: 4, label: 'more than 20% above the average of the previous four weeks' };

/** Look up a day's count from the board's series ({ start, counts }). */
export function seriesLookup(series) {
  const base = Date.UTC(+series.start.slice(0, 4), +series.start.slice(5, 7) - 1, +series.start.slice(8, 10)) / 86400000;
  return (iso) => {
    const i = Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000 - base);
    return i >= 0 && i < series.counts.length ? series.counts[i] : null;
  };
}

/**
 * Days: what a tile would show each day, and whether the control limits flagged the same day.
 * Only days that both ways of judging could judge are counted.
 */
export function dayContrast({ series, pastDays }) {
  const get = seriesLookup(series);
  const rows = pastDays.map((d) => {
    const prev = get(addDays(d.date, -7));
    const change = d.calls != null && prev != null && prev > 0 ? d.calls / prev - 1 : null;
    const judged = change != null && (d.status === 'within' || d.status === 'above' || d.status === 'below');
    return {
      date: d.date, calls: d.calls, prev, change, judged, holiday: d.holiday,
      tile: judged && Math.abs(d.calls - prev) * 100 >= prev * (TILE.change * 100),
      limits: judged && (d.status === 'above' || d.status === 'below'),
    };
  });
  const judged = rows.filter((r) => r.judged);
  const tile = judged.filter((r) => r.tile).length;
  const limits = judged.filter((r) => r.limits).length;
  const both = judged.filter((r) => r.tile && r.limits).length;
  return { rows, days: judged.length, tile, limits, both, tileOnly: tile - both, latest: rows[rows.length - 1] };
}

/**
 * Weeks: for all calls and every topic, would a traffic light have turned amber, and did
 * the series go above its upper control limit? Compared like with like: upward only.
 */
export function weekContrast({ weeks, topics }) {
  const all = [{ name: 'All calls', blocks: weeks.blocks }, ...topics.map((t) => ({ name: t.name, blocks: t.blocks }))];
  let windows = 0, amber = 0, limitsAbove = 0, both = 0;
  const amberNow = [];
  all.forEach((s) => {
    for (let i = LIGHT.baseline; i < s.blocks.length; i++) {
      const b = s.blocks[i];
      const prev = s.blocks.slice(i - LIGHT.baseline, i).map((x) => x.total);
      if (b.total == null || prev.some((v) => v == null) || !(b.status === 'within' || b.status === 'above' || b.status === 'below')) continue;
      windows++;
      const mean = prev.reduce((a, c) => a + c, 0) / prev.length;
      const isAmber = b.total > (1 + LIGHT.above) * mean;
      const isAbove = b.status === 'above';
      if (isAmber) amber++;
      if (isAbove) limitsAbove++;
      if (isAmber && isAbove) both++;
      if (i === s.blocks.length - 1 && isAmber) amberNow.push({ name: s.name, total: b.total, mean: Math.round(mean), status: b.status });
    }
  });
  return { series: all.length, windows, amber, limitsAbove, both, amberOnly: amber - both, amberNow };
}

const times = (n) => (n === 1 ? '1 time' : `${n} times`);
const pct = (n) => `${Math.abs(Math.round(n * 100))}%`;

/** A plain sentence, written by code, that says what the comparison shows. */
export function contrastSentence(d, w) {
  const days = d.days === 0 ? null
    : `A 10% change rule flagged ${d.tile} of ${d.days} comparable days. The expected range flagged ${d.limits}.`;
  const weeks = w.windows === 0 ? null
    : `Across ${w.windows} comparable weekly totals, the traffic light turned amber ${times(w.amber)}. ${w.limitsAbove} exceeded the upper limit.`;
  return [days, weeks].filter(Boolean).join(' ') || 'No comparable days or weekly totals in this edition.';
}

export { pct as pctAbs };
