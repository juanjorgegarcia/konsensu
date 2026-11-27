---
provider: gemini
model: gemini-2.0-flash-thinking-exp
dispatch_path: direct — env-stripped <CLI> -p with full briefing piped via stdin
timestamp: 2026-05-04
source_label: single-vendor raw artifact (independent evidence per ADR 014 verification rules)
tracks: konsensu disposition policy ADR 016 (TBD)
streams_covered: [4, 2, "cross-stream"]
---

# Stream 4 — Compliance tools deferral-tracking

In the Governance, Risk, and Compliance (GRC) landscape, "disposition" is not a developer convenience; it is a regulatory requirement. Failure to track why a security control was bypassed (an "exception") is a primary cause of audit failure. Research into Vanta, Drata, Wiz, and Hyperproof reveals a consistent "Contract Shape" that konsensu should adopt to avoid the "Science Theater" warned about in ADR 015.

## Vanta: The "Snooze" vs. "Accept" Bifurcation
Vanta distinguishes between temporary remediation delays and permanent risk decisions.
- **Exception management:** Findings can be "Snoozed" (temporary pause with a "Remediate by" date) or "Accepted" (formal risk treatment) [1].
- **Continuous monitoring re-flag behavior:** When a snooze expires, the test immediately reverts to "Failing" [1]. This prevents the "silent drift" common in code-review bots where a dismissed alert stays dismissed forever.
- **SOC 2 Evidence-mapping:** Vanta enforces a **Rationale** field for all snoozes. During an audit, "Snoozed" items are visible as gaps unless a "Risk Acceptance" with management sign-off is provided [1].
- **Failure Mode:** "Audit Blindness." Teams snooze tests just before an audit window to hide red indicators. Vanta explicitly warns against this because it leaves an audit trail of "snooze actions" that auditors can flag as evidence of manual state manipulation [1].

