// Tests for what was added after the first review: the ordinary-dashboard comparison, the
// replayed history of the rules, the family-wise topic limits, the own-roster option, the
// statement checks for fired rules, and the huddle timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { addDays, dateRange } from '../src/model/calendar.js';
import { DEFAULTS, PROBS, TOPIC_PROBS, Q } from '../src/model/config.js';
import { normCdf } from '../src/model/predict.js';
import { rosterFor, capacityCalls } from '../src/model/staffing.js';
import { staffingOutlook, huddleStatus, whatFired, evaluateSignals, responseFor, ROUTINE, HUDDLE_TIME } from '../src/model/board.js';
import { templateStatements } from '../src/model/statements.js';
import { agenda, verdictFor } from '../src/model/agenda.js';
import { fmtProb } from '../src/model/format.js';
import { ruleHistory, episodesOf } from '../src/model/history.js';
import { dayContrast, weekContrast, contrastSentence } from '../src/model/contrast.js';
import { familyLimits } from '../pipeline/fit-worker.mjs';
import { validateStatements } from '../pipeline/narrate.mjs';
import { assessedFacts } from './fixtures.mjs';

const boardFile = new URL('../public/data/board.json', import.meta.url);
const loadBoard = () => JSON.parse(fs.readFileSync(boardFile, 'utf8'));

test('topic limits are widened so the panel as a whole has the false-flag chance of one series', () => {
  assert.equal(TOPIC_PROBS.length, PROBS.length + 2);
  assert.deepEqual(TOPIC_PROBS.slice(0, PROBS.length), PROBS, 'the first eight quantiles are unchanged');
  const tail = TOPIC_PROBS[Q.fwLo];
  assert.ok(Math.abs(TOPIC_PROBS[Q.fwHi] - (1 - tail)) < 1e-12);
  const panel = 1 - Math.pow(1 - 2 * tail, DEFAULTS.topicCount);   // chance of at least one false flag
  assert.ok(Math.abs(panel - 2 * PROBS[0]) < 1e-4, `family-wise false-flag chance ${panel}`);
  // and the rule thresholds are symmetric, as the stored ledger quantile requires
  assert.ok(Math.abs(DEFAULTS.rules.shortfallProb + DEFAULTS.rules.surplusProb - 1) < 1e-12);
});

test('the extreme topic limits are extrapolated from the 3-sigma tail, not read from noisy simulation', () => {
  // log totals that are exactly normal: the extrapolation must land on the true tail
  const mu = 9, sd = 0.05, n = 30000;
  const z = (p) => { let lo = 0, hi = 12; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (normCdf(-m) > p) lo = m; else hi = m; } return (lo + hi) / 2; };
  const sorted = Float64Array.from({ length: n }, (_, i) => {
    // deterministic normal quantiles at (i + 0.5) / n
    const p = (i + 0.5) / n;
    const zz = p < 0.5 ? -z(p) : z(1 - p);
    return Math.exp(mu + sd * zz);
  });
  const [lo, hi] = familyLimits(sorted);
  const zf = z(TOPIC_PROBS[Q.fwLo]);
  assert.ok(Math.abs(lo / Math.exp(mu - sd * zf) - 1) < 0.01, `lower ${lo}`);
  assert.ok(Math.abs(hi / Math.exp(mu + sd * zf) - 1) < 0.01, `upper ${hi}`);
  assert.ok(lo < Math.exp(mu - 3 * sd) && hi > Math.exp(mu + 3 * sd), 'wider than the 3-sigma limits');
});

