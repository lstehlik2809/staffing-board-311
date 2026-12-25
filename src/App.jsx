import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULTS, WIDER_PRIORS } from './model/config.js';
import { fmtDay } from './model/calendar.js';
import { staffingOutlook, evaluateSignals, buildFacts, huddleStatus, volumeWindow, ROUTINE } from './model/board.js';
import { templateStatements } from './model/statements.js';
import { dayContrast } from './model/contrast.js';
import { SERVICE_LEVELS } from './components/StaffingPanel.jsx';
import Board from './pages/Board.jsx';
import Why from './pages/Why.jsx';
import Method from './pages/Method.jsx';
import { jumpTo } from './lib/ui.jsx';

// Three pages for three readers: the planner, somebody who wants to know why the board looks
// like this, and somebody who wants to check it. The published edition behind them is one.
const PAGES = [['board', 'Board'], ['why', 'Why it looks like this'], ['method', 'Method']];

const BASE = import.meta.env.BASE_URL;
const nyToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const withYear = (iso) => `${fmtDay(iso)} ${iso.slice(0, 4)}`;
const CASES = { quiet: 'A', jump: 'B', rise: 'C' };

// statements: 'written' = as published (machine-written when the run used the language model),
// 'rules' = the rule-based sentences for the same facts (the control arm of the test), 'off'.
const readHash = () => {
  const q = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const st = q.get('statements');
  const view = Object.keys(CASES).find((id) => CASES[id] === q.get('case')) || q.get('view') || 'live';
  const page = PAGES.some(([id]) => id === q.get('page')) ? q.get('page') : 'board';
  return { page, view, stmt: st === 'off' ? 'off' : st === 'rules' ? 'rules' : 'written' };
};

const hashFor = ({ page, view, stmt }) => {
  const q = new URLSearchParams();
  if (page !== 'board') q.set('page', page);
  if (CASES[view]) q.set('case', CASES[view]);
  else if (view !== 'live') q.set('view', view);
  if (stmt !== 'written') q.set('statements', stmt);
  return q.toString();
};

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

const idOf = (b) => `${b.mode}|${b.scenario ? b.scenario.id : 'live'}|${b.generatedAt}`;
const defaultsOf = (b) => {
  const a = b.staffing.assumptions;
  const sl = SERVICE_LEVELS.find((s) => s.slTarget === a.slTarget && s.answerSec === a.answerSec) || SERVICE_LEVELS[1];
  return { ahtSec: a.ahtSec, shrinkage: a.shrinkage, sl: sl.key, rosterAdjust: 0, rosterOwn: null };
};

