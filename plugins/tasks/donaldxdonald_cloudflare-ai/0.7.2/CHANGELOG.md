---
changelogVersion: 1
plugin: "donaldxdonald_cloudflare-ai"
version: "0.7.2"
locale: "en"
translations:
  zh-CN: "CHANGELOG.zh-CN.md"
---
# Changelog

## [0.7.2]

### Added

- Call `@cf/cloudflare/clef-2` through `POST /v1/systemone` or `POST /v1/decisions`. System One accepts up to 32 embedded images for this model; it does not accept embedded audio or video.

### Migration

- Add `@cf/cloudflare/clef-2` to a Workers AI channel, then save a task usage expression for it using `input_tokens` before calling it.