test('own roster replaces the stand-in, takes the adjustment on top, and works where no stand-in exists', () => {
  const st = DEFAULTS.staffing, rules = DEFAULTS.rules;
  const peakShare = { weekday: 0.094, sat: 0.073, sun: 0.067 };
  const mean = Math.log(11000), sd = 0.06;
  const comp = { n: 1, mean: new Float64Array([mean]), sdOrd: new Float64Array([sd]), sdSpec: new Float64Array([sd * 3]), pi: new Float64Array([0.05]) };
  const date = '2026-12-02';   // a Wednesday
  const basis = [{ date, h: 5, comp, holiday: null, qCalls: [10000, 10500, 11000, 11500, 12000], callsAtRisk: 11600 }];
  const base = staffingOutlook({ basis, locked: { [date]: 11000 }, peakShare, st, rules })[0];
  const own = staffingOutlook({ basis, locked: { [date]: 11000 }, peakShare, st, rules, rosterOwn: { [date]: base.rostered - 25 } })[0];
  assert.equal(own.own, true);
  assert.equal(own.rostered, base.rostered - 25);
  assert.ok(own.shortfallProb > base.shortfallProb, 'a smaller roster means a larger chance of a shortfall');
  const plus = staffingOutlook({ basis, locked: { [date]: 11000 }, peakShare, st, rules, rosterOwn: { [date]: 100 }, rosterAdjust: 5 })[0];
  assert.equal(plus.rostered, 105);
  const none = staffingOutlook({ basis, locked: {}, peakShare, st, rules })[0];
  assert.equal(none.status, 'no_roster');
  const ownOnly = staffingOutlook({ basis, locked: {}, peakShare, st, rules, rosterOwn: { [date]: 120 } })[0];
  assert.notEqual(ownOnly.status, 'no_roster', 'an own roster is enough when no stand-in exists');
  assert.equal(ownOnly.lockedCalls, null);
  const zero = staffingOutlook({ basis, locked: {}, peakShare, st, rules, rosterOwn: { [date]: 0 } })[0];
  assert.equal(zero.rostered, 0);
  assert.equal(zero.status, 'shortfall');
  assert.equal(zero.shortfallProb, 1);
});

test('displayed risk distinguishes just below the action threshold from reaching it', () => {
  assert.equal(fmtProb(0.24999, 0.25), '<25%');
  assert.equal(fmtProb(0.25, 0.25), '25%');
});

test('timing: an edition published after the huddle says so (New York clock)', () => {
  assert.equal(HUDDLE_TIME, '13:00');
  assert.equal(huddleStatus('2026-11-28T19:05:48.269Z', '2026-11-28').late, true);   // 14:05 in New York
  assert.equal(huddleStatus('2026-11-28T19:05:48.269Z', '2026-11-28').time, '14:05');
  assert.equal(huddleStatus('2026-11-28T11:17:00Z', '2026-11-28').late, false);       // 06:17
  assert.equal(huddleStatus('2026-11-28T17:59:00Z', '2026-11-28').late, false);       // 12:59
  assert.equal(huddleStatus('2026-07-10T17:30:00Z', '2026-07-10').late, true);        // 13:30 in summer time
  assert.equal(huddleStatus('2026-11-29T01:00:00Z', '2026-11-28').late, true);        // 20:00 the evening before is the same NY date
});

// ---- the replayed history ----------------------------------------------------
function syntheticLedger({ days, mx, spikeDay = null }) {
  const asOf = '2026-11-20';
  const from = addDays(asOf, -(days + 40));
  const series = { total: {}, 'topic:T': {} };
  const q8 = [800, 880, 940, 1000, 1060, 1120, 1180, 1200];
  const w8 = [6800, 6850, 6930, 7000, 7070, 7150, 7200, 7250];
  for (const d of dateRange(from, asOf)) {
    series.total[d] = { h: Array.from({ length: 14 }, () => q8.slice()), mx: Array.from({ length: 14 }, () => mx), w: w8.slice() };
    series['topic:T'][d] = { w: [...w8.map((v) => v / 10), 580, 820] };
  }
  const getTotal = (d) => (d === spikeDay ? 1300 : 1000);
  const topics = [{ name: 'T', get: () => 100 }];
  return { asOf, series, getTotal, topics };
}

