import React, { useState } from 'react';
import { useWidth, useTextScale } from '../lib/ui.jsx';
import { fmtDay, fmtDayShort } from '../model/calendar.js';
import { fmtInt } from '../model/format.js';
import { dayContrast, weekContrast, contrastSentence, TILE, LIGHT, pctAbs } from '../model/contrast.js';

/**
 * The comparison Marritt asks for: the same data as an ordinary dashboard would show it
 * (a tile with an arrow, a traffic light), and what each way of judging would have flagged.
 * It uses the series the board already judges; nothing is added or removed.
 */

/** Two rows of day cells: the days a tile would have flagged, and the days the limits flagged. */
function DayStrips({ rows }) {
  const [ref, width] = useWidth();
  const k = useTextScale();
  const left = 95 * k, right = 23 * k;
  const cell = rows.length ? Math.max(0, (width - left - right) / rows.length) : 0;
  const H = 82 * k;
  const y1 = 22, y2 = 52 * Math.max(1, k * 0.9);
  const cx = (i) => left + (i + 0.5) * cell;
  const weekStarts = rows.map((r, i) => ({ r, i })).filter(({ r }) => new Date(`${r.date}T00:00:00Z`).getUTCDay() === 1);
  const labelStep = Math.max(1, Math.ceil(46 * k / Math.max(1, 7 * cell)));
  const flagWidth = Math.max(0, Math.min(10, cell * 0.85));
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg height={H} role="img" aria-label="One mark per day for the last six weeks: the days a tile would have turned red, and the days the control limits flagged. The list of days is in the table below.">
          <text x={0} y={y1 + 4} textAnchor="start">Ordinary tile</text>
          <text x={0} y={y2 + 4} textAnchor="start">Control limits</text>
          {rows.map((r, i) => (
            <g key={r.date}>
              {!r.judged && <circle cx={cx(i)} cy={y1} r={1.6} fill="var(--axis)" />}
              {!r.judged && <circle cx={cx(i)} cy={y2} r={1.6} fill="var(--axis)" />}
              {r.judged && (r.tile
                ? <rect x={cx(i) - flagWidth / 2} y={y1 - 6} width={flagWidth} height={12} fill="var(--tile-red)" />
                : <rect x={cx(i) - 1} y={y1 - 3} width={2} height={6} fill="var(--range)" />)}
              {r.judged && (r.limits
                ? <path d={`M${cx(i)} ${y2 - 8}L${cx(i) + flagWidth / 2} ${y2}L${cx(i)} ${y2 + 8}L${cx(i) - flagWidth / 2} ${y2}Z`} fill="var(--alert)" />
                : <rect x={cx(i) - 1} y={y2 - 3} width={2} height={6} fill="var(--range)" />)}
            </g>
          ))}
          {weekStarts.filter((_, n) => n % labelStep === 0).map(({ r, i }) => (
            <g key={`w${r.date}`}>
              <line x1={cx(i)} x2={cx(i)} y1={y2 + 12} y2={y2 + 17} stroke="var(--axis)" />
              <text x={cx(i)} y={y2 + 17 + 12 * k} textAnchor="middle">{fmtDayShort(r.date)}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

/** `bare`: only what an ordinary dashboard would show, without the verdict of the control limits. */
export function Tile({ latest, day, bare = false }) {
  if (!latest?.judged) return <p className="tile-note">The latest day has insufficient data for a comparison between the two rules.</p>;
  const up = latest.change >= 0;
  const red = latest.tile;
  return (
    <div className="tile" role="group" aria-label={`What an ordinary dashboard tile would show for ${fmtDay(latest.date)}`}>
      <p className="kicker">Calls · {fmtDay(latest.date)}</p>
      <p className="tile-num num">{fmtInt(latest.calls)}</p>
      <p className={`tile-arrow${red ? ' red' : ''}`}>
        <span aria-hidden="true">{up ? '▲' : '▼'}</span> {pctAbs(latest.change)} {up ? 'up' : 'down'}
        <span className="tile-vs"> on {fmtDay(prevDate(latest.date))} ({fmtInt(latest.prev)})</span>
      </p>
      {!bare && <p className="tile-note">
        {red ? 'The tile turns red.' : 'The tile stays quiet.'}{' '}
        {day && day.lo != null && (
          <>The control limits say: {day.status === 'within' ? 'within' : day.status} the expected range of {fmtInt(day.lo)}–{fmtInt(day.hi)}{day.holiday ? `, and the calendar says ${day.holiday}` : ''}.</>
        )}
      </p>}
    </div>
  );
}

const prevDate = (iso) => {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 7);
  return t.toISOString().slice(0, 10);
};

export default function ContrastPanel({ board, id = 'contrast-h' }) {
  const [open, setOpen] = useState(false);
  const d = dayContrast({ series: board.series, pastDays: board.pastDays });
  const w = weekContrast({ weeks: board.weeks, topics: board.topics });
  const latestDay = board.pastDays[board.pastDays.length - 1];
  const flaggedRows = d.rows.filter((r) => r.tile || r.limits);
  const maxBar = Math.max(1, w.windows);
  return (
    <section className="story contrast" aria-labelledby={id}>
      <p className="kicker">Alert comparison · {board.mode === 'live' ? 'NYC 311' : 'Invented calls'} · data through {fmtDay(board.asOf)} {board.asOf.slice(0, 4)}</p>
      <h2 className="headline" id={id}>{contrastSentence(d, w)}</h2>
      <p className="byline">Calculated from the same days and weeks in this edition.</p>
      <p className="chart-sub">
        An ordinary dashboard marks change with a tile and an arrow (red at {TILE.label}) and a traffic light (amber when
        a week is {LIGHT.label}). The model uses weekday and holiday information to estimate its expected range.
      </p>

      <div className="contrast-grid">
        <Tile latest={d.latest} day={latestDay} />
        <div>
          <p className="contrast-count"><b className="num">{d.tile}</b> of {d.days} days red on the tile · <b className="num">{d.limits}</b> flagged by the control limits{d.both > 0 ? ` (${d.both} by both)` : ''}</p>
          <DayStrips rows={d.rows} />
          <p className="small">Filled marks are flagged days; short ticks are days that were not; dots are days that could not be judged (no comparison week, or no usable record).</p>
        </div>
      </div>

      <div className="contrast-weeks">
        <p className="contrast-count">
          {w.windows} comparable weekly totals across all calls and {w.series - 1} topics. Only increases are counted here.
        </p>
        <div className="bars" role="img" aria-label={`Traffic light amber ${w.amber} of ${w.windows} series-weeks; control limits above their upper limit ${w.limitsAbove}.`}>
          <div className="bar-row"><span>Traffic light amber</span><span className="bar-track"><i style={{ width: `${(100 * w.amber) / maxBar}%` }} className="amber" /><b className="num">{w.amber}</b></span></div>
          <div className="bar-row"><span>Above the upper control limit</span><span className="bar-track"><i style={{ width: `${(100 * w.limitsAbove) / maxBar}%` }} className="lim" /><b className="num">{w.limitsAbove}</b></span></div>
        </div>
        <p className="small">
          Both rules flagged {w.both} of the same weekly totals. These counts show how often someone would be prompted to investigate.
          Judging whether an alert was worthwhile would require records of what happened and how the team responded.
        </p>
      </div>

      <button className="btn link small" type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={{ marginTop: 6 }}>
        {open ? 'Hide the flagged days' : 'Show the flagged days as a table'}
      </button>
      {open && (
        <div className="table-scroll">
          <table className="data">
            <caption className="sr-only">Days flagged by the tile or by the control limits</caption>
            <thead><tr><th>Day</th><th>Calls</th><th>Same weekday last week</th><th>Change</th><th className="txt">Tile</th><th className="txt">Control limits</th></tr></thead>
            <tbody>
              {flaggedRows.map((r) => (
                <tr key={r.date}>
                  <td>{fmtDay(r.date)}{r.holiday ? ` · ${r.holiday}` : ''}</td>
                  <td>{fmtInt(r.calls)}</td><td>{fmtInt(r.prev)}</td>
                  <td>{r.change >= 0 ? '+' : '−'}{pctAbs(r.change)}</td>
                  <td className="txt">{r.tile ? <span className="status-word tile-red">Red</span> : 'Quiet'}</td>
                  <td className="txt">{r.limits ? <span className="status-word alert">◆ Outside range</span> : 'Within range'}</td>
                </tr>
              ))}
              {flaggedRows.length === 0 && <tr><td colSpan={6} className="txt">Neither flagged a day.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
