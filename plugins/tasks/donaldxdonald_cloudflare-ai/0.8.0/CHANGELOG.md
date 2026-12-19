---
changelogVersion: 1
plugin: "donaldxdonald_cloudflare-ai"
version: "0.8.0"
locale: "en"
translations:
  zh-CN: "CHANGELOG.zh-CN.md"
---
# Changelog

## [0.8.0]

### Added

- Generate images with `@cf/black-forest-labs/flux-2-klein-9b` through `POST /v1/images/generations`. The plugin converts the JSON request to Cloudflare's multipart format and returns one Base64 image.
- Configure FLUX 2 output dimensions with `size` or `width` and `height` from 256 to 1920, and optionally set `seed` (including `0`) and `guidance`. Steps are fixed at 4.
- FLUX 2 task usage reports `output_megapixels`, calculated as output width × height / 1,048,576.

### Migration

- Add `@cf/black-forest-labs/flux-2-klein-9b` to a Workers AI channel, then save a task usage expression for it using `output_megapixels` before calling it.
- Upgrade New API to `v1.0.0-rc.52` or later to use FLUX 2 and immediate image responses larger than 1 MiB.
