// What the board puts in front of the planner: one verdict for the planning day, the items
// that need somebody today, and the later days to watch. Pure wording and ordering: every
// number and outcome comes from board.js. Kept apart from the page so that it can be tested.

import { addDays, fmtDay } from './calendar.js';
import { isJudged, responseFor } from './board.js';
import { fmtInt, fmtRange, fmtProb, plural } from './format.js';

export const DECISION_TIME = '16:00';
/** A day's roster is decided the day before. */
export const decideBy = (date) => `${DECISION_TIME} ${fmtDay(addDays(date, -1))}`;

/** The largest words on the page. tone: 'ok' | 'act' | 'watch'. */
export function verdictFor(row, planningDay, { stale = false } = {}) {
  const day = fmtDay(planningDay);
  if (!row || row.shortfallProb == null) return { tone: 'watch', text: `Enter a roster for ${day}` };
  if (row.status === 'shortfall') {
    const n = `${fmtInt(row.addAgents)} ${plural(row.addAgents, 'agent', 'agents')}`;
    return { tone: 'act', text: stale ? `${day} was ${n} short` : `Add ${n} on ${day}` };
  }
  if (row.status === 'surplus') return { tone: 'watch', text: stale ? `${day} was over-rostered` : `Offer time off on ${day}` };
  return { tone: 'ok', text: stale ? `The roster for ${day} held` : `Keep ${fmtInt(row.rostered)} ${plural(row.rostered, 'agent', 'agents')} on ${day}` };
}

function watchText(rows, rules) {
  if (!rows.length) return null;
  if (rows.length <= 2) {
    return rows.map((r) => `${fmtDay(r.date)}: ${r.status === 'surplus' ? 'very likely over-rostered' : `${fmtProb(r.shortfallProb, rules.shortfallProb)} chance of falling short`}. Decide by ${decideBy(r.date)}.`).join(' ');
  }
  const short = rows.filter((r) => r.status === 'shortfall');
  const top = short.length ? short.reduce((a, b) => (b.shortfallProb > a.shortfallProb ? b : a)) : null;
  return `${rows.length} later days may need a change${top ? `; the highest chance of falling short is ${fmtProb(top.shortfallProb, rules.shortfallProb)}, on ${fmtDay(top.date)}` : ''}. Each is decided by ${DECISION_TIME} the day before.`;
}

/**
 * items: what fired, the planner's own decision first. Each has one owner, one deadline and one response.
 * watch: later days over a threshold, with no response yet. unchecked: rules that could not be judged.
 */
export function agenda({ signals, day, week, outlook, topics, rules, routine, planningDay, runDate }) {
  const rule = Object.fromEntries(routine.rules.map((r) => [r.id, r]));
  const sig = Object.fromEntries(signals.map((s) => [s.id, s]));
  const items = [];
  const add = (id, title, when, evidence) => items.push({ id, title, who: rule[id].responder, when, evidence, response: responseFor(rule[id], sig[id]) });

  if (sig.staffing.triggered) add('staffing', 'Change the roster', `by ${decideBy(planningDay)}`, null);
  if (sig.day.triggered) add('day', 'Log an unusual day', `today, ${fmtDay(runDate)}`, `${fmtDay(day.date)} had ${fmtInt(day.calls)} calls, ${day.status} the expected ${fmtRange(day.lo, day.hi)}.`);
  if (sig.week.triggered) add('week', 'Review the forecast level', 'next weekly capacity review', `The 7 days to ${fmtDay(week.end)} had ${fmtInt(week.total)} calls, ${week.status} the expected ${fmtRange(week.lo, week.hi)}.`);
  if (sig.topics.triggered) {
    const flagged = topics.filter((t) => t.status === 'above' || t.status === 'below');
    const shown = flagged.slice(0, 3).map((t) => `${t.name} had ${fmtInt(t.latest.total)} calls in 7 days, ${t.status} the expected ${fmtRange(t.latest.lo, t.latest.hi)}.`);
    add('topics', flagged.length === 1 ? 'Brief agents on a call topic' : `Brief agents on ${flagged.length} call topics`, 'within one working day',
      `${shown.join(' ')}${flagged.length > 3 ? ` ${flagged.length - 3} more are listed on the Method page.` : ''}`);
  }

  const watchDays = new Set(sig.staffing.watchDays);
  const missing = [];
  const noRoster = outlook.filter((r) => r.shortfallProb == null);
  if (noRoster.length) missing.push(`the roster on ${noRoster.length} of ${outlook.length} days`);
  if (sig.day.incomplete) missing.push(`calls on ${fmtDay(day.date)}`);
  if (sig.week.incomplete) missing.push('the last 7 days together');
  if (sig.topics.incomplete) missing.push(`${topics.filter((t) => !isJudged(t.status)).length} of ${topics.length} call topics`);

  return {
    items,
    watch: watchText(outlook.filter((r) => watchDays.has(r.date)), rules),
    unchecked: missing.length ? `Not enough data to check ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}.` : null,
    quiet: items.length === 0 && missing.length === 0,
  };
}