export default function App() {
  const initial = useMemo(readHash, []);
  const [page, setPage] = useState(initial.page);
  const [view, setView] = useState(initial.view);
  const [stmt, setStmt] = useState(initial.stmt);
  const showStatements = stmt !== 'off';
  // Light by default, whatever the system setting; Dark and Auto (follow the system) on request.
  const [theme, setTheme] = useState('light');
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);
  const [scenarios, setScenarios] = useState([]);
  const [params, setParams] = useState(null);
  const [fitCfg, setFitCfg] = useState(null);
  const [fit, setFit] = useState({ status: 'idle', result: null, boardId: null });
  const workerRef = useRef(null);
  const [explain, setExplain] = useState(false);
  const pendingJump = useRef(null);
  const mainRef = useRef(null);
  // The model is fitted in the browser only for a reader who opens Method: the Board shows the
  // published figures, and a phone should not spend seconds of computing on a page that needs none.
  const [wantFit, setWantFit] = useState(initial.page === 'method');
  useEffect(() => { if (page === 'method') setWantFit(true); }, [page]);

  // ---- page and view state in the URL, so a page or a test case can be shared as a link.
  // A change of page is a step in the browser's history; a change of case or statements is not.
  useEffect(() => {
    const hash = hashFor({ page, view, stmt });
    if (hash === window.location.hash.replace(/^#/, '')) return;
    const url = hash ? `#${hash}` : window.location.pathname + window.location.search;
    window.history[readHash().page === page ? 'replaceState' : 'pushState'](null, '', url);
  }, [page, view, stmt]);

  useEffect(() => {
    const onHash = () => { const h = readHash(); setPage(h.page); setView(h.view); setStmt(h.stmt); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // A new page starts at its top, or at the part the reader asked for.
  const shown = useRef(page);
  useEffect(() => {
    document.title = page === 'board' ? '311 Staffing Board' : `${PAGES.find(([id]) => id === page)[1]} · 311 Staffing Board`;
    if (shown.current === page) return;
    shown.current = page;
    const id = pendingJump.current;
    pendingJump.current = null;
    window.scrollTo(0, 0);
    // Charts take their height only once they know their width, so the jump waits for them.
    if (id) setTimeout(() => jumpTo(id, { instant: true }), 120);
    else if (mainRef.current) mainRef.current.focus({ preventScroll: true });
  }, [page]);

  useEffect(() => {
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    getJson(`${BASE}data/scenarios/index.json`).then((items) => setScenarios(items.map((s) => ({ ...s, label: `Case ${CASES[s.id] || s.id}` })))).catch(() => setScenarios([]));
  }, []);

  // ---- load the board (live or an invented-data scenario)
  useEffect(() => {
    let cancelled = false;
    setError(null);
    const url = view === 'live' ? `${BASE}data/board.json` : `${BASE}data/scenarios/${view}.json`;
    getJson(url).then((b) => {
      if (cancelled) return;
      setBoard(b);
      setParams(defaultsOf(b));
      setFitCfg({ seed: b.model.sampler.seed, priors: 'default', nonce: 0 });
    }).catch((e) => { if (!cancelled) { setBoard(null); setError(e.message); } });
    return () => { cancelled = true; };
  }, [view]);

  // ---- fit the model in a worker: same code, same seed as the pipeline
  useEffect(() => {
    if (!board || !fitCfg || !wantFit) return undefined;
    if (workerRef.current) workerRef.current.terminate();
    const worker = new Worker(new URL('./worker/fit.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const boardId = idOf(board);
    const id = `${boardId}|${fitCfg.seed}|${fitCfg.priors}|${fitCfg.nonce}`;
    // While a new fit runs, keep the previous one for this board on screen (dimmed),
    // so the numbers never fall back to a different state halfway through.
    setFit((f) => ({ status: 'running', fraction: 0, result: f.boardId === boardId ? f.result : null, boardId }));
    const showPublished = (message) => {
      setFit({ status: 'error', message, result: null, boardId });
      setParams(defaultsOf(board));
    };
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.id !== id) return;
      if (m.type === 'progress') setFit((f) => (f.status === 'running' ? { ...f, fraction: m.fraction } : f));
      else if (m.type === 'done') setFit({ status: 'done', result: m, boardId });
      else if (m.type === 'error') showPublished(m.message);
    };
    worker.onerror = (e) => showPublished(e.message || 'the worker failed to start.');
    worker.postMessage({
      id,
      series: board.series,
      settings: {
        ...board.model.sampler, seed: fitCfg.seed, kappa: board.model.kappa,
        priors: fitCfg.priors === 'wider' ? WIDER_PRIORS : board.model.priors,
      },
      planningDay: board.planningDay,
      horizon: DEFAULTS.horizon,
      outlookDays: board.staffing.outlook.length,
      rules: board.staffing.rules,
    });
    return () => worker.terminate();
  }, [board, fitCfg, wantFit]);

  const defaultCfg = useMemo(() => (board ? { seed: board.model.sampler.seed } : null), [board]);
  const fitted = board && fit.boardId === idOf(board) ? fit.result : null;

  // ---- everything that depends on the reader's settings, recomputed by the same rule code
  const live = useMemo(() => {
    if (!board || !params) return null;
    const sl = SERVICE_LEVELS.find((s) => s.key === params.sl) || SERVICE_LEVELS[1];
    const st = { ...board.staffing.assumptions, ahtSec: params.ahtSec, shrinkage: params.shrinkage, slTarget: sl.slTarget, answerSec: sl.answerSec };
    const forecast = fitted ? fitted.forecast : board.forecast;
    const outlook = fitted
      ? staffingOutlook({ basis: fitted.basis, locked: board.staffing.locked, peakShare: board.staffing.peakShare, st, rules: board.staffing.rules, rosterAdjust: params.rosterAdjust, rosterOwn: params.rosterOwn })
      : board.staffing.outlook;
    const day = board.pastDays[board.pastDays.length - 1];
    const week = board.weeks.blocks[board.weeks.blocks.length - 1];
    const signals = evaluateSignals({ day, week, outlook, topics: board.topics });
    const nextDay = forecast.find((f) => f.date === board.planningDay) || null;
    const facts = buildFacts({
      asOf: board.asOf, planningDay: board.planningDay, day, week,
      pastWindow: volumeWindow(board.pastDays), nextDay, outlook, topics: board.topics, signals, rules: board.staffing.rules,
    });
    // A published sentence stays only while the facts it was written from are still the facts on screen.
    const same = (key) => JSON.stringify(facts[key]) === JSON.stringify(board.facts[key]);
    const changedKeys = {
      headline: JSON.stringify(facts.staffing.decision) !== JSON.stringify(board.facts.staffing.decision),
      staffing_title: !same('staffing'),
      topics_title: !same('topics') || facts.volume.last_7_days_status !== board.facts.volume.last_7_days_status,
      volume_title: !same('volume'),
    };
    const published = board.narrative.statements;
    const tpl = templateStatements(facts);
    // 'rules' shows the rule-based sentences for the facts on screen: the control arm of the test.
    const statements = Object.fromEntries(Object.keys(tpl).map((key) => [key, stmt === 'rules' || changedKeys[key] ? tpl[key] : published[key]]));
    return { forecast, outlook, signals, facts, statements, changedKeys, changed: Object.values(changedKeys).some(Boolean) };
  }, [board, params, fitted, stmt]);

  const verification = useMemo(() => {
    if (!board || !fitted || fit.status !== 'done') return null;
    let maxDiff = 0;
    board.forecast.forEach((f, i) => {
      const g = fitted.forecast[i];
      if (!g) return;
      f.q.forEach((v, k) => { maxDiff = Math.max(maxDiff, Math.abs(g.q[k] - v) / Math.max(1, v)); });
    });
    return { maxDiff, match: maxDiff <= 0.01 };
  }, [board, fitted, fit.status]);

  if (error) {
    return (
      <div className="wrap"><div className="loading" role="alert">
        The board could not be loaded ({error}).{' '}
        {view !== 'live' && <button className="btn link" type="button" onClick={() => setView('live')}>Back to live data</button>}
      </div></div>
    );
  }
  if (!board || (board.scenario?.id || 'live') !== view || !live || !params || !fitCfg) return <div className="wrap"><div className="loading" role="status">Loading the board…</div></div>;

  const isLive = board.mode === 'live';
  // "Today" is the reader's real date on the live board, and the scenario's own date on invented data.
  const today = isLive ? nyToday() : board.runDate;
  const stale = isLive && today > board.runDate;
  const defaults = defaultsOf(board);
  const busy = fit.status === 'running' && !!fitted;

  // ---- which of the reader's settings differ from the published board
  const changes = [];
  if (params.ahtSec !== defaults.ahtSec) changes.push(`handle time ${(params.ahtSec / 60).toFixed(1)} min`);
  if (params.shrinkage !== defaults.shrinkage) changes.push(`shrinkage ${Math.round(params.shrinkage * 100)}%`);
  if (params.sl !== defaults.sl) changes.push(`service level ${params.sl.replace('/', '% in ')} s`);
  if (params.rosterOwn) changes.push('your own roster');
  if (params.rosterAdjust !== 0) changes.push(`roster ${params.rosterAdjust > 0 ? '+' : '−'}${Math.abs(params.rosterAdjust)} agents`);
  if (fit.status !== 'error' && fitCfg.seed !== defaultCfg.seed) changes.push(`model seed ${fitCfg.seed}`);
  if (fit.status !== 'error' && fitCfg.priors !== 'default') changes.push('wider priors');
  const resetAll = () => {
    setParams(defaults);
    if (fitCfg.seed !== defaultCfg.seed || fitCfg.priors !== 'default') setFitCfg({ seed: defaultCfg.seed, priors: 'default', nonce: (fitCfg.nonce || 0) + 1 });
  };

  // who wrote what: the rules arm is always rule-based; a changed setting makes the affected sentences rule-based too
  const provenanceOf = (key) => (stmt === 'rules' ? 'template' : live.changedKeys[key] ? 'custom' : board.narrative.source);
  const hs = isLive ? huddleStatus(board.generatedAt, board.runDate) : null;
  const contrast = dayContrast({ series: board.series, pastDays: board.pastDays });
  const hrefFor = (p) => `#${hashFor({ page: p, view, stmt })}`;
  const go = (p, id = null) => {
    if (p === page) { if (id) jumpTo(id); return; }
    pendingJump.current = id;
    setPage(p);
  };
  const openCase = (id) => { setView(id); go('board'); };

  const tools = (
    <div className="tools" role="group" aria-label="Demo tools">
      <label>View
        <select aria-label="View" value={view} onChange={(e) => setView(e.target.value)}>
          <option value="live">Live data</option>
          {scenarios.map((s) => <option key={s.id} value={s.id}>Invented · {s.label}</option>)}
        </select>
      </label>
      <label>Statements
        <select aria-label="Statements" value={stmt} onChange={(e) => setStmt(e.target.value)}>
          <option value="written">{board.narrative.source === 'llm' ? 'Machine-written' : 'Rule-based (published)'}</option>
          <option value="rules">Rule-based, same facts</option>
          <option value="off">Off</option>
        </select>
      </label>
      <label>Theme
        <select aria-label="Theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
          <option value="light">Light</option><option value="dark">Dark</option><option value="auto">Auto (system)</option>
        </select>
      </label>
    </div>
  );

  return (
    <div className={`wrap on-${page}`}>
      <header>
        <div className="masthead">
          <p className="ear">Data to<b>{withYear(board.asOf)}</b></p>
          <h1>311 Staffing Board</h1>
          <p className="ear right">Planning<b>{withYear(board.planningDay)}</b></p>
        </div>
        <div className="pages">
          <nav aria-label="Pages">
            {PAGES.map(([id, label]) => <a key={id} href={hrefFor(id)} aria-current={page === id ? 'page' : undefined}>{label}</a>)}
          </nav>
          {page === 'board' && (
            <label className="check explain"><input type="checkbox" checked={explain} onChange={(e) => setExplain(e.target.checked)} /> Explain this board</label>
          )}
        </div>
      </header>

      {!isLive && (
        <div className="notice" role="note">
          <span><b>Case {CASES[view] || view} · invented data.</b> Read this edition as the planner at the {fmtDay(board.runDate)} huddle.</span>
          <button className="btn" type="button" onClick={() => setView('live')}>Back to live data</button>
        </div>
      )}
      {stale && page !== 'why' && (
        <div className="notice" role="alert">
          <span><b>Past edition.</b> These figures belong to the {fmtDay(board.runDate)} huddle. A newer edition is needed for today’s planning decision.</span>
        </div>
      )}
      {hs && hs.late && !stale && page !== 'why' && (
        <div className="notice" role="note">
          <span><b>Published after its huddle.</b> This edition went out at {hs.time} New York time and the huddle starts at {hs.huddle}, so check that the 16:00 deadline can still be met.</span>
        </div>
      )}
      {changes.length > 0 && page !== 'why' && (
        <div className="notice" role="status">
          <span><b>Your settings, not the published board:</b> {changes.join('; ')}. {live.changed ? 'Sentences that depend on them are now rule-based.' : 'The published sentences still match these numbers.'}</span>
          <button className="btn" type="button" onClick={resetAll}>Reset</button>
        </div>
      )}
      {fit.status === 'error' && fit.boardId === idOf(board) && page === 'method' && (
        <div className="notice" role="status"><span><b>Published figures shown.</b> The browser could not refit the model. Roster edits are unavailable.</span>
          <button type="button" className="btn link" onClick={() => jumpTo('model-h')}>View model details</button>
        </div>
      )}

      <main className="fade" key={`${page}|${idOf(board)}`} ref={mainRef} tabIndex={-1}>
        {page === 'board' && (
          <Board
            board={board} live={live} routine={ROUTINE} statement={showStatements ? live.statements.headline : null} provenance={provenanceOf('headline')}
            stale={stale} explain={explain} go={go} hrefFor={hrefFor} contrast={contrast}
          />
        )}
        {page === 'why' && (
          <Why board={board} live={live} routine={ROUTINE} provenance={provenanceOf('headline')} contrast={contrast} go={go} cases={scenarios} openCase={openCase} hrefFor={hrefFor} />
        )}
        {page === 'method' && (
          <Method
            board={board} live={live} routine={ROUTINE} showStatements={showStatements} setStmt={setStmt} provenanceOf={provenanceOf} hs={hs} base={BASE} tools={tools}
            params={params} setParams={setParams} defaults={defaults} fit={fit} fitted={fitted} fitCfg={fitCfg} setFitCfg={setFitCfg} defaultCfg={defaultCfg}
            verification={verification} busy={busy} scenarios={scenarios} openCase={openCase}
          />
        )}
      </main>
    </div>
  );
}
