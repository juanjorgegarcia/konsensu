---
provider: codex
model: gpt-5-codex
dispatch_path: direct — env-stripped codex -p with full briefing piped via stdin
timestamp: 2026-05-04
source_label: single-vendor raw artifact (independent evidence per ADR 014 verification rules)
tracks: konsensu disposition policy ADR 016 (TBD)
streams_covered: [2, 3, 7]
---

## Stream 2 — Security Scanners Deep-Dive

### Summary judgment

Production security tools do not use pure (A), (B), or (C). The durable pattern is: **finding identity + explicit state + reason + optional expiry + recurrence behavior**. The closer a tool gets to regulated/security use, the more it treats “ignore” as a first-class governed state, not as an unstructured PR reply. That is the main lesson for konsensu: a merge gate without durable state becomes ceremony; durable state without a gate becomes backlog rot.

### Semgrep

Semgrep has two disposition planes: inline source suppressions and SaaS finding management.

Inline suppressions use `nosemgrep` comments. The current docs define `nosemgrep` as a comment on the matching line or previous line, optionally scoped to one or more rule IDs such as `nosemgrep: configs.rule-id-3`. Semgrep says this still generates a finding record and automatically marks it `Ignored`, which is better than a raw linter suppression because it preserves an audit object. Source: https://semgrep.dev/docs/ignoring-files-folders-code

In the AppSec Platform, Semgrep findings move through states: `Open`, `Reviewing`, `Provisionally ignored`, `To fix`, `Fixed`, `Ignored`, and `Closed`. `Ignored` can carry reasons including false positive, acceptable risk, no time to fix, or no triage reason. The docs also distinguish removed findings from fixed findings; removed can mean rule disabled, rule changed, file removed/ignored, or PR closed without merge. Source: https://semgrep.dev/docs/semgrep-code/triage-remediation

Semgrep also supports PR/MR comment triage. A developer replies to a Semgrep finding comment with `/fp <COMMENT>`, `/ar <COMMENT>`, `/other <COMMENT>`, or `/open <REASON>`. The triage syncs back to Semgrep AppSec Platform, but Semgrep explicitly says the PR conversation is not automatically resolved. Source: https://semgrep.dev/docs/for-developers/resolve-findings-through-comments

The SaaS/OSS gap matters. `nosemgrep` and `.semgrepignore` work in CLI/CI, but bulk triage, cross-branch triage state, UI notes, Jira-style “To fix” workflows, API bulk triage, and AI-assisted provisional ignore are AppSec Platform behaviors. OSS Semgrep can suppress or fail CI; it does not give konsensu-style durable governance unless the team builds that layer.

Failure modes are clear from Semgrep’s own design. First, `nosemgrep` is easy to abuse because it is colocated with code and can be added by the same author whose change created the finding. Second, `/other` and “No triage reason” are escape hatches that satisfy the state machine while preserving weak evidence. Third, bulk triage is operationally necessary but creates blast radius: one bad rule-to-ignore decision can hide many findings. Semgrep mitigates this by keeping finding records, comments, reasons, and reopen behavior, not by pretending suppressions are rare.

Mapping: Semgrep is **C plus governed state store**, with a B-like inline escape hatch. It is not pure (C) because the merge gate is policy-dependent, and it is not pure (B) because SaaS triage state is first-class.

### Snyk

Snyk’s `.snyk` policy file is the cleanest production example of “defer with metadata.” `snyk ignore --id=<ISSUE_ID> --expiry=<DATE> --reason=<REASON> --path=<PATH>` writes YAML under `ignore:` keyed by vulnerability ID and path, with `reason` and `expires`. Source: https://docs.snyk.io/snyk-cli/commands/ignore

Important failure mode: Snyk documents that `expires` is optional, and if a malformed expiration date is used, the ignore can persist indefinitely. That is a real policy-drift trap: teams think they created time-bounded risk acceptance, but enforcement sees permanent suppression. Source: https://docs.snyk.io/manage-risk/policies/the-.snyk-file

