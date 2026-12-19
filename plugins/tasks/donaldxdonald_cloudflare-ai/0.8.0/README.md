---
locale: en
translations:
  zh-CN: README.zh-CN.md
---
# Cloudflare AI

Version `0.8.0` requires New API `v1.0.0-rc.52` or later for FLUX 2 text-to-image and immediate image responses larger than 1 MiB. Install and activate it as a root administrator.

## Models and endpoints

| Model | New API endpoint | Capability |
| --- | --- | --- |
| Any chat model name configured on the channel | `POST /v1/chat/completions` | OpenAI-compatible chat, JSON or streaming |
| `@cf/black-forest-labs/flux-1-schnell` | `POST /v1/images/generations` | One Base64 image, JSON request, 1–8 steps |
| `@cf/black-forest-labs/flux-2-klein-9b` | `POST /v1/images/generations` | One Base64 text-to-image result; 256–1920 width/height, `seed`, `guidance`, fixed 4 steps; multipart upstream request |
| `minimax/h3` | `POST /v1/videos` | 4–15 second videos, 768P or 2K, HTTPS media references |
| `@cf/cloudflare/clef` | `POST /v1/systemone`, `POST /v1/decisions` | Structured decisions |
| `@cf/cloudflare/clef-flash` | Same | Structured decisions |
| `@cf/cloudflare/clef-omni` | Same | Structured decisions; System One also accepts embedded audio and video |
| `@cf/cloudflare/clef-2` | Same | Structured decisions; System One also accepts up to 32 embedded images |

Cloudflare AI and TypeSafe can both serve `/v1/systemone` on this host baseline. Configure each channel with its own plugin and supported models. A plugin-prefixed path such as `/donaldxdonald_cloudflare-ai/v1/systemone` is also available.

## Channel setup

Create two **Task Plugin** channels and select `donaldxdonald_cloudflare-ai` on both.

| Setting | Workers AI channel | AI Gateway channel |
| --- | --- | --- |
| Models | Cloudflare chat model names and supported `@cf/*` task models | `minimax/h3` |
| Base URL | `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai` | Same account URL format |
| Key | Raw Cloudflare API token | Raw Cloudflare API token |
| Plugin settings: Gateway ID | Leave empty; ignored for Workers AI models | Optional Gateway ID |

`ACCOUNT_ID` is a 32-character lowercase hexadecimal account ID. The token needs Workers AI Read permission for that account. Do not add `/v1` or `/run` to the Base URL. Do not paste a vendor key, a Bearer prefix or JSON into Key. New keys are checked for basic formatting when saved; this does not verify permissions or balance.

For H3, an empty Gateway ID uses the account default. The field accepts visible ASCII characters without spaces. Existing channels may keep `cf-aig-gateway-id` in Request Header Override; that override wins when both are set. To use the form value, remove that header override. Do not set that header on the Workers AI channel. Client-supplied Gateway headers are not forwarded.

Workers AI chat uses `/ai/v1/chat/completions`; Workers AI tasks use `/ai/run/@cf/...`. H3 uses `/ai/run` with `{model, input}`. Configure account funding, BYOK and Unified Billing in Cloudflare.

## Chat and prompt caching

Add any chat model name to a Workers AI channel. Chat has no plugin model allowlist or required name prefix; the model must be available through Cloudflare's OpenAI-compatible chat endpoint. The model list offered by the plugin includes examples such as `@cf/deepseek-ai/deepseek-v4.1-flash-1017` and `@cf/zai-org/glm-4.7-flash`. For a custom client alias, configure the channel's **Model Mapping** to the upstream model name. Configure ordinary relay token pricing for each added model.

To use session affinity, use a dedicated chat channel and set **Request Header Override** to:

```json
{"x-session-affinity": "{client_header:x-session-affinity}"}
```

This copies only the specified header when supplied. Generate an opaque ID per conversation or agent session, reuse it across turns, and never use a channel-wide constant. Send the request to **New API**, not Cloudflare:

```bash
curl "$NEW_API_BASE_URL/v1/chat/completions" \
  -H "Authorization: Bearer $NEW_API_KEY" -H "Content-Type: application/json" \
  -H "x-session-affinity: $SESSION_ID" \
  -d '{"model":"@cf/deepseek-ai/deepseek-v4.1-flash-1017","messages":[{"role":"user","content":"Say hello."}]}'
```

