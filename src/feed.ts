import { feedGroupCards, q, SEL, type FeedGroupCard } from './selectors';
import {
  fetchActivityPage,
  fetchGroupActivityIds,
  giveKudo,
  type ActivityPageInfo,
} from './strava';
import { runKudosQueue, createLimiter, abortableSleep, MAX_PER_RUN } from './queue';
import { t } from './i18n';
import { addIcon, setLabel } from './ui';

/**
 * "Kudos all" on group-run cards in the feed (/dashboard).
 * Nothing is requested until the user clicks the button on a card. Then, for that
 * one group only: fetch the member list, check each activity's kudo state
 * (2 at a time), and give kudos one at a time with the usual pauses, cap and stop rules.
 */

type Phase = 'idle' | 'checking' | 'running' | 'done' | 'stopped' | 'limited';

interface GroupRun {
  phase: Phase;
  status: string;
  abort?: AbortController;
}

export interface FeedDeps {
  doc?: Document;
  listGroup?: (activityId: string) => Promise<string[]>;
  page?: (activityId: string) => Promise<ActivityPageInfo>;
  give?: (activityId: string, csrf: string) => Promise<void>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

const GK = 'data-gk';
const LOOKUPS_AT_ONCE = 2;

export function createFeedController(deps: FeedDeps = {}) {
  const doc = deps.doc ?? document;
  const listGroup = deps.listGroup ?? ((id: string) => fetchGroupActivityIds(id));
  const page = deps.page ?? ((id: string) => fetchActivityPage(id));
  const give = deps.give ?? ((id: string, csrf: string) => giveKudo(id, fetch, csrf));

  const runs = new Map<string, GroupRun>();
  const limit = createLimiter(LOOKUPS_AT_ONCE);
  /** Only one group runs at a time, so requests stay strictly sequential. */
  let active: string | null = null;

  const keyOf = (c: FeedGroupCard) => [...c.activityIds].sort()[0];
  const runOf = (key: string): GroupRun => runs.get(key) ?? { phase: 'idle', status: '' };

  function scan() {
    try {
      for (const c of feedGroupCards(doc)) inject(c);
      render();
    } catch {
      // Strava changed the feed: stay out of the way.
    }
  }

  function inject(c: FeedGroupCard) {
    const key = keyOf(c);
    let bar = c.card.querySelector<HTMLElement>(`[${GK}="feedbar"]`);
    if (bar) {
      bar.dataset.gkGroup = key;
      return;
    }
    bar = el('div', 'gk-toolbar gk-feedbar', 'feedbar');
    bar.dataset.gkGroup = key;
    const all = el('button', 'gk-btn gk-all', 'all');
    all.type = 'button';
    addIcon(all, t('kudosAll'));
    const stop = el('button', 'gk-btn gk-stop', 'stop');
    stop.type = 'button';
    stop.textContent = t('stop');
    stop.hidden = true;
    const st = el('p', 'gk-status', 'status');
    st.setAttribute('role', 'status');
    st.setAttribute('aria-live', 'polite');
    st.hidden = true;
    bar.append(all, stop, st);
    // The card may react to clicks (open the activity); keep ours to ourselves.
    bar.addEventListener('click', (ev) => ev.stopPropagation());
    all.addEventListener('click', () => {
      const card = bar!.closest<HTMLElement>('[data-testid="web-feed-entry"]') ?? c.card;
      const current = feedGroupCards(doc).find((x) => x.card === card) ?? c;
      void start(current);
    });
    stop.addEventListener('click', () => runs.get(bar!.dataset.gkGroup!)?.abort?.abort());
    if (c.header) c.header.after(bar);
    else c.card.prepend(bar);
  }

  function render() {
    for (const bar of doc.querySelectorAll<HTMLElement>(`[${GK}="feedbar"]`)) {
      alignWithContent(bar);
      const r = runOf(bar.dataset.gkGroup ?? '');
      const all = bar.querySelector<HTMLButtonElement>(`[${GK}="all"]`)!;
      const stop = bar.querySelector<HTMLButtonElement>(`[${GK}="stop"]`)!;
      const st = bar.querySelector<HTMLElement>(`[${GK}="status"]`)!;
      const busy = r.phase === 'checking' || r.phase === 'running';
      const done = r.phase === 'done';
      setLabel(all, done ? t('allDone') : t('kudosAll'));
      all.disabled = busy || done || (active !== null && !busy);
      all.classList.toggle('gk-done', done);
      stop.hidden = !busy;
      setText(st, r.status);
      st.hidden = r.status === '';
    }
  }

  function set(key: string, patch: Partial<GroupRun>) {
    runs.set(key, { ...runOf(key), ...patch });
    render();
  }

  async function start(c: FeedGroupCard) {
    const key = keyOf(c);
    if (active) return;
    const abort = new AbortController();
    active = key;
    set(key, { phase: 'checking', status: t('checking'), abort });
    try {
      // Everyone in the group: the list endpoint gives the others; the card links the rest.
      const listed = await listGroup(c.activityIds[0]);
      const ids = [...new Set([...c.activityIds, ...listed])];
      set(key, { status: t('checkingN', ids.length) });

      let csrf: string | null = null;
      const targets: string[] = [];
      let had = 0;
      await Promise.all(
        ids.map((id) =>
          limit(async () => {
            if (abort.signal.aborted) return;
            const info = await page(id).catch(() => null);
            if (!info) return;
            csrf ??= info.csrf;
            if (info.state === 'can-kudo') targets.push(id);
            else if (info.state === 'kudoed') had++;
          }),
        ),
      );
      if (abort.signal.aborted) return set(key, { phase: 'stopped', status: t('stopped', 0) });
      // Keep the group's order so progress reads naturally.
      targets.sort((a, b) => ids.indexOf(a) - ids.indexOf(b));
      if (!targets.length) return set(key, { phase: 'done', status: had ? t('allHad', had) : '' });
      if (!csrf) return set(key, { phase: 'limited', status: t('limited') });
      const token = csrf;

      set(key, { phase: 'running' });
      const result = await runKudosQueue({
        items: targets,
        signal: abort.signal,
        sleep: deps.sleep ?? abortableSleep,
        random: deps.random,
        give: (id) => give(id, token),
        onProgress: ({ index, total, phase }) => {
          if (phase === 'sending') set(key, { status: t('progress', index, total) });
        },
      });
      if (result.reason === 'stopped') set(key, { phase: 'stopped', status: t('stopped', result.sent) });
      else if (result.reason === 'limited') set(key, { phase: 'limited', status: t('limited') });
      else if (targets.length > MAX_PER_RUN) set(key, { phase: 'idle', status: t('capped', result.sent) });
      else set(key, { phase: 'done', status: t('summary', result.sent, had) });
    } catch {
      set(key, { phase: 'limited', status: t('limited') });
    } finally {
      active = null;
      const r = runOf(key);
      runs.set(key, { phase: r.phase, status: r.status });
      render();
    }
  }

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, gk: string) {
    const e = doc.createElement(tag);
    e.className = cls;
    e.setAttribute(GK, gk);
    return e;
  }

  return { scan, start, runOf };
}

/**
 * Strava draws a vertical timeline line down the left of group cards. Line the bar up
 * with the card's map (or first activity) so it sits right of that line, whatever the
 * page's layout. Falls back to the CSS padding when nothing can be measured.
 */
function alignWithContent(bar: HTMLElement) {
  const card = bar.parentElement;
  if (!card) return;
  const target = q(card, SEL.feedAlignTarget);
  if (!target) return;
  const pad = Math.round(target.getBoundingClientRect().left - bar.getBoundingClientRect().left);
  if (pad <= 0 || pad > 400) return;
  const value = `${pad}px`;
  if (bar.style.paddingLeft !== value) bar.style.paddingLeft = value;
}

function setText(e: HTMLElement, text: string) {
  if (e.textContent !== text) e.textContent = text;
}