Snyk has multiple disposition layers. Web UI ignores apply to a Snyk Project; CLI/CI `.snyk` ignores may behave separately. Snyk states that the same repository imported from SCM is considered a different Project than CLI/CI use, so an SCM Project ignore does not necessarily affect local/CI `snyk test`. If a `.snyk` file exists, the CLI uses it as its ignore mechanism instead of Web UI ignores; SCM Projects can consider both. Source: https://docs.snyk.io/manage-risk/prioritize-issues-for-fixing/ignore-issues

Snyk Enterprise policies add organization-level rules that can change severity or ignore classes of Open Source/Container issues based on conditions such as CVE, CWE, exploit maturity, severity, package age, and project attributes. Sources: https://docs.snyk.io/manage-risk/policies and https://docs.snyk.io/manage-risk/policies/security-policies

Mapping: Snyk is **B + durable policy file + optional enterprise policy engine**. It outperforms simple (B) because the marker has structured fields and expiry. It underperforms (C) when expiry is absent/malformed or when Web/CLI/SCM project boundaries split disposition state.

### CodeQL / GitHub Code Scanning

GitHub code scanning uses a repository-level alert model. Alerts can be dismissed with reasons: `false positive`, `won't fix`, or `used in tests`, and the REST API requires `dismissed_reason` when setting state to `dismissed`; it also accepts `dismissed_comment`. Source: https://docs.github.com/en/rest/reference/code-scanning

PR code scanning annotations can be a required status check. GitHub says the “Code scanning results” check must pass before merge if configured as a required status check on a protected branch. Dismissal is available to users with write permission and can include a comment for audit. Source: https://docs.github.com/code-security/code-scanning/managing-code-scanning-alerts/triaging-code-scanning-alerts-in-pull-requests

GitHub’s recurrence model is stronger than plain PR comments. If code changes fix an alert, the alert closes and the annotation is removed. Dismissed alerts can be reopened from the alert UI. GitHub also distinguishes SARIF upload identity and alert tracking, so third-party tools can participate if they emit SARIF 2.1.0 with stable rule and location data. Sources: https://docs.github.com/en/enterprise-server@3.18/code-security/code-scanning/managing-code-scanning-alerts/resolving-code-scanning-alerts and https://docs.github.com/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning

Failure modes: SARIF identity is fragile if tool authors do not emit stable fingerprints, rule IDs, and locations. GitHub also only displays code scanning alerts in PRs when all alert lines exist in the PR diff; pre-existing branch alerts can live outside the immediate PR gate. That is directly analogous to konsensu’s “pre-existing = defer” crack.

Mapping: CodeQL/GitHub code scanning is **C with platform-native alert identity**, plus a regulated dismissal enum. It is the closest match to what konsensu should imitate for P0/P1.

### Dependabot

Dependabot’s disposition surface is not finding disposition in the scanner sense; it is update-flow shaping. `dependabot.yml` supports `ignore` entries using `dependency-name`, `versions`, and `update-types` such as `version-update:semver-patch`, `minor`, or `major`. Source: https://docs.github.com/code-security/dependabot/dependabot-version-updates/controlling-dependencies-updated

Grouped and multi-ecosystem updates are a different disposition strategy: reduce noise by collapsing many updates into one PR. GitHub documents `multi-ecosystem-groups` with group-level scheduling and per-ecosystem configuration. Source: https://docs.github.com/en/code-security/dependabot/working-with-dependabot/configuring-multi-ecosystem-updates

Dependabot also has PR comment control such as `@dependabot unignore`, including for grouped updates. That means state can live in config or be modified by PR interaction.

Failure modes: Dependabot teaches that volume control is not disposition. Grouping reduces PR fatigue, but it can hide the reason a specific update was delayed. Ignore config without an issue link or expiry becomes silent acceptance. Auto-rebase is also an implicit acceptance mechanism: teams often treat continuously refreshed bot PRs as “handled” even when no human has decided risk.

Mapping: Dependabot is **something else**: workload shaping plus config suppression. It is useful to konsensu only as a warning that grouping findings is not the same as governing them.

### Sonatype Lifecycle / Nexus

Sonatype Lifecycle uses waivers as first-class risk acceptance. The docs define waivers as temporary acceptance of risk that resolve a policy violation in the application report and prevent policy actions. Sonatype recommends short waivers for build-failing violations and scoped waivers for reachability/impact judgments. Source: https://help.sonatype.com/en/waivers.html

