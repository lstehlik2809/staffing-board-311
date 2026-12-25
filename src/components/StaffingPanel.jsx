import React, { useState } from 'react';
import { useWidth, useTextScale, rangeTicks, Tooltip, SwatchRange, SwatchMid, SwatchRoster } from '../lib/ui.jsx';
import { fmtDay } from '../model/calendar.js';
import { fmtInt, fmtRange, fmtProb, fmtShare } from '../model/format.js';


export const SERVICE_LEVELS = [
  { key: '80/20', label: '80% answered within 20 seconds', slTarget: 0.8, answerSec: 20 },
  { key: '80/30', label: '80% answered within 30 seconds', slTarget: 0.8, answerSec: 30 },
  { key: '90/30', label: '90% answered within 30 seconds', slTarget: 0.9, answerSec: 30 },
];

function StaffStatus({ row }) {
  if (row.status === 'shortfall') return <span className="status-word alert">▲ Act: add {row.addAgents}</span>;
  if (row.status === 'surplus') return <span className="status-word watch">▼ Over-rostered</span>;
  if (row.status === 'no_roster') return <span className="status-word ok">No roster on file</span>;
  return <span className="status-word ok">Holds</span>;
}

/** Signed agents, with a true minus sign: "+12", "−4", "0". */
const fmtSigned = (v) => (v > 0 ? `+${fmtInt(v)}` : v < 0 ? `−${fmtInt(-v)}` : '0');
const fmtSignedRange = (lo, hi) => `${fmtSigned(lo)} to ${fmtSigned(hi)}`;

/** Rostered minus required, at the same quantiles (the order flips: most required = least spare). */
export function spareOf(r) {
  if (r.rostered == null) return null;
  return {
    q05: r.rostered - r.required.q95, q25: r.rostered - r.required.q75,
    q75: r.rostered - r.required.q25, q95: r.rostered - r.required.q05,
  };
}

/**
 * Two aligned comparisons per day:
 *  - agents spare or short: rostered minus required (predictive range), on one shared scale
 *    centred on zero, so the gap the decision turns on is what the eye sees first (plotting the
 *    two levels side by side made the weekday-weekend difference the most visible feature);
 *  - the chance of a shortfall against the action threshold, on a shared 0–100% scale.
 * The second is the number the decision turns on, so it gets its own encoding, not just a label.
 */