test('history: a day outside its limits and the 7 weeks around it are counted, and episodes group them', () => {
  const peakShare = { weekday: 0.094, sat: 0.073, sun: 0.067 };
  const st = DEFAULTS.staffing, rules = DEFAULTS.rules;
  // capacity of the stand-in roster for 1,000 calls: shortfall needs the 75th percentile above it
  const share = peakShare.weekday;
  const cap = capacityCalls(Math.max(1, rosterFor(1000, share, st)), share, st);
  const quiet = syntheticLedger({ days: 30, mx: Math.log(cap + 0.5) - 0.2, spikeDay: '2026-11-10' });
  const h = ruleHistory({ series: quiet.series, asOf: quiet.asOf, lag: 2, days: 30, getTotal: quiet.getTotal, topics: quiet.topics, peakShare: { weekday: share, sat: share, sun: share }, st, rules });
  assert.equal(h.rules.day.fired, 1);
  assert.deepEqual(h.rules.day.dates, ['2026-11-10']);
  assert.equal(h.rules.day.episodes, 1);
  assert.equal(h.rules.week.fired, 7, 'a 7-day window holding the spike fires on each of the 7 days it covers');
  assert.equal(h.rules.week.episodes, 1);
  assert.equal(h.rules.topics.fired, 0);
  assert.ok(h.rules.topics.tested > 20);
  assert.ok(h.any.fired >= 7 && h.any.tested > 0);
  // a 75th percentile above capacity means the shortfall risk is above the threshold: the rule fires every day
  const tight = syntheticLedger({ days: 30, mx: Math.log(cap + 0.5) + 0.2 });
  const t = ruleHistory({ series: tight.series, asOf: tight.asOf, lag: 2, days: 30, getTotal: tight.getTotal, topics: tight.topics, peakShare: { weekday: share, sat: share, sun: share }, st, rules });
  assert.equal(t.rules.staffing.fired, t.rules.staffing.tested);
  assert.ok(t.rules.staffing.tested > 20);
  // a 75th percentile far below the roster means over-rostered: it fires too, and in between it does not
  const q = quiet.series.total[quiet.asOf].mx[0];
  assert.ok(q < Math.log(cap + 0.5));
  const lowCap = capacityCalls(Math.floor(rules.surplusShare * rosterFor(1000, share, st)), share, st);
  const mid = syntheticLedger({ days: 30, mx: Math.log((cap + lowCap) / 2 + 0.5) });
  const m = ruleHistory({ series: mid.series, asOf: mid.asOf, lag: 2, days: 30, getTotal: mid.getTotal, topics: mid.topics, peakShare: { weekday: share, sat: share, sun: share }, st, rules });
  assert.equal(m.rules.staffing.fired, 0, 'between "too small" and "too large" the roster holds');
  assert.equal(episodesOf(['2026-11-01', '2026-11-02', '2026-11-05']), 2);
});

// ---- the comparison with an ordinary dashboard ---------------------------------
function flatDays(n, end = '2026-11-20') {
  const dates = dateRange(addDays(end, -(n - 1)), end);
  return { start: dates[0], counts: dates.map(() => 1000), dates };
}

test('contrast: a tile flags a 12% move the limits ignore; both flag a real jump; unjudged days are not counted', () => {
  const s = flatDays(60);
  const get = (d) => s.counts[s.dates.indexOf(d)];
  s.counts[s.dates.indexOf('2026-11-18')] = 1120;       // +12% on its weekday last week: inside the limits
  s.counts[s.dates.indexOf('2026-11-19')] = 1400;       // +40%: outside
  const pastDays = dateRange('2026-11-10', '2026-11-20').map((date) => {
    const calls = get(date);
    return { date, calls, status: date === '2026-11-19' ? 'above' : 'within', holiday: null };
  });
  pastDays[0] = { ...pastDays[0], calls: null, status: 'incomplete' };
  const d = dayContrast({ series: { start: s.start, counts: s.counts }, pastDays });
  assert.equal(d.days, 10, 'the incomplete day is not judged');
  assert.equal(d.tile, 2, 'the +12% day and the +40% day; the day a week after the spike lies beyond the window');
  assert.equal(d.limits, 1);
  assert.equal(d.both, 1);
  assert.equal(d.tileOnly, 1, 'only the +12% day is a red arrow with no flag from the limits');
});

