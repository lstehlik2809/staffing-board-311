import React, { useMemo, useState } from 'react';
import { IconOk, IconAlert, Mark, useWidth, useTextScale } from '../lib/ui.jsx';
import { simulateAttrition, judge, chartLimits, MONTHS, UNITS, RATE, CHANGE_MONTHS, FIRST_JUDGED } from '../model/attrition.js';

// The same argument on the metric most people-analytics dashboards are about: monthly
// attrition. Invented data, in the shape of Marritt's own figures. It exists to show two
// things the live 311 board cannot: what an ordinary tile and traffic light do with a
// stable series, and why this metric usually fails the first test (the data moves monthly,
// the decision about it is quarterly), so the right output is a scheduled report.

const pc = (r, d = 1) => `${(r * 100).toFixed(d)}%`;
// 24 months, the last one being the invented "latest month", November.
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m) => MONTH_NAMES[(((m - 13) % 12) + 12) % 12];

function Tile({ unit }) {
  const last = unit.rate[MONTHS - 1], prev = unit.rate[MONTHS - 2];
  const up = last >= prev;
  const pp = Math.abs(last - prev) * 100;
  return (
    <div className="tile" role="group" aria-label={`What an ordinary tile shows for ${unit.name}`}>
      <p className="kicker">{unit.name} · leaving rate last month</p>
      <p className="tile-num num">{pc(last)}</p>
      <p className={`tile-arrow${up ? ' red' : ''}`}>
        <span aria-hidden="true">{up ? '▲' : '▼'}</span> {pp.toFixed(1)} percentage points {up ? 'up' : 'down'}
        <span className="tile-vs"> on the month before ({pc(prev)})</span>
      </p>
      <p className="tile-note">{up ? 'A red arrow.' : 'A green arrow.'} Nothing about this unit changed.</p>
    </div>
  );
}

/** One unit's 24 monthly rates against limits calculated from its own first 21 months. */
function ControlChart({ unit }) {
  const [ref, width] = useWidth();
  const k = useTextScale();
  const lim = chartLimits(unit);
  const hMax = Math.max(lim.hi, ...unit.rate) * 1.12;
  const H = 210 * Math.max(1, k * 0.85);
  const m = { top: 14, right: 12, bottom: 30 * k, left: 44 * k };
  const iw = Math.max(0, width - m.left - m.right), ih = H - m.top - m.bottom;
  const x = (i) => m.left + (iw * (i + 0.5)) / MONTHS;
  const y = (v) => m.top + ih * (1 - v / hMax);
  const ticks = [0, 0.01, 0.02, 0.03].filter((t) => t <= hMax);
  const status = (v) => (v > lim.hi ? 'above' : v < lim.lo ? 'below' : 'within');
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg height={H} role="img" aria-label={`${unit.name}: monthly leaving rate for 24 months with control limits from ${pc(lim.lo)} to ${pc(lim.hi)}. The latest month is ${pc(unit.rate[MONTHS - 1])}, ${status(unit.rate[MONTHS - 1]) === 'within' ? 'within' : 'outside'} the limits.`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--hairline)'} />
              <text x={m.left - 6} y={y(t) + 4} textAnchor="end">{pc(t, 0)}</text>
            </g>
          ))}
          <rect x={m.left} y={y(lim.hi)} width={iw} height={Math.max(1, y(lim.lo) - y(lim.hi))} fill="var(--range)" opacity="0.7" />
          <path d={`M${m.left} ${y(lim.hi)}h${iw}M${m.left} ${y(lim.lo)}h${iw}`} stroke="var(--range-cap)" strokeWidth="1.5" />
          <line x1={m.left} x2={m.left + iw} y1={y(lim.center)} y2={y(lim.center)} stroke="var(--range-mid)" strokeDasharray="4 3" />
          <path d={unit.rate.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('')} fill="none" stroke="var(--calls)" strokeWidth="1.2" opacity="0.55" />
          {unit.rate.map((v, i) => <Mark key={i} x={x(i)} y={y(v)} status={status(v)} r={i === MONTHS - 1 ? 4.2 : 2.8} />)}
          <text x={width - m.right} y={y(lim.hi) - 4} textAnchor="end">upper limit {pc(lim.hi)}</text>
          {[0, 6, 12, 18, 23].map((i) => <text key={i} x={x(i)} y={H - 10 * k} textAnchor="middle">{monthName(i)}</text>)}
          <text x={m.left} y={H - 1} textAnchor="start">Limits from the first 21 months of this unit’s own data</text>
        </svg>
      )}
    </div>
  );
}

