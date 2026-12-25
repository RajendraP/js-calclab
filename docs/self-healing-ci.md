---
context_id: calculator-self-healing-ci
title: Self-Healing CI Plan
applies_to: [calculator, ci, testing]
summary: Proposed agent-assisted diagnosis and repair of CI failures.
status: proposed
---

# Self-Healing CI Plan

## Goal and scope

When CI finds a code or test failure, propose a focused fix for human review.
The original CI run must remain failed; an agent must not merge changes,
weaken tests merely to pass, or bypass required checks.

Start with failed **Checks and tests** jobs for open, same-repository pull
requests. Forks, default-branch pushes, manual runs, cancelled runs, and
repair-generated PRs are excluded from automatic repair initially.
Infrastructure, dependency-installation, permission, and external-service
failures should be reported for human investigation rather than automatically
changing application code or tests.

**Status:** This is a proposal, not an implemented workflow.

## Implementation options

### GitHub Agent Merge

For the simplest option, use GitHub's built-in Agent Merge with the existing
CI workflow; no `ci.yml` change or separate repair workflow is required.

1. Enable the repository's **Enable automations** Copilot policy. Organization
   or enterprise policies must also allow Copilot in the cloud.
2. Open a PR, select **Watch and fix** in the merge box, and enable
   **Fix failed Actions workflows**.
3. Review Copilot's changes and the rerun before merging. Agent Merge does
   not enable auto-merge; leave auto-merge disabled for this plan.

Agent Merge works on the existing PR; it does not guarantee the separate draft
repair PR described below. It does not support forked or stacked PRs. Its
built-in behavior should not be assumed to enforce every custom restriction
in this plan, such as file-scope limits or one attempt per source SHA.

GitHub documents Agent Merge as requiring access to Copilot in the cloud
through a paid Copilot plan or eligible organization-provided access.
Agent Merge consumes AI credits charged to the PR author; check current
allowances and billing before enabling it. This is separate from the cost of
GitHub Actions usage.

### Custom repair workflow

For a separate draft repair PR and the controls below, add a separate
`workflow_run` workflow. Basic failure detection does not require Copilot;
automatic AI repair requires an approved agent, eligible access, and any
credentials and usage charges required by that agent. Changes to `ci.yml`
are optional: the existing workflow already reports failures and uploads
available test artifacts.

## Existing CI

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs quality checks,
unit/API/UI tests, coverage, and a UI build. It uploads available reports for
seven days and comments on eligible PRs. Some steps run independently after
others fail, so identify the failed **checks job and steps**, not just the
overall workflow conclusion. A separate **Performance tests** job runs k6;
the custom repair proposal does not automatically repair that job. CI does
not run local SonarQube, packaged integration, or alert-rule stages.

## Custom workflow: proposed flow

1. **Detect:** A separate workflow reacts to completion of the named CI
   workflow. Inspect its jobs and proceed only if **Checks and tests** failed
   in an eligible PR run. A failed summary-comment job alone is not a repair
   trigger. The original run and its required status remain unchanged.
2. **Verify identity:** Resolve the run to exactly one open, same-repository
   PR using GitHub API metadata. Record the PR number, source branch, source
   commit, CI run ID and attempt, and tested commit. PR workflows may test a
   merge commit rather than the source commit; do not assume these SHAs are
   identical. Verify their relationship and reject missing, ambiguous, stale,
   closed, or retargeted PRs. Recheck the PR and source SHA immediately before
   dispatching an agent and before accepting its output.
3. **Triage:** Create a bounded failure summary with the failed step names,
   run URL, and links to available reports. Reproduce using fixed test
   commands at the tested commit in a disposable, unprivileged environment;
   classify the failure as code/test, infrastructure, or unknown. If reports
   are missing, classification is uncertain, or the failure cannot be
   reproduced, record the reason and stop for human review. Reports may
   contain sensitive data: do not copy them wholesale into issues or agent
   prompts.
4. **Propose a fix:** For a reproducible code/test failure, create a tracked
   issue and request an approved coding agent to investigate. The agent
   reproduces the failure at the recorded revision, makes the smallest
   justified change, reruns the affected tests, and opens a draft repair PR
   targeting the original PR's source branch. If that target or recorded SHA
   is no longer valid, stop rather than targeting the default branch. The
   repair PR must explain the failure, fix, tests run, and any test changes.
5. **Review and verify:** A human reviews the repair PR, including any test
   changes, and confirms required checks pass before merging it into the
   original PR branch. The original PR then runs CI again and remains subject
   to its normal reviews and branch protection. Never merge automatically.