test('contrast: a traffic light turns amber on chance weeks that the control limits ignore', () => {
  const mk = (totals, status) => totals.map((total, i) => ({ total, status: status[i] || 'within', end: `2026-11-${10 + i}` }));
  const stable = [1000, 1000, 1000, 1000, 1300, 1000, 1000];
  const weeks = { blocks: mk(stable, { 4: 'within' }) };
  const topics = [
    { name: 'A', blocks: mk([100, 100, 100, 100, 130, 100, 100], { 4: 'above' }) },
    { name: 'B', blocks: mk([100, 100, 100, 100, 100, 100, 100], {}) },
  ];
  const w = weekContrast({ weeks, topics });
  assert.equal(w.series, 3);
  assert.equal(w.windows, 9, 'three weeks judged for each of three series');
  assert.equal(w.amber, 2, 'the 30% week turns the traffic light amber in the total and in topic A');
  assert.equal(w.limitsAbove, 1);
  assert.equal(w.both, 1);
  assert.equal(w.amberOnly, 1, 'the total turned amber without leaving its limits');
  assert.ok(contrastSentence({ days: 0 }, w).includes('amber 2 times'));
});

test('a fall of exactly ten percent flags the tile and only comparable windows are claimed', () => {
  const s = flatDays(8);
  const d = dayContrast({ series: s, pastDays: [{ date: s.dates.at(-1), calls: 900, status: 'within' }] });
  assert.equal(d.tile, 1);
  assert.match(contrastSentence(d, { series: 3, windows: 5, amber: 1, limitsAbove: 0 }), /5 comparable weekly totals/);
});

test('contrast on the published board: counts are consistent with its own flags', () => {
  if (!fs.existsSync(boardFile)) return;
  const b = loadBoard();
  const d = dayContrast({ series: b.series, pastDays: b.pastDays });
  assert.ok(d.days > 25 && d.days <= b.pastDays.length);
  assert.ok(d.limits <= d.days && d.tile <= d.days && d.both <= Math.min(d.limits, d.tile));
  assert.equal(d.limits, b.pastDays.filter((x) => x.status === 'above' || x.status === 'below').length - b.pastDays.filter((x) => (x.status === 'above' || x.status === 'below') && !d.rows.find((r) => r.date === x.date).judged).length);
  const w = weekContrast({ weeks: b.weeks, topics: b.topics });
  assert.equal(w.series, b.topics.length + 1);
  assert.ok(w.windows > 0 && w.both <= Math.min(w.amber, w.limitsAbove));
});

// ---- statements for fired rules ------------------------------------------------------
test('the response fits what fired: too few and too many agents get opposite instructions', () => {
  const rule = ROUTINE.rules.find((r) => r.id === 'staffing');
  assert.match(responseFor(rule, { kind: 'shortfall' }), /overtime/);
  assert.doesNotMatch(responseFor(rule, { kind: 'shortfall' }), /time off/);
  assert.match(responseFor(rule, { kind: 'surplus' }), /time off/);
  assert.doesNotMatch(responseFor(rule, { kind: 'surplus' }), /overtime/);
});

const agendaInput = (rows, over = {}) => {
  const day = { date: '2026-11-30', calls: 12549, status: 'within', lo: 10466, hi: 13572, ...over.day };
  const week = { end: '2026-11-30', total: 57368, status: 'within', lo: 50000, hi: 64000 };
  const topics = [{ name: 'Council tax', status: 'within', latest: { total: 500, lo: 391, hi: 614 } }];
  const outlook = rows.map(([date, status, shortfallProb, extra]) => ({ date, status, shortfallProb, surplusProb: 0.1, rostered: 140, addAgents: status === 'shortfall' ? 1 : 0, lowRoster: 119, ...extra }));
  return { day, week, topics, outlook, signals: evaluateSignals({ day, week, outlook, topics }), rules: DEFAULTS.rules, routine: ROUTINE, planningDay: outlook[0].date, runDate: addDays(outlook[0].date, -1) };
};

