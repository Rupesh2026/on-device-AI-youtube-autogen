# YouTube Upload Stage

> This file previously described an aspirational architecture (custom resumable-upload chunking, R2-backed files, quota tracking tables, SendGrid failure emails, thumbnail upload, scheduled publishing). None of that was ever built. Rewritten to describe the actual implementation, including the metadata hardening added this session.

## Role
Upload the two assembled MP4s (Shorts + YouTube long-form) to the user's connected YouTube channel via the `googleapis` client library.

## Trigger
Two call sites, both hitting the same `uploadToYouTube()` in `apps/worker/src/lib/youtube.ts`:
1. **Automatic** — `apps/worker/src/pipeline/stages/upload.stage.ts` (`UploadStage`, final pipeline stage, name `"completed"`), runs right after `PersistenceStage` copies the rendered files to permanent storage.
2. **Manual re-publish** — `handleManualUpload(jobId)` in `apps/worker/src/index.ts`, triggered by a BullMQ `upload-video` job when the user clicks "Publish" on `/publish` for a job that completed before a YouTube account was connected. (This path didn't work at all until this session — the worker previously had no handler for the `upload-video` job name at all, so the job silently no-op'd and the Publish page's "Queued" badge never resolved. Fixed: the worker now handles it, reading the persisted `shorts.mp4`/`youtube.mp4` from `VIDEO_OUTPUT_DIR/<jobId>/` since the pipeline's own temp `jobDir` is already deleted by then.)

---

## OAuth (real, simple — no custom token-refresh HTTP calls)

```ts
const oauth2 = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
oauth2.setCredentials({ access_token, refresh_token }); // from youtube_accounts table
oauth2.on('tokens', async (tokens) => {
  // googleapis handles the actual refresh HTTP call internally;
  // we just persist whatever it hands back
  await supabase.from('youtube_accounts').update({ access_token: tokens.access_token, ... }).eq('user_id', userId);
});
```
No manual `fetch('https://oauth2.googleapis.com/token', ...)` — `googleapis`'s `OAuth2Client` does this itself and fires the `tokens` event on refresh, which is all `getOAuth2Client()` listens for.

---

## Upload Call (real — single-shot `videos.insert`, not resumable/chunked)

```ts
const res = await youtube.videos.insert({
  part: ['snippet', 'status'],
  requestBody: {
    snippet: {
      title: isShort ? `${title} #Shorts` : title,
      description: `${description}\n\n${isShort ? '#Shorts ' : ''}${tags.map(t => `#${t}`).join(' ')}`,
      tags: [...tags, isShort ? 'shorts' : 'youtube'],
      categoryId: inferCategoryId(title, description, tags),
      defaultLanguage: lang,
      defaultAudioLanguage: lang,
    },
    status: {
      privacyStatus: 'public',
      selfDeclaredMadeForKids: false,
      embeddable: true,
      publicStatsViewable: true,
      license: 'youtube',
      containsSyntheticMedia: true,
    },
  },
  media: { body: fs.createReadStream(filePath) },
});
```
`googleapis`'s `videos.insert` handles the resumable-upload protocol internally when given a stream — there's no hand-rolled chunking, session-URI persistence, or 308-status resume loop. At current file sizes (short-form MP4s) this has been reliable; revisit with real chunking only if uploads start timing out on larger files.

Called twice per job — once `isShort=true` for `shorts.mp4` (title gets ` #Shorts` suffix, URL becomes `youtube.com/shorts/<id>`), once `isShort=false` for `youtube.mp4` (URL becomes `youtube.com/watch?v=<id>`).

### Metadata hardening (added this session)

| Field | Value | Why |
|---|---|---|
| `containsSyntheticMedia` | `true`, always | Real Data API v3 field, added Oct 2024, for AI-generated/altered-content disclosure. Every video from this pipeline is AI-scripted, AI-voiced, and AI-assembled — this is a disclosure label, not a monetization signal. |
| `embeddable` | `true` | Previously unset (defaults to `true` anyway, but now explicit) |
| `publicStatsViewable` | `true` | Same — previously unset/implicit |
| `license` | `'youtube'` | Explicit standard license |
| `defaultLanguage` / `defaultAudioLanguage` | job's `language` (en/es/fr/de/it/pt/hi) | Previously never set — relevant now that jobs support multiple narration languages |
| `categoryId` | Keyword-inferred from title/description/tags (`inferCategoryId()`), falls back to `'22'` People & Blogs | Previously always hardcoded `'22'` regardless of actual content |

**Explicit, deliberate caveat**: none of the above can guarantee a video passes YouTube Partner Program manual review, achieves monetization eligibility, or clears Content ID. Those are human/algorithmic processes with no API surface to test against — this pipeline implements every technical/metadata field that is programmatically correct and verifiable, and stops there rather than overclaiming.

### Not built
- **Thumbnail upload** (`thumbnails.set`) — no thumbnail engine exists yet (tracked in `CLAUDE.md` as planned).
- **Scheduled publishing** (`status.publishAt`) — uploads go straight to `privacyStatus: 'public'` immediately; there is no "private + scheduled" flow.
- **Quota tracking** — no per-user daily-quota table or 10,000-unit budget check. A quota-exceeded upload would just fail with a 403 from the API, uncaught by any pre-flight check.
- **Retry/backoff** — no custom exponential-backoff wrapper around the upload call. `UploadStage` catches any upload error and logs it (`"[Upload] YouTube upload skipped or failed: ..."`) without failing the job — a video with no YouTube account connected, or an upload that errors, still completes as a locally-available video; only the top-level pipeline job (via BullMQ's own 3-attempt exponential backoff) gets retried on other kinds of stage failure.
- **Failure notification emails** — no SendGrid or any other notification integration.

---

## Failure Handling (real)

```ts
try {
  const shorts = await uploadToYouTube(...);
  const yt = await uploadToYouTube(...);
} catch (e) {
  console.log('[Upload] YouTube upload skipped or failed: ' + e.message);
  // job still completes — shorts_url/youtube_url fall back to the local /api/videos/... path
}
```
This is intentional: not having a connected YouTube account is a normal, expected state (most jobs generated during testing have no account connected), not an error condition that should fail video generation.
