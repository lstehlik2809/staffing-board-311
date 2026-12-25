# Design contract

Working specification for the 311 Staffing Board. Assumptions are marked; the routine,
thresholds and staffing figures are illustrative because no real team owns this demo.

## Audience and purpose

- **Primary user:** the duty workforce planner of a contact centre (assumed), at a ten-minute
  daily staffing huddle, on a desktop screen.
- **Purpose:** operational. Refreshed once a day, early morning New York time.
- **Primary decision:** does tomorrow's roster still fit the forecast, or do we call in the flex
  pool / offer time off? Recurs daily. The six days after are watched, not decided: their
  forecasts still move before their own deadlines.
- **Supporting questions:** Was the latest day unusual? Has the last week shifted? Is any call
  topic behaving differently?
- **Next action and owner:** defined per rule in `ROUTINE` (`src/model/board.js`): response,
  responder, deadline. The huddle is at 13:00 New York time and the staffing response is due
  16:00 the day before; the board is attempted four times a day from 06:17 UTC, and the page
  says when an edition went out after its huddle (scheduled GitHub runs can start hours late).
  Rules 3 and 4 have other owners (planning lead, knowledge lead) who are not in the huddle. They
  appear on the board only on a day their rule fires, as one item with their name on it. A real
  team would send it to them instead.
- **Cost of a wrong reading:** acting on noise (overtime paid for nothing) or missing a real
  shift (queues). The board is built to stay quiet unless a rule fires.
- **Viewport:** one column of text on every screen; charts sit side by side from about 900 px.
- **Non-goals:** explaining causes; intraday management; a full workforce-management system;
  exploration of the raw data.

## Three pages, three readers

The first version put the board, the argument for it and the proof of it on one page: about 3,500
words and more than six screens on an action day. Each part was useful to somebody, but the planner had to
walk past the other two. They are now separate pages of the same edition, with the same data behind them.

| Page | Reader | Question it answers | Leaves out |
|---|---|---|---|
| **Board** (default) | The planner at the huddle | What do I do about tomorrow's roster, and does anything else need somebody? | Every explanation, setting and tool |
| **Why it looks like this** (`#page=why`) | A visitor who wants the idea | Why not an ordinary dashboard? | Settings, model details |
| **Method** (`#page=method`) | Somebody who wants to check it, change it or test it | Are the numbers, sentences and alarms any good? | — |

**Board, in reading order**

1. **Verdict** for the planning day, in the largest type: keep, add, or offer time off.
2. **One sentence** with the roster and the chance that decided the verdict. For a roster that is
   too large that is the chance a smaller one would do, not the shortfall risk.
3. **What needs somebody today:** only what fired, each with one owner, one deadline and the one
   response that fits. On a quiet day, one line says that nothing does. Missing data is named and
   never read as quiet.
4. **Watch, no action yet:** later days over a threshold, with the date each is decided.
5. **The evidence:** closed on a quiet day, open when something fired, and limited to the charts
   of the rules that fired plus the roster. Exact numbers and tables are on Method.

"Explain this board", at the top right beside the page links, adds three short notes beside the
parts they explain. It is off by default,
so the teaching never sits in the planner's way.

**Why it looks like this** is five steps on the edition's own data: an ordinary tile, the same days
against an expected range, the agreed response, the written conclusion, the test of whether it
changes a decision. The example day is the latest one the tile turned red and the range did not.

## Metric dictionary

| Metric | Definition | Grain / time | Comparison | Quality notes |
|---|---|---|---|---|
| Calls per day | Count of rows in NYC Open Data `wewp-mm3p` (agent-handled calls to 311) by `date` | One row per call; New York local date; the newest date is dropped unless its records run past 23:00 | Range expected the day before (0.135%–99.865% predictive quantiles for an ordinary day) | NYC states the data under-count handled calls since March 2020. A day with no rows, or under 25% of its usual weekday level, is treated as missing (never zero) and listed on the page |
| Expected range | Posterior predictive interval of the model fitted with data up to the origin day only | One day ahead for daily charts; seven days ahead for 7-day totals | — | Three-sigma equivalent: an ordinary day falls outside about once a year. Out-of-sample coverage is reported on the page |
| Middle half | 25%–75% predictive quantiles | as above | — | Replaces a forecast line |
| 7-day total | Sum of calls over seven consecutive days ending on the last complete day | Rolling window, recomputed daily | Range expected from the day before the window | A window containing a missing day is marked incomplete and not judged |
| Topic calls | Calls by `inquiry_name` | The 24 highest-volume topics of the last 91 days whose 5th-percentile daily volume over a year is at least 20 | as 7-day total | A topic with no rows on a day that has data counts as zero for that day |
| Agents required | Erlang C agents on the phones for the busiest hour ÷ (1 − shrinkage) | Per day; busiest-hour share from the last 8 weeks by day type | Agents rostered | Assumptions: 5-minute handle time, 80% answered in 30 s, 30% shrinkage. Not NYC 311's figures |
| Agents rostered | Agents required at the 90th percentile of the forecast made 14 days before the day | Per day | — | Illustrative roster rule; moves with the assumptions |
| Agents spare or short | Agents rostered − agents required, at the required quantiles (5%↔95% and 25%↔75% swap ends) | Per day, next 7 days | Zero: the roster exactly covers the need | The comparison made for the reader: the two levels side by side made the weekday–weekend difference the most visible feature |
| Shortfall risk | P(agents required > agents rostered), including the small chance of an exceptional day | Per day, next 7 days | Action threshold 25% (illustrative) | Printed as a whole percent; "under 1%" / "over 99%" at the ends |
| Topic limits | Predictive range of a topic's 7 days, widened (Sidak) for the 24 topics checked together | Per topic, 7 days ahead | as 7-day total | The nominal panel-wide false-flag target is 0.27% under independent, calibrated topic forecasts. Topics can share events and the model has no seasonal term. |
| Rule history | Days on which each rule would have fired (staffing: on the planning day), replayed from the ledger over the last 180 days (topics: 114) | Per past run day | Nominal rates: 0.3% for the day and week rules | Today's assumptions and profile used for every past day |
| Ordinary tile / traffic light | Red at ±10% against the same weekday last week; amber when a week is 20% above the previous 4-week average | Per day / per 7 days | the control limits on the same data | Marritt's own example rules; counts only days both ways could judge |

