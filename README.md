# Kudos All in Groups

A Manifest V3 extension for Chrome and Edge. On a Strava group activity it adds a
**Kudos** button to each person in the "Other Athletes" list, plus a **Kudos all**
button, so you don't have to open each person's activity.

Not affiliated with, endorsed by or sponsored by Strava, Inc.

## Develop

```sh
npm install
npm test           # Vitest + jsdom
npm run typecheck
npm run build      # dist/ + release/kudos-all-in-groups-{chrome,edge}-<version>.zip
npm run icons      # regenerate static/icons (only if you change the design)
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
2. A **Kudos all** button appears in that row. On your own activity it sits after "Add Others".
3. Click the avatar row (not the button) to open the modal on **Other Athletes**.
   A toolbar with **Kudos all** appears at the top. Each row gets a **Kudos** button
   next to Follow once its state has been looked up (rows are checked as they scroll
   into view, two at a time). Already-kudoed people show **✓ Sent**. Your own activity shows nothing.
4. Click one person's **Kudos**: `Kudos → Sending… → ✓ Sent`.
5. Click **Kudos all**: it checks any rows not yet looked up, then sends one kudo at a
   time with a random 1.5–3 s pause, showing `Giving kudos 3 of 9…` and a **Stop** button.
   It stops at the first failed request ("Strava is limiting requests, try again later.").
   When nobody is left it shows `Everyone has kudos ✓`.

To check the requests, open DevTools → Network and filter on `kudo`.

## How it works

| File | Role |
|---|---|
| `src/selectors.ts` | **Every Strava DOM assumption**, with fallbacks. Fix here when Strava changes markup. |
| `src/strava.ts` | Reads kudo state from an activity page; sends a kudo. |
| `src/queue.ts` | Sequential queue (delay, Stop, cap 50, stop on failure) and the 2-at-a-time lookup limiter. |
| `src/controller.ts` | Injects and renders our UI idempotently (every node we add has `data-gk`). |
| `src/content.ts` | Entry: a debounced `MutationObserver` that calls `scan()`. |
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

When Strava changes this, update `src/selectors.ts`, then the fixtures in
`tests/fixtures/` (sanitized: fake names and ids), and run `npm test`.

## Permissions and privacy

- Only `host_permissions: ["https://www.strava.com/*"]` and one content script on
  `https://www.strava.com/activities/*`.
- No service worker, `storage`, `tabs`, remote code, analytics or third-party requests.
  State lives in memory and disappears with the tab.
- Network: same-origin GETs of the activity pages listed in the group you opened (to
  show the right button), and a kudo POST only when you click.

## Risk note: Strava's Terms

Strava's Terms of Service (effective 2026-09-28, section 19) prohibit automated access to
the service, including by browser extensions. This extension cannot make that risk go
away; using it is your decision, and **you are responsible for complying with Strava's
terms**. Your account could be limited.

The design keeps it as close to manual use as possible:

- **Only explicit clicks.** Nothing happens on page load. No background work, schedules,
  auto-kudos, or feed-wide kudos. Kudos all only covers the group you opened.
- **Slow and sequential.** One request at a time, a random 1.5–3 s pause between people,
  at most 50 per click, and a Stop button.
- **Back off at once.** The first failed request (especially HTTP 429) stops the run.
- **Minimal reading.** It only reads activity pages listed in the group you opened, and
  only as they scroll into view (at most 2 at a time) or when you press Kudos all.
- **No data kept.** Nothing is stored or sent anywhere except to strava.com.

## Store listing

See `store/listing.md`: descriptions, single-purpose statement and permission
justification. Screenshots (1280×800) still need to be taken by hand from a real page.
The privacy policy is `docs/privacy-policy.md`, published with GitHub Pages at https://joselu1sc.github.io/kudos-all-in-groups/privacy-policy/
