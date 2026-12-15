/**
 * Every assumption about Strava's DOM lives in this file.
 * When Strava changes its markup, this should be the only file to fix.
 *
 * Verified on a logged-in activity page on 2026-12-14. Each list holds
 * fallbacks, tried in order. Never match on English text: Strava's UI
 * language varies.
 */

export const SEL = {
  /** Inline "group" row on the activity page. Present (often empty) on every activity. */
  othersSection: ['section.others-section-v2'],
  otherAthletes: ['div.other-athletes'],
  inlineAvatars: ['ul.list-athletes-inline > li'],
  remainingCount: ['li.remaining-count'],
  /** Element whose click opens the modal. Avoid avatar <img>s: they can navigate. */
  openModalTarget: ['div.other-athletes .others-count', 'div.other-athletes'],
  /** "Add Others" (only on the viewer's own activity). We place our compact button after it. */
  tagging: ['[data-react-class="ActivityTagging"]'],

  /** The lightbox modal with the Kudos / Comments / Achievements / Other Athletes tabs. */
  modal: ['.lightbox-window.modal-content'],
  modalBody: ['.modal-body'],
  modalList: ['ul.list-athletes', 'ul.athletes'],
  /** A row is a group athlete only if it links to that athlete's activity. */
  rowActivityLink: ['span.activity-title a[href*="/activities/"]', 'a[href*="/activities/"]'],
  rowAthleteLink: ['a.avatar-athlete[href*="/athletes/"]', 'a[href*="/athletes/"]'],
  rowActions: ['div.action-buttons', '.media-actions'],
  rowName: ['a.athlete-name', '.name a'],

  /**
   * Feed cards: the feed (/dashboard) and athlete profiles (/athletes/{id}) use the same
   * React cards (verified 2026-12-15). Class names are hashed and differ between pages
   * (readable "GroupActivity_listEntries__ab12" on the feed, "B6Ogy" on profiles), so we
   * rely on data-testid attributes and structure, never on class names alone.
   */
  feedEntry: ['[data-testid="web-feed-entry"]'],
  /**
   * One block per activity in a card. A group run shows one block per person you follow,
   * so 2+ blocks mean a group run; a solo card has exactly one.
   */
  feedActivityBlock: ['[data-testid="activity_entry_container"]'],
  /** Extra signal for group cards when class names are readable. */
  feedGroupMarker: ['[class*="GroupActivity_"]'],
  feedActivityLink: ['a[href*="/activities/"]'],
  /** What our bar lines up with: the card's map/photos, else its first activity. */
  feedAlignTarget: ['[data-testid="entry-images"]', '[data-testid="activity_entry_container"]'],

  /** Activity page props that carry kudo state. */
  kudosProps: ['[data-react-class="ADPKudosAndComments"]'],
  csrfToken: ['meta[name="csrf-token"]', 'meta[name="csrf"]'],
} as const;

type Root = ParentNode;

export function q<T extends Element = HTMLElement>(root: Root, list: readonly string[]): T | null {
  for (const s of list) {
    const el = root.querySelector<T>(s);
    if (el) return el;
  }
  return null;
}

export function qa<T extends Element = HTMLElement>(root: Root, list: readonly string[]): T[] {
  for (const s of list) {
    const els = root.querySelectorAll<T>(s);
    if (els.length) return [...els];
  }
  return [];
}

const ACTIVITY_RE = /\/activities\/(\d+)/;
const ATHLETE_RE = /\/athletes\/(\d+)/;

export function idFromHref(href: string | null, re: RegExp): string | null {
  return href?.match(re)?.[1] ?? null;
}

export function currentActivityId(loc: Location = location): string | null {
  return idFromHref(loc.pathname, ACTIVITY_RE);
}

export function csrfToken(doc: Document = document): string | null {
  return q<HTMLMetaElement>(doc, SEL.csrfToken)?.content || null;
}

export interface AthleteRow {
  li: HTMLElement;
  activityId: string;
  athleteId: string | null;
  name: string;
  actions: HTMLElement;
}

/** Rows of the "Other Athletes" list in an open modal. Empty on other tabs. */
export function modalRows(modal: Element): AthleteRow[] {
  const body = q(modal, SEL.modalBody);
  if (!body) return [];
  const list = q(body, SEL.modalList);
  if (!list) return [];
  const rows: AthleteRow[] = [];
  for (const li of list.querySelectorAll<HTMLElement>(':scope > li')) {
    const act = q<HTMLAnchorElement>(li, SEL.rowActivityLink);
    const activityId = idFromHref(act?.getAttribute('href') ?? null, ACTIVITY_RE);
    const actions = q(li, SEL.rowActions);
    if (!activityId || !actions) continue;
    const ath = q<HTMLAnchorElement>(li, SEL.rowAthleteLink);
    const name =
      ath?.getAttribute('title') || q(li, SEL.rowName)?.textContent?.trim() || '';
    rows.push({
      li,
      activityId,
      athleteId: idFromHref(ath?.getAttribute('href') ?? null, ATHLETE_RE),
      name,
      actions,
    });
  }
  return rows;
}

export interface FeedGroupCard {
  card: HTMLElement;
  /** Distinct activity ids linked from the card (the people you follow in the group). */
  activityIds: string[];
  header: HTMLElement | null;
}

/** Group-run cards currently in the feed. */
export function feedGroupCards(doc: Document = document): FeedGroupCard[] {
  const cards: FeedGroupCard[] = [];
  for (const card of qa(doc, SEL.feedEntry)) {
    const blocks = qa(card, SEL.feedActivityBlock).length;
    if (blocks < 2 && !q(card, SEL.feedGroupMarker)) continue;
    const ids = new Set<string>();
    for (const a of qa<HTMLAnchorElement>(card, SEL.feedActivityLink)) {
      const id = idFromHref(a.getAttribute('href'), ACTIVITY_RE);
      if (id) ids.add(id);
    }
    if (!ids.size) continue;
    // The group headline ("… ran with … and N others") is the card's first child.
    const first = card.firstElementChild as HTMLElement | null;
    const header = first && !q(first, SEL.feedActivityBlock) ? first : null;
    cards.push({ card, activityIds: [...ids], header });
  }
  return cards;
}

/** The inline group row, only when the activity really has other athletes. */
export function inlineGroup(doc: Document = document): HTMLElement | null {
  const section = q(doc, SEL.othersSection);
  if (!section) return null;
  const others = q(section, SEL.otherAthletes);
  if (!others) return null;
  if (!qa(others, SEL.inlineAvatars).length && !q(others, SEL.remainingCount)) return null;
  return others;
}
