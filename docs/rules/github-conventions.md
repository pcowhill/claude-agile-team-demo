# GitHub Conventions

## Labels

| Label | Meaning |
|---|---|
| `customer-feedback` | Raw, free-form input from the customer. Processed per `product-management.md`, then closed; never deleted. |
| `customer-question` | A question that requires the customer's judgment. Assigned to the customer; answered by normal comment. |
| `customer-approved` | Applied **only by the customer**, to an `idea` issue, to approve it as product scope. |
| `ai-generated` | The issue was created by the AI team rather than the customer. See "Origin labels". |
| `human-generated` | The issue was created by the customer. See "Origin labels". |
| `idea` | A product idea / AI suggestion (#173). With `ai-generated` and without customer approval (label or explicit go-ahead comment), it is not implementable scope. |
| `feature` | New or changed product functionality. |
| `bug` | Something is wrong in the product, tests, or tooling. |
| `tech-debt` | Necessary engineering improvement without direct feature value. |
| `blocked` | Cannot proceed; a comment must say what blocks it and link the blocker. |
| `process` | Changes to how the AI team works (rules, CI strategy, workflow). See `process-improvement.md`. |
| `flake-watch` | With `bug`: a flaky test seen once and not reproduced, watched for recurrence. Closed after five clean CI runs of the job, or for an e2e spec its browser's shard jobs, that run it (#588, #1182), and no sooner than 24 hours after the last sighting (#1316), unless it recurred after an earlier close (#968), was seen a third time (#1685) or was reproduced on demand (#1003), which are measured instead. See `quality-and-ci.md`. |
| `customer-preview` | The customer wants to try this change on a preview URL before it merges (#1075, #1077). Put on an issue by the customer, or by the **Customer feedback with preview** template; carried onto derived issues and the PR. A passing review of such a PR does not merge it. See "Customer-preview PRs" in `review.md`. |

Keep the taxonomy small. Add a new label only for a clear, durable purpose,
and document it in this table in the same PR. Do not create priority labels —
priority lives in the GitHub Project's Priority field (and, when that is not
writable, in the issue body/comments).

## Origin labels

Every issue carries exactly one of `ai-generated` or `human-generated`,
chosen by **who created the issue** — comments never change it (customer
requested this in #79). All sessions share one GitHub account, so the label
is the only visible record of origin.

- A session applies `ai-generated` to every issue it creates, whatever the
  issue's kind (derived work, bugs, questions, ideas, process).
- The customer may label their own issues `human-generated`; when they
  forget, any session that touches or triages the issue adds it.
- These labels record provenance only. Approval semantics are unchanged:
  an `idea` + `ai-generated` issue still needs `customer-approved`
  (see `CLAUDE.md` invariants).

## GitHub Project

A GitHub Project linked to this repository tracks flow. Do not redesign or
remove its fields or automations.

- **Status lifecycle:** Inbox → Backlog → Ready → In Progress → In Review →
  Blocked → Done.
- **Priority:** P0 critical/blocking, P1 high, P2 normal, P3 low /
  nice-to-have. An issue ends with the one that its author suggests
  (`Priority: P2.` and why), since sessions cannot always write the field.
  **For a bug it goes by who meets it** (#1623):
  - **P0**: measured to let an exported file or a saved frame show what a
    redaction hides, whatever it takes, as #1605 and #1616 were; or anything
    else that loses or gives away a user's work.
  - **P2**: ordinary use meets it, in most tries: a file that this app
    records or a camera makes, played at 1× or near it, in one supported
    browser or more. P1 where it also stops the user's work.
  - **P3**: it takes a rare file, speed, machine or chance, or it is in the
    tests only, or it is not measured yet.

  A measurement that changes who meets it changes the priority, in a comment
  that starts with the new one.

Meanings: **Inbox** untriaged; **Backlog** triaged, not yet fully ready;
**Ready** scoped with acceptance criteria, implementable; **In Progress**
implementation underway; **In Review** PR open awaiting independent review;
**Blocked** see `blocked` label; **Done** per the Definition of Done.

Maintain Project fields when the authenticated environment can write them.
**Project write access must never be a process dependency.** If Project
fields cannot be manipulated: do not request credentials, do not fail —
continue with Issues, PRs, labels, comments, and links, and rely on the
Project's built-in automations. Everything needed to select work must be
inferable from Issues and PRs alone: readiness from issue content and labels,
in-progress state from comments and open PRs, priority from customer
statements and issue content.

## Linking

- PRs link their issue with closing syntax (`Closes #123`) when merge should
  close it.
- Derived issues link their origin (`Derived from #45`); origins get a
  comment listing derived issues.
- Decisions applied from an answered `customer-question` are linked wherever
  they are applied.
- Blocked items link their blockers.

Cross-links are how stateless sessions reconstruct context — when in doubt,
link.

## Assignment

Assign `customer-question` issues (and anything else needing customer action)
to the repository owner when permissions allow. Issues the AI team will
handle need no assignee — an open, unblocked issue is available work.
