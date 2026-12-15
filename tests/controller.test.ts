import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createController } from '../src/controller';
import { HttpError, type KudoState } from '../src/strava';
import { fixture, flush } from './helpers';

const PAGE = new DOMParser().parseFromString(fixture('activity-page.html'), 'text/html');
const MODAL = fixture('modal-other-athletes.html');

function setup(states: Record<string, KudoState | null>, give = vi.fn(async (_id: string) => {})) {
  document.body.innerHTML = PAGE.body.innerHTML + MODAL;
  const lookup = vi.fn(async (id: string) => states[id] ?? null);
  const c = createController({
    lookup,
    give,
    sleep: async () => {},
    IntersectionObserver: null,
  });
  return { c, lookup, give };
}

const rowBtn = (activityId: string) =>
  document.querySelector<HTMLButtonElement>(`[data-gk="row"][data-gk-activity="${activityId}"]`)!;
const allBtn = () => document.querySelector<HTMLButtonElement>('[data-gk="all"]')!;
const status = () => document.querySelector<HTMLElement>('[data-gk="status"]')!;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('modal injection', () => {
  it('adds one button per athlete row and a toolbar, idempotently', async () => {
    const { c } = setup({});
    c.scan();
    c.scan();
    await flush();
    c.scan();
    expect(document.querySelectorAll('[data-gk="row"]')).toHaveLength(4);
    expect(document.querySelectorAll('[data-gk="toolbar"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-gk="inline"]')).toHaveLength(1);
    // Row buttons go into Strava's action-buttons container, next to Follow.
    for (const b of document.querySelectorAll('[data-gk="row"]')) {
      expect(b.parentElement!.classList.contains('action-buttons')).toBe(true);
      expect(b.tagName).toBe('BUTTON');
    }
    // Toolbar sits at the top of the modal body; the status is a polite live region.
    expect(document.querySelector('.modal-body')!.firstElementChild!.getAttribute('data-gk')).toBe('toolbar');
    expect(status().getAttribute('aria-live')).toBe('polite');
    // Both Kudos all buttons carry the extension icon.
    expect(allBtn().querySelector('.gk-icon svg')).not.toBeNull();
    expect(document.querySelector('[data-gk="inline"] .gk-icon svg')).not.toBeNull();
  });

  it('shows the right state per row and counts N', async () => {
    const { c } = setup({
      '1000000101': 'can-kudo',
      '1000000102': 'kudoed',
      '1000000103': 'own',
      '1000000104': 'can-kudo',
    });
    c.scan();
    await flush();
    expect(rowBtn('1000000101').textContent).toBe('Kudos');
    expect(rowBtn('1000000101').getAttribute('aria-label')).toBe('Give kudos to Alex Example');
    expect(rowBtn('1000000102').textContent).toBe('✓ Sent');
    expect(rowBtn('1000000102').disabled).toBe(true);
    expect(rowBtn('1000000103').hidden).toBe(true);
    expect(allBtn().textContent).toBe('Kudos all in the group (2)');
  });

  it('hides a row button when the lookup fails (fail quietly)', async () => {
    const { c } = setup({ '1000000101': null });
    c.scan();
    await flush();
    expect(rowBtn('1000000101').hidden).toBe(true);
  });

  it('removes the toolbar on tabs without group rows', async () => {
    const { c } = setup({});
    c.scan();
    document.querySelector('ul.list-athletes')!.innerHTML = '<li><a href="/athletes/1">Kudoer</a></li>';
    c.scan();
    expect(document.querySelector('[data-gk="toolbar"]')).toBeNull();
  });

  it('injects nothing when the selectors do not match', () => {
    document.body.innerHTML = '<div class="something-else"></div>';
    createController({ IntersectionObserver: null }).scan();
    expect(document.querySelector('[data-gk]')).toBeNull();
  });
});

describe('actions', () => {
  it('per-person: Kudos → Sending… → ✓ Sent', async () => {
    let release!: () => void;
    const give = vi.fn(() => new Promise<void>((r) => (release = r)));
    const { c } = setup({ '1000000101': 'can-kudo' }, give);
    c.scan();
    await flush();
    rowBtn('1000000101').click();
    expect(rowBtn('1000000101').textContent).toBe('Sending…');
    release();
    await flush();
    expect(give).toHaveBeenCalledWith('1000000101');
    expect(rowBtn('1000000101').textContent).toBe('✓ Sent');
    expect(rowBtn('1000000101').disabled).toBe(true);
  });

  it('Kudos all gives kudos only to rows that can receive them, then shows done', async () => {
    const { c, give } = setup({
      '1000000101': 'can-kudo',
      '1000000102': 'kudoed',
      '1000000103': 'own',
      '1000000104': 'can-kudo',
    });
    c.scan();
    await flush();
    allBtn().click();
    await flush();
    expect(give.mock.calls.map((x) => x[0])).toEqual(['1000000101', '1000000104']);
    expect(rowBtn('1000000104').textContent).toBe('✓ Sent');
    expect(allBtn().textContent).toBe('Everyone has kudos ✓');
    expect(allBtn().disabled).toBe(true);
    expect(status().textContent).toBe('Done: 2 kudos given, 1 already had one.');
  });

  it('Kudos all stops on 429 and tells the user', async () => {
    const give = vi.fn(async (id: string) => {
      if (id === '1000000102') throw new HttpError(429);
    });
    const { c } = setup(
      { '1000000101': 'can-kudo', '1000000102': 'can-kudo', '1000000104': 'can-kudo' },
      give,
    );
    c.scan();
    await flush();
    allBtn().click();
    await flush();
    expect(give).toHaveBeenCalledTimes(2);
    expect(status().textContent).toBe('Strava is limiting requests, try again later.');
    expect(rowBtn('1000000104').textContent).toBe('Kudos');
  });

  it('the inline button opens the modal and starts', async () => {
    const { c, give } = setup({ '1000000101': 'can-kudo' });
    // Start with the modal closed; clicking the group row "opens" it.
    const modal = document.querySelector('.lightbox')!;
    modal.remove();
    document.querySelector('.others-count')!.addEventListener('click', () => document.body.append(modal));
    c.scan();
    document.querySelector<HTMLButtonElement>('[data-gk="inline"]')!.click();
    c.scan(); // MutationObserver would do this
    await flush();
    expect(give).toHaveBeenCalledWith('1000000101');
  });

  it('Stop ends the run between people', async () => {
    document.body.innerHTML = PAGE.body.innerHTML + MODAL;
    const give = vi.fn(async () => {});
    const c = createController({
      lookup: async () => 'can-kudo',
      give,
      // Waits until Stop is pressed.
      sleep: (_ms, signal) => new Promise((r) => signal!.addEventListener('abort', () => r())),
      IntersectionObserver: null,
    });
    c.scan();
    await flush();
    allBtn().click();
    await flush();
    const stop = document.querySelector<HTMLButtonElement>('[data-gk="stop"]')!;
    expect(stop.hidden).toBe(false);
    expect(status().textContent).toBe('Giving kudos 1 of 4…');
    stop.click();
    await flush();
    expect(give).toHaveBeenCalledTimes(1);
    expect(status().textContent).toBe('Stopped. Kudos given: 1.');
    expect(stop.hidden).toBe(true);
  });

  it('never sends anything without a click', async () => {
    const { c, give } = setup({ '1000000101': 'can-kudo' });
    c.scan();
    await flush();
    expect(give).not.toHaveBeenCalled();
  });
});
