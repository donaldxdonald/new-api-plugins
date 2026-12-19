---
changelogVersion: 1
plugin: "donaldxdonald_cloudflare-ai"
version: "0.8.0"
locale: "zh-CN"
---
# Changelog

## [0.8.0]

### Added

- 通过 `POST /v1/images/generations` 使用 `@cf/black-forest-labs/flux-2-klein-9b` 生成图片。插件会把 JSON 请求转换为 Cloudflare 要求的 multipart 格式，并返回一张 Base64 图片。
- 通过 `size` 或 `width`、`height` 配置 FLUX 2 输出尺寸，范围为 256 至 1920，并可设置 `seed`（包括 `0`）和 `guidance`。步数固定为 4。
- FLUX 2 的任务用量报告 `output_megapixels`，按输出宽 × 高 / 1,048,576 计算。

### Migration

- 将 `@cf/black-forest-labs/flux-2-klein-9b` 添加到 Workers AI 渠道，然后按 `output_megapixels` 为其保存任务用量表达式，再开始调用。
- 将 New API 升级到 `v1.0.0-rc.52` 或更新版本，才能使用 FLUX 2 以及大于 1 MiB 的即时图片响应。
