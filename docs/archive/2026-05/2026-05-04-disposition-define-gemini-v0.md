```yaml
date: 2026-05-04
provider: gemini
lineage: konsensu-disposition-v1-define
model: gemini-2.0-flash-thinking-exp-01-21
persona: security-auditor
strategic_intent: define_disposition_policy_v1
```

# ADR 016: Disposition Policy (Define Phase) — Security Auditor Lens

This response provides the security-centric definition for the konsensu disposition policy (v1). As an auditor, my priority is the integrity of the audit trail, the prevention of "Value-Hacking" (where developers dismiss valid security findings to bypass gates), and ensuring the system is compliant-ready from day one.

---

## Q1. Finding fingerprint scheme details
**Recommended answer:** 
I recommend a **Logical Fingerprint** composed of:
`[severity] + [rule_id] + [normalized_file_path] + [AST-derived-signature]`

The `AST-derived-signature` must use a structural hash of the code block containing the finding, normalized for whitespace and comments. Relying on line numbers is a security anti-pattern as it leads to "fingerprint drift" or "shadowing," where a disposition intended for one issue inadvertently covers a new, different issue that shifted into the same line range.

**Classification per ADR 015:** `[value]`
*   **Prioritized:** Precision and collision-resistance.
*   **Sacrificed:** Implementation simplicity and computational overhead of AST parsing.
*   **Reasoning:** In a security context, a "stale" disposition is a vulnerability. We accept the cost of AST normalization to ensure that a disposition is strictly bound to the *logic* of the code, not its coordinates.

**Interaction effects:** 
My Q3 answer (SARIF) requires this to be mapped to the `partialFingerprints` property in the SARIF output, ensuring third-party security tools (Vanta/Drata) can ingest the same identity logic.

**Open dependency on user choice:** 
Does the project want to support "range-based" dispositions (e.g., "ignore all SQLi in this legacy file")? I strongly recommend against this for v1 to maintain a high security bar.

---

## Q2. Where the disposition state physically lives
**Recommended answer:** 
**Hybrid-Checked Architecture.** 
1.  **Canonical Source:** A repo-checked JSON file at `.konsensu/dispositions.json`. 
2.  **UI/UX Layer:** A "Sticky Comment" block in the GitHub PR that reflects the current state of the JSON file and provides slash-command interactions.

For an auditor, "if it isn't in git, it didn't happen." PR comments are ephemeral and easily deleted or lost during force-pushes or repo migrations. A repo-checked file ensures the disposition history is immutable (via git log) and travels with the code.

**Classification per ADR 015:** `[value]`
*   **Prioritized:** Durability, auditability, and version-synchronization.
*   **Sacrificed:** UX "snappiness" (requires a commit to persist a dismissal).
*   **Reasoning:** Security policy is code. Treating dispositions as external metadata (comments only) creates a "shadow policy" that cannot be easily audited or reproduced in a fresh clone.

**Interaction effects:** 
This interacts with Q4 (Friction Guardrail). By requiring a commit to the `.konsensu/dispositions.json` file, we naturally trigger the standard PR review process, providing a built-in friction layer.

**Open dependency on user choice:** 
Should the CLI automatically commit changes to this file when a slash command is used, or should it merely stage the change for the user to review and commit? I recommend "stage and let user commit" for P0/P1 findings.

---

## Q3. Manifest schema
**Recommended answer:** 
**SARIF 2.1.0 (Static Analysis Results Interchange Format).**

This is a hard requirement from a security auditor's perspective. Custom JSON schemas create integration debt. SARIF is the industry standard supported by GitHub Advanced Security, GitLab, and compliance automation platforms. Using SARIF ensures that konsensu fits into the existing "Supply Chain Security" ecosystem without custom glue code.

**Classification per ADR 015:** `[value]`
*   **Prioritized:** Interoperability and compliance-readiness.
*   **Sacrificed:** Flexibility to add "bespoke" fields without extending the spec.
*   **Reasoning:** The ability to pipe konsensu findings directly into a security dashboard (like Vanta or SonarQube) outweighs the convenience of a simpler, custom JSON structure.

**Interaction effects:** 
Constrains Q1. The fingerprinting logic must be compatible with the SARIF `versionControlProvenance` and `results[].fingerprints` structures.

**Open dependency on user choice:** 
Which optional SARIF properties should be mandatory for konsensu? I recommend `baselineState` (to track new vs. existing findings) and `properties.disposition_rationale`.

---

## Q4. Friction guardrail mechanism
**Recommended answer:** 
**Mandatory "Disposition Meta-Review" (DMR) for P0/P1.**

Dismissals cannot be unilateral. If a developer dismisses a "Critical" (P0) finding, the PR cannot be merged until a designated "Security Shepherd" (or a different peer) approves the entry in `.konsensu/dispositions.json`. We will use an LLM-grader as a *signal* (e.g., flagging weak rationales like "it's fine"), but the human meta-review is the hard gate.

