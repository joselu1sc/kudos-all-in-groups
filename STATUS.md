# Status (2026-12-16)

## Where things stand

- **v0.1.0 submitted** to Microsoft Edge Add-ons and the Chrome Web Store on 2026-12-16 (personal accounts). Waiting for review.
- **Code:** 41 tests pass. `npm run build` writes `dist/` and the store zips in `release/`.
- **Privacy policy:** live on GitHub Pages: https://joselu1sc.github.io/kudos-all-in-groups/privacy-policy/
- **Donations:** https://buymeacoffee.com/kudosallingroup

## Still open

- [ ] **Test once with real kudos** using the installed build. Check both:
  - the button for one person on an activity page;
  - **Kudos all in the group** on a feed card.

  This also confirms that removing `host_permissions` didn't break anything.
- [ ] When approved, add both store links to the README.
- [ ] Edge listing: add `store/screenshots/4-feed-card.png` (Edge currently has screenshots 1–3).

## Shipping a new version

1. Bump `version` in `package.json` (the manifest takes it from there).
2. Run `npm test`, then `npm run build`.
3. Upload `release/kudos-all-in-groups-chrome-<v>.zip` in the Chrome dashboard and `release/kudos-all-in-groups-edge-<v>.zip` in Partner Center.

## Store notes

- Paste-ready text: `store/description.txt` and `store/single-purpose.txt`. The full listing text and checklist are in `store/listing.md`.
- Edge only accepts PNG screenshots. Chrome accepts PNG or JPG.
- Don't use the stores' AI-generated descriptions. Edge's version wrongly said the extension collects browsing data.
- Chrome blocks browser-automation extensions on Web Store pages, so its forms are filled in by hand.
