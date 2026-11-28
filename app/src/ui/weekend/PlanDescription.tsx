// «Was gemacht wird» between weather and schedule. The lake view is added once the line-of-sight
// check is done (cached per place); without network the text simply has no view.
import { getDb } from '../../data/db';
import { lakeView } from '../../data/lakeView';
import type { Candidate } from '../../engine/types';
import { useAsync } from '../components';
import { planDescription, type DescribedPlan } from '../description';

export function PlanDescription({ s, candidate }: { s: DescribedPlan; candidate: Candidate | undefined }) {
  const db = getDb();
  const { data: lakes } = useAsync(async () => (candidate ? ((await lakeView(db, candidate)) ?? []) : []), [candidate?.id]);
  const text = planDescription(s, candidate, lakes ?? []);
  return text ? <p className="plan-desc">{text}</p> : null;
}
