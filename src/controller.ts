import {
  SEL,
  q,
  modalRows,
  inlineGroup,
  type AthleteRow,
} from './selectors';
import { fetchKudoState, giveKudo, type KudoState } from './strava';
import { runKudosQueue, createLimiter, abortableSleep, MAX_PER_RUN } from './queue';
import { t } from './i18n';
import { addIcon, setLabel } from './ui';

/** Per-activity state, kept in memory only for the life of the page. */
export type RowState =
  | 'unknown'
  | 'loading'
  | 'unavailable' // lookup failed or markup changed: hide our button
  | KudoState
  | 'sending'
  | 'error';

export interface ControllerDeps {
  doc?: Document;
  lookup?: (activityId: string) => Promise<KudoState | null>;
  give?: (activityId: string) => Promise<void>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
  /** Null disables lazy loading: every row is looked up (tests, old browsers). */
  IntersectionObserver?: typeof IntersectionObserver | null;
}

const GK = 'data-gk';
const LOOKUPS_AT_ONCE = 2;

export function createController(deps: ControllerDeps = {}) {
  const doc = deps.doc ?? document;
  const lookupFn = deps.lookup ?? ((id: string) => fetchKudoState(id));
  const giveFn = deps.give ?? ((id: string) => giveKudo(id));
  const IO =
    deps.IntersectionObserver === undefined
      ? globalThis.IntersectionObserver ?? null
      : deps.IntersectionObserver;

  const states = new Map<string, RowState>();
  const limit = createLimiter(LOOKUPS_AT_ONCE);
  let running: AbortController | null = null;
  let status = '';
  let pendingStart = false;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  const observed = new WeakSet<Element>();

  const io = IO
    ? new IO((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io!.unobserve(e.target);
          const id = (e.target as HTMLElement).dataset.gkActivity;
          if (id) void lookup(id);
        }
      })
    : null;

  const stateOf = (id: string): RowState => states.get(id) ?? 'unknown';

  function setState(id: string, s: RowState) {
    states.set(id, s);
    render();
  }

  const inflight = new Map<string, Promise<void>>();

  function lookup(id: string): Promise<void> {
    const existing = inflight.get(id);
    if (existing) return existing;
    if (stateOf(id) !== 'unknown') return Promise.resolve();
    states.set(id, 'loading');
    const p = limit(() => lookupFn(id))
      .then((s) => setState(id, s ?? 'unavailable'))
      .catch(() => setState(id, 'unavailable'))
      .finally(() => inflight.delete(id));
    inflight.set(id, p);
    return p;
  }

  // ---- DOM ---------------------------------------------------------------

  function currentModal(): HTMLElement | null {
    return q(doc, SEL.modal);
  }

  function currentRows(): AthleteRow[] {
    const m = currentModal();
    return m ? modalRows(m) : [];
  }

  function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls: string,
    gk: string,
  ): HTMLElementTagNameMap[K] {
    const e = doc.createElement(tag);
    e.className = cls;
    e.setAttribute(GK, gk);
    return e;
  }

  function setText(e: HTMLElement, text: string) {
    if (e.textContent !== text) e.textContent = text;
  }
  function setAttr(e: HTMLElement, name: string, v: string | null) {
    if (v === null) {
      if (e.hasAttribute(name)) e.removeAttribute(name);
    } else if (e.getAttribute(name) !== v) e.setAttribute(name, v);
  }
  function show(e: HTMLElement, visible: boolean) {
    setAttr(e, 'hidden', visible ? null : '');
  }

  /** Idempotent: adds our UI where it is missing, then renders state. */
  function scan() {
    try {
      injectInline();
      injectModal();
      render();
    } catch {
      // Strava changed something unexpected: stay out of the way.
    }
  }

  function injectInline() {
    const group = inlineGroup(doc);
    if (!group || group.querySelector(`[${GK}="inline"]`)) return;
    const btn = el('button', 'gk-btn gk-inline', 'inline');
    btn.type = 'button';
    addIcon(btn, t('kudosAll'));
    btn.addEventListener('click', (ev) => {
      // Our button sits inside the clickable group row; don't let it open the modal twice.
      ev.preventDefault();
      ev.stopPropagation();
      openModalAndStart();
    });
    const tagging = q(group, SEL.tagging);
    if (tagging) tagging.after(btn);
    else group.append(btn);
  }

  function openModalAndStart() {
    if (currentRows().length) return void startAll();
    const target = q(doc, SEL.openModalTarget);
    if (!target) return;
    pendingStart = true;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => (pendingStart = false), 10_000);
    target.click();
  }

  function injectModal() {
    const modal = currentModal();
    if (!modal) return;
    const rows = modalRows(modal);
    const body = q(modal, SEL.modalBody);
    const toolbar = body?.querySelector<HTMLElement>(`[${GK}="toolbar"]`);
    if (!rows.length || !body) {
      toolbar?.remove(); // other tab (Kudos, Comments…)
      return;
    }
    if (!toolbar) body.prepend(buildToolbar());

    for (const row of rows) {
      let btn = row.actions.querySelector<HTMLButtonElement>(`[${GK}="row"]`);
      if (!btn) {
        btn = el('button', 'gk-btn gk-row', 'row');
        btn.type = 'button';
        btn.hidden = true;
        btn.addEventListener('click', () => {
          const id = btn!.dataset.gkActivity;
          if (id) void kudoOne(id);
        });
        row.actions.prepend(btn);
      }
      btn.dataset.gkActivity = row.activityId;
      setAttr(btn, 'aria-label', row.name ? t('kudosFor', row.name) : null);
      row.li.dataset.gkActivity = row.activityId;
      if (!observed.has(row.li)) {
        observed.add(row.li);
        if (io) io.observe(row.li);
        else void lookup(row.activityId);
      }
    }

    if (pendingStart) {
      pendingStart = false;
      clearTimeout(pendingTimer);
      void startAll();
    }
  }

  function buildToolbar(): HTMLElement {
    const bar = el('div', 'gk-toolbar', 'toolbar');
    const all = el('button', 'gk-btn gk-all', 'all');
    all.type = 'button';
    addIcon(all, t('kudosAll'));
    all.addEventListener('click', () => void startAll());
    const stop = el('button', 'gk-btn gk-stop', 'stop');
    stop.type = 'button';
    stop.textContent = t('stop');
    stop.hidden = true;
    stop.addEventListener('click', () => running?.abort());
    const st = el('p', 'gk-status', 'status');
    st.setAttribute('aria-live', 'polite');
    st.setAttribute('role', 'status');
    bar.append(all, stop, st);
    return bar;
  }

  function render() {
    const rows = currentRows();
    const busy = running !== null;

    for (const row of rows) {
      const btn = row.actions.querySelector<HTMLButtonElement>(`[${GK}="row"]`);
      if (!btn) continue;
      const s = stateOf(row.activityId);
      const visible = s === 'can-kudo' || s === 'sending' || s === 'kudoed' || s === 'error';
      show(btn, visible);
      const label =
        s === 'sending' ? t('sending') : s === 'kudoed' ? t('sent') : s === 'error' ? t('retry') : t('kudos');
      setText(btn, label);
      // During a Kudos all run, the queue is the only sender.
      btn.disabled = busy || s === 'sending' || s === 'kudoed';
      setAttr(btn, 'aria-busy', s === 'sending' ? 'true' : null);
      btn.classList.toggle('gk-done', s === 'kudoed');
    }

    const modal = currentModal();
    const bar = modal?.querySelector<HTMLElement>(`[${GK}="toolbar"]`);
    if (bar) {
      const all = bar.querySelector<HTMLButtonElement>(`[${GK}="all"]`)!;
      const stop = bar.querySelector<HTMLButtonElement>(`[${GK}="stop"]`)!;
      const st = bar.querySelector<HTMLElement>(`[${GK}="status"]`)!;
      const ids = unique(rows.map((r) => r.activityId));
      const pending = ids.some((id) => ['unknown', 'loading'].includes(stateOf(id)));
      const n = ids.filter((id) => ['can-kudo', 'error'].includes(stateOf(id))).length;
      const everyoneDone = !pending && n === 0;
      setLabel(all, everyoneDone ? t('allDone') : pending ? t('kudosAll') : t('kudosAllN', n));
      all.disabled = busy || everyoneDone;
      all.classList.toggle('gk-done', everyoneDone);
      show(stop, busy);
      setText(st, status);
      show(st, status !== '');
    }

    const inline = doc.querySelector<HTMLButtonElement>(`[${GK}="inline"]`);
    if (inline) inline.disabled = busy;
  }

  // ---- actions -----------------------------------------------------------

  async function kudoOne(id: string) {
    if (running || !['can-kudo', 'error'].includes(stateOf(id))) return;
    setState(id, 'sending');
    try {
      await giveFn(id);
      setState(id, 'kudoed');
    } catch {
      status = t('limited');
      setState(id, 'error');
    }
  }

  async function startAll() {
    if (running) return;
    const abort = new AbortController();
    running = abort;
    try {
      let ids = unique(currentRows().map((r) => r.activityId));
      if (ids.some((id) => ['unknown', 'loading'].includes(stateOf(id)))) {
        status = t('checkingN', ids.length);
        render();
        // Joins lookups already in flight; starts the rest (still 2 at a time).
        await Promise.all(ids.map((id) => lookup(id)));
      }
      if (abort.signal.aborted) {
        status = t('stopped', 0);
        return;
      }
      const had = ids.filter((id) => stateOf(id) === 'kudoed').length;
      ids = ids.filter((id) => ['can-kudo', 'error'].includes(stateOf(id)));
      if (!ids.length) {
        status = had ? t('allHad', had) : '';
        return;
      }
      const result = await runKudosQueue({
        items: ids,
        signal: abort.signal,
        sleep: deps.sleep ?? abortableSleep,
        random: deps.random,
        give: giveFn,
        onProgress: ({ item, index, total, phase }) => {
          if (phase === 'sending') status = t('progress', index, total);
          states.set(item, phase === 'sending' ? 'sending' : phase === 'sent' ? 'kudoed' : 'error');
          render();
        },
      });
      if (result.reason === 'stopped') status = t('stopped', result.sent);
      else if (result.reason === 'limited') status = t('limited');
      else if (ids.length > MAX_PER_RUN) status = t('capped', result.sent);
      else status = t('summary', result.sent, had);
    } finally {
      running = null;
      render();
    }
  }

  function destroy() {
    io?.disconnect();
    running?.abort();
    clearTimeout(pendingTimer);
  }

  return { scan, startAll, destroy, stateOf };
}

function unique<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}
