// Shared test fixtures built from the published board.
//
// The daily workflow runs the tests right after the pipeline has written a fresh board, so
// public/data/board.json is whatever today's data gave. On some days a check cannot be made
// (a day with no usable record, a ledger fit that never converged, a missing roster) and the
// board is honestly "assessment incomplete". The statement checks then accept only the
// coverage-aware template, so a test that probes the full checks would fail for a reason that
// has nothing to do with the code. Those tests use assessedBoard(): the same board with every
// unassessed check given a stand-in judgement, and its signals and facts rebuilt from that.
// Checks that must hold for any board, complete or not, keep using loadBoard().
import fs from 'node:fs';

import { isJudged, statusVs, evaluateSignals, buildFacts, volumeWindow } from '../src/model/board.js';

export const boardFile = new URL('../public/data/board.json', import.meta.url);
export const hasBoard = () => fs.existsSync(boardFile);
export const loadBoard = () => JSON.parse(fs.readFileSync(boardFile, 'utf8'));

/** A judged copy of a day or 7-day block: fill whatever is missing (the count or the limits). */
function assess(x, key) {
  if (isJudged(x.status)) return x;
  const base = x[key] ?? 10000;
  const lo = x.lo ?? Math.round(base * 0.8);
  const hi = x.hi ?? Math.round(base * 1.25);
  const v = x[key] ?? Math.round((lo + hi) / 2);
  return { ...x, [key]: v, lo, hi, status: statusVs(v, lo, hi) };
}

/** Rebuild a board's signals and facts from its parts, as the pipeline does. */
export function rebuildFacts(b) {
  const day = b.pastDays.at(-1), week = b.weeks.blocks.at(-1);
  const signals = evaluateSignals({ day, week, outlook: b.staffing.outlook, topics: b.topics });
  const facts = buildFacts({
    asOf: b.asOf, planningDay: b.planningDay, day, week, pastWindow: volumeWindow(b.pastDays),
    nextDay: b.forecast.find((f) => f.date === b.planningDay) || null,
    outlook: b.staffing.outlook, topics: b.topics, signals, rules: b.staffing.rules,
  });
  return { ...b, signals, facts };
}

/**
 * The published board with every check assessed. A board that is already complete comes back
 * with the same facts; otherwise only the unassessed parts are replaced.
 */
export function assessedBoard(b = loadBoard()) {
  if (!b.facts.incomplete_checks?.length) return structuredClone(b);
  const out = structuredClone(b);
  out.pastDays = out.pastDays.map((d) => assess(d, 'calls'));
  out.weeks.blocks = out.weeks.blocks.map((w) => assess(w, 'total'));
  out.topics = out.topics.map((t) => {
    const latest = assess(t.latest, 'total');
    return { ...t, latest, status: latest.status, blocks: [...t.blocks.slice(0, -1), latest] };
  });
  out.staffing.outlook = out.staffing.outlook.map((r) => (r.shortfallProb != null ? r : {
    ...r, rostered: r.rostered ?? r.standIn ?? r.required?.q50 ?? 100, shortfallProb: 0.05, surplusProb: 0.05, status: 'holds', addAgents: 0,
  }));
  const rebuilt = rebuildFacts(out);
  if (rebuilt.facts.incomplete_checks?.length) throw new Error(`fixture still incomplete: ${rebuilt.facts.incomplete_checks.join('; ')}`);
  return rebuilt;
}

export const assessedFacts = () => assessedBoard().facts;