Waivers carry scope, component matching, expiration, reason, and comments. Waiver management supports `Never`, fixed durations such as 7/14/30/60/90/120 days, or custom future dates. Waiver reasons include “Acknowledged Violation” and “Mitigated Externally.” Source: https://help.sonatype.com/en/waiver-tasks.html

Sonatype also supports requested waivers with reviewer approval, bulk waivers with atomic validation, and a Waivers Explorer dashboard showing active waivers, expiring waivers, manual vs automated waivers, and frequently waived violations. Sources: https://help.sonatype.com/en/requested-waivers.html, https://help.sonatype.com/en/bulk-waivers.html, and https://help.sonatype.com/en/waivers-explorer.html

Continuous Monitoring re-evaluates the latest application scan daily against latest vulnerability and policy data, so accepted risk can become newly actionable as facts change. Source: https://help.sonatype.com/en/continuous-monitoring-201455.html

Failure modes are also documented. A stale waiver remains active even when no current component falls in scope; it can apply later when a matching component reappears. That is powerful and dangerous. Broad “all versions” waivers are especially risky. Continuous monitoring can also lag if the daily job exceeds 24 hours at scale. Sources: https://help.sonatype.com/en/waivers.html and https://support.sonatype.com/hc/en-us/articles/43365894071827-How-to-Determine-Sonatype-Lifecycle-Continuous-Monitoring-Activity-and-Performance

Mapping: Sonatype is **D: governed risk-acceptance object**. It is not just C because the disposition is not a PR reply; it is a durable, scoped, expiring governance record with approval and re-evaluation.

## Stream 3 — Code-Review Bots Deep-Dive

### Summary judgment

AI code-review bots mostly stop at advisory comments. They inherit GitHub’s weak disposition semantics: resolve conversation, reply, hide, or request re-review. That is acceptable for style and medium-risk defects. It is insufficient for konsensu P0/P1 findings unless konsensu adds its own disposition parser and required check.

### GitHub Copilot Code Review

Copilot Code Review became generally available on April 4, 2025. Source: https://github.blog/changelog/2025-04-04-copilot-code-review-now-generally-available/

On GitHub PRs, Copilot leaves a `Comment` review, not `Approve` or `Request changes`; GitHub explicitly says Copilot reviews do not count toward required approvals and will not block merging. Its review comments behave like human comments: users can react, reply, resolve, or hide. Replies are visible to humans but not to Copilot. Copilot does not automatically re-review on push; users must request re-review. Source: https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review

GitHub also warns that Copilot is not guaranteed to find all problems and should be validated by humans. Source: https://docs.github.com/copilot/concepts/code-review

Disposition pattern: per-finding comments exist, but disposition is GitHub conversation state only. There is no structured `fix-now/defer/dispute/accept` contract. Merge-gate is advisory unless the repository separately requires conversation resolution, and even then “resolve conversation” is a generic acknowledgment, not a risk classification. GitHub branch protection can require conversation resolution before merging. Source: https://docs.github.com/articles/types-of-required-status-checks

Failure mode: re-review can repeat comments even if previously resolved or downvoted. That creates disposition churn and teaches teams to ignore the bot. Source: https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review

### CodeRabbit

CodeRabbit uses PR comments and bot commands. It automatically reviews new PRs and updates comments on new commits. Commands include `@coderabbitai review`, `full review`, `pause`, `resume`, `ignore`, and `resolve`. The `resolve` command marks all CodeRabbit review comments as resolved. Sources: https://docs.coderabbit.ai/guides/commands/ and https://docs.coderabbit.ai/reference/review-commands

Disposition pattern: mostly per-PR control plus per-comment GitHub conversation state. `@coderabbitai resolve` is bulk disposition, not evidence. It says “I want the threads resolved,” not “each P1 has been fixed, deferred, disputed, or accepted.”

Merge-gate: optional. CodeRabbit can operate through normal comments or request-changes workflows, but a documented KB article shows GitHub Code Review Limits can block CodeRabbit from submitting request-changes reviews unless app permissions/repository settings are aligned. Source: https://kb.coderabbit.ai/articles/7925086077

