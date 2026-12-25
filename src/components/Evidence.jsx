import React from 'react';
import { useWidth, useTextScale, niceTicks, axisFormat, Mark, RangeBar } from '../lib/ui.jsx';
import { Blocks } from './TopicsGrid.jsx';
import { fmtDay, fmtDayShort, dow } from '../model/calendar.js';
import { fmtInt, fmtProb } from '../model/format.js';

// The charts behind the board's sentence. Each one shows only what a rule looks at, so the
// thing that fired is the thing the eye finds. The full versions, with tables, are on Method.

const STATUS = {
  shortfall: ['Too small', 'alert'], surplus: ['Too large', 'watch'], holds: ['Fits', 'ok'], no_roster: ['No roster', 'ok'],
};

/**
 * Both staffing rules in one picture. The mark is the cover that keeps the shortfall risk
 * under the threshold, as a share of the roster: right of 100% the roster is too small, left
 * of 85% it is too large. The bar behind it is where the need should fall on an ordinary day.
 */
export function RosterFit({ outlook, planningDay, rules }) {
  const [ref, width] = useWidth();
  const k = useTextScale();
  const rows = outlook.map((r) => (r.rostered > 0 && r.needAtRisk != null
    ? { ...r, mark: r.needAtRisk / r.rostered, lo: r.required.q05 / r.rostered, hi: r.required.q95 / r.rostered } : r));
  const drawn = rows.filter((r) => r.mark != null);
  const large = rules.surplusShare;
  if (!drawn.length) return null;
  const d0 = Math.min(0.7, ...drawn.map((r) => r.lo)) - 0.02;
  const d1 = Math.max(1.12, ...drawn.map((r) => Math.max(r.hi, r.mark))) + 0.02;
  const left = 84 * k, right = 74 * k, top = 22 * k, ROW = 28 * k;
  const innerW = Math.max(0, width - left - right);
  const x = (v) => left + innerW * (v - d0) / (d1 - d0);
  const bottom = top + rows.length * ROW;
  const pct = (v) => `${Math.round(v * 100)}%`;
  return (
    <figure className="evidence">
      <figcaption>Agents needed at the busiest hour, as a share of the roster</figcaption>
      <div className="chart" ref={ref}>
        {width > 0 && (
          <svg height={bottom + 24 * k} role="img" aria-label={`Roster fit for ${rows.length} days. ${rows.map((r) => `${fmtDay(r.date)}: ${STATUS[r.status][0].toLowerCase()}${r.shortfallProb == null ? '' : `, ${fmtProb(r.shortfallProb, rules.shortfallProb)} chance of falling short`}`).join('. ')}.`}>
            <rect x={x(large)} y={top} width={x(1) - x(large)} height={bottom - top} fill="var(--fit)" />
            <text x={(x(large) + x(1)) / 2} y={12 * k} textAnchor="middle">fits</text>
            <text x={x(large) - 6} y={12 * k} textAnchor="end">too large</text>
            <text x={x(1) + 6} y={12 * k} textAnchor="start">too small</text>
            {rows.map((r, i) => {
              const cy = top + (i + 0.5) * ROW;
              const [word, tone] = STATUS[r.status];
              const plan = r.date === planningDay;
              const fill = tone === 'ok' ? 'var(--calls)' : `var(--${tone})`;
              return (
                <g key={r.date}>
                  <text className={plan ? 'lbl' : 'lbl-2'} x={0} y={cy + 4}>{fmtDay(r.date)}</text>
                  {r.mark != null && (
                    <g opacity={plan || tone !== 'ok' ? 1 : 0.6}>
                      <rect x={x(r.lo)} y={cy - 4} width={Math.max(2, x(r.hi) - x(r.lo))} height={8} rx="2" fill="var(--range-solid)" />
                      <rect x={x(r.mark) - 2} y={cy - 9} width={4} height={18} rx="1" fill={fill} />
                    </g>
                  )}
                  <text x={width - right + 10} y={cy + 4} style={{ fill: tone === 'ok' ? undefined : fill, fontWeight: tone === 'ok' ? 400 : 600 }}>{word}</text>
                </g>
              );
            })}
            {[large, 1].map((v) => <text key={v} x={x(v)} y={bottom + 15 * k} textAnchor="middle">{pct(v)}</text>)}
          </svg>
        )}
      </div>
      <p className="evidence-key">
        Bar: likely need on an ordinary day (90% range). Upright mark: the cover that would keep the chance of falling short under {fmtProb(rules.shortfallProb)}.
      </p>
    </figure>
  );
}

