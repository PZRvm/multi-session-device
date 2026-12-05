---
description: Clean Commit message format and Clean Flow branch, PR, and merge rules for solo and team development
---

# Git workflow

This repository follows [Clean Commit](https://github.com/wgtechlabs/clean-commit) and [Clean Flow](https://github.com/wgtechlabs/clean-flow): commit history stays readable, and `main` only ever receives code that already integrated stably on `dev`. Both specs ship as documentation only — this repository enforces them with its own zero-dependency tooling (`scripts/check-commit-message.mjs`, `.githooks/`, and `.github/workflows/git-policy.yml`).

## The whole flow in one picture

```text
Big feature: feature/* work branch ── local acceptance ──> dev ── PR + merge commit ──> main
Small fix:   direct commit ─────────────────────────────────────> dev
```

| Branch | Purpose | Allowed sources |
|--------|---------|-----------------|
| `main` | Stable, releasable code | Merge commits from `dev` only |
| `dev` | The solo-developer integration branch | Verified small fixes, docs, low-risk iterations commit directly; big features merge in when done |
| Work branches | Independent big features or cross-cutting changes | Cut from the latest `dev` |

Never commit or push directly to `main`. Solo development optimizes for speed: small, focused, locally verified fixes and docs may land on `dev` directly. Every independent big feature still starts from a work branch, so unfinished capability never leaks into `dev`.

PRs are for reviews that deserve their own record: multi-person collaboration, and every `dev → main` release. A solo big feature may squash-merge into `dev` after local acceptance without a PR; a high-risk change can still open one deliberately.

## Branch naming

Short, lowercase, hyphenated:

```text
feature/user-profile
fix/login-timeout
docs/deployment-guide
chore/update-dependencies
test/upload-validation
refactor/api-client
```

## Clean Commit format

Every non-merge commit subject uses one of these forms. The rule applies to new commits from the moment this standard lands; existing history is never rewritten.

```text
<emoji> <type>: <description>
<emoji> <type> (<scope>): <description>
<emoji> <type>!: <description>
<emoji> <type>! (<scope>): <description>
```

| Emoji | Type | Use for |
|:---:|---|---|
| 📦 | `new` | New features, files, or capabilities |
| 🔧 | `update` | Changes, fixes, refactors, improvements to existing code |
| 🗑️ | `remove` | Deleting code, files, features, or dependencies |
| 🔒 | `security` | Security fixes and vulnerability patches |
| ⚙️ | `setup` | Config, CI/CD, tooling, build system |
| ☕ | `chore` | Maintenance, dependency updates, cleanup |
| 🧪 | `test` | Adding, updating, or fixing tests |
| 📖 | `docs` | Documentation changes |
| 🚀 | `release` | Version releases and release preparation |

Rules: type and scope are lowercase; scope is optional and short; the description is present tense, doesn't end with a period, and stays under 72 characters. The breaking marker `!` goes right after the type and only on `new`, `update`, `remove`, and `security`.

```text
📦 new (auth): add login rate limiting
🔧 update (api): improve error handling
🧪 test: add upload validation coverage
📖 docs: describe deployment process
🚀 release: promote dev to main
```

The repo script validates format, type, scope, breaking markers, trailing periods, and length; present tense stays a judgment call at review.

## Solo agile development

### Small fixes and fast iterations

Keep them single-purpose, quickly verifiable, free of migrations, irreversible data operations, or wide refactors. After local checks pass, commit straight to `dev`:

```bash
git checkout dev
git pull --ff-only origin dev
# change, test
node scripts/check-commit-message.mjs "🔧 update (form): handle empty optional input"
git commit -am "🔧 update (form): handle empty optional input"
git push origin dev
```

### Independent big features

Start from a work branch. Local acceptance is enough for a solo feature — squash-merge into `dev`, then push:

```bash
# 1. from the latest dev
git checkout dev
git pull --ff-only origin dev

# 2. cut a work branch
git checkout -b feature/user-profile

# 3. validate a subject before committing
node scripts/check-commit-message.mjs "📦 new (auth): add login rate limiting"
git add <files>
git commit -m "📦 new (auth): add login rate limiting"

# 4. sync with dev before merging back
git fetch origin
git rebase origin/dev
git checkout dev
git merge --squash feature/user-profile
git commit -m "📦 new (auth): add login rate limiting"
git push origin dev
```

When several people build the same feature, open the PR from `feature/user-profile` into `dev` and **Squash and merge** after checks; the squash subject uses Clean Commit too. Delete the work branch after merging.

When `dev` is stable, run `npm run book:release-check`: tracked OS junk and a stale or invalid book index fail the check. Then open a same-repository `dev → main` PR and choose **Create a merge commit**, using a Clean Commit subject such as `🚀 release: promote dev to main`. This is an application repository: instance notes and plans belong in the book. BoCode's template-only cleanliness and release-changelog gates do not apply. Change records live in git log; a separate changelog is not enabled.

### Installer publication

Update versions on `dev`, for example `npm version patch --no-git-tag-version` (updates package.json and package-lock.json without a tag), and add `.github/release-notes/v<version>.md` with the same commit; the version gate fails without that file. After checks and a commit on dev, open the same-repository dev→main PR and merge with a merge commit.

That merged PR starts [release-installers](../../.github/workflows/release.yml), which only calls the reusable workflow of [electron-release-kit](https://github.com/PZRvm/electron-release-kit). The version gate runs before `npm ci` and stops a malformed version, a lockfile out of sync, missing release notes, or a version already published with changed packaging inputs. CI then runs `npm run lint`, `book:release-check` and — on macOS only — the tests, and `npm run build` type-checks and builds with electron-vite. `erk build` packages the macOS ARM64 DMG, the macOS update ZIP and the Windows x64 NSIS installer; the targets are declared in [release-kit.config.json](../../release-kit.config.json). CI verifies both application archives and the ad-hoc signature, signs the update ZIP with the official `sign_update` to produce `appcast-arm64.xml`, cross-checks the Windows `latest.yml` and the release notes, then publishes the installers, the update feeds and `SHA256SUMS.txt` under `v<version>` at the PR's exact merge SHA as one atomic release. See [ADR-008](../docs/decisions/ADR-008-app-update-engines.md), [ADR-009](../docs/decisions/ADR-009-electron-sparkle-standard-ui.md) and [ADR-010](../docs/decisions/ADR-010-release-pipeline-electron-release-kit.md).

Running the workflow by hand from the Actions page is a dry run: real packaging and validation, no tag and no Release. Ordinary dev pushes, unmerged closed PRs, other PR sources and direct API calls do not publish. A version that is already published is skipped without overwriting tags or attachments, so increment the version on dev first. An upload that fails midway leaves a draft; the next run of the same version resumes it after re-verifying every asset against the local files. Inspect Actions logs and rerun the original merge event when appropriate. Code fixes return through dev and a new PR.

## Automation and platform settings

- PRs into `dev`/`main` and pushes to them are checked by `.github/workflows/git-policy.yml` for branch direction and commit subjects; direct pushes to `dev` still pass Clean Commit validation.
- The same workflow runs `book:release-check` on every PR and push to `dev`/`main`; tracked OS junk, invalid documents or a stale book index fail it.
- Main pushes are checked against an associated same-repository dev PR and a two-parent merge commit; ordinary direct pushes and squash/rebase release merges fail CI.
- Run `git config core.hooksPath .githooks` once per clone to get the same `commit-msg` check locally.
- Protect `main` on GitHub: require a PR from `dev`, status checks, and merge commits. Keep direct pushes to `dev` allowed for solo speed; team PRs still use squash merges.

On private repos whose plan lacks the branch-protection API, CI and the local hook already enforce the policy in-repo; enable the platform settings as soon as the repo is public or the plan supports them.
