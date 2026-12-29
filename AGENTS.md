# Working on the Roomba+ Card

For people and coding agents alike. This is the Lovelace card for the
[Roomba+ integration](https://github.com/johnnyh1975/ha_roomba_plus).
How to build and test it is in
[CONTRIBUTING.md](CONTRIBUTING.md#set-up-and-test).

**Read the [UX standard in CONTRIBUTING.md](CONTRIBUTING.md#ux-standard)
before you change anything people see.** It is as binding as the rules
here. The full text is there; change it only there.

## Rules

1. **Every fix comes with a test that fails without it.** Say in the pull
   request that you saw it fail.
2. **Texts go in all eight languages** in `src/i18n/`, with the same keys
   (`tests/i18n.test.ts`).
3. **No text enters the page as HTML** (`tests/no-html-strings.test.ts`).
4. **The integration does the figures, the card shows them.** Keys,
   actions and fields the card uses must exist there
   (`scripts/contract_check.py`).
5. **Commit the build.** `npm run build` and commit
   `dist/roomba-plus-card.js`; the CI compares it.
6. **Docs say how things are now.** `docs/reference/options.md` and the
   pictures are generated, never edited by hand.
7. **No private data** in code, tests, docs or pictures: invented names,
   rooms and addresses only.
8. **Leave versions to the maintainer.** No version bump, no new file in
   `release-notes/`.
9. **What people see follows the UX standard**
   ([CONTRIBUTING.md](CONTRIBUTING.md#ux-standard)).

`main` changes only through pull requests, merged when the checks are
green.
