// Worker thread: one as-of model fit → one forecast-ledger entry.
import { parentPort } from 'node:worker_threads';
import { DEFAULTS, PROBS, TOPIC_PROBS } from '../src/model/config.js';
import { fitModel, prepareSeries } from '../src/model/gibbs.js';
import { components, quantilesCount, quantileLog, simulateSums, quantileSorted, normCdf } from '../src/model/predict.js';
import { makeRng, hashSeed } from '../src/model/rng.js';
import { addDays, dateRange } from '../src/model/calendar.js';

/** z such that P(Z <= -z) = tail, by bisection on the normal CDF. */
function zOfTail(tail) {
  let lo = 0, hi = 12;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (normCdf(-mid) > tail) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const Z3 = zOfTail(PROBS[0]);
const Z_FAMILY = zOfTail(TOPIC_PROBS[8]);

/**
 * A tail as far out as the family-wise limits (about 0.006%) cannot be read from 30,000
 * simulated sums. Extrapolate it instead from the well-measured 3-sigma tail and the
 * median, treating log totals as normal beyond 3 sigma (each side with its own spread).
 */
export function familyLimits(sorted) {
  const med = Math.log(quantileSorted(sorted, 0.5));
  const lo3 = Math.log(quantileSorted(sorted, PROBS[0]));
  const hi3 = Math.log(quantileSorted(sorted, PROBS[7]));
  return [
    Math.round(Math.exp(med - ((med - lo3) / Z3) * Z_FAMILY)),
    Math.round(Math.exp(med + ((hi3 - med) / Z3) * Z_FAMILY)),
  ];
}

export function ledgerEntry({ key, origin, counts, horizons }) {
  const dates = dateRange(addDays(origin, -(counts.length - 1)), origin);
  const data = prepareSeries(dates, counts);
  const seed = hashSeed(DEFAULTS.ledgerSampler.seed, key, origin);
  const base = { seed, kappa: DEFAULTS.kappa, priors: DEFAULTS.priors };
  let fit = fitModel(data, { ...DEFAULTS.ledgerSampler, ...base });
  // A light sampler occasionally fails its convergence check: run it again, longer.
  // Two longer fits at most; a fit that still has not converged is flagged (entry.r) and not used to judge anything.
  let refit = false;
  for (const longer of [{ chains: 4, warmup: 1000, draws: 2500 }, { chains: 4, warmup: 3000, draws: 6000 }]) {
    if (fit.diag.maxRhat <= 1.1) break;
    refit = true;
    fit = fitModel(data, { ...longer, ...base });
  }
  const entry = { r: +fit.diag.maxRhat.toFixed(3) };
  if (horizons > 0) {
    entry.h = Array.from({ length: horizons }, (_, i) => quantilesCount(components(fit, i + 1), PROBS).map(Math.round));
    // The quantile of calls, on the log scale and including the chance of an exceptional day,
    // at which a roster's shortfall risk reaches the action threshold. It lets the history of
    // the staffing rule be rebuilt exactly from the ledger (shortfall risk >= threshold
    // exactly when log(capacity + 0.5) <= mx).
    entry.mx = Array.from({ length: horizons }, (_, i) => +quantileLog(components(fit, i + 1), 1 - DEFAULTS.rules.shortfallProb, false).toFixed(5));
  }
  const sums = simulateSums(fit, 7, makeRng(hashSeed('week', key, origin)), 20);
  entry.w = PROBS.map((pr) => Math.round(quantileSorted(sums, pr)));
  if (key.startsWith('topic:')) entry.w.push(...familyLimits(sums));
  return { key, origin, entry, refit, maxRhat: fit.diag.maxRhat, minEss: fit.diag.minEss };
}

if (parentPort) {
  parentPort.on('message', (task) => {
    try {
      parentPort.postMessage({ ok: true, result: ledgerEntry(task) });
    } catch (err) {
      parentPort.postMessage({ ok: false, error: `${task.key} @ ${task.origin}: ${err.message}` });
    }
  });
}