Workers AI enables [prefix caching](https://developers.cloudflare.com/workers-ai/features/prompt-caching/) automatically on supported models. Affinity improves the chance of reaching a warm instance; it does not guarantee a hit. Keep the system prompt and tools identical at the start, and append new messages. Neither a Gateway response-cache TTL nor a `cf-aig-cache-key` is needed. For streaming, add `"stream":true,"stream_options":{"include_usage":true}`. Look for `usage.prompt_tokens_details.cached_tokens` when reported; a short or first request may have no cached tokens.

## Billing

For chat, use **ordinary relay token pricing**, not a task expression. To match the [DeepSeek model rates](https://developers.cloudflare.com/workers-ai/models/deepseek-v4.1-flash-1017/), use `tier("chat", p * 0.30 + cr * 0.006 + c * 1.20)`: USD per million uncached input, cached input and output tokens respectively. New API separates cache reads from `p` when `cr` is used. DeepSeek requires paid access. Set GLM pricing separately using its [model page](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/); do not copy DeepSeek's cache rate.

For images, videos and decisions, save a task usage expression at model level or for this plugin provider. Legacy per-call and multiplier billing for these tasks are unsupported and may return `plugin_usage_invalid`.

| Model | Usage fields |
| --- | --- |
| FLUX 1 (`flux-1-schnell`) | `image_count`, `steps` |
| FLUX 2 (`flux-2-klein-9b`) | `output_megapixels` |
| H3 | `seconds`, `resolution` (`768P` or `2K`) |
| Clef family | `input_tokens` |

For example, selling each FLUX 1 image for USD 0.01 uses:

```text
tier("image", u("image_count") * 0.01)
```

This is an example sales price. Set your own price. Task expressions do not accept `fixed()`.

FLUX 1 reports image count and steps, not tile usage; these fields do not represent its complete upstream cost. FLUX 2 reports `output_megapixels`, calculated as output width × height / 1,048,576. Cloudflare lists $0.015 for the first output megapixel (1024×1024) and $0.002 for each subsequent output megapixel. The plugin does not report input-image megapixels because reference images are unsupported. To apply the listed per-megapixel rates linearly, use `tier("flux2", 0.015 * min(u("output_megapixels"), 1) + 0.002 * max(u("output_megapixels") - 1, 0))`; verify Cloudflare's rounding and account-level billing separately.

Clef reserves quota at the model's context limit and settles using the upstream `input_tokens`. H3 settles using reported output duration and resolution when present.

## Image generation

Send JSON to `POST /v1/images/generations`. Both FLUX models return one Base64 image in `data[0].b64_json`. When supplied, `n` must be `1` and `response_format` must be `b64_json`.

### FLUX 2 Klein 9B

Minimal request:

```bash
curl "$NEW_API_BASE_URL/v1/images/generations" \
  -H "Authorization: Bearer $NEW_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"@cf/black-forest-labs/flux-2-klein-9b","prompt":"A mountain at sunrise"}'
```

The plugin converts this JSON request to Cloudflare's required multipart form fields. Width defaults to 1024 and height to 768; both must be integers from 256 to 1920. `size` accepts `auto` or `WIDTHxHEIGHT` (the separator is case-insensitive) and maps to width and height. Explicit `width` or `height` overrides the default dimension; values that conflict with `size` are rejected.

`seed` accepts non-negative safe integers and preserves `0`. `guidance` accepts non-negative finite numbers. Steps are fixed at 4: omit `steps` or send `4`; other values are rejected. Steps are not sent to Cloudflare and are not used for billing. Cloudflare's FLUX 2 model page does not publish a prompt character limit; the plugin requires a non-empty string.

`output_format` and other unrelated OpenAI options are ignored; do not infer the file type from them. Reference images, client multipart uploads and `POST /v1/images/edits` are not supported. Fields such as `image`, `images`, `mask`, `image_url`, `input_image_0` through `input_image_3`, and `input_reference` are rejected.

New API `v1.0.0-rc.52` or later is required for the JSON-to-multipart rebuild and for `openai_image` immediate responses larger than 1 MiB. In that release, the immediate response limit follows `MAX_FILE_DOWNLOAD_MB` (default 64 MiB); persisted task data and plugin state remain about 1 MiB. Earlier rc.51 hosts fail the JSON-to-multipart conversion and cap the `openai_image` response at about 1 MiB.

### FLUX 1 Schnell

Send this body:

```json
{
  "model": "@cf/black-forest-labs/flux-1-schnell",
  "prompt": "A mountain at sunrise",
  "n": 1,
  "steps": 4,
  "response_format": "b64_json"
}
```

Read `data[0].b64_json`. Steps default to 4; only `n: 1` and Base64 output are supported. Unsupported top-level options such as `size`, `output_format` and `seed` are ignored and do not affect billing. Do not infer the image file type from an ignored `output_format`. Immediate image result data is not retained for retrieval; plugin state and retained task data have separate host limits, normally 1 MiB.

## Video generation

Send this body to `POST /v1/videos`:

```json
{
  "model": "minimax/h3",
  "prompt": "A coastal city at sunrise",
  "seconds": 5,
  "resolution": "768P",
  "ratio": "16:9"
}
```

Defaults are 5 seconds, 768P and 16:9. `duration` may replace `seconds`; do not send both. Once the create response returns, read the saved result at `GET /v1/videos/:id` or download it at `GET /v1/videos/:id/content`.

The connection stays open while H3 generates. Configure client, gateway and reverse-proxy timeouts accordingly. This plugin does not submit or poll Cloudflare background tasks, accept `callback_url` or webhooks, or prevent proxy 524 errors. Saved upstream video URLs may expire.

## Structured decisions

Send this body to `POST /v1/systemone`:

```json
{
  "model": "@cf/cloudflare/clef-flash",
  "state": {"message": "Please help me track my order"},
  "questions": {
    "needs_support": {
      "type": "noul",
      "instructions": "Does the message need customer support?"
    }
  }
}
```

For `POST /v1/decisions`, use the Decisions format:

```json
{
  "model": "@cf/cloudflare/clef-flash",
  "input": "Please help me track my order",
  "questions": [
    {
      "type": "predicate",
      "instructions": "Does the message need customer support?"
    }
  ]
}
```

System One accepts embedded Base64 media, not remote URLs. Decisions does not accept image content. These are not Chat Completions endpoints.

## Other limits

- Client multipart uploads, reference images and image editing are not supported. FLUX 2 is text-to-image only.
- The image protocol supports `POST /v1/images/generations` only; `/v1/images/edits`, Responses and embeddings are not part of it.
- An upstream may charge even if the gateway times out or cannot parse its response. Disable automatic retries during initial setup; do not resubmit to check an earlier generation.
