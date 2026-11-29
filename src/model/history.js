// How often would each rule have fired? A board that says "No action needed" today is only
// believable if the reader can see how rarely it says the opposite. This replays the four
// rules over the past, using only what the forecast ledger held at the time (every limit
// comes from a fit that had no data from the day it judges), so the base rate is honest.
//
// The replay mimics the board as published on each past run day R: data to O = R - lag,
// planning day R + 1, outlook R + 1 .. R + 7. It uses today's staffing assumptions and
// today's intraday profile for every past day, which is stated on the page.

import { Q, DEFAULTS } from './config.js';
import { addDays, diffDays, dateRange } from './calendar.js';
import { profileType, statusVs, converged } from './board.js';
import { rosterFor, capacityCalls } from './staffing.js';

/** Group consecutive fired dates (allowing no gap) into episodes. */
export function episodesOf(dates) {
  const sorted = [...dates].sort();
  let n = 0;
  let prev = null;
  for (const d of sorted) {
    if (prev == null || diffDays(d, prev) > 1) n++;
    prev = d;
  }
  return n;
}

const tally = () => ({ tested: 0, fired: 0, dates: [] });

/**
 * @param {object} a
 * @param {object} a.series        ledger.series (keys 'total' and 'topic:<name>', each origin -> entry)
 * @param {string} a.asOf          last complete data day of the board
 * @param {number} a.lag           days between the run date and asOf (2 on the live board)
 * @param {number} a.days          how many past run days to replay
 * @param {(d:string)=>number|null} a.getTotal
 * @param {{name:string,get:(d:string)=>number|null}[]} a.topics
 * @param {{weekday:number,sat:number,sun:number}} a.peakShare
 * @param {object} a.st            staffing assumptions
 * @param {object} a.rules         { shortfallProb, surplusShare, surplusProb }
 */
export function ruleHistory({ series, asOf, lag, days, getTotal, topics, peakShare, st, rules }) {
  const LT = series.total || {};
  const out = { staffing: tally(), day: tally(), week: tally(), topics: tally() };
  const any = tally();
  const topicFlags = { windows: 0, flagged: 0 };
  const sum7 = (get, end) => {
    let t = 0;
    for (let k = 0; k < 7; k++) { const v = get(addDays(end, -k)); if (v == null) return null; t += v; }
    return t;
  };

  for (const O of dateRange(addDays(asOf, -(days - 1)), asOf)) {
    const R = addDays(O, lag);
    const fired = {};

    // day: the latest complete day against the range expected the day before
    const e1 = LT[addDays(O, -1)];
    const y = getTotal(O);
    if (converged(e1) && y != null) {
      out.day.tested++;
      fired.day = statusVs(y, e1.h[0][Q.lo3], e1.h[0][Q.hi3]) !== 'within';
      if (fired.day) out.day.fired++, out.day.dates.push(O);
    }

    // week: the last 7 days against the range expected a week before
    const ew = LT[addDays(O, -7)];
    const wt = sum7(getTotal, O);
    if (converged(ew) && wt != null) {
      out.week.tested++;
      fired.week = statusVs(wt, ew.w[Q.lo3], ew.w[Q.hi3]) !== 'within';
      if (fired.week) out.week.fired++, out.week.dates.push(O);
    }

    // topics: any topic's 7 days outside its family-wise limits
    let seen = 0, flagged = 0;
    for (const t of topics) {
      const e = (series[`topic:${t.name}`] || {})[addDays(O, -7)];
      const tt = sum7(t.get, O);
      if (!converged(e) || e.w.length <= Q.fwHi || tt == null) continue;
      seen++;
      if (statusVs(tt, e.w[Q.fwLo], e.w[Q.fwHi]) !== 'within') flagged++;
    }
    if (topics.length && seen === topics.length) {
      out.topics.tested++;
      topicFlags.windows += seen;
      topicFlags.flagged += flagged;
      fired.topics = flagged > 0;
      if (fired.topics) out.topics.fired++, out.topics.dates.push(O);
    }

    // staffing: a roster fixed 14 days ahead against the forecast made with data to O
    const eO = LT[O];
    if (converged(eO) && eO.mx) {
      let rated = 0, hit = false;
      for (let i = 0; i < DEFAULTS.outlookDays; i++) {
        const D = addDays(R, 1 + i);
        const h = diffDays(D, O);
        const lockEntry = LT[addDays(D, -st.lockDays)];
        if (h < 1 || h > eO.mx.length || !converged(lockEntry)) continue;
        rated++;
        const share = peakShare[profileType(D)];
        const rostered = Math.max(1, rosterFor(lockEntry.h[st.lockDays - 1][Q.q90], share, st));
        const cap = capacityCalls(rostered, share, st);
        // shortfall risk >= threshold exactly when log(capacity + 0.5) <= the stored quantile
        if (Math.log(cap + 0.5) <= eO.mx[h - 1]) hit = true;
        const low = Math.floor(rules.surplusShare * rostered);
        if (low >= 1 && Math.log(capacityCalls(low, share, st) + 0.5) >= eO.mx[h - 1]) hit = true;
      }
      if (rated === DEFAULTS.outlookDays) {
        out.staffing.tested++;
        fired.staffing = hit;
        if (hit) out.staffing.fired++, out.staffing.dates.push(O);
      }
    }

    // any rule, on days where all four could be judged
    if (['staffing', 'day', 'week', 'topics'].every((k) => fired[k] !== undefined)) {
      any.tested++;
      if (Object.values(fired).some(Boolean)) any.fired++, any.dates.push(O);
    }
  }

  const finish = (t) => ({ tested: t.tested, fired: t.fired, episodes: episodesOf(t.dates), dates: t.dates.slice(-40) });
  return {
    from: addDays(asOf, -(days - 1)), to: asOf, lag,
    rules: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, finish(v)])),
    any: finish(any),
    topicFlags,
  };
}
