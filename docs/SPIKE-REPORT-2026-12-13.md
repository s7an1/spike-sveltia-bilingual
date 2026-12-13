# Spike report — Sveltia CMS bilingual publishing & authentication

**Task:** `t_2e1e649e` · **Run:** 2026-12-13 (developer) · **ADR:** `ADR-bilingual-technical-blog.md` §5/§7/§9/§13/§14
**Verdict: BLOCKED — neither PASS nor FAIL.** 1 of 6 checks fully verified, 2 partially verified with the CMS half
not runnable, 3 not runnable. No item on the task's FAIL list was observed. The single blocker is an owner-side
credential configuration defect (GitHub rejects the client credentials configured on the authenticator Worker).
`fallback_required: false` · `implementation_authorized: false`.

---

## 1. What this run actually did (real, executed, not claimed)

### 1.1 Official authenticator deployed to the existing test Worker (the pending handoff from attempt 7)

| Item | Evidence |
|---|---|
| Source | `sveltia/sveltia-cms-auth` @ `9b51c2d61a35fac2e432cda4414ea4d9159f06ea` (2026-12-08), `src/index.js` only |
| Byte identity before upload | GitHub blob sha of my copy `a68670360431f29d10563404272cc33ddbf9c83c` == API `tree`/`contents` sha; local sha256 `e1c5d46d…270e35d9a`; 19 800 bytes |
| In-sandbox re-check | gzip payload decoded + inflated in the Cloudflare sandbox → 19 800 bytes, FNV-1a `89026a7f` == hash of the local file; upload aborted if mismatched (it matched) |
| Upload | `PUT /accounts/…/workers/scripts/sveltia-cms-auth/content` → `success:true`, `entry_point:index.js`, `has_modules:true`, `handlers:["fetch"]`, `deployment_id 7655f5aca3304dde8667361cacebf128`, `modified_on 2026-013T21:15:55Z`, `last_deployed_from: api` |
| Config preserved (read back after upload) | bindings unchanged: `ALLOWED_DOMAINS`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET (secret_text)`; observability still on |
| Compatibility date | dashboard Hello-World date `2026-12-12` → **`2026-11-11`** (the official `wrangler.toml` value), via `PATCH …/settings` with only that field; read back `compatibility_date: 2026-11-11`, `compatibility_flags: []`, **all 3 bindings still present** |
| Other Workers | `uptimerobot-proxy`, `wakatime` untouched (listed before/after, no writes) |

**Behavioural fingerprint of the deployed code (live `https://sveltia-cms-auth.spont4e.workers.dev`, all via curl):**

```
GET /auth?provider=github&site_id=spike-sveltia-bilingual.pages.dev
  -> 302 https://github.com/login/oauth/authorize?client_id=Iv23liyeTd82Sa5ye9Cq&scope=repo%2Cuser&state=<32hex>
     + Set-Cookie csrf-token=github_<32hex>; HttpOnly; Max-Age=600; SameSite=Lax; Secure
GET /auth?…&scope=public_repo            -> scope=public_repo          (narrowing honoured)
GET /auth?…&scope=workflow               -> scope=repo%2Cuser          (workflow stripped, official getScope)
GET /auth?…&scope=repo,user,workflow     -> scope=repo%2Cuser          (same)
GET /auth?site_id=evil.example.com       -> 200 errorCode UNSUPPORTED_DOMAIN
GET /auth?provider=gitlab                -> 200 errorCode UNSUPPORTED_BACKEND
GET /callback                            -> 200 errorCode AUTH_CODE_REQUEST_FAILED
GET /callback?code=x&state=y (no cookie) -> 200 errorCode CSRF_DETECTED
POST /oauth/access_token Origin: https://evil.example            -> 403
POST /oauth/access_token Origin: https://spike-sveltia-bilingual.pages.dev -> GitHub JSON (see §3)
GET /nope                                -> 404
```

Those strings and the scope/CSRF/CORS logic are verbatim from the official `src/index.js` — i.e. the unmodified
official Worker is live, not a lookalike.

### 1.2 Cloudflare Pages linked previews (check 1, preview half)

* Push of branch `spike-preview-probe` (commit `9df03cf`) produced a **preview deployment**:
  `id 70a33ae8-f5b0-4f97-8d59-1af68e803d9a`, `environment: preview`, `stage deploy:success`,
  alias **`https://spike-preview-probe.spike-sveltia-bilingual.pages.dev`**.
* The Cloudflare Pages GitHub App posted a **`CloudflarePages` check on the PR** (details:
  `dash.cloudflare.com/?to=…/pages/view/spike-sveltia-bilingual/70a33ae8-…`) — that is the "linked preview + build
  gating" signal the ADR relies on, and it is separate from the required `verify` check.
* Served on that preview: `/preview-probe.html` → 308 → `/preview-probe` → **200 `SPIKE-PREVIEW-PROBE-OK`**,
  `/admin/` → 200, `/media/harness-green.png` → 200.
* The same path on **production** before merge returned the harness index (SPA fallback), i.e. preview and
  production are correctly isolated.

