---
changelogVersion: 1
plugin: "donaldxdonald_cloudflare-ai"
version: "0.7.2"
locale: "zh-CN"
---
# Changelog

## [0.7.2]

### Added

- 通过 `POST /v1/systemone` 或 `POST /v1/decisions` 调用 `@cf/cloudflare/clef-2`。该模型的 System One 接口最多接受 32 张内嵌图片，不接受内嵌音频或视频。

### Migration

- 将 `@cf/cloudflare/clef-2` 添加到 Workers AI 渠道，然后按 `input_tokens` 为其保存任务用量表达式，再开始调用。