test('agenda: a later day over the threshold leaves the board quiet and is listed to watch (3 Dec 2026 edition)', () => {
  const a = agenda(agendaInput([['2026-12-04', 'holds', 0.13], ['2026-12-09', 'shortfall', 0.253]]));
  assert.equal(a.quiet, true);
  assert.deepEqual(a.items, []);
  assert.equal(a.watch, 'Wed 9 Dec: 25% chance of falling short. Decide by 16:00 Tue 8 Dec.');
  assert.deepEqual(verdictFor({ status: 'holds', shortfallProb: 0.13, rostered: 133 }, '2026-12-04'), { tone: 'ok', text: 'Keep 133 agents on Fri 4 Dec' });
});

test('agenda: one owner, one deadline and one response for each thing that fired', () => {
  const a = agenda(agendaInput([['2026-12-26', 'surplus', 0.02]], { day: { calls: 9005, status: 'below' } }));
  assert.equal(a.quiet, false);
  assert.deepEqual(a.items.map((i) => i.id), ['staffing', 'day']);
  assert.equal(a.items[0].when, 'by 16:00 Fri 25 Dec');
  assert.doesNotMatch(a.items[0].response, /overtime/);
  assert.match(a.items[1].evidence, /9,005 calls, below the expected 10,466–13,572/);
  assert.equal(verdictFor({ status: 'surplus', shortfallProb: 0.02 }, '2026-12-26').text, 'Offer time off on Sat 26 Dec');
});

test('agenda: missing data is never reported as a quiet day', () => {
  const a = agenda(agendaInput([['2026-12-04', 'no_roster', null], ['2026-12-05', 'holds', 0.1]], { day: { calls: null, status: 'incomplete' } }));
  assert.equal(a.quiet, false);
  assert.equal(a.unchecked, 'Not enough data to check the roster on 1 of 2 days and calls on Mon 30 Nov.');
  assert.equal(verdictFor({ status: 'no_roster', shortfallProb: null }, '2026-12-04').tone, 'watch');
});

test('statement checks: a flagged topic must come with its calls and its expected range', () => {
  if (!fs.existsSync(boardFile)) return;
  const facts = assessedFacts();
  facts.topics.topics_outside_expected_range = 1;
  facts.topics.outside = [{ topic: 'Heating and hot water', status: 'above', last_7_days_calls: '942', expected_range: '553–798' }];
  const tpl = templateStatements(facts);
  assert.ok(!validateStatements(tpl, facts).some((p) => p.startsWith('topics_title:')), JSON.stringify(validateStatements(tpl, facts)));
  const v = facts.volume;
  const bare = { ...tpl, topics_title: `The 7-day total of ${v.last_7_days_total} calls was ${v.last_7_days_status}. 1 topic was outside the expected range: Heating and hot water was above the expected range.` };
  const problems = validateStatements(bare, facts);
  assert.ok(problems.some((p) => p.includes('"942"')), JSON.stringify(problems));
  assert.ok(problems.some((p) => p.includes('553–798')), JSON.stringify(problems));
});

test('whatFired gives a key figure for each kind of rule', () => {
  const outlook = [
    { date: '2026-12-01', status: 'shortfall', shortfallProb: 0.8, addAgents: 10 },
    { date: '2026-12-02', status: 'surplus', shortfallProb: 0.01, addAgents: 0 },
  ];
  const ctx = {
    day: { date: '2026-11-30', calls: 14858, status: 'above', lo: 10514, hi: 13229 },
    week: { end: '2026-11-30', total: 78559, status: 'above', lo: 62096, hi: 75244 },
    outlook, topics: [{ name: 'Council tax', status: 'above', latest: { total: 650, lo: 391, hi: 614 } }], rules: DEFAULTS.rules,
  };
  assert.equal(whatFired('day', ctx).key, '14,858');
  assert.equal(whatFired('week', ctx).key, '78,559');
  assert.equal(whatFired('topics', ctx).key, 'Council tax');
  const s = whatFired('staffing', ctx);
  assert.equal(s.key, '80%');
  assert.ok(s.text.includes('too small'), s.text);
  const large = whatFired('staffing', { ...ctx, outlook: [{ date: '2026-12-02', status: 'surplus', shortfallProb: 0.01, surplusProb: 0.77, lowRoster: 49 }] });
  assert.equal(large.key, '77%');
  assert.ok(large.text.includes('too large') && large.text.includes('49 or fewer agents'), large.text);
});