Failure mode: the very existence of `pause`, `ignore`, and bulk `resolve` commands shows friction control is central. If teams hit comment noise or permission failures, they can disable the reviewer or resolve everything in one command. For konsensu P0/P1, bulk resolve would recreate the H-cred-3 failure in a prettier UI.

### Greptile

Greptile reviews PRs, posts summaries, issue comments, and suggested fixes. It can be triggered by commenting `@greptileai`; it supports GitHub, GitLab, and GHES. Sources: https://www.greptile.com/docs/code-review-bot/getting-started and https://www.greptile.com/docs/introduction

Greptile’s newer differentiator is configuration and learning. `.greptile/` directory-scoped configuration supports cascading settings, custom rules, rule IDs, severity, disabled inherited rules, and org-enforced rules that cannot be overridden by repo config. Source: https://www.greptile.com/docs/code-review/greptile-config

Greptile also documents “Fix All with AI” and auto-resolution from IDE/MCP: comments resolve when fixes are pushed, and users can mark threads resolved from Cursor, Windsurf, Claude Desktop, Codex CLI, etc. Source: https://www.greptile.com/docs/code-review/key-features

Disposition pattern: per-finding comment threads with auto-resolution on fix. State lives in PR comments, Greptile service memory/config, and optionally IDE/MCP. It is stronger than Copilot because team-specific rules and suppression of routinely ignored suggestions can reduce noise. It still lacks explicit risk acceptance unless the organization configures external policy.

Failure mode: “suppresses suggestions your team routinely ignores” is useful for noise reduction but dangerous for konsensu. The project’s dogfood failure was not failure to detect; it was repeated true-positive ignoring. A learning system that suppresses ignored suggestions can institutionalize that pattern unless high-severity classes are excluded from learning-based suppression.

### Cursor / Bugbot and Cursor CLI

Cursor Bugbot is a managed PR reviewer that analyzes PR diffs and leaves comments with explanations and fix suggestions. It runs automatically on PR updates or manually via `cursor review`, `bugbot run`, or `cursor run`. Fix links open issues in Cursor or Cursor web agents. Source: https://docs.cursor.com/en/bugbot

Cursor’s CLI cookbook shows a GitHub Actions reviewer pattern. The example prompt tells the agent to re-check existing comments, reply when resolved, avoid duplicates, flag only clear high-severity issues, and submit one review with inline comments and summary. It uses `gh pr review --comment` and explicitly says not to approve or request changes. Source: https://docs.cursor.com/en/cli/cookbook/code-review

Disposition pattern: advisory PR comments. The CLI recipe includes a useful anti-duplication pattern, but no durable finding identity beyond existing comments. State lives in GitHub comments. Merge gate exists only if the user turns comments/status checks into branch protection.

Failure mode: the recommended CLI prompt itself is policy encoded in prose. That is brittle. If konsensu uses prompt-only disposition parsing for P0/P1, it will be vulnerable to wording drift and pseudo-rigor.

### Codium / Qodo Merge

Codium’s PR-Agent is now Qodo Merge. The review tool can run automatically when PRs open or manually via `/review`; it supports persistent review comments that update the previous review. Source: https://docs.qodo.ai/qodo-documentation/qodo-merge/pr-agent/tools/review

Qodo can add labels such as `possible security issue`, `review effort [x/5]`, and ticket-compliance labels. Its docs explicitly suggest using a CI/CD action to block merge based on generated labels, and note that users with permission can remove generated labels; the removal is documented in the PR discussion as an authorized override. Source: https://docs.qodo.ai/qodo-documentation/qodo-merge/pr-agent/tools/index/review

Qodo also says it does not replace human reviewers and preserves developer control. Source: https://docs.qodo.ai/qodo-documentation/qodo-merge/pr-agent/usage-guide/index-1

Disposition pattern: per-PR persistent comment plus optional labels. Merge-gate is externalized to CI/labels. State lives in PR comments, labels, and Qodo config.

Failure mode: label-gating is coarse. A `possible security issue` label blocks the PR, but removing it can become the disposition act. That is acceptable only if removal requires rationale and audit. Otherwise it is “pre-existing = defer” under a different name.

### Sweep / Aider PR mode