/** A small panel per unit: its rate over 24 months and how each way of judging read the latest month. */
function UnitMini({ unit, light, control }) {
  const W = 148, H = 46, pad = 3;
  const lim = chartLimits(unit);
  const hMax = Math.max(lim.hi, ...unit.rate) * 1.1;
  const x = (i) => pad + ((W - 2 * pad) * (i + 0.5)) / MONTHS;
  const y = (v) => pad + (H - 2 * pad) * (1 - v / hMax);
  return (
    <div className={`mini-static${control ? ' flag' : ''}`}>
      <div className="m-name">{unit.name}</div>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <rect x={pad} y={y(lim.hi)} width={W - 2 * pad} height={Math.max(1, y(lim.lo) - y(lim.hi))} fill="var(--range)" opacity="0.7" />
        <path d={unit.rate.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join('')} fill="none" stroke="var(--calls)" strokeWidth="1" opacity="0.6" />
        {unit.rate.slice(-CHANGE_MONTHS).map((v, j) => <circle key={j} cx={x(MONTHS - CHANGE_MONTHS + j)} cy={y(v)} r="2" fill="var(--calls)" />)}
      </svg>
      <div className="m-val">
        <span className={light ? 'status-word watch' : ''}>{light ? '● Amber' : 'Green'}</span>
        {' · '}
        <span className={control ? 'status-word alert' : ''}>{control ? '◆ Flagged' : 'Quiet'}</span>
      </div>
    </div>
  );
}

