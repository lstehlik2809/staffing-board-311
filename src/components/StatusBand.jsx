import React from 'react';
import { IconOk, IconAlert, IconPen, jumpTo } from '../lib/ui.jsx';
import { ruleEvidence, isJudged } from '../model/board.js';
import { fmtDay, addDays } from '../model/calendar.js';
import { fmtProb, plural } from '../model/format.js';

/**
 * Who wrote a sentence — printed under every statement, like a byline.
 * The huddle note also links to the inputs and checks.
 */
export function Byline({ narrative, provenance, onHow }) {
  let text;
  if (provenance === 'custom') text = 'Rule-based sentence from the figures shown';
  else if (provenance === 'template' || narrative.source !== 'llm') text = 'Rule-based sentence (no language model)';
  else text = 'Machine-written, checked by code';
  return (
    <p className="byline" title={narrative.reason || undefined}>
      <IconPen />{text}
      {onHow && <> · <button className="btn link" type="button" onClick={onHow}>how it was written</button></>}
    </p>
  );
}

function rosterDecision(row, stale) {
  if (!row || row.status === 'no_roster') return 'Roster needed for this decision';
  if (row.status === 'surplus') return stale ? 'Spare capacity flagged' : 'Review spare capacity';
  if (row.status === 'shortfall') return stale ? `${row.addAgents} additional agents indicated` : `Add ${row.addAgents} ${plural(row.addAgents, 'agent', 'agents')}`;
  return stale ? `${row.rostered} agents met the roster rule` : `Keep ${row.rostered} agents rostered`;
}

export default function StatusBand({ board, live, statement, provenance, showStatements, onHow, stale, serviceLevel }) {
  const fired = live.signals.filter((s) => s.triggered);
  const incomplete = live.signals.filter((s) => s.incomplete);
  const row = live.outlook.find((r) => r.date === board.planningDay);
  const threshold = board.staffing.rules.shortfallProb;
  const risk = row?.shortfallProb;
  const change = row?.status === 'shortfall' || row?.status === 'surplus';
  const ctx = {
    day: board.pastDays[board.pastDays.length - 1], week: board.weeks.blocks[board.weeks.blocks.length - 1],
    outlook: live.outlook, topics: board.topics, rules: board.staffing.rules,
  };
  const sig = Object.fromEntries(live.signals.map((s) => [s.id, s]));
  // The verdict is fixed by the rules; the sentence after it is the written statement.
  let rest = statement || '';
  const m = rest.match(/^(No action needed\.|Action needed:)\s*(.*)$/s);
  if (m) rest = m[2].charAt(0).toUpperCase() + m[2].slice(1);

  return (
    <section className="lead-story" aria-labelledby="status-h">
      <div>
        <p className="kicker">{fmtDay(board.planningDay)} · peak-hour roster</p>
        <h2 className={`verdict ${risk == null || row.status === 'surplus' ? 'is-watch' : change ? 'is-alert' : 'is-ok'}`} id="status-h">
          {rosterDecision(row, stale)}
        </h2>
        <p className="decision-evidence">
          {risk == null ? 'Enter a roster to estimate shortfall risk.' : <>
            <b>{fmtProb(risk, threshold)} shortfall risk</b> with {row.rostered} agents. The rule calls for cover at {fmtProb(threshold)}.
            {row.status === 'shortfall' && <> The model indicates {row.rostered + row.addAgents} agents would bring risk below the threshold.</>}
            {row.status === 'surplus' && <> There is a {fmtProb(row.surplusProb)} chance that {Math.floor(row.rostered * board.staffing.rules.surplusShare)} agents or fewer would cover demand.</>}
          </>}
        </p>
        {risk != null && <p className="decision-source">Service target · {serviceLevel.label}</p>}
        <p className="decision-source">{row?.own ? 'Your roster' : risk == null ? 'Roster unavailable' : 'Illustrative roster'} · {change
          ? `Duty workforce planner · decision due 16:00 New York time, ${fmtDay(addDays(board.planningDay, -1))}`
          : `Huddle on ${fmtDay(board.runDate)}`}</p>
        <button className="btn link small" type="button" onClick={() => jumpTo(risk == null ? 'assume-h' : 'staff-h')}>{risk == null ? 'Enter peak-hour cover' : 'See all seven roster days'} ↓</button>
        {showStatements && (
          <div className="huddle-note">
            <p className="kicker">Huddle notes</p>
            <p className="standfirst">{rest}</p>
            <Byline narrative={board.narrative} provenance={provenance} onHow={onHow} />
          </div>
        )}
      </div>
      <div>
        <p className="kicker">Huddle checks · {fired.length} of {live.signals.length} fired{incomplete.length ? ` · ${incomplete.length} incomplete` : ''}</p>
        <ul className="rules">
          {board.routine.rules.map((r) => {
            const s = sig[r.id];
            return (
              <li key={r.id}>
                {s.triggered ? <IconAlert /> : s.incomplete ? <span className="unknown-icon" aria-hidden="true">?</span> : <IconOk />}
                <span className="name">{s.triggered ? <button className="btn link" type="button" onClick={() => jumpTo(
                  { staffing: 'staff-h', day: 'vol-h', week: 'topic-All%20calls', topics: `topic-${encodeURIComponent(s.topics?.[0])}` }[r.id]
                )}>{r.check}</button> : r.check}</span>
                <span className={`state ${s.triggered ? 'fired' : s.incomplete ? 'partial' : 'clear'}`}>{s.triggered ? (s.incomplete ? 'Fired · partial' : 'Fired') : s.incomplete ? 'Incomplete' : 'Clear'}</span>
                <div className="evidence">{ruleEvidence(r.id, s.triggered, ctx)}</div>
                {s.incomplete && r.id === 'staffing' && <div className="evidence">Rosters available for {live.outlook.filter((d) => d.shortfallProb != null).length} of {live.outlook.length} days.</div>}
                {s.incomplete && s.triggered && r.id === 'topics' && <div className="evidence">{board.topics.filter((t) => isJudged(t.status)).length} of {board.topics.length} topics assessed.</div>}
                {s.triggered && (
                  <div className="response"><b>{r.responder}</b>, {r.deadline.charAt(0).toLowerCase() + r.deadline.slice(1)}: {r.response}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
