# Conversation media pipeline — known-good baseline

**Baseline date:** 2025-12-18  
**Scope:** PWA chat attachment pick → compress/sanitize → upload → merge/display → manual/auto download → IndexedDB cache.

This document is the **regression-prevention contract** for the conversation media pipeline. Treat the behaviors below as intentionally locked.

## Approval required before behavior changes

Do **not** change runtime behavior in the guarded files (listed at the end) without **explicit user approval** in the task or chat. Allowed without approval:

- Comments-only or documentation that does not alter behavior
- Pure refactors that are proven behavior-neutral (same outputs for the same inputs in manual smoke paths)

When fixing bugs, preserve every invariant in sections 1–6 unless the user explicitly asks to change that invariant.

---

## 1. Download (received / manual / batch)

**Transport**

- Use **`fetch`** with **`ReadableStream`** progress when `Content-Length` is known.
- Use **`response.blob()`** only when length is unknown (report indeterminate progress via `null`).
- **Do not** use **`XMLHttpRequest`** + `responseType: 'blob'`** for attachment downloads** (Safari large-video failures).

**Validation**

- After download, assert the blob is non-empty.
- Reject **incomplete** payloads: bytes must not be less than `Content-Length` (when present) and must satisfy declared-size rules via `attachmentCacheBlobMeetsDeclaredSize`.

**Cache interaction**

- On **user-initiated** download (`startDownload` / batch manual path), pass **`skipCache: true`** so the tap does not re-read IndexedDB before networking (download prompt only appears on cache miss).
- Return the **object URL immediately** after a valid blob; **write cache in the background** (fire-and-forget). Do not block `ready` on cache I/O.

**Video bytes**

- Do **not** force whole-video **`arrayBuffer()`** copies on cache read for display (`displayableBlobFromCacheBytes`: video MIME → re-wrap `Blob` with correct type; images may still buffer).

**Primary files:** `conversation-attachment-download.ts`, `conversation-attachment-cache-blob.ts`, `use-conversation-attachment-access.ts`

---

## 2. Cache storage and eviction

**Promotion**

- Cache writes must be **complete before exposure**: only persist blobs that pass declared-size checks (`prepareAttachmentBlobForCache` + `attachmentCacheBlobMeetsDeclaredSize`).
- Any future **staging → promote** flow must use a **single atomic IndexedDB transaction** (write staging record, flip completeness flag, remove staging) so readers never see partial video blobs.

**Eviction**

- **32 MiB per-conversation** LRU eviction cap for attachment cache (evict oldest `lastAccessedMs` within that conversation before accepting new bytes).
- Do not silently drop completeness or size checks to “fit” more data.

**Primary files:** `conversation-attachment-cache-store.ts` (and any successor content-hash / v2 store modules)

**Note (baseline implementation):** The shipped v1 store may still use a **global** byte cap constant until per-conversation 32 MiB land; do not regress download/validation behavior when evolving the store schema.

---

## 3. Download UI (manual tile overlay)

**Retry affordance**

- Failed manual download retry icon: Ionicons **`refresh-outline`** (`ionIcons['refresh-outline']`), not `arrow-redo-outline`.

**Failed vs downloading**

- **`failed`** state must **not** show the indeterminate “quarter arc” ring (the visual that reads as ~75% progress). Failed: empty/hidden progress ring (full offset or equivalent), distinct stroke if needed.
- Cancel while downloading still uses **`close`**.

**Primary files:** `AttachmentDownloadControl.tsx`, `components/ui/ion-icons.ts` (map entry for `refresh-outline` only)

---

## 4. Safari / WebKit constraints

**Video re-encode (chat upload)**

- **`MediaRecorder`** only when supported; pick MIME via **`MediaRecorder.isTypeSupported`**, preferring **`video/mp4`** when available (`pickLivePostVideoRecorderMimeType`).
- Compression pipeline: **`muted`**, **`playsInline`** on scratch `<video>` elements used for capture/encode.
- When re-encode is unsupported, fail with a clear error (or approved **mime-only** passthrough policy)—do not claim success without a playable blob.

**Hashing (when content-hash cache / dedup is enabled)**

- Use **`crypto.subtle`** when available; provide a **pure JS SHA-256** fallback when `subtle` is missing (Safari non-secure contexts).

**Picker blob URLs**

- **Never `revokeObjectURL` on the picker blob until prepare/sanitize/compress succeeds** and a replacement URI exists (`sanitizeConversationImageForUpload`, `compressConversationVideoForUpload`).

**Primary files:** `compress-video-for-upload.ts`, `capture-live-request-post-video.ts`, `conversation-media.ts`, `conversation-attachment-upload.ts`

---

## 5. Message merge / optimistic preview

**`mergeMessageAttachments`**

- When the server assigns `storagePath`, **keep optimistic preview** for the sender: `sessionPreview ?? prior?.localPreviewUri` (and preserve existing `localPreviewUri` while upload is in flight).
- Do not drop composer **`blob:`** preview URLs on merge merely because `attachment_id` / server id changed.

**Primary files:** `conversation-api.ts`, `conversation-outgoing-attachment-local-preview.ts`, composer attachment state hooks

---

## 6. Compression profiles (chat attachments)

**Images (`profile: 'chat'`)**

- Max long edge **1280 px**, JPEG quality **0.85**, target **5 MiB** (`CONVERSATION_ATTACHMENTS.maxBytes.image`).

**Videos (`profile: 'videoChat'`)**

- Max dimension **640 px** (standard chat video profile).
- Video bitrates ladder **700_000 → 520_000 → 360_000** bps.
- Target **10 MiB** (`VIDEO_COMPRESS_STANDARD_TARGET_BYTES`).
- Hard cap **50 MiB** (`CONVERSATION_ATTACHMENTS.maxBytes.video`).

**Primary files:** `config/media-compress.ts`, `config/index.ts`, `conversation-media.ts`, `compress-image-for-upload.ts`, `compress-video-for-upload.ts`

---

## Guarded files (behavior changes need user approval)

| Area | Paths |
|------|--------|
| Download | `src/features/requests/conversation-attachment-download.ts` |
| Cache blob helpers | `src/features/requests/conversation-attachment-cache-blob.ts` |
| Cache store | `src/features/requests/conversation-attachment-cache-store.ts` |
| Access hook | `src/features/requests/use-conversation-attachment-access.ts` |
| Download UI | `src/components/conversation/AttachmentDownloadControl.tsx` |
| Icons (retry) | `src/components/ui/ion-icons.ts` — `refresh-outline` entry |
| Merge | `src/features/requests/conversation-api.ts` (`mergeMessageAttachments`) |
| Pick / prepare | `src/features/requests/conversation-media.ts`, `conversation-attachment-upload.ts` |
| Video encode | `src/features/media/compress-video-for-upload.ts`, `capture-live-request-post-video.ts` |
| Limits / profiles | `src/config/media-compress.ts`, `src/config/index.ts` (`CONVERSATION_ATTACHMENTS`) |

---

## Manual smoke checklist (browser, not unit tests)

Run on **Safari iOS** and **Chrome Android** when touching guarded files:

1. Receive a **large video** with auto-download off → tap download → completes (no fake ~75% stall + retry loop).
2. Failed download → **refresh** icon, ring does not look “almost done”.
3. Sender: attach video → send → bubble keeps preview through confirm (no forced re-download of own media).
4. Retry after airplane-mode interrupt → refresh works or fails clearly with incomplete rejected.

Unit tests (`conversation-attachment-download.test.ts`, etc.) **do not** replace this checklist.