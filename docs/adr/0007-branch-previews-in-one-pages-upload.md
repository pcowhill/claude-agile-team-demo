# 0007. Branch previews: one Pages upload, isolated by storage names

- Status: accepted
- Date: 2026-12-17
- Links: #1075 (customer request), #1077 (design, approved by the
  customer), #1086 / #1089 (storage names), #1087 (this deploy),
  #1088 / #1090 (the team's rules for previews), #1094 (the relay of PR
  events), #1092 (deploy ordering)

## Context

The customer asked to try some changes before they merge, on a URL of
their own, without a preview ever touching the live app they use (#1075).
The app is a static site on GitHub Pages (ADR 0001). Pages serves one site
per repository, and that site is whatever the last deploy uploaded. Every
page under `pcowhill.github.io` is one browser origin, so a preview at a
different path shares the live app's `localStorage` and IndexedDB.

## Decision

As approved in #1077:

- **One upload holds everything.** Each deploy builds the newest `main`
  commit whose CI passed into the root, and the head of every open
  `customer-preview` PR from this repository whose CI passed into
  `preview/pr-<N>/`. Each run rebuilds the whole set from GitHub's state at
  the time, so a closed or unlabelled PR's preview simply is not in the
  next upload. No repository setting changes: Pages still deploys from
  Actions.
- **Isolation comes from the names.** A preview build is made with
  `VITE_PREVIEW_PR=<N>`; every persisted name goes through `storageName`
  (`src/lib/storageNames.ts`), which prefixes it with `preview-pr-<N>.` in
  such a build. A live build keeps today's names. The customer chose that
  previews start fresh (Option 1).
- **The workflow is split by what each job may do.**
  `.github/workflows/deploy.yml` is triggered by `workflow_run` only: by
  CI finishing, and by `preview-events.yml` finishing, which relays a PR's
  label and close events in its run title. Both run the workflow as `main`
  has it. (The first version listened for those events with
  `pull_request_target`, and every such run ended in `startup_failure`;
  #1094 replaced it.) PR code is built only in
  a job whose token can read the repository and nothing more, with no npm
  cache. The jobs that hold `pages: write` or can comment never check out a
  PR. Fork PRs are never built.
- **A preview never holds up production.** A preview that fails to build,
  or whose build lacks the storage prefix or the preview bar (a PR branched
  before #1086 or #1087 landed), is left out and reported on its PR. The
  live app is built in its own job and deploys regardless.
- **The live app never steps back.** Runs can finish out of order, so the
  deploy job stands down when its live commit is no longer main's newest
  passing one; the run for the newer commit deploys instead.
- **Nor does the site as a whole** (#1092). A run also stands down when a
  `deploy.yml` run that started after it has already published, because
  that run planned the whole site later, previews included. It stands down
  only for a run that **has** published, not for one that merely planned
  later or for a newer state it reads itself. Such a run may never
  publish: the `pages` concurrency group cancels an older pending deploy,
  and a push to a labelled PR changes the preview set with no deploy
  following it if CI fails. Standing down for one of those could leave
  the site older than not standing down would. A run that stands down
  still edits its removed PR's comment to *Preview removed*, unless that
  PR is a preview again.

## Consequences

- Every deploy rebuilds every preview, so a deploy's length grows with the
  number of labelled PRs. #1077 measured one app at about 7.7 MB.
- A preview exists only while its head's CI has passed: for the minutes
  between a push and its CI, the next deploy leaves that preview out.
- A preview's saved data stays in the customer's browser after the preview
  is gone; nothing on the server can remove it (#1077 says so).
- Alternatives (#1077): a `gh-pages` branch would need the customer to
  change the Pages source setting, and make production a commit to that
  branch; an outside host (Netlify, Cloudflare Pages) would give previews a
  separate origin but needs an account, a token and a new service.
