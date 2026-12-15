# Store listing: Kudos All in Groups

Use the same text for the Chrome Web Store and Microsoft Edge Add-ons.

## Name

Kudos All in Groups

## Short description (≤ 132 characters)

Adds kudos buttons to Strava group activity lists, so you can give kudos to everyone in your group run.

## Category

Chrome: Tools / Productivity · Edge: Productivity

## Long description

Ran with a group? Strava lists the other athletes in your group activity, but to give
kudos to the people you don't follow you have to open each of their activities.

Kudos All in Groups adds the buttons right where you need them:

• A Kudos button next to each person in the group's "Other Athletes" list.
• A "Kudos all in the group" button that gives kudos to everyone in that group who hasn't had one
  from you yet, with a live progress line and a Stop button.
• The same "Kudos all in the group" button on group runs in your feed and on athlete profiles, so
  you don't even have to open the activity.
• People you've already given kudos show "✓ Sent". Your own activity is skipped.

Built to stay gentle:
• It only acts when you click. Nothing happens in the background or on page load.
• Kudos are sent one at a time with a short pause between people, at most 50 per click.
• If Strava pushes back (for example, too many requests), it stops right away.
• It only works on one group at a time, the one you clicked, never on your whole feed.

Privacy: no account, no tracking, no analytics. The extension stores nothing and talks
to nobody except strava.com, using the session you're already logged in with.

Free, with no ads and no paid features. If it saves you some clicks, you can buy me a
coffee: https://buymeacoffee.com/kudosallingroup

Not affiliated with, endorsed by or sponsored by Strava, Inc. "Strava" is a trademark of
Strava, Inc., used here only to say which site the extension works with. Strava's Terms
of Service restrict automated access; you are responsible for using this extension in
line with Strava's terms.

## Single purpose

Adds kudos buttons to Strava group activity lists.

## Permission justification

**Host permission `https://www.strava.com/*`** — The extension's only feature runs on
Strava activity pages and on group runs in the Strava feed and athlete profiles. It needs
this access to (1) add the Kudos buttons to the group activity list and to group-run cards,
(2) read who is in that group and whether you have already given each of them kudos
(same-origin requests to strava.com, for the one group you chose), and (3) send a kudo to
strava.com when you click a button, using your existing Strava session. It requests no
other permissions and contacts no other site.

**Remote code** — None. All code ships in the package.

## Data usage disclosures (Chrome Web Store "Privacy practices")

- Does the extension collect user data? **No.** Nothing is collected, stored or
  transmitted to the developer or third parties.
- Certify: not sold to third parties; not used for purposes unrelated to the single
  purpose; not used for creditworthiness or lending.

## Assets checklist

- [x] Icon 128×128: `static/icons/icon-128.png` (original artwork: a runner above three thumbs-up in #EA580C orange; not Strava's logo or exact brand orange)
- [ ] Screenshots 1280×800 in `store/screenshots/`: retake with the orange theme (staged demo data: fake names, initials avatars; real UI)
- [ ] Small promo tile 440×280 (Chrome, optional)
- [x] Privacy policy URL: https://joselu1sc.github.io/kudos-all-in-groups/privacy-policy/ (source: `docs/privacy-policy.md`, GitHub Pages from `main` /docs)
