import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFeedController } from '../src/feed';
import { feedGroupCards } from '../src/selectors';
import { parseGroupAthletes, parseActivityPage, HttpError, type KudoState } from '../src/strava';
import { fixture, flush, propsPage } from './helpers';

function setup(
  states: Record<string, KudoState | null>,
  {
    listed = ['1000000103', '1000000104'],
    give = vi.fn(async (_id: string, _csrf: string) => {}),
    sleep = async () => {},
  }: {
    listed?: string[];
    give?: ReturnType<typeof vi.fn>;
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
) {
  document.body.innerHTML = fixture('feed.html');
  const listGroup = vi.fn(async (_id: string) => listed);
  const page = vi.fn(async (id: string) => ({ state: states[id] ?? null, csrf: 'page-token' }));
  const c = createFeedController({ listGroup, page, give: give as never, sleep });
  return { c, listGroup, page, give };
}

const allBtn = () => document.querySelector<HTMLButtonElement>('[data-gk="feedbar"] [data-gk="all"]')!;
const stopBtn = () => document.querySelector<HTMLButtonElement>('[data-gk="feedbar"] [data-gk="stop"]')!;
const status = () => document.querySelector<HTMLElement>('[data-gk="feedbar"] [data-gk="status"]')!;

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('feed parsing', () => {
  it('finds only group-run cards and their distinct activity ids', () => {
    document.body.innerHTML = fixture('feed.html');
    const cards = feedGroupCards();
    expect(cards).toHaveLength(1);
    expect(cards[0].activityIds).toEqual(['1000000101', '1000000102']);
    expect(cards[0].header).not.toBeNull();
  });

  it('finds group runs on profile pages by structure, with hashed class names', () => {
    document.body.innerHTML = fixture('profile.html');
    const cards = feedGroupCards();
    expect(cards).toHaveLength(1);
    expect(cards[0].activityIds).toEqual(['1000000201', '1000000202']);
    // The headline ("… ran with …") is the card's first child; our bar goes after it.
    expect(cards[0].header!.textContent).toContain('ran with');
  });

  it('puts the bar after the headline on profile pages', () => {
    document.body.innerHTML = fixture('profile.html');
    createFeedController({ listGroup: async () => [], page: async () => ({ state: null, csrf: null }) }).scan();
    const bars = document.querySelectorAll('[data-gk="feedbar"]');
    expect(bars).toHaveLength(1);
    expect(bars[0].previousElementSibling!.textContent).toContain('ran with');
  });

  it('parses the group_athletes JSON, ignoring junk', () => {
    expect(
      parseGroupAthletes({
        athletes: [{ activity_id: 1000000103, activity_id_str: '1000000103' }, { activity_id: 1000000104 }, { name: 'x' }, { activity_id_str: 'abc' }],
      }),
    ).toEqual(['1000000103', '1000000104']);
    expect(parseGroupAthletes(null)).toEqual([]);
    expect(parseGroupAthletes({ athletes: 'nope' })).toEqual([]);
  });

  it('reads state and the csrf token from an activity page', () => {
    const html = propsPage({ canKudo: true }).replace('<body>', '<head><meta name="csrf-token" content="tok-1"></head><body>');
    expect(parseActivityPage(html)).toEqual({ state: 'can-kudo', csrf: 'tok-1' });
  });
});

describe('feed controller', () => {
  it('adds one bar under the group card header, idempotently, and requests nothing', () => {
    const { c, listGroup, page, give } = setup({});
    c.scan();
    c.scan();
    expect(document.querySelectorAll('[data-gk="feedbar"]')).toHaveLength(1);
    expect(document.querySelector('[data-gk="feedbar"]')!.previousElementSibling!.className).toContain('EntryHeader');
    expect(allBtn().textContent).toBe('Kudos all in the group');
    expect(listGroup).not.toHaveBeenCalled();
    expect(page).not.toHaveBeenCalled();
    expect(give).not.toHaveBeenCalled();
  });

  it('on click: lists the group, checks everyone, gives kudos only where needed, with the page token', async () => {
    const { c, listGroup, page, give } = setup({
      '1000000101': 'can-kudo',
      '1000000102': 'kudoed',
      '1000000103': 'can-kudo',
      '1000000104': 'own',
    });
    c.scan();
    allBtn().click();
    await flush(30);
    expect(listGroup).toHaveBeenCalledWith('1000000101');
    expect(page.mock.calls.map((x) => x[0]).sort()).toEqual(['1000000101', '1000000102', '1000000103', '1000000104']);
    expect(give.mock.calls).toEqual([
      ['1000000101', 'page-token'],
      ['1000000103', 'page-token'],
    ]);
    expect(allBtn().textContent).toBe('Everyone has kudos ✓');
    expect(allBtn().disabled).toBe(true);
    expect(status().textContent).toBe('Done: 2 kudos given, 1 already had one.');
  });

  it('says how many people it is checking', async () => {
    let release!: () => void;
    document.body.innerHTML = fixture('feed.html');
    const c = createFeedController({
      listGroup: async () => ['1000000103', '1000000104', '1000000105'],
      page: () => new Promise((r) => (release = () => r({ state: 'kudoed', csrf: 't' }))),
      give: vi.fn(),
    });
    c.scan();
    allBtn().click();
    await flush();
    expect(status().textContent).toBe('Checking 5 people…');
    release();
  });

  it('the Kudos all button carries the icon, and keeps it when its label changes', async () => {
    const { c } = setup({ '1000000101': 'kudoed', '1000000102': 'kudoed' }, { listed: [] });
    c.scan();
    expect(allBtn().querySelector('.gk-icon svg')).not.toBeNull();
    expect(allBtn().querySelector('.gk-icon')!.getAttribute('aria-hidden')).toBe('true');
    allBtn().click();
    await flush(30);
    expect(allBtn().textContent).toBe('Everyone has kudos ✓');
    expect(allBtn().querySelector('.gk-icon svg')).not.toBeNull();
  });

  it('shows done straight away when nobody needs kudos', async () => {
    const { c, give } = setup({ '1000000101': 'kudoed', '1000000102': 'kudoed' }, { listed: [] });
    c.scan();
    allBtn().click();
    await flush(30);
    expect(give).not.toHaveBeenCalled();
    expect(allBtn().textContent).toBe('Everyone has kudos ✓');
    expect(status().textContent).toBe('All 2 already had your kudos.');
  });

  it('stops on 429 and tells the user', async () => {
    const give = vi.fn(async (id: string) => {
      if (id === '1000000103') throw new HttpError(429);
    });
    const { c } = setup({ '1000000101': 'can-kudo', '1000000103': 'can-kudo', '1000000104': 'can-kudo' }, { give });
    c.scan();
    allBtn().click();
    await flush(30);
    expect(give).toHaveBeenCalledTimes(2);
    expect(status().textContent).toBe('Strava is limiting requests, try again later.');
    expect(allBtn().disabled).toBe(false);
  });

  it('a failed group list stops before any kudos', async () => {
    document.body.innerHTML = fixture('feed.html');
    const give = vi.fn();
    const c = createFeedController({
      listGroup: async () => {
        throw new HttpError(500);
      },
      page: async () => ({ state: 'can-kudo', csrf: 't' }),
      give,
    });
    c.scan();
    allBtn().click();
    await flush(30);
    expect(give).not.toHaveBeenCalled();
    expect(status().textContent).toBe('Strava is limiting requests, try again later.');
  });

  it('Stop ends the run between people', async () => {
    const { c, give } = setup(
      { '1000000101': 'can-kudo', '1000000102': 'can-kudo', '1000000103': 'can-kudo' },
      { sleep: (_ms, signal) => new Promise((r) => signal!.addEventListener('abort', () => r())) },
    );
    c.scan();
    allBtn().click();
    await flush(30);
    expect(stopBtn().hidden).toBe(false);
    expect(status().textContent).toBe('Giving kudos 1 of 3…');
    stopBtn().click();
    await flush(30);
    expect(give).toHaveBeenCalledTimes(1);
    expect(status().textContent).toBe('Stopped. Kudos given: 1.');
    expect(stopBtn().hidden).toBe(true);
  });

  it('re-adds the bar after React re-renders the card, keeping the run state', async () => {
    const { c } = setup({ '1000000101': 'kudoed', '1000000102': 'kudoed' }, { listed: [] });
    c.scan();
    allBtn().click();
    await flush(30);
    document.querySelector('[data-gk="feedbar"]')!.remove();
    c.scan();
    expect(allBtn().textContent).toBe('Everyone has kudos ✓');
  });
});
