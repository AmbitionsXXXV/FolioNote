---
name: verify
description: Check a FolioNote change before handing it over or merging it. Use after editing code, docs, copy, icons, or the database schema in this repository, when asked to verify, test, or confirm a change, and before saying a change works.
---

# Verify a FolioNote change

Pick the checks that match the change, run them where they can run, and report what was and wasn't checked.

## 1. List what changed

```bash
git fetch origin main
git diff --stat origin/main...HEAD
git status --short
```

## 2. Find out where you are

- **Cloud session:** dependencies can't be installed, because `@hugeicons-pro/*` needs a licensed registry. Read the diff, then use CI (step 4) and the user's Mac for the rest.
- **User's Mac:** everything runs here. The checkout can hold the user's own uncommitted changes, so look at `git status` first and never check out, stash, or reset over them. Use `vp` and `vpx`, not `npm` and `npx`.

If neither the Mac nor CI can run a check, say so in the report. Don't replace it with a guess.

## 3. Choose the checks

| Change | Checks |
| --- | --- |
| Docs only | Every path, script, and command mentioned exists; CI started by hand (step 4) for formatting |
| `apps/server` | Related tests, CI |
| `packages/*` | Related tests on the Mac, CI, web build if the web app uses the package |
| `apps/web` | Related tests on the Mac, web build, the page in a browser, CI started by hand |
| `apps/native` | Related tests on the Mac, CI, the screen in the iPhone simulator |
| Text shown to users | `vp run check-keys`, plus a screenshot of the web page or iPhone screen where it appears |
| Database schema | See "Database changes" |

### Related tests

```bash
vp test related --run packages/api/src/routers/tags.ts   # Tests that import these files
vp test --project web toc                                # One project, filtered by file name
```

The projects are `web`, `server`, `native`, and `packages`. After a failure, re-run only what failed. Run the full suite (`vp test`) only for a bug that is hard to track down or a migration that changes data. `AGENTS.md` lists known failures under "Gotchas".

The `server` project leaves out `apps/server/__tests__/integration`, so CI doesn't run those tests either. Say so when a change touches CORS or the RPC handler.

### Text keys

`vp run check-keys` compares the keys in the three languages. It already fails on `main`: it doesn't understand plural suffixes, so it reports `japanese.listen.source.cueCount`, `review.itemsUnit`, `streak.days`, `streak.freezes`, and `streak.longest` for Japanese and Chinese. Look for keys beyond those five.

### Lint, format, and types

```bash
vp check
vp run check-types
```

### Web build

Neither CI nor Vercel builds the web app on a `claude/**` branch. On the Mac, run the build Vercel uses:

```bash
NITRO_PRESET=vercel pnpm -C apps/web run build
```

It takes a few minutes and prints hundreds of `"use client"` warnings. Go by the exit code.

The web build replaces `@folionote/db` with `packages/db/src/index.lazy.ts`. A table or relation exported from `packages/db/src/index.ts` but not from there fails with `MISSING_EXPORT`, and type checking doesn't catch it.

After merging, confirm that the Vercel deployment for `main` succeeded.

### Web pages

Start `vp run dev:server` (port 3000) and `vp run dev:web` (port 3001). Open the changed page, use the changed control, and take a screenshot. Check light and dark mode when colors or surfaces changed.

### iPhone screens

On the Mac:

```bash
vp run dev:native                                                 # Metro; leave it running
cd apps/native && vpx expo run:ios --configuration Debug --no-bundler   # Only when native code or dependencies changed
xcrun simctl list devices booted
xcrun simctl io <udid> screenshot <file>.png
```

- Pass the simulator's UDID instead of `booted`, because more than one can be running.
- If `pod install` fails with a Unicode Normalization error, set `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8` and run it again.
- Build locally. Don't use EAS cloud builds unless the user asks.
- The simulator can't show haptics or real finger input. List those as not checked.

### Database changes

1. Generate the migration with `vp run db:generate` and read the SQL.
2. Export new tables and relations from both `packages/db/src/index.ts` and `packages/db/src/index.lazy.ts`.
3. Apply it to the local development database on the Mac with `vp run db:migrate`.
4. If it changes existing data, compare the affected rows before and after, and run the full suite.
5. Never run a `:prod` script or touch production data without the user's approval for that specific change.

Database tests wipe whole tables. Only point `DATABASE_URL` and `TEST_DATABASE_URL` at a dedicated test database, never at the development one.

## 4. Use CI

CI runs `vp check`, type checking, the server tests, and the server build. It starts by itself only when a pull request touches `apps/server`, `apps/native`, `packages`, `pnpm-lock.yaml`, or `ci.yml`. Otherwise, start it on the pushed branch:

```bash
gh api -X POST repos/AmbitionsXXXV/FolioNote/actions/workflows/ci.yml/dispatches -f ref=<branch>
gh api "repos/AmbitionsXXXV/FolioNote/actions/runs?branch=<branch>&per_page=3" --jq '.workflow_runs[] | [.head_sha, .status, .conclusion] | @tsv'
```

Check that the run is for your latest commit. No checks on a pull request means nothing ran.

## 5. Report

Give the result first, then:

- what you ran, where, and whether it passed
- screenshots for anything visible
- what you couldn't check, and who or what can check it