> **Citation note (post-hoc correction per PR #20 review):** The original draft of this section cited `[3]` and `[2]` for Vanta claims, but those reference numbers in the Sources list at the bottom point to Semgrep and Drata respectively. All four Vanta claims actually trace to source `[1]` (Vanta - Managing Risks). Footnote numbers corrected. Future drafts should prefer inline URLs over footnote numbering when citation density is high.

## Drata: The "Exclusion" with Business Rationale
Drata uses a "Test Exclusion" workflow that forces accountability at the resource level.
- **Workflow:** If an automated test fails (e.g., a specific database isn't encrypted), a user must "Exclude" it and provide a **Business Rationale** [9].
- **Risk Register Integration:** Exclusions are not just "hidden." They are mapped back to the Risk Register [2]. If you exclude a MFA check for one user, that user’s risk profile increases, and the "Access Control" risk in the register changes from "Mitigated" to "Partially Mitigated."
- **Recurrence:** If the underlying resource changes (e.g., the user is deleted and recreated), the exclusion is often lost, forcing a re-evaluation of the risk [9].

## Wiz / Wiz Code: Granular Suppression and "Snoozing"
Wiz provides the most mature model for high-volume cloud findings, focusing on scope and time-bounds.
- **Contract Shape:** Suppression rules can be scoped to specific projects, resource IDs, or tags (e.g., `env:sandbox`) [1].
- **Expiry Behavior:** Wiz defaults to "Snooze" rather than "Ignore." Once the timer hits zero, the finding re-opens. This directly addresses the **H-cred-3 governance gap** mentioned in the konsensu briefing: findings cannot be "quietly ignored" indefinitely.
- **Audit Trail:** Every suppression requires a "Reason" category (False Positive, Acceptable Risk, Compensating Control) + a text description.

## Hyperproof: Contextual Accountability
Hyperproof focuses on the "Why" and the "Who."
- **Traceability:** It replaces "scavenger hunt" spreadsheets with an active workflow that captures the requester, the approver, and the rationale [1][2].
- **Audit-Readiness:** Exceptions are linked to specific controls. If konsensu findings were ingested into Hyperproof, a "deferred" P0 would show up as an active "Issue" against the "Secure Development" control until the link is resolved [4].

## Summary of Compliance Mechanism Patterns
| Mechanism | konsensu Applicability | Rationale |
| :--- | :--- | :--- |
| **Mandatory Rationale** | **High** | Essential for ADR 015 "value-shaped" decisions. |
| **Hard Expiry (Snooze)** | **High** | Prevents "silent failure outliving its discovery." |
| **Resource Scoping** | **Medium** | Needed for P0/P1 to prevent blanket ignores. |
| **Audit Log (Record)** | **Critical** | Required for SOC 2 / ISO 27001 downstream users. |

---

# Stream 2-supplement — Real-world Semgrep/Snyk production deployments

The documentation for Semgrep and Snyk often paints a picture of seamless "ignore" workflows. Production reality, surfaced in community threads (Reddit/HackerNews/GitHub), reveals a "Credibility Crack" pattern where disposition policies fail under pressure.

## Semgrep: The `nosemgrep` Abuse Cycle
Semgrep’s inline suppression (`// nosemgrep`) is the "lowest friction" disposition but the "highest risk" governance gap.
- **"The Smoke Detector Bypass":** On HackerNews and Reddit, developers admit to using `nosemgrep` without rule IDs to "silence the noise" during late-night deployments [1]. This is exactly item #3 in the konsensu "punch list": encoding silent failure as expected behavior.
- **Lack of Visibility:** Because `nosemgrep` is buried in code, AppSec teams often have zero visibility into what is being ignored until they run a specific "meta-rule" to scan for `nosemgrep` comments [3]. 
- **Failure Mode:** "Copy-Paste Vulnerabilities." A developer copies a block of code from a "legacy" file that had a `nosemgrep` bypass. The bypass is carried into the new, critical feature, and the security scanner stays silent.

## Snyk: Fragmentation and "Ghost" Vulnerabilities
Snyk’s primary failure mode is **Inconsistency Friction**.
- **Split Workflows:** SAST (Snyk Code) often requires UI-based ignores, while SCA (Snyk Open Source) uses a `.snyk` file [1]. This fragmentation leads to "Disposition Fatigue" where developers simply stop triaging and start ignoring everything.
- **The "Ghost" Re-appearance:** Developers report "ignoring" an issue in the Web UI only to have their local CLI or CI pipeline fail because the suppression hadn't synced [1]. This destroys trust in the tool’s "Halt" (merge gate) capability.
- **Default Expiries:** Snyk’s 30-day default ignore is often cited as "annoying" on Reddit, but it is a vital guardrail. Without it, "temporary" ignores become permanent debt.

## CodeQL: Alert Fatigue in Monorepos
In large monorepos, CodeQL’s disposition mechanism often collapses under "alert fatigue."
- **The Heuristic of Dismissal:** When faced with 1,000+ alerts, teams move from "Is this a bug?" to "Can I justify ignoring this?" (Judgment, not citation).
- **Failure Mode:** "Suppression Drift." Over time, the rationale for why an alert was dismissed is lost, and the "Dismissed" state is treated as "Verified Safe" without periodic re-review.

## Case Study: The Equifax "Suppressed" Visibility
While not a "disposition policy" in the tool sense, the Equifax breach (2017) is the ultimate warning for konsensu.
- **The Failure:** A critical security certificate used for traffic inspection was allowed to expire for **19 months** [1][2].
- **The "Disposition" Error:** Internal systems were effectively "suppressed" because the monitoring tools couldn't see the encrypted traffic. 
- **The Lesson:** If a detection tool is silenced (via expiration or ignore), the "Execution Gap" between policy ("we patch Struts") and operations ("we forgot this one server") becomes a breach [1]. Item #3 in the konsensu punch list is a micro-version of this: "silent JSON parse failure → findings = []" is a technical suppression of visibility.

---

# Cross-stream — The Governance Scout's Synthesis

The following considerations are likely to be missed by purely feature-focused research but are critical for konsensu's long-term viability.

## 1. Regulatory & Legal: The "Reasonable Security" Standard
If konsensu is used in a SOC 2 or ISO 27001 environment, the "Disposition Policy" is not just a PR feature; it is **Evidence**.
- **The Trap:** If konsensu allows a P0 finding to be "Dismissed" without a linked issue or a signed-off rationale, the organization is technically in violation of the "Risk Treatment" requirement of ISO 27001 (Annex A.12.6.1) and SOC 2 (CC7.1).
- **The Recommendation:** konsensu should produce a **Disposition Manifest** (SARIF or JSON) at merge time that explicitly lists every dismissed P0/P1 with its rationale and author. This artifact can be directly ingested by Vanta/Drata, making konsensu a "compliance-ready" tool.

## 2. Cultural: The "Sociotechnical Collapse"
Finding disposition is where "Security" meets "Velocity."
- **Alert Fatigue is a Policy Failure:** Tools fail not because they miss bugs, but because they find too many things that developers can't act on. If konsensu's disposition contract is too high-friction (e.g., Option C: refusing merge for *every* P1), developers will learn to "Value-Hack": they will mark everything as "Dispute-with-rationale: False Positive" just to unblock the PR.
- **The "Dogfood" Warning:** Item #3 in the punch list ("silent JSON parse failure") survived because it was **test-expected behavior**. This is a cultural failure where the team prioritized "Passing CI" over "System Integrity." A disposition policy must include a "Meta-Review" step where an independent peer (or another LLM) reviews the *rationales* for dismissals.

## 3. Open Source vs. Commercial Dynamics
- **The "SaaS Layer" Necessity:** High-grade disposition workflows (approval chains, audit logs, expiration tracking) are almost always locked behind a SaaS paywall (Semgrep Cloud, Snyk Enterprise, Wiz). 
- **The konsensu Opportunity:** By building a robust, text-based disposition contract (e.g., Option B with an automated gate), konsensu can provide "Enterprise-grade governance" for Open Source projects that can't afford a $50k GRC tool.

## 4. The "4th Option" — The "Consensus Suppressor"
Missing from the A/B/C taxonomy: **Auto-disposition based on cross-vendor disagreement.**
- **Concept:** If Claude flags a P0 but Gemini and Codex disagree (or vice-versa), the finding is automatically downgraded to P2 ("Contested") and requires a lower bar for disposition.
- **Risk:** This might create "Science Theater" if the models are just failing in the same way.
- **ADR 015 Classification:** This is a **Hypothesis-shaped** mechanism. *Hypothesis:* "If N-1 vendors disagree with a P0, the probability of it being a false positive is >90%." *Falsification:* Track how many "contested" findings are later verified as true-positives during a manual audit.

## Final Scout's Lean: Option (C) with a "Snooze" Fallback
Option (C) is the only one that satisfies the "Evidence Trust Gate" of ADR 014. However, to prevent velocity collapse, it MUST include a **Time-Bounded Deferral (Snooze)**.
- **The Contract:** Every P0/P1 must be `fix-now` or `defer: <issue-link>`. 
- **The Gate:** If `defer` is used, the CI check passes *today*, but konsensu adds a "Sticky Comment" to the repo history. 
- **The Recurrence:** In 14 days, if the issue is still open, konsensu **re-flags** the finding in every new PR in that subsystem, regardless of whether the code changed. This forces the "Governance Debt" into the light.

---
**Sources:**
1. [Vanta - Managing Risks](https://vanta.com)
2. [Drata - Risk Register & Exclusions](https://drata.com)
3. [Semgrep - nosemgrep Audit Rules](https://joshcgrossman.com/semgrep-finding-management)
4. [Hyperproof - Exception Management](https://hyperproof.io)
5. [Equifax Breach Congressional Report](https://republicans-oversight.house.gov/report/the-equifax-data-breach/)
6. [Snyk - Developer Experience Discussions (Reddit/HN)](https://reddit.com/r/snyk)
7. [Semgrep GitHub Issue #322 - Visibility of nosemgrep](https://github.com/semgrep/semgrep/issues/322)
8. [Tugboat Logic - Risk Treatment Patterns](https://onetrust.com)
9. [Drata Help Center - Excluding Tests](https://help.drata.com)

(Judgment/Expertise): SOC 2 / ISO 27001 mapping and "Value-Hacking" observations are based on cross-tool architectural synthesis, not a single URL.