/**
 * Recent calls against the range expected the day before. `marked` is an optional set of dates
 * that an ordinary tile would have shown in red, drawn along the top for comparison.
 */
export function RecentDays({ pastDays, days: n = 14, marked = null }) {
  const [ref, width] = useWidth();
  const k = useTextScale();
  const days = pastDays.slice(-n);
  const max = Math.max(1, ...days.map((d) => Math.max(d.hi || 0, d.calls || 0)));
  const ticks = niceTicks(max, 3).filter((t) => t <= max * 1.04);
  const fmtAxis = axisFormat(max);
  const left = 34 * k, right = 8, top = 22 * k, H = 196, axisH = 22 * k;
  const slot = Math.max(0, width - left - right) / days.length;
  const x = (i) => left + (i + 0.5) * slot;
  const y = (v) => top + H * (1 - v / (max * 1.04));
  const last = days.length - 1;
  const mondays = days.map((d, i) => (dow(d.date) === 1 ? i : -1)).filter((i) => i >= 0 && x(i) < width - right - 88 * k);
  const every = Math.max(1, Math.ceil((50 * k) / Math.max(1, 7 * slot)));
  const labelled = new Set(mondays.filter((_, m) => m % every === 0));
  const outside = (d) => d.status === 'above' || d.status === 'below';
  const spoken = days.filter(outside).map((d) => `${fmtDay(d.date)}, ${fmtInt(d.calls)} calls, ${d.status} its range`);
  return (
    <figure className="evidence">
      <figcaption>Calls per day, against the range expected the day before</figcaption>
      <div className="chart" ref={ref}>
        {width > 0 && (
          <svg height={top + H + axisH} role="img" aria-label={`The last ${days.length} days. Outside the expected range: ${spoken.join('; ') || 'none'}.`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--hairline)'} />
                <text x={left - 7} y={y(t) + 4} textAnchor="end">{fmtAxis(t)}</text>
              </g>
            ))}
            {marked && days.map((d, i) => (marked.has(d.date) ? <rect key={`t${d.date}`} x={x(i) - 3.5} y={1} width={7} height={7} fill="var(--tile-red)" /> : null))}
            {days.map((d, i) => (d.lo == null ? null : <RangeBar key={`r${d.date}`} x={x(i)} w={Math.min(13, slot * 0.6)} yLo={y(d.lo)} yHi={y(d.hi)} />))}
            {days.map((d, i) => (d.calls == null ? null : <Mark key={d.date} x={x(i)} y={y(d.calls)} status={d.status} r={3.8} />))}
            {days.map((d, i) => (d.calls != null && (i === last || outside(d)) ? (
              <text key={`l${d.date}`} className="lbl" x={i === last ? width - right : x(i)} y={d.status === 'below' ? y(d.calls) + 22 * k : Math.min(...days.slice(i === last ? -3 : i, i === last ? undefined : i + 1).map((z) => y(Math.max(z.calls || 0, z.hi || 0)))) - 9} textAnchor={i === last ? 'end' : 'middle'}>{fmtInt(d.calls)}</text>
            ) : null))}
            {days.map((d, i) => (i === last || labelled.has(i) ? <text key={`x${d.date}`} x={i === last ? width - right : x(i)} y={top + H + 15 * k} textAnchor={i === last ? 'end' : 'middle'}>{i === last ? fmtDay(d.date) : fmtDayShort(d.date)}</text> : null))}
          </svg>
        )}
      </div>
      <p className="evidence-key">Bar: where 99.7% of ordinary days should fall. Dot: calls recorded. Diamond: outside the range.{marked ? ' Red squares along the top: days the tile turned red.' : ''}</p>
    </figure>
  );
}

/** Ten 7-day totals for all calls or one topic, when a weekly rule fired. */
export function RecentWeeks({ item }) {
  const [ref, width] = useWidth();
  return (
    <figure className="evidence">
      <figcaption>{item.name}: calls in 7 days, against the range expected a week before</figcaption>
      <div className="chart" ref={ref}><Blocks blocks={item.blocks} next={null} width={width} height={230} axis /></div>
      <p className="evidence-key">Bar: expected range, with its middle half darker. The scale does not start at zero.</p>
    </figure>
  );
}
