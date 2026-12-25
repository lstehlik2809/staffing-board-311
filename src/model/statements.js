// Deterministic, rule-based statements built from the same facts the language
// model receives. They are used (a) as the fallback when a machine-written
// statement fails validation and (b) on the page whenever the reader changes a
// setting, because a published sentence must never describe numbers that are
// no longer on the chart.

import { plural } from './format.js';

const listNames = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function volumeTitle(f) {
  const v = f.volume;
  const n = v.days_outside_expected_range;
  const p = v.days_outside_phrase;
  const tail = n === 0
    ? ` ${p.charAt(0).toUpperCase() + p.slice(1)} fell outside its expected range.`
    : ` ${p} fell outside ${plural(n, 'its', 'their')} expected ${plural(n, 'range', 'ranges')}.`;
  if (v.latest_day_calls == null) return `${v.latest_day} has no usable record, so it cannot be judged.${tail}`;
  const range = v.latest_day_expected_range ? ` (${v.latest_day_expected_range})` : '';
  return `${v.latest_day}: ${v.latest_day_calls} calls, ${v.latest_day_status}${range}.${tail}`;
}

export function staffingTitle(f) {
  const s = f.staffing;
  if (!s.highest_shortfall_risk) return `No roster is on file for the next ${f.outlook_days} days, so the roster cannot be compared with the forecast.`;
  const h = s.highest_shortfall_risk;
  const missing = s.days.filter((d) => d.shortfall_risk == null).length;
  if (missing) {
    const assessed = f.outlook_days - missing;
    return `Rosters available for ${assessed} of ${f.outlook_days} days; highest shortfall risk ${h.shortfall_risk} on ${h.day}; ${s.days_at_or_above_threshold_phrase} at or above ${s.action_threshold}${s.days_over_rostered ? `; ${s.over_rostered_phrase}` : ''}.`;
  }
  if (s.days_with_shortfall_risk > 0) {
    return `Shortfall risk reaches ${h.shortfall_risk} on ${h.day}: ${s.days_at_or_above_threshold_phrase} ${plural(s.days_with_shortfall_risk, 'is', 'are')} at or above the ${s.action_threshold} action threshold.${s.days_over_rostered ? ` ${s.over_rostered_phrase}.` : ''}`;
  }
  if (s.days_over_rostered > 0) {
    return `${s.over_rostered_phrase}. Shortfall risk peaks at ${h.shortfall_risk} on ${h.day}; ${s.days_at_or_above_threshold_phrase} is at or above ${s.action_threshold}.`;
  }
  return `The roster holds: shortfall risk peaks at ${h.shortfall_risk} on ${h.day}, and ${s.days_at_or_above_threshold_phrase} is at or above the ${s.action_threshold} action threshold.`;
}

export function topicsTitle(f) {
  const t = f.topics;
  const v = f.volume;
  const weekPart = v.last_7_days_total == null
    ? 'The last 7 days include a day with no usable record, so their total cannot be judged.'
    : `All calls over the last 7 days: ${v.last_7_days_total}, ${v.last_7_days_status}${v.last_7_days_expected_range ? ` (${v.last_7_days_expected_range})` : ''}.`;
  const coverage = t.topics_assessed == null ? '' : ` Expected ranges and counts are available for ${t.topics_assessed} of ${t.topics_tracked} topics.`;
  if (!t.topics_tracked) return `${weekPart} No topics available to assess.`;
  if (t.topics_outside_expected_range === 0 && coverage) return `${weekPart}${coverage}${t.topics_assessed ? ' All assessed topics are within range.' : ''}`;
  if (t.topics_outside_expected_range === 0) {
    return `${weekPart} All ${t.topics_tracked} topics are within their expected ranges.`;
  }
  const shown = t.outside.slice(0, 3).map((o) => `${o.topic} (${o.last_7_days_calls} calls, ${o.status}; expected ${o.expected_range})`);
  const more = t.outside.length > 3 ? ` and ${t.outside.length - 3} more` : '';
  return `${weekPart} ${t.topics_outside_expected_range} of ${t.topics_assessed ?? t.topics_tracked} assessed topics ${plural(t.topics_outside_expected_range, 'is', 'are')} outside the expected range: ${listNames(shown)}${more}.${coverage}`;
}

/** "a 5% chance", "an 8% chance", "an under 1% chance". */
const article = (phrase) => (/^(8|11%|18%|under|over)/.test(phrase) ? 'an' : 'a');

/**
 * The sentence under the verdict: the roster for the planning day and the chance that decided
 * it. Other fired rules are listed beside it with their owners, so they are not repeated here.
 */
export function headline(f) {
  const s = f.staffing;
  const d = s.decision;
  if (d.agents_rostered == null) return `No roster is on file for ${d.day}, so the chance of falling short cannot be judged.`;
  const lead = `${d.agents_rostered} agents are rostered for the busiest hour on ${d.day}`;
  const chance = `${article(d.chance_phrase)} ${d.chance_phrase}`;
  if (d.verdict === 'roster very likely too large') return `${lead}, and there is ${chance}.`;
  if (d.verdict === 'roster too small') return `${lead}, with ${chance}. A roster of ${d.agents_that_keep_risk_below_threshold} would bring that below ${s.action_threshold}.`;
  return `${lead}, with ${chance}. Extra cover is called in at ${s.action_threshold}.`;
}

export function templateStatements(f) {
  return {
    headline: headline(f),
    volume_title: volumeTitle(f),
    staffing_title: staffingTitle(f),
    topics_title: topicsTitle(f),
  };
}
