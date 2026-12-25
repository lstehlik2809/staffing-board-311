# 311 Staffing Board

**Live board: https://lstehlik2809.github.io/staffing-board-311/**

A working example of a people-analytics dashboard built to the criteria in Andrew Marritt's
[series on dashboards](https://andrewmarritt.substack.com/p/what-to-do-when-you-have-to-build):
a routine first, control limits always, a forecast only as a range, a written statement the
chart visibly supports, and a test that looks for a decision.

It answers one question for one person: **does tomorrow's contact-centre roster still fit the
forecast?** The data are the agent-handled calls to New York City's 311 line, published daily
on NYC Open Data. Shift staffing is one of the few people-related uses Marritt judges worth a
live display, because demand changes faster than the decision recurs and a quiet board is a
good outcome.

## Three pages

- **[Board](https://lstehlik2809.github.io/staffing-board-311/)** is what the planner needs at the huddle: one verdict, one sentence, and
  only what needs somebody today. On a quiet day it is almost empty.
- **[Why it looks like this](https://lstehlik2809.github.io/staffing-board-311/#page=why)** explains the design in five steps, from an ordinary tile to the board.
- **[Method](https://lstehlik2809.github.io/staffing-board-311/#page=method)** holds everything else: full charts, all 24 topics, assumptions and your own
  roster, the comparison with an ordinary dashboard, the alarm history, the checks, the model and the test.

The first version was a single page. It was busy, because it ran the huddle and taught the
argument in the same place.

## Where each criterion is met

| Marritt's criterion | Where it is |
|---|---|
| Name the decision, how often, and who acts | The board's verdict is the planning-day roster decision. Anything else that fired is one item with an owner and a deadline. |
| A rule for what counts as a signal | Four rules, each with a defined response, a responder and a deadline (`src/model/board.js`). Only the planning day can ask for a roster change; later days are listed to watch |
| Control limits, not traffic lights | Every day is judged against the range expected the day before; every 7-day total against the range expected a week before |
| Forecast only as a band from a tested model | The forecast is drawn as range bars with no line; the model's out-of-sample track record is on the page |
| Mostly empty | A quiet day shows the roster to keep, one sentence and one line saying nothing else needs attention. Missing evidence is named, never read as quiet. |
| A written statement the chart supports | Chart titles and the headline are sentences; each names the numbers its chart shows |
| LLM writes, code analyses | The language model receives only numbers and verdicts computed by code (`pipeline/narrate.mjs`) |
| State the uncertainty | Verdicts are "within / above / below the expected range", never "up" or "down" |
| Label it and keep a record | Every statement is tagged machine-written; inputs, prompt, raw output and checks are in `public/data/audit/` |
| Test whether it changes decisions | Three statement settings and three neutrally labelled invented cases let a facilitator run the read–judge–decide exercise. The roster recommendation and rules are available in every arm. |
| Show why control limits beat tiles | "The comparison": the same data as a tile and a traffic light, and what each would have flagged |
| Be honest about the alarm rate | "How often would it have fired?": the four rules replayed over the past from forecasts that had no later data |
| Make the comparison for the reader | The staffing chart plots agents spare or short (rostered − required) around zero, not two levels to subtract by eye |
| Parameters instead of "show me the numbers" | Handle time, shrinkage, service level and roster can be changed; the risk is recomputed in the browser |

## How it works

```
GitHub Actions, daily
  1. fetch      daily calls, top topics and the intraday profile from NYC Open Data (SoQL)
  2. ledger     one model fit per past day, using data up to that day only → honest control limits
  3. fit        the headline Bayesian model; if its own convergence check fails, a longer sampler
  4. rules      four signal rules → facts (numbers and verdicts, pre-formatted)
  5. write      OpenAI gpt-6.1-terra (reasoning effort medium) turns the facts into four sentences
  6. check      code verifies every number, verdict phrase, key figure and word limit; one retry, else templates
  7. audit      inputs, prompt, raw output, checks → public/data/audit/<run>.json
  8. publish    commit the data, build the site, deploy to GitHub Pages
Browser
  - draws the pages from board.json
  - on the Method page, fits the same model again in a Web Worker (same code, same seed, same sampler) and compares it
    with the published forecast; the staffing risk responds to the reader's assumptions, or to a
    roster the reader enters, without a server
```

The page has no backend. The API key lives only in the GitHub Actions secret; the language
model is never called from the browser.

### Which language model, and why a mid-size one

The language model only turns pre-computed facts into four sentences, and code checks every
number and verdict before anything is published. On the board's own inputs (the live board
and three scenarios, three runs each) `gpt-6.2-sol`, `gpt-6.1-terra` and `gpt-6-luna` all
passed every check first time; Terra's sentences were as clear as Sol's, while Luna's
"no action" headlines tended to say nothing beyond the verdict. The pipeline uses Terra. To
change it, edit `LLM.model` in `pipeline/narrate.mjs`; the next run rewrites the statements.

That comparison was between language models. It never asked whether a language model is needed
at all: the board also writes a rule-based sentence from the same facts, and in the first
version those templates were as clear and sometimes more informative (the model dropped the
numbers for a flagged topic that the template kept). Two things follow. The checks now require
what a fired rule found (its key figure) and each flagged topic's calls and expected range, so
a machine-written sentence cannot say less than the template. And the rule-based sentences are
a selectable arm on the page ("Statements → Rule-based, same facts"): Marritt's test is whether
the statement changes what people do, and the honest control for the language model is the
template, not nothing. Until someone runs it, the value of the language model here is unproven.

### The model

Log daily calls = a slowly drifting level + weekday and holiday effects + a one-day carry-over
+ noise, with separate noise for Monday–Friday, weekends and holidays. A second, wider noise
component absorbs exceptional days (about one in twenty), so they do not widen the range
expected of ordinary days: Shewhart's common and special causes as a mixture.

It is fitted by a blocked Gibbs sampler written in plain JavaScript (`src/model/gibbs.js`):
forward-filter/backward-sample for the level, conjugate draws for everything else, nothing to
tune. The same file runs in Node for the pipeline and in a Web Worker for the page.

"Expected range" means where 99.7% of ordinary days should fall given the data up to the day
before, the equivalent of three-sigma control limits. The limits shown for a past day come
from a fit that saw no data from that day or later (`data/ledger.json`). A fit that never
converged is flagged in the ledger and is not used to judge anything.

The headline fit is accepted only if it passes its own convergence check (R-hat at most 1.01,
effective sample at least 400). R-hat is a noisy statistic, so a fixed sampler passes on some
days and narrowly misses on others; a miss moves to a longer sampler (`samplerLadder` in
`src/model/config.js`) and the one that passed is published in `board.json`, so the browser
repeats exactly that fit.

**Topics get wider limits.** The call-topic panel checks 24 topics every day. Judged one by one
at three sigma, chance alone would flag a topic on about 1 day in 16, not once a year. Each
topic's limits are therefore widened (Sidak) so that the whole panel has the 0.27% chance of a
false flag that a single series has. Back-tested over the 65 days before this change, the
one-by-one rule flagged at least one topic on 22% of days; with the widened limits about 0.4% of
topic-weeks fall outside, close to the 0.27% they are built for. The model has no seasonal term, so topics with a season
(heating complaints from autumn) can still fire when the season starts.

### How often would it have fired?

`src/model/history.js` replays the four rules over the past 180 days using only what the
forecast ledger held at the time, and the page shows the result: how many days the board would
have asked somebody to act, in how many stretches. The staffing rule is judged on the planning
day only, as on the board, and is replayed exactly: the
ledger stores, for each horizon, the quantile of calls at which the shortfall risk reaches the
action threshold, so no roster has to be re-simulated. The replay uses today's assumptions and
intraday profile for every past day. The day rule fires on about 2% of days, not 0.3%: those are
days that are not ordinary (a holiday eve, Election Day), which is what the rule is for, but the
page says so instead of repeating the nominal "once a year".

### The comparison with an ordinary dashboard

`src/model/contrast.js` applies the kind of rule Marritt compares with control limits, on the
same data: a tile that turns red at ±10% against the same weekday last week, and a traffic light
that turns amber when a week is 20% above the previous four-week average. It counts what each
would have flagged next to what the limits flagged. Only dates and weekly totals both methods could
assess enter the comparison. Establishing alert accuracy would require outcome records.

### When the staffing rule fires

It fires for the planning day only, because that is the one roster decision due today. An earlier
version fired for any of the next seven days and raised alarms that then went away: the shortfall
risk for Wed 9 Dec 2026 stood at 25%, 37% and 26% in the editions of 3, 4 and 5 December, and was
23% by the deadline. A later day over a threshold is now listed as one to watch.

The response depends on what fired. Too few agents calls for overtime or the flex pool; too many
calls for time off or training. The written sentence must give the chance that decided the
verdict, and code rejects a roster title that leaves out an over-rostered day. The first edition of
25 December 2026 made that mistake: the rule fired for spare capacity while the chart title spoke
only of shortfall.

### Staffing

Erlang C for one pooled queue, sized for the busiest hour of the day. The roster for a day is
fixed 14 days ahead at the 90th percentile of the forecast made then. The board compares that
roster with today's forecast and reports the chance that the requirement exceeds it. The chart
shows the gap itself, agents spare or short at the busiest hour, on one scale centred on zero:
drawn as two levels, the weekday–weekend difference was the most visible thing on it. Handle
time, service level and shrinkage are illustrative assumptions, not NYC 311's figures.

That roster is a stand-in: the model's own forecast from 14 days earlier, so the rule measures
how far the forecast has moved since then rather than a real roster's margin. The reader can
enter their own peak-hour cover for individual days on the Method page. A blank restores that day's
stand-in, zero represents no cover, and a common adjustment applies to every day. The risk,
rule outcomes and planning-day recommendation update together.

### Look

The page is styled as a daily bulletin: a masthead with the two dates that scope everything,
a verdict in the largest type on the page, headlines with bylines, and
column rules instead of boxes. Written statements are set in Newsreader and everything
computed in Public Sans, so the typeface itself says which is which. The palette is
[this Color Hunt set](https://colorhunt.co/palette/f0e5cff7f6f2c8c6c64b6587) with data tints
derived from its ink blue; status colours are separate. Details and the reasoning are in
`docs/design-contract.md`.

## Run it locally

```
npm install
npm run pipeline:no-llm     # fetch, fit, write template statements (no API key needed)
npm run dev                 # open http://localhost:5173
npm test
```

With machine-written statements (Node 20.6 or later for `--env-file`):

```
node --env-file=.env pipeline/run.mjs            # .env holds OPENAI_API_KEY=...
node --env-file=.env pipeline/scenarios.mjs      # rebuild the invented-data scenarios
```

`node pipeline/run.mjs --offline` reuses the last fetch; `--force` rebuilds a board that already
holds the newest data. The first run fits about 3,100 models for the forecast ledger (a few
minutes on a laptop); later runs fit 25.

## Publish on GitHub Pages

1. Push this folder to a GitHub repository (default branch `main`).
2. Repository → Settings → Secrets and variables → Actions → add `OPENAI_API_KEY`.
   Optional: `SOCRATA_APP_TOKEN` for a higher NYC Open Data rate limit.
3. Repository → Settings → Pages → Source: **GitHub Actions**.
4. Actions → "Daily refresh and deploy" → Run workflow. After that it is attempted four times a
   day, from 06:17 UTC (off-peak minutes). GitHub can start a scheduled run hours late (the
   earlier 11:30 UTC schedule started at 19:04 and 20:11 UTC), so a run that finds nothing newer
   than what is published stops after the fetch, and the page says when each edition was
   published relative to the 13:00 New York huddle it is for.

To check that the API key works on a day with no new data, run the workflow by hand with
"Ask the language model for new statements…" ticked. A push to `main` only tests and deploys the board as committed; the scheduled and manual runs
fetch new data, write new statements and commit them. Without the secret the board still
refreshes, with rule-based sentences labelled as such.

## What it does not do

- **It is a demonstration.** Nobody at NYC 311 uses it; the routine, thresholds and staffing
  assumptions are illustrative. Marritt's first requirement, a real meeting with a real owner,
  cannot be met by a public demo. The board shows what that routine would need to contain.
- **The count is incomplete.** NYC notes that since March 2020 the dataset does not fully
  represent agent-handled calls. Read the level as an index of demand.
- **It does not explain.** It says when a number is outside its expected range, not why.
- **Staffing is simplified.** One queue, one peak hour, no abandonment, no skills, no intraday
  roster shape.
- **Holidays on weekends are not modelled**, nor are observed-holiday Fridays and Mondays.
- **The statements have not been tested on users.** The page contains the test, with three
  arms (machine-written, rule-based, none); running it with three planners is the step that
  would show whether the sentences change decisions, and whether the language model adds
  anything to the template.
- **The test was built after the display, not before.** Marritt's order is to test a mock-up
  with invented numbers first and to measure a programme by its kill rate. This board was built
  first; the invented scenarios make the test possible, they do not make it early.
- **The staffing roster is a stand-in** unless the reader enters their own.

## Layout

```
src/model/        the model, the rules, the facts, what the board lists (agenda.js), the template sentences, the history replay, and the tile comparison (shared by pipeline and page)
src/pages/        Board, Why it looks like this, Method
src/components/   the charts and cards they are built from
src/worker/       the in-browser fit
pipeline/         fetch, forecast ledger, analysis, statement writing and checks, scenarios
public/data/      board.json, scenarios, audit records (what the page reads)
data/ledger.json  as-of forecasts behind the control limits and the track record
tests/            model recovery, calibration, Erlang C, rules, statement checks, history, comparison
docs/             design contract and metric definitions
```

## Credits

Design criteria: Andrew Marritt, *Working Ideas* (November 2026). Data: NYC Open Data,
[311 Call Center Inquiry](https://data.cityofnewyork.us/City-Government/311-Call-Center-Inquiry/wewp-mm3p).