**Classification per ADR 015:** `[hypothesis]`
*   **Predicted observation:** Implementing a manual meta-review for P0/P1 dismissals will reduce "Value-Hacking" (unjustified dismissals) by >80% compared to a system with no friction.
*   **Falsification criterion:** If >50% of meta-reviews are approved with "rubber stamp" comments (e.g., "ok"), the human gate is failing, and we must move to an automated policy-as-code approach (e.g., OPA).
*   **Evidence pointer:** The `disposition_rationale` field in `.konsensu/dispositions.json` and the corresponding PR review logs.

**Interaction effects:** 
Leverages Q2 (Physical Storage). Since the disposition lives in a file, the standard GitHub `CODEOWNERS` mechanism can be used to enforce that changes to `.konsensu/dispositions.json` require a specific security-team approval.

**Open dependency on user choice:** 
Who are the "Security Shepherds"? Does this role fall on the existing maintainers, or is it a specific list of users?

---

## Q5. Interaction with `--review-only` flag
**Recommended answer:** 
**Mandatory Audit Logging.**

In `--review-only` mode (PR #14), konsensu must still generate the SARIF manifest and check for existing dispositions. If a finding is "disposed" in the file but reappears in the code, the log must reflect this as a "disposition violation," even if it doesn't fail the build. Security visibility must not be toggled off by an execution flag.

**Classification per ADR 015:** `[value]`
*   **Prioritized:** Forensic completeness and observability.
*   **Sacrificed:** Performance (minor) and "clean" logs for advisory runs.
*   **Reasoning:** An auditor needs to see what *would* have been blocked. "Review-only" should change the *action* (don't block), not the *analysis* (don't report).

**Interaction effects:** 
Directly impacts implementation sequencing. The "Observation-only" phase must include violations of existing dispositions to provide a baseline for "Disposition Drift."

**Open dependency on user choice:** 
Should `--review-only` violations be posted as PR comments or only kept in the internal run logs? I recommend posting them as "Advisory" comments to maintain developer awareness.

---

## § Cross-question synthesis
The proposed system is a **Compliance-First Audit Loop**. 

By combining **Logical Fingerprints (Q1)** with **Repo-Checked SARIF storage (Q2, Q3)**, we create a durable, versioned security ledger. The **Meta-Review (Q4)** ensures this ledger isn't abused, and the **Audit Logging (Q5)** ensures the ledger is always active, even in advisory modes. 

This is a coherent, "Zero-Trust" approach to dispositions: 
1. **Identify** precisely (Q1).
2. **Record** immutably (Q2).
3. **Format** standardly (Q3).
4. **Verify** independently (Q4).
5. **Log** universally (Q5).

It avoids the "Frankenstein" trap by rooting every answer in the principle of **Accountability**. Every disposition has a fingerprint, a rationale, a committer, and a reviewer.

---

## § Implementation sequencing
I recommend a **three-stage rollout** to minimize friction while building the audit trail:

1.  **V1 (Instrumentation & Observation - Weeks 1-2):**
    *   Implement Q3 (SARIF) and Q1 (Fingerprinting).
    *   Implement Q2 (Physical Storage) as "Write-Only." The CLI creates `.konsensu/dispositions.json` but doesn't gate on it yet.
    *   Implement Q5 (Logging) to see how often dispositions would have been triggered.

2.  **V1.5 (Frictionless Enforcement - Weeks 3-4):**
    *   Enable the "Dismiss" slash command.
    *   Start honoring existing dispositions in the `.konsensu/dispositions.json` file.
    *   Collect data on the quality of rationales (preparing for Q4).

3.  **V2 (Hard Gating & Compliance - Week 5+):**
    *   Implement Q4 (Mandatory Meta-Review for P0/P1).
    *   Integrate SARIF output with external compliance tools.
    *   Enable strict "Disposition Drift" detection (alerting if a disposed code block changes).

---

## § Disagreement signal
I expect the **Backend Architect** or **Frontend/UX Specialist** to diverge from me on the following points:

*   **Q2 (Physical Storage):** They will likely argue for "PR comments only" or a separate DB to avoid "Polluting the repo" with metadata and to provide a smoother, "no-commit" dismissal experience. I disagree because PR comments lack the version-sync required for a clean security audit.
*   **Q1 (Fingerprinting):** They may prefer simple line-number or snippet hashes to avoid the complexity of an AST-based system. I argue that this leads to "False Positives" on recurrence, which erodes developer trust in the security gate.
*   **Q4 (Meta-Review):** They might prefer a "Signal-only LLM grader" to keep velocity high. From an auditor's seat, an LLM cannot provide the "Legal/Compliance cover" that a human peer review provides for a security exception. Value-Hacking is a behavioral problem, not just a technical one; it requires a social/procedural fix (Meta-Review).
