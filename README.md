# Kudos All in Groups

A Manifest V3 extension for Chrome and Edge. On a Strava group activity it adds a
**Kudos** button to each person in the "Other Athletes" list, plus a **Kudos all in the group**
button, so you don't have to open each person's activity. Group runs in your feed
(`/dashboard`) and on athlete profiles (`/athletes/{id}`) get a **Kudos all in the group** button too.

Not affiliated with, endorsed by or sponsored by Strava, Inc.

Free and open source. If it saves you some clicks, you can
[☕ buy me a coffee](https://buymeacoffee.com/kudosallingroup).

## Develop

```sh
npm install
npm test           # Vitest + jsdom
npm run typecheck
npm run build      # dist/ + release/kudos-all-in-groups-{chrome,edge}-<version>.zip
npm run icons      # regenerate static/icons/*.png and src/icon.ts from scripts/icon-shapes.mjs
```

The two zips are identical: the same package works on Chrome and Edge.
The version comes from `package.json`.

### Load unpacked

- **Chrome:** open `chrome://extensions`, turn on **Developer mode**, click
  **Load unpacked**, choose the `dist/` folder.
- **Edge:** open `edge://extensions`, turn on **Developer mode**, click
  **Load unpacked**, choose the `dist/` folder.

After `npm run build`, click the reload icon on the extension card and reload the Strava tab.

### Test on a real group activity

1. Log in to strava.com and open a group activity (one showing a row of avatars
   with "+N", for example a group run).
2. A **Kudos all in the group** button appears in that row. On your own activity it sits after "Add Others".
3. Click the avatar row (not the button) to open the modal on **Other Athletes**.
   A toolbar with **Kudos all in the group** appears at the top. Each row gets a **Kudos** button
   next to Follow once its state has been looked up (rows are checked as they scroll
   into view, two at a time). Already-kudoed people show **✓ Sent**. Your own activity shows nothing.
4. Click one person's **Kudos**: `Kudos → Sending… → ✓ Sent`.
5. Click **Kudos all in the group**: it checks any rows not yet looked up, then sends one kudo at a
   time with a random 1.5–3 s pause, showing `Giving kudos 3 of 9…` and a **Stop** button.
   It stops at the first failed request ("Strava is limiting requests, try again later.").
   When nobody is left it shows `Everyone has kudos ✓`.

### Test in the feed or on a profile

1. Open your feed (`/dashboard`) or an athlete profile (`/athletes/{id}`, including the
   weekly view) and find a group run ("… ran with … and N others").
2. A pulsing **Kudos all in the group** button sits under the card's header. Nothing is requested yet.
3. Click it: `Checking 25 people…` (the whole group, not only people you follow), then
   the same one-at-a-time run with progress and **Stop**, ending in `Everyone has kudos ✓`
   and `Done: 9 kudos given, 16 already had one.` (or `All 25 already had your kudos.`).
   Strava's own kudos icons in the card don't update until you reload the feed.

To check the requests, open DevTools → Network and filter on `kudo` or `group_athletes`.

## How it works

| File | Role |
|---|---|
| `src/selectors.ts` | **Every Strava DOM assumption**, with fallbacks. Fix here when Strava changes markup. |
| `src/strava.ts` | Reads kudo state from an activity page; sends a kudo. |
| `src/queue.ts` | Sequential queue (delay, Stop, cap 50, stop on failure) and the 2-at-a-time lookup limiter. |
| `src/controller.ts` | Activity pages: injects and renders our UI idempotently (every node we add has `data-gk`). |
| `src/feed.ts` | Feed and profiles: a **Kudos all in the group** bar on each group-run card; runs one group at a time. |
| `src/content.ts` | Entry: picks the feed or activity controller, refuses to run twice on a page, and calls `scan()` from a debounced `MutationObserver`. |
| `src/ui.ts`, `src/icon.ts` | The icon (generated SVG) and label inside the **Kudos all in the group** buttons. |
| `static/` | `manifest.json`, `content.css` (all classes `gk-`), `_locales/en`, icons. |

**Kudo state.** Each activity page's server HTML has
`[data-react-class="ADPKudosAndComments"]` whose `data-react-props` JSON has
`canKudo` and `ownedByCurrentAthlete`. We fetch `/activities/{id}` (same origin, your
cookies), parse it with `DOMParser`, and map: own → no button; `canKudo: true` →
**Kudos**; `canKudo: false` → **✓ Sent**. If anything is missing we hide our button.

**Giving kudos.** Same request strava.com's own button sends (verified 2026-12-14):
`POST /feed/activity/{id}/kudo`, no body, headers `X-CSRF-Token` (from
`meta[name="csrf-token"]`), `X-Requested-With: XMLHttpRequest`,
`Accept: application/json, text/plain, */*`, with cookies. There is no official API for
kudos; we don't use the Strava API or OAuth.

**From the feed.** On click, `GET /feed/activity/{id}/group_athletes` (the JSON the Other
Athletes list loads; it lists everyone except the activity asked about) gives the group's
activity ids, merged with the ones the card links to. Each is checked as above, 2 at a
time, and the kudo POST uses the `csrf-token` from those activity pages, not the feed's
own `meta[name="csrf"]`.

### Strava DOM, as verified on 2026-12-14

- Inline row: `section.others-section-v2 > div.other-athletes`, containing
  `div.others-count`, `ul.list-athletes-inline` (avatar `li`s, `li.remaining-count` "+N")
  and, **only on your own activity**, `[data-react-class="ActivityTagging"]` ("Add Others").
  The section exists, empty, on non-group activities too, so we require avatars or "+N".
- Clicking `div.other-athletes .others-count` opens `.lightbox-window.modal-content`
  on its **Other Athletes** tab. There are 4 tabs (Kudos / Comments / Achievements /
  Other Athletes) with no ids, so we recognise the Other Athletes list by its rows
  (each has `span.activity-title a[href="/activities/{id}"]`), never by tab text or position.
- Each row: `a.avatar-athlete[href="/athletes/{id}"][title="{name}"]`,
  `span.activity-title a`, `div.action-buttons.media-actions` (Follow; our button goes first).
- The footer `div.actions.actions-kudo.modal-footer` sits **inside** `.modal-body`.
  Our toolbar is prepended to `.modal-body`.

### Feed and profile DOM, as verified on 2026-12-15

- The feed (`/dashboard`) and athlete profiles (`/athletes/{id}`) render the same cards,
  `[data-testid="web-feed-entry"]`. Class names are hashed and differ between the two
  (readable `GroupActivity_listEntries__…` on the feed, `B6Ogy`-style on profiles), so
  detection relies on `data-testid` and structure.
- A group run has one `[data-testid="activity_entry_container"]` per person you follow:
  **2 or more means a group run**, a solo card has exactly 1. A `GroupActivity_` class is
  an extra signal where class names are readable. A group where you follow only one person
  looks like a solo card and gets no button there; use the activity page for those.
- The card's first child is the group headline ("… ran with …"); our bar goes after it.
- `[data-testid="group-header"]` is **not** a group run (it's a challenge card).

When Strava changes this, update `src/selectors.ts`, then the fixtures in
`tests/fixtures/` (sanitized: fake names and ids), and run `npm test`.

## Permissions and privacy

- No `permissions` or `host_permissions` at all: just one content script on
  `https://www.strava.com/activities/*`, `https://www.strava.com/dashboard*` and
  `https://www.strava.com/athletes/*`. Its requests go to the page's own origin
  (strava.com), so they need no extra permission.
- No service worker, `storage`, `tabs`, remote code, analytics or third-party requests.
  State lives in memory and disappears with the tab.
- Network: same-origin GETs of the activity pages listed in the group you opened (to
  show the right button), and a kudo POST only when you click. In the feed and on
  profiles, nothing at all until you click a card's **Kudos all in the group**.

## Risk note: Strava's Terms

Strava's Terms of Service (effective 2026-09-28, section 19) prohibit automated access to
the service, including by browser extensions. This extension cannot make that risk go
away; using it is your decision, and **you are responsible for complying with Strava's
terms**. Your account could be limited.

The design keeps it as close to manual use as possible:

- **Only explicit clicks.** Nothing happens on page load. No background work, schedules,
  auto-kudos, or feed-wide kudos. Kudos all in the group only covers one group: the one you opened,
  or the feed or profile card you clicked. Only one group runs at a time.
- **Slow and sequential.** One request at a time, a random 1.5–3 s pause between people,
  at most 50 per click, and a Stop button.
- **Back off at once.** The first failed request (especially HTTP 429) stops the run.
- **Minimal reading.** It only reads activity pages in the one group you chose, at most
  2 at a time: as rows scroll into view in the list, or when you press Kudos all in the group.
- **No data kept.** Nothing is stored or sent anywhere except to strava.com.

## Store listing

See `store/listing.md`: descriptions, single-purpose statement and permission
justification. Screenshots (1280×800) still need to be taken by hand from a real page.
The privacy policy is `docs/privacy-policy.md`, published with GitHub Pages at https://joselu1sc.github.io/kudos-all-in-groups/privacy-policy/
