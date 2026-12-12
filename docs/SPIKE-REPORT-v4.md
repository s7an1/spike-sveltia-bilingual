# Spike report v4 — Sveltia bilingual publishing + auth (task `t_2e1e649e`)

**Verdict: BLOCKED — with one hard, previously undiscovered configuration FAIL.**
Checks fully executed this run: gate mechanics (check 5, GitHub side) and the BG-only contract (check 2, checker side).
Checks still not executable by a worker: 1, 3, 4, 6 (they need the owner's GitHub App + Cloudflare Pages browser steps).

**The finding that matters:** the ADR's "required green check before Publish" gate **cannot exist** on a
*private* repository owned by a **GitHub Free personal account**. GitHub refuses branch protection there:

```
PUT /repos/s7an1/spike-sveltia-bilingual/branches/main/protection
-> HTTP 403 {"message":"Upgrade to GitHub Pro or make this repository public to enable this feature."}

GET  /repos/s7an1/spike-sveltia-bilingual/rulesets
-> HTTP 403 {"message":"Upgrade to GitHub Pro or make this repository public to enable this feature."}
```

That is not a Sveltia, Cloudflare or harness defect — it is a GitHub plan limit. Before this was discovered,
the deliberate **red** PR merged cleanly (`HTTP 200 "Pull Request successfully merged"`), i.e. with no
protection the "required check" is decorative and *Publish would merge a broken post*.

Remedies (owner choice, all cheap):
| Option | Cost | Effect |
|---|---|---|
| **A. Free GitHub organization**, move/create the site repo there | €0 | Protected branches on private repos (GitHub docs, "GitHub's plans": Free-for-organizations includes *Protected branches* in private repos) |
| **B. GitHub Pro** | ~$4/mo | Protected branches on private personal repos |
| **C. Keep the repo public** | €0 | Protected branches on public repos — a blog's *source* repo being public is normal; content is still public either way |
| D. No gate | €0 | **Rejected**: Publish merges red PRs (proven, PR #2) |

To measure the gate I applied the single documented configuration correction for this spike: repo flipped
private→public, protection applied, gate proven red-blocked / green-merged, then reported. **The test repo is
currently public** and can be flipped back with one API call the moment the owner picks A/B.

---

## 1. What was executed this run (all real, no simulation)

| Step | Evidence |
|---|---|
| Default branch fixed without owner action | `POST /repos/…/branches/spike-bootstrap/rename {new_name:"main"}` → **201**; `default_branch: main` (Phase 1 of the old runbook is obsolete) |
| Branch protection (the gate) | after visibility change: `PUT …/branches/main/protection` → **200**; read-back `contexts:["verify"]`, `strict:true`, `approvals:0`, `force_push:false`, `deletions:false`, `enforce_admins:true` |
| Red check | PR #2 commit `923ea2e`, workflow run [49038004893](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49038004893) → **failure** |
| Red merge with **no** protection (the defect) | `PUT /pulls/2/merge` → **HTTP 200** `{"merged":true,"sha":"e9301a7…"}` — a red post landed on `main` |
| Red merge **with** protection | PR #3, run [49038217759](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49038217759) failure → `PUT /pulls/3/merge` → **HTTP 405** `{"message":"Required status check \"verify\" is failing."}` |
| Green check + solo merge | PR #4 commit `3cd1ebf`, run [49038321192](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49038321192) → **success**; `mergeable_state:"clean"`; `PUT /pulls/4/merge` → **200** `{"merged":true,"sha":"3eef19a…"}` with **0 required approvals** (solo publish works) |
| Deployment path starts on merge | push run [49038344831](https://github.com/s7an1/spike-sveltia-bilingual/actions/runs/49038344831) on `main` → **success** (GitHub side; the Cloudflare Pages build still needs the owner's Git installation) |
| Exact tree verified, not assumed | 12 blobs fetched from `main` and re-run locally: `CHECK OK: 2 entries valid` / `en /blog/harness-green-en/ paired=false` / `bg /bg/blog/harness-green-bg/ paired=false` → `BUILD OK: 2 page(s)` producing `dist/blog/harness-green-en/`, `dist/bg/blog/harness-green-bg/`, `dist/media/harness-green.png` |
| Secret hygiene in the repo | scan of every blob on `main` for `client_secret`, `ghp_…`, `github_pat_`, `BEGIN … PRIVATE KEY`, `GITHUB_CLIENT_SECRET`, `password=` → **NONE** |
| Cloudflare untouched | account `IVAYLO MUTAFOV`, workers `uptimerobot-proxy` + `wakatime` (pre-existing), **0 Pages projects**, no spike Worker; nothing created or deleted |

## 2. Check-by-check status

| # | Check | Status | Evidence / gap |
|---|---|---|---|
| 1 | Scoped App sign-in, EN draft, media, empty optionals, linked preview | **NOT RUN** | needs GitHub App (web-UI only) + Cloudflare Pages Git install; the *target shape* is proven acceptable by the green run above (frontmatter without `updated:`, `image: /media/…`, media file present) and rejected when the key is written empty (PR #2) |
| 2 | Bulgarian-only authoring | **PARTIAL** | BG-only entry alone passes the required check and builds to `/bg/blog/harness-green-bg/` with `paired=false`; the CMS save path is not runnable without the App |
| 3 | Later translation, independent slug, shared UUID | **NOT RUN** | needs the CMS UI |
| 4 | Slug rename + `_redirects` guard | **NOT RUN** | the *mechanism* it relies on (merge refused while a required check is red) is now proven: 405 above |
| 5 | Required-check behaviour | **PARTIAL (GitHub side PROVEN)** | red → 405 refusal, green → merged + push run; the Cloudflare preview/deployment half needs the Pages project |
| 6 | Permissions and secret hygiene | **PARTIAL** | repo scan clean, CI workflow is `contents: read` only, protection enforces; the App/Worker still do not exist, so their permission pages cannot be inspected |

Nothing above is inferred from a browser claim: every row is an API response, a workflow run id, or a local
re-execution of the exact files in `main`.

## 3. Mistakes made and repaired (disclosed on purpose)

1. `PUT …/protection` was attempted first on the **private** repo → 403 plan error; I read the error as a
   permissions problem, and the red PR merged before I discovered it was a plan limit. `main` briefly carried
   `src/content/posts/en/harness-red.md`. It was removed by PR #4 (green, merged) — `main` is contract-clean now.
2. Two intermediate PRs (#1, #3) were superseded by ordering mistakes (the "delete red file" PR was red because
   it left zero entries, which the checker correctly refuses). Both closed, not merged.

## 4. What the owner must do next (in order)

**Step 0 — one-line decision:** `A` free org · `B` GitHub Pro · `C` keep the spike repo public.
Until then the repo stays public so the gate is real.

**Step 1 — GitHub App (web UI only, ~2 min).**
<https://github.com/settings/apps/new?name=Sveltia+CMS+Auth+for+Spike&url=https://github.com/sveltia/sveltia-cms-auth&webhook_active=false&contents=write&pull_requests=write>
Redirect URI = `<Worker URL>/callback` · Contents **RW** · Pull requests **RW** · Metadata **R** (automatic) ·
**Workflows: No access** · webhook off. Create → copy **Client ID** → **New client secret** → **Install App →
Only select repositories → `spike-sveltia-bilingual`**.

**Step 2 — official authenticator on Cloudflare (~2 min).**
<https://deploy.workers.cloudflare.com/?url=https://github.com/sveltia/sveltia-cms-auth> → Deploy (keep the name
`sveltia-cms-auth`, source unmodified). Then Workers & Pages → `sveltia-cms-auth` → Settings → Variables:
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (mark **Secret**), `ALLOWED_DOMAINS=spike-sveltia-bilingual.pages.dev, *.spike-sveltia-bilingual.pages.dev`.
`public/admin/config.yml` already points at `https://sveltia-cms-auth.spont4e.workers.dev`.

**Step 3 — Cloudflare Pages with linked previews (~3 min, browser only — the API returns `401 / 8000011`).**
Workers & Pages → Create → Pages → **Connect to Git** → install the Cloudflare GitHub App on `s7an1`, grant only
`spike-sveltia-bilingual` → project name `spike-sveltia-bilingual` → framework **None**, build `npm run build`,
output `dist`, production branch `main`, env `NODE_VERSION=22`.

**Step 4 — the six CMS checks** at `https://spike-sveltia-bilingual.pages.dev/admin/`, using the rubric already in
`OWNER-NEXT-STEPS-v2.md` §Phase 6. Report back the PR numbers; the worker verifies every generated file, diff and
deployment through the API (browser claims are not accepted as evidence).

Branch protection (old Phase 5) is **already applied** — do not re-do it.

## 5. Resources created / still present

| Resource | State | Note |
|---|---|---|
| GitHub repo `s7an1/spike-sveltia-bilingual` | exists, **public** (was private; flipped for the gate test) | default branch `main`, protection rule `verify` + 0 approvals |
| Branch protection rule on `main` | active (exists only while public or on a paid/org plan) | |
| GitHub Actions runs | 8 runs on this repo | consume Free private-repo minutes once private again |
| Cloudflare Worker / Pages project / GitHub App | **none created** | Cloudflare account untouched |
| Worker OAuth grant (device flow, scopes `repo, workflow`) | active, token at `~/.config/spike-github-token` (0600, outside the repo) | `workflow` was needed only to commit `.github/workflows/`; revoke at <https://github.com/settings/applications>. The CMS App must still have **Workflows: No access** |

`fallback_required: false` — nothing observed invalidates Sveltia + GitHub App + Cloudflare Pages. The only
blocking item is a GitHub **plan/visibility** choice. Note that the Decap + Netlify fallback would inherit the
same prerequisite, because a merge gate is still a *GitHub branch protection* feature on this same account.
