import React, { useState } from 'react';
import Byline from '../components/Byline.jsx';
import { RosterFit, RecentDays, RecentWeeks } from '../components/Evidence.jsx';
import { agenda, verdictFor } from '../model/agenda.js';

const Note = ({ on, children }) => (on ? <p className="margin-note">{children}</p> : null);

/**
 * The planner's page: one decision, one sentence, what needs somebody today. Nothing here
 * explains the board unless the reader asks; the charts stay closed on a day that needs nothing.
 */
export default function Board({ board, live, routine, statement, provenance, stale, explain, setExplain, go, hrefFor, contrast }) {
  const row = live.outlook.find((r) => r.date === board.planningDay);
  const verdict = verdictFor(row, board.planningDay, { stale });
  const day = board.pastDays.at(-1), week = board.weeks.blocks.at(-1);
  const todo = agenda({
    signals: live.signals, day, week, outlook: live.outlook, topics: board.topics,
    rules: board.staffing.rules, routine, planningDay: board.planningDay, runDate: board.runDate,
  });
  const fired = new Set(todo.items.map((i) => i.id));
  const [choice, setChoice] = useState(null);           // null: follow the day; the reader's choice wins
  const open = choice ?? (!todo.quiet || explain);
  const flaggedTopics = board.topics.filter((t) => t.status === 'above' || t.status === 'below').slice(0, 2);

  return (
    <article className={`board${explain ? ' explained' : ''}`} aria-labelledby="verdict">
      <h2 className={`verdict is-${verdict.tone}`} id="verdict">{verdict.text}</h2>
      {statement && (
        <>
          <p className="standfirst">{statement}</p>
          <Byline narrative={board.narrative} provenance={provenance} />
        </>
      )}
      {row?.own && <p className="small">Based on the roster you entered.</p>}
      <Note on={explain}>
        <b>One conclusion, already reached.</b> Code decides the verdict from a fixed rule. The sentence adds the chance behind it.
        A language model may word that sentence, but every number is computed and checked by code.
      </Note>

      <section className="todo" aria-label="What needs attention">
        {todo.items.length > 0 && (
          <ol>
            {todo.items.map((i) => (
              <li key={i.id}>
                <h3>{i.title}</h3>
                <p className="who">{i.who}, {i.when}</p>
                {i.evidence && <p>{i.evidence}</p>}
                <p>{i.response}</p>
              </li>
            ))}
          </ol>
        )}
        {todo.quiet && <p className="nothing">Nothing else needs attention. All four checks are clear.</p>}
        {todo.unchecked && <p className="unchecked"><b>Incomplete.</b> {todo.unchecked}</p>}
        {todo.watch && <p className="watch"><b>Watch, no action yet.</b> {todo.watch}</p>}
        <Note on={explain}>
          <b>Mostly empty on purpose.</b> Something appears here only when a rule fires, with one owner, one deadline and one response.
          Later days are watched and not acted on, because their forecast will move before they are decided.
        </Note>
      </section>

      <section className="why-today">
        <button className="btn link disclose" type="button" aria-expanded={open} onClick={() => setChoice(!open)}>{open ? 'Hide the evidence' : 'Show the evidence'}</button>
        {open && (
          <div className="evidence-row">
            <RosterFit outlook={live.outlook} planningDay={board.planningDay} rules={board.staffing.rules} />
            {(fired.has('day') || !(fired.has('week') || fired.has('topics'))) && <RecentDays pastDays={board.pastDays} />}
            {fired.has('week') && <RecentWeeks item={{ name: 'All calls', blocks: board.weeks.blocks }} />}
            {fired.has('topics') && flaggedTopics.map((t) => <RecentWeeks key={t.name} item={t} />)}
          </div>
        )}
        {contrast.days > 0 && (
          <Note on={explain}>
            <b>A range instead of a red arrow.</b> A tile that turns red at ±10% on last week would have flagged {contrast.tile} of the last {contrast.days} days.
            The expected range flagged {contrast.limits}. A forecast is only ever drawn as a range, so there is no line to second-guess.
          </Note>
        )}
      </section>

      <footer className="board-foot">
        <label className="check"><input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} /> Explain this board</label>
        <a href={hrefFor('why')}>Why it looks like this</a>
        <button className="btn link" type="button" onClick={() => go('method', 'staff-h')}>Exact numbers and your own roster</button>
        <p className="small">
          {board.mode === 'live' ? 'A demonstration. Call counts come from NYC 311; the roster and rules are illustrative.' : 'Invented calls and staffing figures.'}
        </p>
      </footer>
    </article>
  );
}
