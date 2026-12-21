// Home screen. Top to bottom: feedback prompt (Sun evening–Wed), «Dein Plan» with the evening
// check, one compact settings line, suggestions.
// Stored suggestions show at once; they update automatically once per morning, otherwise manually.

import { useEffect, useRef, useState } from 'react';
import { getDb, type WeekendPlan } from '../../data/db';
import { HERE, chosenSuggestion, computeSuggestions, currentWeekendPlan, feedbackWeekend, needsAutoCompute, resolveStartPoint, weekendKey, weekendOver } from '../../data/planner';
import { getCatalog } from '../../data/catalog';
import { DEFAULT_INPUT, getLastInput, getProfile, getWeekendPlan, listCandidates, reopenPlan, saveLastInput } from '../../data/repositories';
import { planDays } from '../format';
import { suggestionTitle } from '../title';
import { asksTrainedGroup } from '../../engine/profile';
import { DAY_ORDER, dayDate, fullBudget, lastWeekendDay, publicHoliday, weekendDays } from '../../engine/holidays';
import { DAY_LABEL, DAY_SHORT, TRAINED_GROUP_QUESTION, shortDate } from '../../engine/texts';
import type { Candidate, DayForm, DayKey, MaxTravelHours, Profile, TimeBudget, TravelMode, WeekendInput } from '../../engine/types';
import { weekday, zurichHour, zurichMinutes, zurichToday } from '../../engine/util';
import { Choice, Notice, PageHead, Section } from '../components';
import { formatClock } from '../format';
import { BUDGET_LABEL, DAY_FORM_LABEL } from '../labels';
import { currentPosition } from '../location';
import { navigate } from '../router';
import { PlanCard } from './PlanCard';
import { SuggestionList } from './SuggestionList';
import { RadarList } from './RadarList';
import { BackupReminder } from './BackupReminder';
import { Icon } from '../icons';

const WEEKDAY = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const BUDGETS: TimeBudget[] = ['full', 'half', 'free'];
const FORMS: DayForm[] = ['easy', 'normal', 'strong'];
const BUDGET_SHORT: Record<TimeBudget, string> = { full: 'ganz', half: 'halb', free: 'frei' };

interface Loaded {
  profile: Profile;
  candidates: Candidate[];
  feedbackDue?: string;
}

