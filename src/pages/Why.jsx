import React from 'react';
import Byline from '../components/Byline.jsx';
import { RecentDays } from '../components/Evidence.jsx';
import { Tile } from '../components/ContrastPanel.jsx';
import { fmtDay } from '../model/calendar.js';
import { fmtInt, fmtRange } from '../model/format.js';

const SERIES = [
  ['Dashboards without decisions', 'https://andrewmarritt.substack.com/p/dashboards-without-decisions'],
  ['The hidden costs of dashboards', 'https://andrewmarritt.substack.com/p/the-hidden-costs-of-dashboards'],
  ['What to do when you have to build a dashboard', 'https://andrewmarritt.substack.com/p/what-to-do-when-you-have-to-build'],
];

function Step({ n, title, children, exhibit }) {
  return (
    <li className="step">
      <div className="step-text">
        <h3><span className="step-n" aria-hidden="true">{n}</span>{title}</h3>
        {children}
      </div>
      <div className="step-exhibit">{exhibit}</div>
    </li>
  );
}

/** The guided explanation: five steps from an ordinary tile to the board, on this edition's own data. */
export default function Why({ board, live, routine, provenance, contrast, go, cases, openCase, hrefFor }) {
  // The most useful example is a day the tile turned red and the limits did not; otherwise the latest day.
  const example = [...contrast.rows].reverse().find((r) => r.tile && !r.limits)
    || [...contrast.rows].reverse().find((r) => r.judged) || contrast.latest;
  const day = board.pastDays.find((d) => d.date === example?.date);
  const within = day?.status === 'within';
  const tileDays = new Set(contrast.rows.filter((r) => r.tile).map((r) => r.date));
  const h = board.history;
  const isLive = board.mode === 'live';

  return (
    <article className="why" aria-labelledby="why-h">
      <header className="why-head">
        <h2 id="why-h">A dashboard shows numbers. This board starts from a decision.</h2>
        <p>
          Every day a contact-centre planner decides whether tomorrow’s roster still fits. The board answers that and then gets out of the way.
          It follows Andrew Marritt’s argument that a dashboard earns its place only when a decision, an owner and a routine come first.
          Five steps show how it got here, {isLive ? 'using real calls to NYC 311' : 'using the invented calls in this test case'}.
        </p>
      </header>

      <ol className="steps">
        <Step n="1" title="Start with an ordinary tile" exhibit={<Tile latest={example} day={day} bare />}>
          <p>Calls on one day, compared with the same weekday a week before. Red means a change of 10% or more.</p>
          <p>Should the planner do anything? The tile cannot say. Each reader has to guess whether the change is unusual.</p>
        </Step>

        <Step n="2" title="Ask what an ordinary day looks like" exhibit={<RecentDays pastDays={board.pastDays} days={42} marked={tileDays} />}>
          {day?.lo != null && (
            <p>
              A model learns the usual level, weekday pattern and holidays, and draws the range it expects for each day in advance.
              For {fmtDay(day.date)} that was {fmtRange(day.lo, day.hi)}. The {fmtInt(day.calls)} calls were {within ? 'inside it' : `${day.status} it`}
              {day.holiday ? `. It was ${day.holiday}, which a tile does not know` : ''}.
            </p>
          )}
          <p>Over {contrast.days} comparable days the tile turned red <b>{contrast.tile}</b> {contrast.tile === 1 ? 'time' : 'times'}. The range flagged <b>{contrast.limits}</b>.</p>
          <p>Reacting to ordinary variation costs time and can make a stable process less stable.</p>
        </Step>

        <Step n="3" title="Agree the response before the chart" exhibit={(
          <table className="data routine-table">
            <thead><tr><th className="txt">When this is unusual</th><th className="txt">This person responds</th></tr></thead>
            <tbody>{routine.rules.map((r) => <tr key={r.id}><td className="txt">{r.check}</td><td className="txt">{r.responder}</td></tr>)}</tbody>
          </table>
        )}>
          <p>Four checks run every day. Each has a rule, one owner, a deadline and a response agreed in advance. If nothing fires, the board says so and the meeting moves on.</p>
          <p>Only tomorrow’s roster can call for a change today. A risk later in the week is listed as something to watch, because the forecast will move before that decision is due.</p>
          {h && <p>Replayed over past data, at least one check fired on {h.any.fired} of {h.any.tested} days.</p>}
        </Step>

        <Step n="4" title="Write the conclusion down" exhibit={(
          <blockquote className="sample">
            <p className="standfirst">{live.statements.headline}</p>
            <Byline narrative={board.narrative} provenance={provenance} />
          </blockquote>
        )}>
          <p>The planner should not have to work out what a chart means. One sentence states the conclusion and the probability behind it.</p>
          <p>
            A language model may word the sentence. Code does the analysis, supplies every number, and rejects a sentence that changes one,
            leaves out why a rule fired or offers a cause. <button className="btn link" type="button" onClick={() => go('method', 'audit-h')}>See the checks</button>
          </p>
        </Step>

        <Step n="5" title="Test whether it changes a decision" exhibit={(
          <div className="try">
            <p><b>Try it as the planner.</b> Read a case, then decide: how many agents for the planning day, what else needs attention, and who owns it?</p>
            <p className="try-cases">{cases.map((c) => <button key={c.id} className="btn" type="button" onClick={() => openCase(c.id)}>{c.label}</button>)}</p>
          </div>
        )}>
          <p>A clear board can still be useless. Show it to three people who would use it and ask them to read, judge and decide.</p>
          <p>If they would have done the same without it, it has not earned its place.</p>
        </Step>
      </ol>

      <footer className="why-foot">
        <p className="next"><a href={hrefFor('board')}>See the board that results</a> <a href={hrefFor('method')}>Check the method and the data</a></p>
        <p className="small">
          A demonstration. NYC 311 does not use this board, and its roster, rules and thresholds are illustrative. Read Andrew Marritt’s series:{' '}
          {SERIES.map(([t, href], i) => <React.Fragment key={href}>{i > 0 && ' · '}<a href={href} target="_blank" rel="noopener noreferrer">{t}<span className="sr-only"> (opens in a new tab)</span></a></React.Fragment>)}
        </p>
      </footer>
    </article>
  );
}