Disclosure: the data describe calls, not people. No individual employee or caller is shown.

## Panel plan

| Page | User question | Measure + comparator | Visual |
|---|---|---|---|
| Board | Does the roster fit? | Cover that keeps the shortfall risk under 25%, as a share of the roster, against both thresholds (over 100% too small, under 85% too large) | Interval bar and mark per day, on a shaded "fits" zone |
| Board | Was the latest day unusual? | Calls vs expected range, 14 days | Range bars with dots |
| Board | Has a week or a topic shifted? (only when that rule fired) | 7-day totals vs expected range | Range bars with dots |
| Why | What does an ordinary dashboard miss? | The same days on a tile and against the range | Tile; range bars over six weeks with the tile's red days marked |
| Method | How many agents spare or short? | Rostered − required (range) around zero; shortfall risk against 25% | Interval bars and a meter; table; assumptions and own roster below |
| Method | Calls and forecast | Calls vs expected range, six weeks and the forecast | Range bars; forecast as bars only; tooltip, keyboard, table |
| Method | Every topic | 7-day totals vs expected range | Small multiples; a panel opens in place |
| Method | Tiles or limits? | Flags of each on the same data | Tile, two strips of days, two bars, table |
| Method | How often does it say "act"? | Days fired per rule, replayed | Table and notes |
| Method | Can I trust it? | Routine, checks on sentences, track record, definitions, test | Text, tables, audit JSON |

Controls sit on Method, out of the planner's reading path: view (live or invented case), statements
(as published, rule-based for the same facts, off), theme, four staffing assumptions, own roster,
model seed and priors. A changed setting also changes the Board, so whenever one differs from the
published edition a notice at the top of both pages lists what changed and offers one reset. When a
setting changes a fact a published sentence was written from, that sentence is replaced by a
rule-based one and labelled. The model is fitted in the browser only once Method has been opened.

The chance of a shortfall is the number the decision turns on, so it has its own encoding:
a meter on a shared 0–100% scale with the action threshold as a reference line, beside the
agents spare or short on one shared scale centred on zero.

## Design direction

- **Metaphor: a daily bulletin** (medium intensity). One sheet of paper with a masthead, the two dates that scope everything in its corners, a verdict in the largest type on the page, headlines that state the point, bylines that say who wrote each sentence, and column rules instead of boxes. It fits the argument the board is built on: an authored statement first, the chart as its evidence. Plain labels stay everywhere; nothing in a chart is decorated.
- **Palette:** the People Analytics blog's chart colours, so the board and the post that shows it match. White sheet, pale `#EBF3F6` (notes, weekend shading, hovers), ink `#182F3B` (text, recorded calls), petrol `#155D73` (limits, controls) and its tints `#C8E1EB` (expected range), `#81B3C5` (middle half), `#94B9C9` (a range without end caps). Status colours are reserved: alert rust `#AD491C`, ok green `#006D59`, watch purple `#69479B`. Red `#B3372F` and amber `#A8740F` appear only where an ordinary dashboard is shown for comparison.
- **Type:** [Newsreader](https://fonts.google.com/specimen/Newsreader) for written statements (masthead, verdict, headlines), [Public Sans](https://fonts.google.com/specimen/Public+Sans) for everything computed (labels, numbers, axes, tables). The split carries meaning: serif is a sentence someone wrote, sans is data.
- **Motion (minimal):** hover and focus feedback; bars slide when an assumption changes; a short fade when the view changes; charts dim while the model re-samples. No count-ups, nothing loops, all of it off under reduced-motion.

## Visual roles

- Surfaces: sheet, pale band, raised (tooltips, inputs). Ink: primary, secondary, muted. Rules: strong (section), hairline (column, grid).
- Data: recorded calls (dark dot), expected range (light bar with capped ends), middle half (darker bar), zero line (the roster exactly covers the need), meter fill and track for the chance of a shortfall.
- Status: alert (outside range / act), watch (over-rostered, incomplete, stale), ok; a pale green zone marks where a roster fits. Always with a word and a shape; never used for data identity.
- Type: six sizes in rem (label, small, body, standfirst, headline, verdict), so the reader's text-size setting applies; chart margins scale with it. Tabular figures in tables and axes.
- Shape: one 3px radius for controls and notices; sections have none.

## Acceptance tasks (for the read–judge–decide test)

1. State what the board monitors and which day is being planned.
2. Read the calls on the latest day.
3. Say whether that day was unusual, and point to the evidence.
4. Give tomorrow’s peak-hour roster and identify any separate investigation, responder and deadline.
5. Find the exact 7-day total for one topic and return to the overview.
6. Say what limits trust in the numbers.

Participant links use neutral case IDs. The case descriptions sit in the facilitator notes.
The computed roster decision, chart values and rule outcomes are identical across the three statement settings.
For Case B the planner keeps 138 agents and investigates the daily and topic signals. In Case C the planner
needs 10 more agents for Friday’s peak hour. Compare the decisions and explanations from different readers
assigned the same case. Representative practitioners have yet to run this test.