export default function StaffingPanel({ outlook, planningDay, lockedFrom, ready, busy, threshold }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const [showTable, setShowTable] = useState(false);

  // Narrow panels keep the status word by moving it under the day label.
  const k = useTextScale();            // text-bearing sizes follow the reader's text size
  const TOP = 26 * k;                  // room for the column headings
  const AXIS = 34 * k;
  const narrow = width < 430 * k;
  const ROW = (narrow ? 46 : 36) * k;
  const dayW = (narrow ? 112 : 86) * k;
  const rosW = narrow ? 0 : 58 * k;    // the agents rostered, as a number
  const left = dayW + rosW;
  const riskW = narrow ? 54 : 64;      // the 0–100% meter
  const pctW = 42 * k;                 // the printed percentage
  const statusW = narrow ? 0 : 118 * k;
  const gap = 16;
  const right = gap + riskW + pctW + statusW;
  const spares = outlook.map(spareOf);
  const known = spares.filter(Boolean);
  const lo0 = Math.min(0, ...known.map((s) => s.q05));
  const hi0 = Math.max(0, ...known.map((s) => s.q95));
  const pad = Math.max(2, (hi0 - lo0) * 0.06);
  const lo = lo0 - pad, hi = hi0 + pad;
  const ticks = rangeTicks(lo, hi, narrow ? 2 : 3);
  if (!ticks.includes(0)) ticks.push(0);
  const innerW = Math.max(0, width - left - right);
  const x = (v) => left + (innerW * (v - lo)) / (hi - lo);
  const rx0 = left + innerW + gap;              // start of the risk meter
  const rx = (p) => rx0 + riskW * Math.min(1, Math.max(0, p));
  const bottom = TOP + outlook.length * ROW;
  const height = bottom + AXIS;
  const a = active != null ? outlook[active] : null;
  const aS = active != null ? spares[active] : null;

  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const cur = active == null ? -1 : active;
      setActive(Math.max(0, Math.min(outlook.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Escape') setActive(null);
  };

  return (
    <div>
      <div className="legend" aria-hidden="true">
        <span><SwatchRange /> Agents spare or short, 90% range</span>
        <span><SwatchMid /> Middle half</span>
        <span><SwatchRoster /> 0: the roster exactly covers the need</span>
      </div>
      <div className="staff-scroll">
      <div
        className={`chart chart-focus${busy ? ' busy' : ''}`} ref={ref} tabIndex={0} role="group" onKeyDown={onKey} onBlur={() => setActive(null)}
        aria-label="Agents spare or short against the roster, and the chance of a shortfall, for the next days. Use the up and down arrow keys to read each day; a table view follows the chart."
      >
        {width > 0 && (
          <svg height={height} role="img" aria-label="For each of the next days: the agents rostered, the range of agents spare (positive) or short (negative) at the busiest hour, and the chance that the roster falls short, with the action threshold marked.">
            <text x={0} y={12 * k} textAnchor="start">Day</text>
            {!narrow && <text x={dayW + rosW - 10} y={12 * k} textAnchor="end">Rostered</text>}
            <text x={left} y={12 * k} textAnchor="start">Spare / short</text>
            <text x={rx0} y={12 * k} textAnchor="start">{narrow ? 'Shortfall risk' : 'Chance of shortfall'}</text>
            {/* the short side of the scale, lightly tinted */}
            {x(0) > left && <rect x={left} y={TOP} width={x(0) - left} height={bottom - TOP} fill="var(--alert-bg)" fillOpacity="0.45" />}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={TOP} y2={bottom} stroke={t === 0 ? 'var(--roster)' : 'var(--hairline)'} strokeWidth={t === 0 ? 1.5 : 1} />
                <text x={x(t)} y={bottom + 3 + 12 * k} textAnchor="middle">{fmtSigned(t)}</text>
              </g>
            ))}
            <text x={narrow ? 0 : left} y={bottom + 4 + 26 * k} textAnchor="start">{narrow ? 'Agents, busiest hour: rostered − required' : 'Agents at the busiest hour: rostered − required'}</text>
            {/* risk scale: 0 to 100%, with the action threshold as the reference line */}
            <line x1={rx(threshold)} x2={rx(threshold)} y1={TOP} y2={bottom + 4} stroke="var(--roster)" strokeWidth="1" />
            <text x={rx(threshold) - 3} y={bottom + 3 + 12 * k} textAnchor="start">act at {fmtProb(threshold)}</text>

            {outlook.map((r, i) => {
              const cy = TOP + i * ROW + ROW / 2;
              const flagged = r.status === 'shortfall';
              const p = r.shortfallProb;
              const s = spares[i];
              return (
                <g key={r.date}>
                  {active === i && <rect x={0} y={cy - ROW / 2} width={width} height={ROW} fill="var(--ink)" fillOpacity="0.06" />}
                  <text className={r.date === planningDay || flagged ? 'lbl' : 'lbl-2'} x={0} y={narrow ? cy - 3 : cy + 4} textAnchor="start">{fmtDay(r.date)}</text>
                  {!narrow && <text className="num" x={dayW + rosW - 10} y={cy + 4} textAnchor="end">{r.rostered == null ? '—' : fmtInt(r.rostered)}</text>}
                  {narrow && (
                    <foreignObject x={0} y={cy + 1} width={left - 6} height={18 * k}>
                      <div style={{ fontSize: '0.72rem', lineHeight: 1.5, whiteSpace: 'nowrap' }}><StaffStatus row={r} /></div>
                    </foreignObject>
                  )}
                  {/* agents spare (right of zero) or short (left of zero) */}
                  {s && (
                    <g>
                      <rect className="slide" x={x(s.q05)} y={cy - 7} width={Math.max(2, x(s.q95) - x(s.q05))} height={14} rx="2" fill="var(--range)" />
                      <rect className="slide" x={x(s.q25)} y={cy - 7} width={Math.max(2, x(s.q75) - x(s.q25))} height={14} fill="var(--range-mid)" />
                      <rect className="slide" x={x(s.q05) - 0.75} y={cy - 7} width={1.5} height={14} fill="var(--range-cap)" />
                      <rect className="slide" x={x(s.q95) - 0.75} y={cy - 7} width={1.5} height={14} fill="var(--range-cap)" />
                    </g>
                  )}
                  {/* chance of shortfall vs threshold */}
                  <rect x={rx0} y={cy - 4} width={riskW} height={8} rx="2" fill="var(--track)" />
                  {p != null && (
                    <rect className="slide" x={rx0} y={cy - 4} width={Math.max(p > 0.004 ? 2 : 0, rx(p) - rx0)} height={8} rx="2" fill={flagged ? 'var(--alert)' : 'var(--range-cap)'} />
                  )}
                  <text className="lbl" x={rx0 + riskW + pctW - 4} y={cy + 4} textAnchor="end">{p == null ? '—' : fmtProb(p, threshold).replace('under ', '<').replace('over ', '>')}</text>
                  {!narrow && (
                    <foreignObject x={rx0 + riskW + pctW + 8} y={cy - 10 * k} width={statusW - 8} height={20 * k}>
                      <div style={{ fontSize: '0.8125rem', lineHeight: 1.5, whiteSpace: 'nowrap' }}><StaffStatus row={r} /></div>
                    </foreignObject>
                  )}
                  <rect
                    className="hit" x={0} y={cy - ROW / 2} width={width} height={ROW}
                    onPointerEnter={() => setActive(i)} onPointerMove={() => setActive(i)} onPointerLeave={() => setActive(null)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {a && (
          <Tooltip x={Math.min(aS ? x((aS.q25 + aS.q75) / 2) : left, width * 0.45)} y={TOP + (active + 1) * ROW} width={width}>
            <div className="t-head">{fmtDay(a.date)}{a.date === planningDay ? ' · planning day' : ''}</div>
            <div><span className="t-val num">{a.shortfallProb == null ? '—' : fmtProb(a.shortfallProb, threshold)}</span> chance the roster falls short</div>
            <dl>
              <dt>Agents rostered</dt><dd>{a.rostered == null ? '—' : fmtInt(a.rostered)}</dd>
              <dt>Agents required (90%)</dt><dd>{fmtRange(a.required.q05, a.required.q95)}</dd>
              <dt>Spare or short (90%)</dt><dd>{aS ? fmtSignedRange(aS.q05, aS.q95) : '—'}</dd>
              <dt>Calls forecast (90%)</dt><dd>{fmtRange(a.calls[0], a.calls[4])}</dd>
              <dt>Busiest hour</dt><dd>{fmtShare(a.peakShare)} of the day</dd>
            </dl>
            {a.own && <div className="t-note">Your own roster.</div>}
            {a.rostered != null && !a.own && lockedFrom[a.date] && (
              <div className="t-note">Stand-in roster: fixed with data to {fmtDay(lockedFrom[a.date])}, at the 90th percentile of the forecast made then ({fmtInt(a.lockedCalls)} calls).</div>
            )}
            {a.holiday && <div className="t-note">{a.holiday}.</div>}
            <div className="t-note"><StaffStatus row={a} /></div>
          </Tooltip>
        )}
      </div>
      </div>
      <button className="btn link small" type="button" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable} style={{ marginTop: 6 }}>
        {showTable ? 'Hide table' : 'Show these numbers as a table'}
      </button>
      {showTable && (
        <div className="table-scroll">
          <table className="data">
            <caption className="sr-only">Staffing outlook</caption>
            <thead>
              <tr><th>Day</th><th>Rostered</th><th>Required (90%)</th><th>Spare or short (90%)</th><th>Chance of shortfall</th><th>Calls forecast (90%)</th><th className="txt">Status</th></tr>
            </thead>
            <tbody>
              {outlook.map((r, i) => (
                <tr key={r.date}>
                  <td>{fmtDay(r.date)}</td>
                  <td>{r.rostered == null ? '—' : fmtInt(r.rostered)}</td>
                  <td>{fmtRange(r.required.q05, r.required.q95)}</td>
                  <td>{spares[i] ? fmtSignedRange(spares[i].q05, spares[i].q95) : '—'}</td>
                  <td>{r.shortfallProb == null ? '—' : fmtProb(r.shortfallProb, threshold)}</td>
                  <td>{fmtRange(r.calls[0], r.calls[4])}</td>
                  <td className="txt"><StaffStatus row={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * The staffing assumptions and the reader's own roster. Shown full width under the two
 * charts, because they change the lead story as well as the staffing chart.
 */
export function Assumptions({ params, setParams, defaults, ready, fitFailed, outlook }) {
  const isDefault = params.ahtSec === defaults.ahtSec && params.shrinkage === defaults.shrinkage
    && params.sl === defaults.sl && params.rosterAdjust === 0 && !params.rosterOwn;
  return (
      <section className="assume" aria-labelledby="assume-h">
        <h3 id="assume-h">Staffing assumptions you can change</h3>
        <p className="hint">
          The stand-in roster uses the 90th percentile of the call forecast made 14 days earlier. Changing handle time or
          shrinkage changes both staffing need and that stand-in. Enter a fixed roster below to see how those assumptions
          affect risk against the agents actually scheduled.
        </p>
        <div className="assume-grid">
          <div className="field">
            <label htmlFor="aht">Average handle time <output>{(params.ahtSec / 60).toFixed(1)} min</output></label>
            <input id="aht" type="range" min="180" max="480" step="15" value={params.ahtSec} disabled={!ready}
              onChange={(e) => setParams({ ...params, ahtSec: +e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="shr">Shrinkage (paid time off the phones) <output>{Math.round(params.shrinkage * 100)}%</output></label>
            <input id="shr" type="range" min="0.15" max="0.45" step="0.01" value={params.shrinkage} disabled={!ready}
              onChange={(e) => setParams({ ...params, shrinkage: +e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="sl">Service level target</label>
            <select id="sl" value={params.sl} disabled={!ready} onChange={(e) => setParams({ ...params, sl: e.target.value })}>
              {SERVICE_LEVELS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="adj">Change every day’s roster by <output>{params.rosterAdjust > 0 ? '+' : ''}{params.rosterAdjust} agents</output></label>
            <input id="adj" type="range" min="-30" max="30" step="1" value={params.rosterAdjust} disabled={!ready}
              onChange={(e) => setParams({ ...params, rosterAdjust: +e.target.value })} />
          </div>
        </div>
        <details className="own-roster">
          <summary>Use your own roster instead of the stand-in</summary>
          <p className="hint">Enter agents scheduled for each day’s busiest hour. A blank uses that day’s stand-in where available. Zero means nobody is rostered. The adjustment above applies to every day.</p>
          <div className="roster-grid">
            {outlook.map((r) => (
              <label key={r.date}>{fmtDay(r.date)}
                <input type="number" inputMode="numeric" min="0" max="999" disabled={!ready}
                  placeholder={r.standIn != null ? String(r.standIn) : !ready && r.rostered != null ? String(r.rostered) : 'No stand-in'}
                  value={params.rosterOwn?.[r.date] ?? ''}
                  onChange={(e) => {
                    const own = { ...params.rosterOwn };
                    if (e.target.value === '') delete own[r.date];
                    else own[r.date] = Math.min(999, Math.max(0, Math.round(e.target.valueAsNumber)));
                    setParams({ ...params, rosterOwn: Object.keys(own).length ? own : null });
                  }} />
              </label>
            ))}
          </div>
          {params.rosterOwn && <p className="small" style={{ marginTop: 6 }}><button className="btn link" type="button" onClick={() => setParams({ ...params, rosterOwn: null })}>Back to the stand-in roster</button></p>}
        </details>
        <p className="small" style={{ marginTop: 8 }}>
          {!ready && (fitFailed ? 'The browser fit failed. The published assumptions are shown.' : 'Controls unlock when the model has finished fitting in your browser. ')}
          {!isDefault && (
            <button className="btn link" type="button" onClick={() => setParams({ ...defaults, rosterAdjust: 0, rosterOwn: null })}>Reset to the published assumptions</button>
          )}
        </p>
      </section>
  );
}