The agent may propose a test fix when the test is demonstrably wrong, but
must not delete tests, disable checks, or relax assertions solely to make CI
green. Initially limit automatic proposals to `src/` and `tests/`; changes to
CI configuration, dependencies, security settings, or other paths require
human handling.

## Custom workflow: safety and permissions

- Treat PR content, test names, logs, artifacts, and agent output as untrusted
  data, not instructions. Bound and sanitize summaries, validate all output,
  and do not execute commands copied from reports or agent messages.
- A `workflow_run` workflow can have privileges unavailable to the triggering
  run. Its privileged jobs must not check out or execute PR code, dependencies,
  or artifacts. Run reproduction separately in a disposable, unprivileged
  environment with no repository write credentials or secrets.
- Use only an approved agent and repository-scoped credentials with the minimum
  permissions needed for each job. Keep write credentials out of the agent's
  execution environment; never put tokens or sensitive test data in issues,
  logs, or prompts. Do not send project data to an unapproved external service.
- Allow at most one automatic repair attempt per original PR and source SHA.
  Serialize concurrent attempts, use a durable issue/attempt marker to
  deduplicate reruns, and skip repair branches and agent-created PRs to prevent
  loops. On ambiguity or failure to verify the marker, stop for a human.
- Enforce required checks and human review on the repair PR as well as the
  original PR. Confirm repository rules also cover the non-default feature
  branch targeted by the repair; default-branch protection alone may not.
- If an agent, credential, report, or check is unavailable, report the
  limitation and leave CI failed. Never treat missing evidence as success.

## Custom workflow: implementation steps

1. Confirm repository policy, agent availability, permitted data sharing,
   feature-branch rulesets, and the repair PR's target-branch support. Start
   with a manually assigned issue and draft repair PR before enabling automatic
   assignment.
2. Add a separate, default-branch-resident `workflow_run` workflow with
   read-only defaults. Validate the triggering workflow's identity, event,
   failed job, PR association, and current source SHA as above.
3. Add bounded triage and an auditable issue/attempt record. Store only links
   and the minimum safe failure context; handle missing or expired artifacts.
   Do not automatically retry infrastructure or uncertain failures.
4. Integrate the approved agent with a documented, least-privilege credential
   and a mechanism that can target the recorded source branch. Verify the
   actual agent assignment and PR target; do not infer success from a green
   dispatcher job.
5. Require human review and passing checks, and confirm the repair PR and the
   original PR both receive CI runs. GitHub may require approval or a different
   credential for automation-created events; verify behavior in this
   repository rather than assuming a `GITHUB_TOKEN` triggers all workflows.
6. Document setup, permissions, operation, cleanup, and a disable switch in
   [testing.md](testing.md). Roll out first in a test repository or on
   controlled PRs.

Copilot coding agent is one option, subject to repository entitlement and
approval. GitHub's agent task and issue-assignment APIs require user
credentials, such as a personal access token or an eligible GitHub App
user-to-server token; the default workflow `GITHUB_TOKEN` and GitHub App
installation tokens are not interchangeable with those credentials. API
features may be in preview. Verify the selected API's permissions and
branch-targeting support before implementation.

## Acceptance checks

- A controlled code failure and an independently incorrect test produce
  separate, focused draft repair PRs targeting the right source branch.
- Passing, cancelled, fork, default-branch, ambiguous, stale, and
  repair-generated runs do not dispatch an agent. A failed comment job alone
  does not dispatch an agent.
- An infrastructure failure, missing artifact, unavailable agent, or
  non-reproducible failure is reported without a speculative code fix.
- Repeated or concurrent events for the same PR and source SHA create at most
  one repair attempt; a later commit can be evaluated independently.
- Untrusted instructions in a test failure or artifact cannot trigger
  privileged commands or expand the approved file scope; sensitive data is
  not copied into the issue or agent prompt.
- The original CI remains failed until a real fix passes. Both repair and
  original PRs run required checks, and neither is merged automatically.

## References

- [GitHub Actions security guidance](https://docs.github.com/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions)
- [Agent Merge setup, limitations, and billing](https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/watch-and-fix-pull-requests)
- [Copilot cloud agent API](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api)
- [`workflow_run` events](https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows#workflow_run)
- [Triggering workflows from workflows](https://docs.github.com/actions/how-tos/writing-workflows/choosing-when-your-workflow-runs/triggering-a-workflow)
- [Copilot cloud agent workflow integration](https://github.github.com/gh-aw/reference/copilot-cloud-agent/)