Aider is primarily a local/CLI pair-programming tool; its review/disposition persistence is the Git commit/PR itself, not a governed finding store. Bot-generated PR systems such as Sweep-style agents create code changes and often self-review through PR comments, but the disposition contract is whatever the hosting platform enforces: required reviews, required checks, resolved conversations, labels, or issue links.

The useful lesson is negative: in-IDE and agent-generated PR tools optimize for fix throughput. They generally do not persist “why we accepted risk” across sessions and PRs unless integrated with GitHub Issues, code scanning, or an external tracker.

## Stream 7 — Implementation Cost in konsensu

### Source limitation

The workspace is read-only and not a Git checkout, and public GitHub fetches for the named konsensu files did not resolve through the available browser. The estimate below is based on the briefing’s file list and stated module responsibilities: `lib/sticky-comment.ts`, `lib/labels.ts`, `lib/halt.ts`, `lib/types.ts`, `consensus-review.ts`, `scripts/konsensu-review-pr.sh`, spec §3.4/§3.5, and ADR 015.

### Option A — Auto-convert dismissed findings into tracking issues at merge time

| Item | Effort estimate |
|---|---|
| New files needed | `.github/workflows/konsensu-disposition-issues.yml`; `lib/disposition/findings.ts`; `lib/disposition/github-issues.ts`; tests under `test/disposition-issues.*` |
| Existing files to modify | `lib/labels.ts` +15 LOC; `lib/types.ts` +20 LOC; `lib/halt.ts` +25 LOC; `consensus-review.ts` +30 LOC to emit machine-readable findings; `scripts/konsensu-review-pr.sh` +20 LOC; docs/spec +60 LOC |
| New `KonsensuLabel` values | `KONSENSU_DEFERRED_TRACKED`, `KONSENSU_DISPOSITION_DEBT` |
| New `HaltReason` values | Likely none for merge-time automation; optionally `issue_creation_failed` if merge workflow is required |
| New spec §3.4/3.5 entries | Add post-merge/pre-merge disposition issue creation behavior; define failure when issue creation fails |
| New GHA workflow file? | Yes. Trigger on PR closed/merged or required pre-merge check. Use `gh issue create`, labels, finding fingerprint, source PR, severity |
| New parser logic? | Yes, moderate. Need parse review artifact/sticky comment finding IDs and dismissed status |
| Sticky-comment changes | Add stable machine-readable block: finding fingerprint, severity, disposition state, issue URL if created |
| Test coverage additions | 8-12 tests: finding extraction, dedupe issue title/body, existing issue reuse, gh failure, label state, merged/unmerged |
| Total effort estimate | 18-28 person-hours |

A works because it creates durable state even when humans defer. It fails because it happens too late if tied to merge and can flood issues. It also does not answer whether a P0/P1 should be allowed through before an issue exists. For H-cred-3, A would have created an issue for the JSON parse bug, but only if the dismissal was machine-detectable.

### Option B — `defer: <issue-link>` markers only

| Item | Effort estimate |
|---|---|
| New files needed | Optional `docs/contributing/finding-disposition.md`; maybe no code |
| Existing files to modify | `scripts/konsensu-review-pr.sh` +10 LOC to mention convention; sticky comment template +15 LOC; ADR/spec +40 LOC |
| New `KonsensuLabel` values | None, or `KONSENSU_DEFERRED_MANUAL` |
| New `HaltReason` values | None |
| New spec §3.4/3.5 entries | Document convention-only P0/P1 deferral marker |
| New GHA workflow file? | No |
| New parser logic? | No, unless adding a linter later |
| Sticky-comment changes | Add visible “Disposition required: fix or comment `defer: <issue-url>`” text |
| Test coverage additions | 0-2 snapshot/template tests |
| Total effort estimate | 3-6 person-hours |

B is cheap and culturally useful, but it is the worst fit for the stated problem. H-cred-3 was created by implicit deferral. B still relies on humans remembering to make deferral explicit. Without a failing check, it will decay.

### Option C — Hybrid P0/P1 disposition contract with merge refusal

