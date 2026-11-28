// Sonntags-Check for a two-day plan: on Saturday evening in the hut (bulletin from 17:00) and on
// Sunday morning. Does the tour from the hut still hold? If not: skip it – and can the way down
// (the approach route) be taken within the risk level? Informs only; deciding is up to the user.

import { computeAstroDay } from './astro';
import { evaluateConditions } from './conditions';
import { grmEntry } from './grm';
import { levelFor } from './profile';
import { buildRiskInfo, resolveRisk, riskDecision, type RiskDecision } from './risk';
import type { EngineContext } from './suggest';
import { CHECK_REASON } from './texts';
import { THRESHOLDS } from './thresholds';
import type { Candidate, ExclusionReason, RiskInfo, Suggestion } from './types';

const NEXT_DAY = 24 * 60;

export type DescentState = 'fits' | 'above' | 'unknown';

export type HutCheckResult =
  | { status: 'holds'; plan: Suggestion; risk: RiskInfo }
  | { status: 'skip_tour'; reason: string; reasonCode: ExclusionReason; risk?: RiskInfo; descent: DescentState; descentRisk?: RiskInfo };

function riskReason(d: RiskDecision): { code: ExclusionReason; text: string } | undefined {
  if (d === 'unknown') return { code: 'risk_unknown', text: CHECK_REASON.riskMissing };
  if (d === 'above_level') return { code: 'risk_above_level', text: CHECK_REASON.riskAbove };
  if (d === 'red_unconfirmed') return { code: 'risk_red_unconfirmed', text: CHECK_REASON.redUnconfirmed };
  return undefined;
}

/**
 * `ctx.today` is the day of the check (Saturday or Sunday); risk comes from today's bulletin and is
 * judged for Sunday. `approach` is the catalogue route to the hut (the way down).
 */
export function hutCheck(ctx: EngineContext, plan: Suggestion, approach: Candidate | undefined): HutCheckResult {
  const c = ctx.candidates.find((x) => x.id === plan.candidateId);
  const sunday = plan.overnight?.returnDate ?? plan.date;
  const level = levelFor(ctx.profile, plan.activity);
  const confirmed = ctx.input.trainedGroupConfirmed;

  const judge = (x: Candidate) => {
    const status = resolveRisk(x, ctx.riskEntries, ctx.today, grmEntry(x, ctx.slf?.[x.id], ctx.today));
    return { decision: riskDecision(status, level, confirmed), info: buildRiskInfo(x, status, sunday, ctx.slf?.[x.id]) };
  };
  const descent = (): { descent: DescentState; descentRisk?: RiskInfo } => {
    if (!approach) return { descent: 'unknown' };
    const a = judge(approach);
    return { descent: a.decision === 'allowed' ? 'fits' : a.decision === 'unknown' ? 'unknown' : 'above', descentRisk: a.info };
  };

  if (!c) return { status: 'skip_tour', reason: CHECK_REASON.other, reasonCode: 'conditions_poor', ...descent() };
  const tour = judge(c);
  const risk = riskReason(tour.decision);
  if (risk) return { status: 'skip_tour', reason: risk.text, reasonCode: risk.code, risk: tour.info, ...descent() };

  // Sunday's weather during the tour and the way down (from the plan's schedule).
  const w = ctx.weather[c.id];
  const sundayItems = plan.schedule.filter((i) => i.time >= NEXT_DAY);
  const end = sundayItems.find((i) => i.kind === 'end') ?? sundayItems.at(-1);
  if (!w?.summit[sunday] || !w.valley[sunday] || !sundayItems[0] || !end) {
    return { status: 'skip_tour', reason: CHECK_REASON.weatherMissing, reasonCode: 'weather_missing', risk: tour.info, ...descent() };
  }
  const astro = (ctx.astro ?? computeAstroDay)(sunday, c.summit);
  const cond = evaluateConditions({ candidate: c, activity: plan.activity, slot: 'day', date: sunday, weather: w, astro, window: { start: sundayItems[0].time - NEXT_DAY, end: end.time - NEXT_DAY } });
  if (!cond) return { status: 'skip_tour', reason: CHECK_REASON.weatherMissing, reasonCode: 'weather_missing', risk: tour.info, ...descent() };
  if (cond.knockout || cond.score < THRESHOLDS.eveningCheck.minConditionScore) {
    return { status: 'skip_tour', reason: CHECK_REASON.weatherWorse, reasonCode: cond.knockout ? 'weather_knockout' : 'conditions_poor', risk: tour.info, ...descent() };
  }
  return { status: 'holds', plan, risk: tour.info };
}
