# Changelog

## Unreleased

### Added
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

### Fixed
- Activity history and windowed positions (campaign votes) are now read by `receiver_id` instead of `sender_id`. With
  smart-account (one-click) transactions the sender is the smart account, so the player's own activity and votes were
  invisible.