/** Paired bars: false flags per month, by the two ways of judging. */
function FalseFlags({ months }) {
  const [ref, width] = useWidth();
  const k = useTextScale();
  const max = Math.max(1, ...months.map((x) => x.lightFalse));
  const H = 150 * Math.max(1, k * 0.85);
  const m = { top: 14, right: 8, bottom: 26 * k, left: 30 * k };
  const iw = Math.max(0, width - m.left - m.right), ih = H - m.top - m.bottom;
  const slot = iw / months.length;
  const y = (v) => m.top + ih * (1 - v / max);
  const bw = Math.max(3, Math.min(14, slot * 0.34));
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg height={H} role="img" aria-label="For each of the last twelve months, how many of the 22 unchanged units each way of judging flagged. The table below gives the numbers.">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={width - m.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--hairline)'} />
              <text x={m.left - 6} y={y(t) + 4} textAnchor="end">{t}</text>
            </g>
          ))}
          {months.map((mo, i) => {
            const cx = m.left + (i + 0.5) * slot;
            return (
              <g key={mo.m}>
                <rect x={cx - bw - 1} y={y(mo.lightFalse)} width={bw} height={Math.max(0, y(0) - y(mo.lightFalse))} fill="var(--watch)" opacity="0.8" />
                <rect x={cx + 1} y={y(mo.controlFalse)} width={bw} height={Math.max(0, y(0) - y(mo.controlFalse))} fill="var(--range-cap)" />
                {mo.controlFalse > 0 && <text x={cx + 1 + bw / 2} y={y(mo.controlFalse) - 3} textAnchor="middle">{mo.controlFalse}</text>}
                <text x={cx} y={H - 8 * k} textAnchor="middle">{monthName(mo.m)}</text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export default function AttritionDemo({ tools, goLive }) {
  const [seed, setSeed] = useState(1);
  const data = useMemo(() => simulateAttrition(seed), [seed]);
  const res = useMemo(() => judge(data), [data]);
  const { units } = data;
  const focal = units[res.focal];
  const stableN = UNITS - res.real.length;
  const last = res.last;
  const focalLim = chartLimits(focal);
  const focalLast = focal.rate[MONTHS - 1];
  const focalOut = focalLast > focalLim.hi || focalLast < focalLim.lo;
  const f1 = (v) => (Math.round(v * 10) / 10).toString();

  return (
    <>
      <header>
        <div className="masthead">
          <p className="ear">Metric<b>Monthly attrition</b></p>
          <h1>The same rules, on an HR metric</h1>
          <p className="ear right">Data<b>Invented · {UNITS} units, {MONTHS} months</b></p>
        </div>
        <div className="edition">
          <span>Invented example · nothing here describes a real organisation</span>
          <div className="tools" role="group" aria-label="Demo tools">
            <span>Demo tools</span>
            {tools}
          </div>
        </div>
      </header>

      <div className="notice" role="note">
        <span>
          <b>Invented data.</b> {UNITS} business units with a steady monthly leaving rate of {pc(RATE)} (about 12% a year). In {res.real.length} of them
          ({res.real.map((i) => units[i].name).join(' and ')}) the rate really doubles in the last {CHANGE_MONTHS} months. This re-creates the figures in
          Marritt’s “Dashboards without decisions”, with the two ways of judging he compares.
        </span>
        <button className="btn" type="button" onClick={goLive}>Back to the 311 board</button>
      </div>

      <main className="fade" key={seed}>
        <section className="lead-story" aria-labelledby="att-lead">
          <div>
            <p className="kicker">Should this display exist?</p>
            <h2 className="verdict is-alert" id="att-lead">Probably not</h2>
            <p className="standfirst">
              Attrition is a monthly measure, and the decisions it informs (budget, retention programmes) recur about quarterly. Marritt’s answer for a
              metric like this is a scheduled report with a written conclusion. The live 311 board passes the tests; this one does not.
            </p>
            <p className="byline">Written by hand for this example; not machine-written.</p>
          </div>
          <div>
            <p className="kicker">Marritt’s tests, applied</p>
            <ul className="rules">
              <li>
                <IconAlert /><span className="name">Does the data change faster than the decision recurs?</span><span className="state fired">No</span>
                <div className="evidence">A resignation is the last event of a process that began quarters earlier, and the data arrive monthly. Daily refresh would add nothing.</div>
              </li>
              <li>
                <IconOk /><span className="name">Can the display tell a real change from noise?</span><span className="state clear">With limits</span>
                <div className="evidence">Only the control rule below does. The traffic light cannot.</div>
              </li>
              <li>
                <IconAlert /><span className="name">Is there a named decision, owner and response?</span><span className="state fired">Not here</span>
                <div className="evidence">Nobody has agreed what a flagged unit triggers. Without that, the display is looked at and not used.</div>
              </li>
            </ul>
          </div>
        </section>

        <section className="story" aria-labelledby="att-one">
          <p className="kicker">One unit · a tile against a control chart</p>
          <h2 className="headline" id="att-one">
            {focal.name} reads {pc(focalLast)} against {pc(focal.rate[MONTHS - 2])} the month before.
            {' '}On a tile that is a red arrow; against its own limits ({pc(focalLim.lo)}–{pc(focalLim.hi)}) it is {focalOut ? 'outside the range, which chance alone rarely produces' : 'within the range, so the rule says do nothing'}.
          </h2>
          <p className="byline">Written by code from the simulated numbers; no language model.</p>
          <p className="chart-sub">
            This is the stable unit whose latest month looks worst on a tile. Nothing about it changed: its true rate is {pc(RATE)} every month.
            The control limits come from the unit’s own first 21 months, so they say how far a month can move by chance.
          </p>
          <div className="contrast-grid">
            <Tile unit={focal} />
            <ControlChart unit={focal} />
          </div>
        </section>

        <section className="story" aria-labelledby="att-all">
          <p className="kicker">All {UNITS} units · a traffic light against a control rule</p>
          <h2 className="headline" id="att-all">
            Of the {stableN} units where nothing changed, the traffic light flagged {last.lightFalse} in the latest month and the control rule {last.controlFalse}.
            {' '}It flagged {res.lightFoundReal} of the {res.real.length} real changes; the control rule {res.controlFoundReal}.
          </h2>
          <p className="byline">Counted by code from the simulated data; no language model.</p>
          <p className="chart-sub">
            Traffic light: amber when a unit’s month is more than 20% above its own average of the previous 12 months. Control rule: flag a unit when its last
            {' '}{CHANGE_MONTHS} months together break its own upper limit. Both are judged only with data they could have had at the time.
          </p>
          <div className="multiples multiples-static" role="list">
            {units.map((u, i) => (
              <div role="listitem" key={u.name} style={{ display: 'contents' }}>
                <UnitMini unit={u} light={last.light.includes(i)} control={last.control.includes(i)} />
              </div>
            ))}
          </div>

          <h3 className="sub-h">False flags month by month, among the {stableN} unchanged units</h3>
          <div className="legend" aria-hidden="true">
            <span><i className="sw amber" /> Traffic light</span>
            <span><i className="sw lim" /> Control rule</span>
          </div>
          <FalseFlags months={res.months} />
          <p className="contrast-count">
            Across the last {res.months.length} months the traffic light averaged <b className="num">{f1(res.lightFalsePerMonth)}</b> false flags a month and the control rule <b className="num">{res.controlFalsePerMonth.toFixed(2)}</b>.
            Marritt reports 5.7 and 0.1 over 2,000 simulated portfolios. A reader acting on every amber unit is running Deming’s funnel.
          </p>
          <p className="small">
            <button className="btn" type="button" onClick={() => setSeed((s) => s + 1)}>Draw another year of invented data</button>
            {' '}Draw {seed}. The real changes stay in two units; chance moves the rest, and the traffic light keeps flagging units that did not change.
          </p>
        </section>

        <section className="reference">
          <div className="two-col" style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
            <section className="ref" aria-labelledby="att-instead">
              <h2 id="att-instead">What to build instead</h2>
              <p className="lede">When a metric fails the tests and a stakeholder still insists, Marritt’s order of preference is:</p>
              <ol>
                <li><b>A scheduled report</b> sent after each month-end, with a conclusion someone is accountable for: “attrition in Unit D was 1.5%, within its expected range.”</li>
                <li><b>If a display is required:</b> build the routine first (the meeting, the owner, the response), show control limits instead of arrows, show forecasts only as a band, and put a sentence on each chart that the chart supports.</li>
                <li><b>Test it before building,</b> with invented numbers like these, by asking read, judge, decide. Silence at “decide” is a reason not to build.</li>
              </ol>
            </section>
            <section className="ref" aria-labelledby="att-caveat">
              <h2 id="att-caveat">What this example leaves out</h2>
              <ul className="plain">
                <li>The simulated leavers are binomial, so the limits are exact. Real attrition is lumpier (reorganisations, clustered resignations); honest limits for real data are wider and need checking against history.</li>
                <li>Both rules are simple. Better ones exist for both; the point is the base rate of false flags, not the particular rule.</li>
                <li>The first {FIRST_JUDGED} months are the baseline; only the last {MONTHS - FIRST_JUDGED} are judged.</li>
              </ul>
            </section>
          </div>
        </section>
      </main>
    </>
  );
}
