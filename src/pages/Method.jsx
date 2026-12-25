import React from 'react';
import Byline from '../components/Byline.jsx';
import VolumeChart from '../components/VolumeChart.jsx';
import StaffingPanel, { Assumptions } from '../components/StaffingPanel.jsx';
import TopicsGrid from '../components/TopicsGrid.jsx';
import ContrastPanel from '../components/ContrastPanel.jsx';
import { RoutineCard, AuditCard, ModelCard, Notes, HistoryCard } from '../components/Cards.jsx';
import { jumpTo } from '../lib/ui.jsx';
import { addDays, diffDays, fmtDay } from '../model/calendar.js';

// What each chart is, in plain words. Shown as the title when statements are off.
const NEUTRAL = {
  volume_title: 'Daily calls and the range expected the day before',
  staffing_title: 'Agents spare or short against the roster over the next days',
  topics_title: '7-day call totals: all calls and the highest-volume topics',
};

/** Everything behind the board: full charts, settings, track record, rules, checks, data and the test. */
export default function Method({
  board, live, routine, showStatements, setStmt, provenanceOf, hs, base, tools,
  params, setParams, defaults, fit, fitted, fitCfg, setFitCfg, defaultCfg, verification, busy, scenarios, openCase,
}) {
  const days = board.staffing.outlook.length;
  const lagDays = Math.max(0, Math.min(diffDays(board.runDate, board.asOf), board.forecast.length));
  const lastForecastDay = addDays(board.planningDay, days - 1);
  const title = (key) => (showStatements ? live.statements[key] : NEUTRAL[key]);
  const byline = (key) => (showStatements ? <Byline narrative={board.narrative} provenance={provenanceOf(key)} /> : null);
  const contents = [
    ['staff-h', 'Roster and your own figures'], ['vol-h', 'Daily calls'], ['topics-h', `All ${board.topics.length} call topics`],
    ['contrast-h', 'Compared with an ordinary dashboard'], ...(board.history ? [['history-h', 'How often it fires']] : []),
    ['routine-h', 'Rules and owners'], ['audit-h', 'How sentences are checked'], ['model-h', 'Forecast track record'],
    ['notes-h', 'Data and definitions'], ['test-h', 'Test it'],
  ];

  return (
    <div className="method">
      <header className="method-head">
        <h2 id="method-h">Method</h2>
        <nav className="contents" aria-label="On this page">
          {contents.map(([id, label]) => <button key={id} className="btn link" type="button" onClick={() => jumpTo(id)}>{label}</button>)}
        </nav>
        {tools}
      </header>

      <section className="story" aria-labelledby="staff-h">
        <h2 className="headline" id="staff-h">{title('staffing_title')}</h2>
        {byline('staffing_title')}
        <p className="chart-sub">At the busiest hour, the range shows how many agents may be spare or short on an ordinary day. The shortfall risk also allows for exceptional demand.</p>
        <StaffingPanel
          outlook={live.outlook} planningDay={board.planningDay} lockedFrom={board.staffing.lockedFrom}
          ready={!!fitted} busy={busy} threshold={board.staffing.rules.shortfallProb}
        />
      </section>
      <Assumptions params={params} setParams={setParams} defaults={defaults} ready={!!fitted} fitFailed={fit.status === 'error'} outlook={live.outlook} />

      <section className="story" aria-labelledby="vol-h">
        <h2 className="headline" id="vol-h">{title('volume_title')}</h2>
        {byline('volume_title')}
        <p className="chart-sub">
          Each bar is the range expected for that day from the data up to the day before. Bars after the line are forecasts to {fmtDay(lastForecastDay)}, made from data to {fmtDay(board.asOf)}
          {lagDays > 0 ? `; the bracket marks the ${lagDays === 1 ? 'day' : `${lagDays} days`} pending when this edition was prepared.` : '.'}
        </p>
        <div className={busy ? 'busy' : undefined}>
          <VolumeChart pastDays={board.pastDays} forecast={live.forecast} asOf={board.asOf} planningDay={board.planningDay} outlookDays={days} today={board.runDate} />
        </div>
      </section>

      <section className="story" aria-labelledby="topics-h">
        <h2 className="headline" id="topics-h">{title('topics_title')}</h2>
        {byline('topics_title')}
        <p className="chart-sub">
          Calls in each of the last {board.weeks.blocks.length} seven-day periods, each judged against the range expected a week before. Every panel has its own scale, which does not start at zero. Select a panel to open its chart and numbers right below it.
        </p>
        <TopicsGrid weeks={board.weeks} topics={board.topics} />
      </section>

      <ContrastPanel board={board} />

      <div className="reference">
        {board.history && <HistoryCard history={board.history} />}
        <div className="ref-cols">
          <RoutineCard routine={routine} hs={hs} />
          <AuditCard narrative={board.narrative} facts={board.facts} base={base} />
          <ModelCard board={board} fit={{ ...fit, result: fitted }} fitCfg={fitCfg} setFitCfg={setFitCfg} verification={verification} defaultCfg={defaultCfg} />
        </div>
        <Notes board={board} base={base} scenarios={scenarios} openCase={openCase} setStmt={setStmt} />
      </div>
    </div>
  );
}