export function WeekendView(_props: { params: Record<string, string> }) {
  const db = getDb();
  const today = zurichToday();
  const hour = zurichHour();
  const thisWeekend = weekendKey(today);
  const [data, setData] = useState<Loaded>();
  const [plan, setPlan] = useState<WeekendPlan>();
  /** On the evening of the last day the screen shows the next weekend; this one stays for its ticked-off tours. */
  const [past, setPast] = useState<WeekendPlan>();
  const sat = plan?.weekend ?? thisWeekend;
  const nextWeekend = !!plan && plan.weekend > thisWeekend;
  const [input, setInput] = useState<WeekendInput>();
  const [trained, setTrained] = useState<boolean>();
  const [panel, setPanel] = useState(false);
  /** Friday and Monday in the settings of an ordinary weekend: only when asked for. */
  const [longer, setLonger] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const started = useRef(false);

  const compute = async (inp: WeekendInput, profile: Profile) => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const pos = inp.startPointId === HERE ? await currentPosition() : undefined;
      const r = resolveStartPoint(inp.startPointId, profile.startPoints, pos);
      if (!r.startPoint) {
        setError('Kein Startpunkt: Standort freigeben oder im Profil einen Startpunkt anlegen.');
        return;
      }
      if (inp.startPointId === HERE && !pos) setNotice(`Standort nicht verfügbar – gerechnet ab ${r.startPoint.name}.`);
      const res = await computeSuggestions(
        db,
        { ...inp, startPointId: r.startPoint.id, trainedGroupConfirmed: asksTrainedGroup(profile) && trained === true },
        r.adhoc ? { extraStartPoint: r.startPoint } : {},
      );
      await saveLastInput(db, inp);
      setPlan(res.plan);
      setPast(res.plan.weekend > thisWeekend ? await getWeekendPlan(db, thisWeekend) : undefined);
      setPanel(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Loads the plan again (after ticking off, «Rückgängig» or removing the plan). */
  const reload = async (): Promise<WeekendPlan | undefined> => {
    const p = await currentWeekendPlan(db);
    setPlan(p);
    setPast(p && p.weekend > thisWeekend ? await getWeekendPlan(db, thisWeekend) : undefined);
    return p;
  };
  /** After the active plan ended: the rest of the weekend (or the next one) may need suggestions. */
  const afterRemoved = async (profile: Profile) => {
    const p = await reload();
    if (input && needsAutoCompute(p, today, zurichHour(), zurichMinutes(new Date(), today))) await compute(input, profile);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const [profile, last, own, catalog, existing] = await Promise.all([getProfile(db), getLastInput(db), listCandidates(db), getCatalog(db), currentWeekendPlan(db)]);
      // Own list + catalogue, for lookups (plan card, colours, radar). The planner preselects its pool itself.
      const candidates = [...own, ...catalog];
      // Feedback prompt: from the evening of the last day (Sunday, or Monday of a long weekend) to Wednesday,
      // if last weekend had a chosen plan without feedback.
      const fbWeekend = feedbackWeekend(today);
      const lastDay = lastWeekendDay(fbWeekend, existing?.weekend === fbWeekend ? existing.input.budget : undefined);
      const fbTime = (today === lastDay && (hour >= 17 || weekendOver(new Date(), lastDay))) || (today > lastDay && weekday(today) >= 1 && weekday(today) <= 3);
      const fbPlan = fbTime ? await getWeekendPlan(db, fbWeekend) : undefined;
      const feedbackDue = (fbPlan?.chosenId || fbPlan?.completed?.length) && !(await db.feedback.get(fbWeekend)) ? fbWeekend : undefined;
      setData({ profile, candidates, ...(feedbackDue ? { feedbackDue } : {}) });
      const choice = last && (last.startPointId === HERE || profile.startPoints.some((s) => s.id === last.startPointId)) ? last.startPointId : HERE;
      // Friday and Monday: the choice made for this weekend (kept with its plan).
      const { fri, mon } = existing?.input.budget ?? {};
      const inp: WeekendInput = {
        ...DEFAULT_INPUT,
        ...(last ?? {}),
        budget: { ...(last ?? DEFAULT_INPUT).budget, ...(fri ? { fri } : {}), ...(mon ? { mon } : {}) },
        startPointId: choice,
        trainedGroupConfirmed: false,
      };
      setInput(inp);
      setPlan(existing);
      if (existing && existing.weekend > thisWeekend) setPast(await getWeekendPlan(db, thisWeekend));
      if (candidates.length > 0 && needsAutoCompute(existing, today, hour, zurichMinutes(new Date(), today))) await compute(inp, profile);
    })();
    // runs once on open
  }, []);

  if (!data || !input) return null;
  const { profile, candidates } = data;
  const set = (patch: Partial<WeekendInput>) => setInput({ ...input, ...patch });
  /** Weekend choice, else the start point's usual mode, else car. */
  const modeOf = (inp: WeekendInput): TravelMode =>
    inp.travelMode ?? profile.travelMode ?? profile.startPoints.find((s) => s.id === inp.startPointId)?.mode ?? 'car';
  const budget = fullBudget(input.budget, sat);
  const holiday = (d: DayKey) => publicHoliday(dayDate(sat, d));
  const extraDay = (d: DayKey) => d === 'fri' || d === 'mon';
  /** Days in the settings: Saturday and Sunday, Friday and Monday on a holiday, when planned or when asked for. */
  const panelDays = DAY_ORDER.filter((d) => dayDate(sat, d) >= today && (!extraDay(d) || longer || holiday(d) || budget[d] !== 'free'));
  const missingDays = DAY_ORDER.filter((d) => extraDay(d) && dayDate(sat, d) >= today && !panelDays.includes(d));
  const nothingPlanned = panelDays.every((d) => budget[d] === 'free');
  const help = (
    <>
      <p>Drei Vorschläge und ein Plan B fürs Wochenende, nach Wetter, Lawinenrisiko, Schnee, Licht und deinem Profil.</p>
      <ul>
        <li>
          <strong>Aktualisieren:</strong> automatisch jeden Morgen und – ohne gewählten Plan – sobald ein Vorschlag vorbei ist. Am letzten Tag ab
          Sonnenuntergang kommt das nächste Wochenende.
        </li>
        <li>
          <strong>Verlängertes Wochenende:</strong> Feiertage am Freitag oder Montag plant die App mit. Einen freien Freitag oder Montag nimmst du unter «Anpassen»
          dazu.
        </li>
        <li>
          <strong>Plan wählen:</strong> im Vorschlag. Danach prüfen Vorabend- und Morgen-Check, ob er noch hält.
        </li>
        <li>
          <strong>Merkliste:</strong> Orte mit Stern (Liste) meldet der Spot-Radar, wenn es sich dort lohnt. Touren im Lawinengelände erscheinen dort nicht – ihr
          Risiko kennt die App erst mit dem Bulletin des Tages.
        </li>
        <li>
          <strong>Anpassen:</strong> Zeitbudget, Anreise, Tagesform und Startpunkt für dieses Wochenende.
        </li>
      </ul>
    </>
  );
  const head = <PageHead overline={nextWeekend ? 'Nächstes Wochenende' : WEEKDAY[weekday(today)]} title="Dein Wochenende" help={help} />;

  if (candidates.length === 0) {
    return (
      <>
        {head}
        <Notice>Deine Liste ist leer. Lade die Startliste oder lege eigene Einträge an.</Notice>
        <button type="button" className="btn btn-dark" onClick={() => navigate('list')}>
          Zur Liste
        </button>
      </>
    );
  }

  // One compact line: «Sa ganz · So frei · 2 h · Normal · Zuhause»
  const planInput = plan?.input ?? input;
  const startName =
    plan?.startPoint?.name ?? profile.startPoints.find((s) => s.id === planInput.startPointId)?.name ?? (input.startPointId === HERE ? 'Standort' : '–');
  const planBudget = fullBudget(planInput.budget, sat);
  const planDaysAhead = weekendDays(sat, today, planInput.budget);
  const settings = [
    ...DAY_ORDER.filter((d) => planDaysAhead[d]).map((d) => `${DAY_SHORT[d]} ${BUDGET_SHORT[planBudget[d]]}`),
    `${planInput.maxTravelHours} h ${modeOf(planInput) === 'transit' ? 'ÖV' : 'Auto'}`,
    DAY_FORM_LABEL[planInput.dayForm],
    startName,
  ].join(' · ');

  const chosen = plan ? chosenSuggestion(plan) : undefined;

  return (
    <>
      {head}

      {data.feedbackDue && (
        <div className="prompt-card">
          <span className="small">
            <strong>Wie war dein Wochenende vom {shortDate(data.feedbackDue)}?</strong> 3 kurze Fragen.
          </span>
          <button type="button" className="btn btn-primary" onClick={() => navigate('feedback')}>
            Feedback
          </button>
        </div>
      )}

      {[...(past?.completed ?? []).map((c) => ({ c, weekend: past!.weekend })), ...(plan?.completed ?? []).map((c) => ({ c, weekend: plan!.weekend }))].map(({ c, weekend: w }) => (
        <div key={c.suggestion.id} className="done-card">
          <span className="done-check" aria-hidden="true">
            <Icon name="check" size={20} />
          </span>
          <span className="done-text">
            <span className="overline">Abgeschlossen · {planDays(c.suggestion)}</span>
            <strong>{suggestionTitle(c.suggestion)}</strong>
          </span>
          {!chosen && (
            <button type="button" className="link-quiet" onClick={() => void reopenPlan(db, w, c.suggestion.id).then(reload)}>
              Rückgängig
            </button>
          )}
        </div>
      ))}

      {plan && chosen && (
        <PlanCard
          plan={plan}
          chosen={chosen}
          candidate={candidates.find((c) => c.id === chosen.candidateId)}
          today={today}
          hour={hour}
          onRemoved={() => void afterRemoved(profile)}
        />
      )}

      <div className="settings-bar">
        <button type="button" className="settings-text" aria-expanded={panel} onClick={() => setPanel(!panel)}>
          <span className="small">{settings}</span>
          <span className="settings-edit">{panel ? 'Schliessen' : 'Anpassen'}</span>
        </button>
      </div>

      {panel && (
        <div className="panel stack">
          <Section title="Zeitbudget">
            {panelDays.map((d) => (
              <div key={d} className="row">
                <span className="choice-label">
                  {DAY_LABEL[d]}
                  {holiday(d) && <span className="tiny muted choice-note">{holiday(d)}</span>}
                </span>
                <div className="grow">
                  <Choice<TimeBudget>
                    className="compact"
                    label={`Zeitbudget ${DAY_LABEL[d]}`}
                    options={BUDGETS.map((b) => ({ value: b, label: BUDGET_LABEL[b] }))}
                    value={budget[d]}
                    onChange={(v) => set({ budget: { ...input.budget, [d]: v } })}
                  />
                </div>
              </div>
            ))}
            {missingDays.length > 0 && (
              <button type="button" className="link-quiet" onClick={() => setLonger(true)}>
                {missingDays.map((d) => DAY_LABEL[d]).join(' oder ')} dazunehmen
              </button>
            )}
          </Section>
          <Section title="Anreise">
            <Choice<TravelMode>
              label="Anreise mit"
              options={[
                { value: 'car', label: 'Auto' },
                { value: 'transit', label: 'ÖV' },
              ]}
              value={modeOf(input)}
              onChange={(travelMode) => set({ travelMode })}
            />
            <Choice<MaxTravelHours>
              label="Anreise maximal"
              options={([1, 2, 3] as MaxTravelHours[]).map((h) => ({ value: h, label: `max. ${h} h` }))}
              value={input.maxTravelHours}
              onChange={(maxTravelHours) => set({ maxTravelHours })}
            />
          </Section>
          <Section title="Tagesform">
            <Choice<DayForm> label="Tagesform" options={FORMS.map((f) => ({ value: f, label: DAY_FORM_LABEL[f] }))} value={input.dayForm} onChange={(dayForm) => set({ dayForm })} />
          </Section>
          <Section title="Startpunkt">
            <Choice<string>
              label="Startpunkt"
              wrap={profile.startPoints.length > 2}
              options={[{ value: HERE, label: 'Standort' }, ...profile.startPoints.map((s) => ({ value: s.id, label: s.name }))]}
              value={input.startPointId}
              onChange={(startPointId) => set({ startPointId })}
            />
          </Section>
          {asksTrainedGroup(profile) && (
            <Section title="Rote Touren">
              <span className="small">{TRAINED_GROUP_QUESTION}</span>
              <Choice<'yes' | 'no'>
                label={TRAINED_GROUP_QUESTION}
                options={[
                  { value: 'yes', label: 'Ja' },
                  { value: 'no', label: 'Nein' },
                ]}
                value={trained === undefined ? undefined : trained ? 'yes' : 'no'}
                onChange={(v) => setTrained(v === 'yes')}
              />
              <span className="tiny muted">Nur mit «Ja» erscheinen rote Touren – nur in Gruppen mit geschulten Leuten, nie allein.</span>
            </Section>
          )}
          <button type="button" className="btn btn-primary" disabled={busy || nothingPlanned} onClick={() => void compute(input, profile)}>
            {busy ? 'Wetter wird geladen …' : 'Neu vorschlagen'}
          </button>
          {nothingPlanned && <span className="tiny muted">Alle Tage sind frei – keine Vorschläge nötig.</span>}
        </div>
      )}

      {notice && <Notice tone="warn">{notice}</Notice>}
      {error && (
        <div className="errors" role="alert">
          {error}
        </div>
      )}

      {nextWeekend && weekday(today) <= 1 && (
        <span className="small muted">
          Heute geht nichts mehr – Vorschläge fürs nächste Wochenende, {shortDate(Object.values(planDaysAhead)[0] ?? plan.weekend)} bis{' '}
          {shortDate(lastWeekendDay(plan.weekend, plan.input.budget))}.
        </span>
      )}
      {plan && <SuggestionList plan={plan} />}
      {plan && <RadarList hits={plan.radar} hasFavorites={candidates.some((c) => c.favorite)} />}
      {!plan && busy && <span className="small muted">Vorschläge werden berechnet …</span>}
      {!data.feedbackDue && <BackupReminder />}

      <div className="status-line">
        <span className="tiny muted grow">
          {busy ? 'Aktualisiere mit aktuellem Wetter …' : plan ? `Stand ${formatClock(plan.createdAt)}` : ''}
        </span>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void compute(input, profile)}>
          <Icon name="refresh" size={18} /> Aktualisieren
        </button>
      </div>
    </>
  );
}
