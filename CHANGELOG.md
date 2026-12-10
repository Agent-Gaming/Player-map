# Changelog

## Unreleased

Target version: 2.1.0 (no bump yet).

### Fixed

- The right panel restored on load (e.g. the profile) is no longer replaced by Speak up when the first game resolves.
- Customize profile: the "New" marker disappears when the item is clicked (no longer when the modal closes), and after
  7 days at most.
- Customize profile: the Shop link uses the navbar Feedback button style, so it stands out.
- Claim / Link mission buttons react to hover and click (small lift and press).
- Archetype result: badge image shown in the card above the name and equipped automatically (one badge per archetype);
  the "Choisis ton badge" picker and the "Close" button are gone.
- Mission popups (archetype, preferences): same frame, close button and position as the main Missions popup, and no
  extra dimmed layer stacked over it. Result screens redesigned: unselectable text, hover animations, light-grey
  borders instead of yellow.
- Mission popups (archetype, preferences): the loading, result ("Your preferences", archetype reveal and badge) and
  saving screens now render inside the same card as the forms, with the close button and an inner scroll, instead of
  floating on the bare overlay. The preferences results screen had a broken structure (empty block, close button outside).
- After creating a profile, the name, picture and missions no longer wait for a reload: the player data is re-read every
  3 s (up to ~90 s) until the indexer has it, instead of caching the empty first answer.
- The archetype questionnaire auto-open is decided from the wallet, not only from the session ping: first visit or
  profile just created, questionnaire untouched, once per wallet (remembered in the browser).
- Mission claim, daily-login session and archetype badge now send `X-Player-Address`. For an account with several
  linked wallets the Worker acted on the first one, so a claim answered 409 while the screen kept showing "Claim".
  `postSession(getAccessToken, address)` takes the address as a second argument.

### Player registration in two transactions

- Creating a profile now sends one `createAtoms` and one `createTriples` (instead of 7 to 9 transactions), after a
  single recap screen. A third `depositBatch` is only sent when some links already existed without a position.
- Positions are read on-chain, so a lagging indexer can no longer cause a second deposit on links just created.
- A username atom that already exists is reused instead of making the creation fail.
- A failed or refused transaction can be retried: only what is missing is sent.
- **Breaking-ish:** the exported `useRegisterPlayer` now has `register(input)` (prepares, sends nothing) and
  `submit(plan)`; `IdentityCreationStep` is reduced to `idle | signing-consent | preparing | success | error`.

### Game choice at player creation

- Player creation form: a "Game" list lets a new player choose which game to create their player for (shown when two games or more are configured).

### Breaking-ish
- **Worker URL is now configured at runtime** via `<PlayerMapProvider config={{ workerUrl }}>` or
  `configure({ workerUrl })`; the build-time `VITE_WORKER_URL` is no longer read. Consumers that relied on it must pass
  `workerUrl`. When nothing is configured the library uses the production Worker (`https://api.playermap.box`) and
  logs one dev-only warning. The deprecated `PlayerMapConfig.init({ apiUrl })` is kept as an alias for `workerUrl`.
  Chain, contract, RPC and GraphQL configuration are unchanged (still build-time; planned for a later major).

### Changed
- **Banner decoration rendering.** The decoration is now stretched to the banner box (`object-fit: fill`, was
  `cover`) so frame-style decorations keep their edges when their ratio differs from the banner. Avatar decorations
  are unchanged.

### Added
- **Reward reveal on mission claim.** When a claim grants a cosmetic (mission, tier, streak or XP-threshold reward), a
  dialog shows it right away: dimmed backdrop, a ~600 ms CSS entrance (scale, fade, glow), the item previewed over the
  player's current banner (banner decorations, same fill rule as the profile) or avatar, its name and "Mission reward".
  "Equip now" sets it in the matching slot (same auth and `X-Player-Address` as the customize modal) and shows an
  inline error if that fails; "Later" or Escape closes. Several rewards are shown one after another. Under
  `prefers-reduced-motion` there is no entrance animation and the static asset is used. The dialog is labelled and traps
  focus. Items shown this way carry no "New" badge afterwards. Needs a Worker that returns `rewards` in the claim
  response; with an older Worker nothing is shown and nothing breaks.
- **Customize profile: item origin and "New" marker.** Items now show a small "Mission reward" or "Gift" label when they
  came from a mission / XP reward or from an admin, and a "New" badge for items unlocked since the player last closed the
  modal (stored in `localStorage`, per wallet, no server state; on a first visit only items unlocked in the last 7 days
  are new). Both rely on optional `source` / `unlocked_at` fields of
  the library response: a Worker that does not send them shows no label and no badge.
- **Banner decorations.** The profile now renders the player's equipped `banner_decoration`: a transparent (usually
  animated) layer drawn over the banner image, in the same box with the same `object-fit` as the banner, under the
  customize button and the avatar/profile content, and never intercepting clicks. Nothing is rendered for an empty slot.
  The animated asset (`src`) is used by default; the static asset (`src_static`) is used under
  `prefers-reduced-motion` or when the animated asset fails to load. The decoration is visible to anyone viewing the
  profile, like the avatar decoration.
- **Customize profile**: a "Banner decorations" tab next to the avatar decorations (owned items, equip / unequip, live
  preview before saving), using the existing `cosmetics/library` and `cosmetics/loadout` endpoints.
- Backward compatible with a Worker that does not return `banner_decoration` yet: the field is optional and the layer
  is simply not rendered.

- **Shop link in Customize profile.** The modal header shows a "Shop" link (top right, next to the title) pointing to
  the host app's `/shop`. Hidden in a Discord Activity (Stripe Checkout cannot open inside its iframe); the modal takes
  an optional `shopUrl` prop for other hosts.

### Changed
- **`X-Player-Address` on the cosmetics calls.** `fetchLibrary`, `putLoadout` and, for the connected player's own
  profile, `fetchLoadout` now send `X-Player-Address: <address displayed in the lib>` when an authenticated session
  exists, so the shop, the library and the loadout always resolve the same address (the Worker only honours it if
  Privy lists that address for the session). Public reads (viewing another player, or logged out) are unchanged.
  **Requires a Worker that allows this header in CORS** (the shop release of the dashboard Worker): deploy it before
  publishing consumers of this version, otherwise the browser's preflight rejects the cosmetics calls.
- The Customize profile modal shows a clear message when the Worker answers `400 ADDRESS_NOT_LINKED` (and a generic
  one for any other loading failure) instead of an empty list; `CosmeticsError` gained an optional `code`.

### Fixed
- Activity history and windowed positions (campaign votes) are now read by `receiver_id` instead of `sender_id`. With
  smart-account (one-click) transactions the sender is the smart account, so the player's own activity and votes were
  invisible.
