# Owner next steps v3 — spike `t_2e1e649e` (≈8 min browser, no uploads)

Phases 1 (branch) and 5 (branch protection) of v2 are **already done by the worker** — do not repeat them.
Everything below is browser-only; a worker cannot create a GitHub App or install the Cloudflare GitHub App.

## Step 0 — one decision (reply on the card)

The ADR's required-check gate needs GitHub **protected branches**, which a *private* repo on a **Free personal
account** cannot have (`403 Upgrade to GitHub Pro or make this repository public`). Pick one:

- **A** — free GitHub **organization** for the site repo (€0, private repos get protected branches)
- **B** — GitHub **Pro** (~$4/mo)
- **C** — keep the repo **public** (€0; source of a public blog)

The spike repo is currently **public** so the gate is real. Answer A or B and I flip it back to private first.

## Step 1 — GitHub App (2 min)

1. Open the pre-filled form (Contents RW + PR RW + webhook off; Metadata R is automatic):
   `https://github.com/settings/apps/new?name=Sveltia+CMS+Auth+for+Spike&url=https://github.com/sveltia/sveltia-cms-auth&webhook_active=false&contents=write&pull_requests=write`
2. Name `Sveltia CMS Auth for Spike` (add a suffix if taken). **Redirect URI** = `<Worker URL>/callback` (Step 2).
3. Keep exactly: Expire user authorization tokens ✅ · Request user authorization during installation ⬜ ·
   Enable Device Flow ⬜ · Webhook Active ⬜ · Contents **Read and write** · Pull requests **Read and write** ·
   **Workflows: No access** · installable on this account only.
4. **Create GitHub App** → copy **Client ID** → **Credentials → New client secret** → copy the secret.
5. **Install App → Only select repositories → `spike-sveltia-bilingual` → Install.**

Expected: one App, installed on exactly one repository. Screenshot or note *Permissions & events* (that page is
check-6 evidence: Workflows must read "No access").

## Step 2 — official authenticator on Cloudflare (2 min)

1. <https://deploy.workers.cloudflare.com/?url=https://github.com/sveltia/sveltia-cms-auth> → **Deploy**, keep the
   Worker name `sveltia-cms-auth`, do not edit the source.
2. Expected URL `https://sveltia-cms-auth.spont4e.workers.dev` (already what `public/admin/config.yml` uses).
3. Workers & Pages → `sveltia-cms-auth` → Settings → Variables and secrets:

| Name | Value |
|---|---|
| `GITHUB_CLIENT_ID` | Client ID from Step 1 |
| `GITHUB_CLIENT_SECRET` | secret from Step 1, marked **Secret** |
| `ALLOWED_DOMAINS` | `spike-sveltia-bilingual.pages.dev, *.spike-sveltia-bilingual.pages.dev` |

4. Back in the GitHub App: set **Redirect URI** = `<Worker URL>/callback` if you skipped it.

Expected: two variables + one masked secret. Neither value goes into Git or into chat.

## Step 3 — Cloudflare Pages with linked previews (3 min)

Worker-proven impossible via API (`401 / 8000011`: no Pages Git installation), so dashboard only:

1. Workers & Pages → Create → **Pages** → **Connect to Git** → install/authorise the **Cloudflare GitHub App**
   for `s7an1`, grant it **only** `spike-sveltia-bilingual`.
2. Project name exactly `spike-sveltia-bilingual` (must match `site_url` in `config.yml`).
3. Framework preset **None** · build command `npm run build` · output directory `dist` ·
   production branch `main` · env var `NODE_VERSION=22`.

Expected: a first `main` deployment that is **green** (the harness already has one EN and one BG-only entry) and a
live `/admin/`.

## Step 4 — the six checks in the CMS

`https://spike-sveltia-bilingual.pages.dev/admin/` → **Sign in with GitHub** → authorise once.

1. **EN draft + media + empty optionals** — new EN post, cover image, leave *Updated* empty → Save. A draft PR must
   appear containing only `src/content/posts/en/<slug>.md` + `public/media/<file>`, frontmatter with **no**
   `updated:` key and `image: /media/<file>`, and a linked Cloudflare preview.
2. **BG-only** — new BG post → Save. Only `src/content/posts/bg/<slug>.md`; no EN file demanded.
3. **Translation** — paste the EN entry's UUID into a new BG entry with a different slug → Save → reopen both →
   Publish. Identical `translationId`, distinct slugs, previews `/blog/<en-slug>/` vs `/bg/blog/<bg-slug>/`.
4. **Rename + redirect guard** — rename the EN slug → Save (only that file moves, UUID unchanged, **no `aliases:`**).
   Then add `public/_redirects` on the same branch through GitHub → **Publish must be refused** (record the exact
   wording; entry keeps `sveltia-cms/pending_publish`) → merge the PR in GitHub after green checks → old URL 301s.
5. **Required check** — commit `src/content/posts/en/broken-check.md` with an empty `updated:` line on a CMS branch
   → check red → **Publish** must not merge (record wording). Remove it → green → **Publish** merges and a Pages
   deployment starts. Record both run/deployment URLs.
6. **Permissions/hygiene** — App *Permissions & events* (Workflows = No access), install page (one repo), Worker
   variables (secret masked), repo search for `client_secret` / `ghp_` / `github_pat_` → 0 hits.

Report back the PR numbers and deployment URLs; every generated file and diff is then re-verified through the API.

## Cleanup (only after the report is accepted)

Delete the GitHub App, the Worker, the Pages project, the repo; revoke the worker's device-flow grant at
<https://github.com/settings/applications> (`uptimerobot-proxy` and `wakatime` are pre-existing — leave them).
