import { SEL, q, csrfToken } from './selectors';

/** Kudo state of one activity, as the viewer sees it. */
export type KudoState = 'can-kudo' | 'kudoed' | 'own';

/**
 * Reads the kudo state from an activity page's server HTML.
 * The props JSON is HTML-entity-encoded inside an attribute; DOMParser decodes it.
 * Returns null when the element or the field is missing (Strava changed its markup).
 */
export function parseKudoState(html: string): KudoState | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const el = q(doc, SEL.kudosProps);
  const raw = el?.getAttribute('data-react-props');
  if (!raw) return null;
  let props: { canKudo?: unknown; ownedByCurrentAthlete?: unknown };
  try {
    props = JSON.parse(raw);
  } catch {
    return null;
  }
  if (props.ownedByCurrentAthlete === true) return 'own';
  if (props.canKudo === true) return 'can-kudo';
  if (props.canKudo === false) return 'kudoed';
  return null;
}

export type Fetch = typeof fetch;

export interface ActivityPageInfo {
  state: KudoState | null;
  /** The page's Rails CSRF token. The feed's own token is never used for kudos. */
  csrf: string | null;
}

export function parseActivityPage(html: string): ActivityPageInfo {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    state: parseKudoState(html),
    csrf: doc.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || null,
  };
}

/** Same-origin GET of one activity page. */
export async function fetchActivityPage(activityId: string, f: Fetch = fetch): Promise<ActivityPageInfo> {
  const res = await f(`/activities/${encodeURIComponent(activityId)}`, {
    credentials: 'include',
    headers: { Accept: 'text/html' },
  });
  if (!res.ok) throw new HttpError(res.status);
  return parseActivityPage(await res.text());
}

/** Kudo state only. Only called for rows the user is looking at. */
export async function fetchKudoState(
  activityId: string,
  f: Fetch = fetch,
): Promise<KudoState | null> {
  return (await fetchActivityPage(activityId, f)).state;
}

/**
 * Activity ids of everyone in a group activity, from the JSON endpoint the
 * "Other Athletes" list uses (verified 2026-12-15). It lists the others,
 * not the activity it is asked about.
 */
export async function fetchGroupActivityIds(activityId: string, f: Fetch = fetch): Promise<string[]> {
  const res = await f(`/feed/activity/${encodeURIComponent(activityId)}/group_athletes`, {
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (!res.ok) throw new HttpError(res.status);
  return parseGroupAthletes(await res.json());
}

export function parseGroupAthletes(json: unknown): string[] {
  const list = (json as { athletes?: unknown })?.athletes;
  if (!Array.isArray(list)) return [];
  const ids: string[] = [];
  for (const a of list) {
    const raw = (a as { activity_id_str?: unknown; activity_id?: unknown }) ?? {};
    const id = typeof raw.activity_id_str === 'string' ? raw.activity_id_str : raw.activity_id;
    if ((typeof id === 'string' || typeof id === 'number') && /^\d+$/.test(String(id))) ids.push(String(id));
  }
  return ids;
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/**
 * Gives kudos the same way strava.com does (verified 2026-12-14):
 * XHR POST /feed/activity/{id}/kudo, no body, X-CSRF-Token + X-Requested-With.
 */
export async function giveKudo(
  activityId: string,
  f: Fetch = fetch,
  token: string | null = csrfToken(),
): Promise<void> {
  if (!token) throw new HttpError(0);
  const res = await f(`/feed/activity/${encodeURIComponent(activityId)}/kudo`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'X-Requested-With': 'XMLHttpRequest',
      'X-CSRF-Token': token,
    },
  });
  if (!res.ok) throw new HttpError(res.status);
}