### 1.3 Required-check red/green gate (check 5) — both states captured in this run

| State | PR / head | `verify` | CloudflarePages | Merge attempt |
|---|---|---|---|---|
| **GREEN** | [#6](https://github.com/s7an1/spike-sveltia-bilingual/pull/6) `9df03cf` | success — [run 49165912220](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49165912220/job/151245278672) | success (deployment 70a33ae8) | `PUT /pulls/6/merge` → **200 `merged:true`** (squash, **0 approvals**) |
| **RED** | [#7](https://github.com/s7an1/spike-sveltia-bilingual/pull/7) `7378479` | failure — [run 49166079483](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49166079483/job/151245817203) | failure (deployment 45d64b00) | `PUT /pulls/7/merge` → **405 `Required status check "verify" is failing.`**, `mergeable_state: blocked` |

Red fixture used: `src/content/posts/en/red-probe.md` with an empty `image:` key →
`CHECK FAILED (1 problem(s)): optional key "image" present but empty — omit_empty_optional_fields did not apply`.
Green merges then started the Pages **production** deployment: after #6 the probe file was live on
`https://spike-sveltia-bilingual.pages.dev/preview-probe` (200). Branch protection read back this run:
`required_status_checks: {strict: true, contexts: ["verify"]}`, `required_approving_review_count: 0`.

### 1.4 `public/_redirects` mechanism (check 4, GitHub-side half)

Rule `/spike-old-url /blog/harness-green-en/ 301` added on branch `spike-redirects-probe`:

* preview deployment `a59efc55-…`: `/spike-old-url` → **301** → `/blog/harness-green-en/` → 200;
* production before merge: **200** (no redirect) — isolation intact;
* after green merge of [#8](https://github.com/s7an1/spike-sveltia-bilingual/pull/8) (`e9ae5cb`, verify run
  [49166822761](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49166822761/job/151248176321) success):
  production `/spike-old-url` → **301** → `/blog/harness-green-en/` → **200**.

So Cloudflare Pages honours `public/_redirects` copied into `dist` on both preview and production, and a green
GitHub merge is what publishes it.

### 1.5 CMS shell + configuration (credential-free half of checks 1–3)

* Live `https://spike-sveltia-bilingual.pages.dev/admin/` boots: title `Sveltia CMS`, text
  `Sign In with GitHub / Welcome to Sveltia CMS`, no config-error banner; `/admin/config.yml` served from the site.
* `public/admin/config.yml` from `main` validated against the **official** `sveltia-cms.json` (785 959 bytes) with
  ajv → `CONFIG VALID`, and the contract values echoed:
  `backend.repo=s7an1/spike-sveltia-bilingual`, `base_url=https://sveltia-cms-auth.spont4e.workers.dev`,
  `publish_mode=preview`, `output={"omit_empty_optional_fields":true}`,
  `media_folder=/public/media -> public_folder=/media`,
  `posts_en folder=/src/content/posts/en … aliases_field=false preview_path=/blog/{{slug}}/ uuid=true`,
  `posts_bg folder=/src/content/posts/bg … aliases_field=false preview_path=/bg/blog/{{slug}}/ uuid=true`.

### 1.6 Secret hygiene (check 6, repo half)

Repo tarball at `main` (16 files) scanned: no `ghp_…`, no `github_pat_…`, no `BEGIN … PRIVATE KEY`, no
`client_secret` values (the only `client_secret` hits are prose inside the spike reports).
`GET …/actions/secrets` → `total_count: 0`; `GET …/keys` (deploy keys) → `[]`; `GET …/hooks` → `[]`.
`.github/workflows/check.yml` carries `permissions: contents: read` and nothing else.
The device-flow token used by this worker (`repo, workflow` scope, stored at `~/.config/spike-github-token`,
0600, outside the repo) exists **only** to push the harness; the CMS never uses it — the `workflow` scope was
required because GitHub rejects commits that add `.github/workflows/*` from a token without it. The CMS GitHub App
itself is configured with **Workflows = No access** (owner-verified).

---

## 2. Status of the six required checks

| # | Check | Status | Evidence / why not |
|---|---|---|---|
| 1 | Scoped sign-in, EN draft, media, empty optional fields, linked preview | **PARTIAL** — preview linkage ✅, CMS boot + schema-valid config ✅, **sign-in / Save / draft PR NOT RUN** | preview evidence §1.2; blocker §3 |
| 2 | Bulgarian-only authoring (BG file only, no EN counterpart) | **NOT RUN** | needs a signed-in CMS session |
| 3 | Later translation with independent slug, UUID stable across save/reopen/publish | **NOT RUN** | needs a signed-in CMS session |
| 4 | Slug rename + `_redirects` guard (CMS Publish refused; GitHub merge after green; old URL redirects) | **PARTIAL** — Pages `_redirects` ✅ (preview + production), green GitHub merge ✅, **"CMS Publish is refused" NOT RUN** | §1.4; refusal is Sveltia-side, needs sign-in |
| 5 | Required-check red blocks Publish, green merges and deploys | **VERIFIED (both states)** | §1.3 |
| 6 | Permissions & secret hygiene (App scope, Contents/PR write + Metadata read, no Workflow, no PAT, no secret in Git) | **PARTIAL** — repo hygiene ✅ (§1.6), workflow least-privilege ✅; **App installation permissions NOT independently re-run** | `GET /repos/…/installation` → 401 and `GET /user/installations…` → 403: those endpoints need a GitHub App JWT or a PAT, both forbidden by this task's boundary. Evidence remains the owner's interactive verification (App ID 6188567, installation 192211450, Contents RW / PR RW / Metadata R / Workflows none, webhook off) |

**Checks passed: 1 (check 5). Checks failed: 0. Checks partial: 3. Checks not run: 2.**

---

## 3. THE BLOCKER — GitHub rejects the configured client credentials

The authenticator is live and reaches GitHub, but GitHub refuses the pair configured on the Worker:

```
GET  /auth …                                  -> 302 to github.com/login/oauth/authorize (client_id accepted for redirect)
GET  /callback?code=FAKECODE123&state=<csrf>  -> Worker -> GitHub
     {"error":"incorrect_client_credentials",
      "error_description":"The client_id and/or client_secret passed are incorrect."}
POST /oauth/access_token (allowed Origin, bogus refresh_token) -> the same incorrect_client_credentials
```

* The Worker's own `MISCONFIGURED_CLIENT` guard did **not** fire, so a **non-empty** `GITHUB_CLIENT_SECRET`
  binding is present and was sent; GitHub still rejected it.
* Control probe (curl straight to GitHub): a deliberately wrong secret for the same client id returns the identical
  `incorrect_client_credentials`, whereas documented behaviour with valid credentials + a bogus code is
  `bad_verification_code`. So the configured **client secret does not match the GitHub App** (a mismatched
  client id would produce the same error; `Iv23liyeTd82Sa5ye9Cq` is a valid GitHub-App client-id shape, so the
  secret is the likely culprit).
* Consequence: **every CMS sign-in fails at the code-exchange step**, so checks 1–4 cannot be executed at all.

### Smallest precise owner action (one step, masked fields only)

1. GitHub → Settings → Developer settings → GitHub Apps → **Sveltia CMS Auth for Spike** → **Client secret** →
   *Generate a new client secret* (the old one cannot be read back; rotating is the fix, not a workaround).
2. Cloudflare dashboard → Workers & Pages → **sveltia-cms-auth** → Settings → Runtime variables and secrets →
   **GITHUB_CLIENT_SECRET** → paste the new secret (Secret type) → **Deploy**.
   While there, confirm **GITHUB_CLIENT_ID** still reads `Iv23liyeTd82Sa5ye9Cq`.
3. Reply "secret rotated" on this card. No password, MFA code, PAT or token is ever to be pasted into chat.

Nothing else is missing: the repo, the App installation, the Pages project, the Worker, its other two variables and
the required `verify` check are all in place and were re-verified this run.

---

## 4. Resources that exist after this run (spike-only; nothing pre-existing was modified or deleted)

**Cloudflare (account `edc465cf517975422e020966b58e881b`, subdomain `spont4e`)** — no new resources created;
one redeployed in place:
* Worker `sveltia-cms-auth` — official source now deployed, compatibility date `2026-11-11`, three runtime
  variables intact (values not reproduced here).
* Pages project `spike-sveltia-bilingual` — new deployments: preview `70a33ae8-f5b0-4f97-8d59-1af68e803d9a`
  (alias `spike-preview-probe.spike-sveltia-bilingual.pages.dev`), preview `a59efc55-f75e-4674-a5f9-e889248935ac`,
  failed preview `45d64b00-f42a-4d3d-aa55-03bc7f62f428`, plus production redeployments after each green merge.
  Untouched: `uptimerobot-proxy`, `wakatime`.

**GitHub (`s7an1/spike-sveltia-bilingual`, public per owner decision C)** — added this run:
* branches `spike-preview-probe` (merged), `spike-redirects-probe` (merged), **`spike-red-probe` (kept)**;
* PR **#6** merged → main `4b9c621`, PR **#8** merged → main `e9ae5cb`;
* **PR #7 left open on purpose** as the red-gate evidence (405 on merge); close it whenever convenient;
* `public/preview-probe.html` and one `public/_redirects` rule are now on `main` (test site only).

No repository, App, Pages project, Worker, domain or production resource was created, renamed or deleted beyond the
above; no PAT, secret or token was written to Git or to this report.

---

## 5. Recommendation for the next owner gate

1. **Rotate the GitHub App client secret** (§3) — ~1 minute, masked fields only.
2. Re-run this same card: the worker then executes checks 1–4 through the browser-only owner flow
   (sign-in → EN draft with image + empty optionals → BG-only → UUID paste with different slug → slug rename with
   `_redirects` line → observe CMS Publish refused, merge in GitHub, confirm redirect).
3. Only after a full **PASS** should the CEO take the implementation question to the owner. The
   **Decap CMS + Netlify fallback is not triggered** by this run: no FAIL condition was observed, and the failure
   found is an owner credential defect, not a defect of the approved stack.