| Item | Effort estimate |
|---|---|
| New files needed | `lib/disposition/types.ts`; `lib/disposition/parser.ts`; `lib/disposition/github-comments.ts`; `lib/disposition/validate.ts`; tests under `test/disposition-*` |
| Existing files to modify | `lib/sticky-comment.ts` +40 LOC for machine-readable disposition summary; `lib/labels.ts` +30 LOC; `lib/types.ts` +35 LOC; `lib/halt.ts` +60 LOC; `consensus-review.ts` +80-140 LOC; `scripts/konsensu-review-pr.sh` +50 LOC; spec +100 LOC; ADR 016 new doc |
| New `KonsensuLabel` values | `KONSENSU_DISPOSITION_REQUIRED`, `KONSENSU_DISPOSITION_SATISFIED`, `KONSENSU_DEFERRED_WITH_LINK`, `KONSENSU_DISPUTED`, `KONSENSU_RISK_ACCEPTED` |
| New `HaltReason` values | `p0_p1_disposition_required`, `invalid_disposition`, `defer_link_missing`, `dispute_rationale_missing`, `accepted_rationale_missing` |
| New spec §3.4/3.5 entries | Add halt row: P0/P1 finding lacks valid disposition; UX row: sticky comment shows per-finding required command and current state |
| New GHA workflow file? | Maybe no if current PR wrapper is required check; yes if separate `konsensu-disposition.yml` is cleaner |
| New parser logic? | Yes, high. Parse PR comments/replies for `fix-now`, `defer-with-link`, `dispute-with-rationale`, `accept-with-rationale`; associate to finding fingerprint |
| Sticky-comment changes | Add stable HTML marker plus JSON payload listing P0/P1 finding IDs, required responses, accepted syntax, validation errors |
| Test coverage additions | 18-28 tests: parser, URL validation, rationale non-empty, duplicate dispositions, stale finding fingerprints, label transitions, halt integration, review-only behavior |
| Total effort estimate | 35-55 person-hours |

C is the best baseline. It directly closes H-cred-3 because P0/P1 cannot vanish into “pre-existing” unless someone chooses a named disposition. To avoid pseudo-rigor under ADR 015, the ADR should classify C partly as hypothesis-shaped: “P0/P1 reflag recurrence across PRs falls below N in M weeks,” and partly value-shaped: “we prefer blocking on explicit risk ownership over merge convenience.”

### Option D — Governed waiver ledger

This is the Sonatype-shaped fourth option: a repo-native `docs/findings/waivers.yml` or `.konsensu/dispositions.yml` ledger with finding fingerprint, severity, disposition, owner, rationale, issue URL, expiry, and renewal history. PR comments can propose entries, but the merge gate validates the ledger.

| Item | Effort estimate |
|---|---|
| New files needed | `.konsensu/dispositions.yml`; `lib/disposition/ledger.ts`; `lib/disposition/schema.ts`; `lib/disposition/expiry.ts`; optional `docs/findings/README.md` |
| Existing files to modify | Same as C but slightly more: `consensus-review.ts` +120-180 LOC; `halt.ts` +70 LOC; sticky comment +50 LOC; labels +35 LOC; wrapper +60 LOC; docs +130 LOC |
| New `KonsensuLabel` values | Same as C plus `KONSENSU_WAIVER_EXPIRED`, `KONSENSU_WAIVER_REVIEW_DUE` |
| New `HaltReason` values | Same as C plus `waiver_expired`, `waiver_schema_invalid`, `waiver_owner_missing` |
| New spec §3.4/3.5 entries | Add ledger validation and expiry/reopen behavior |
| New GHA workflow file? | Yes, recommended. Scheduled expiry check plus PR validation |
| New parser logic? | Moderate. Less PR-comment parsing than C if YAML is authoritative, but schema validation is stricter |
| Sticky-comment changes | Show ledger status and exact YAML snippet needed |
| Test coverage additions | 25-35 tests: YAML schema, expiry, owner, issue link, fingerprint recurrence, scheduled reopening, labels |
| Total effort estimate | 50-75 person-hours |

D is stronger governance than C but too heavy for pre-alpha unless P0/P1 volume is already high. The pragmatic recommendation is **C now, designed so D can replace the backing store later**: use stable finding fingerprints, structured disposition objects, and explicit expiry fields even if expiry is optional in v1.

Note: I could not write this artifact to disk because the active filesystem sandbox is read-only and no output filepath was provided.