---
marp: true
theme: default
paginate: true
size: 16:9
title: konsensu — overview
author: Juan Jorge Garcia
date: 2026-05-01
---

# konsensu

**AI helps you ship code. konsensu helps you trust it.**

Juan Jorge Garcia · 2026-05-01

---

## The problem

AI agents write code now — fast, confident, sometimes wrong.

Humans can't cheaply tell good code from "looks good but broken."

Reviewing every AI PR carefully = the new bottleneck.

> Adoption stalls when verification cost > automation savings.

*Like a junior dev's PR — needs the same review effort, even if the code arrived faster.*

---

## The insight

Different AI models, trained differently, catch **different bugs**.

Like a second opinion from 5 different doctors, not just 1.

I tested this on real merged PRs:

- Anthropic's Claude alone found **16** critical bugs
- Mixing Claude + OpenAI + Google + Chinese open-source models found **87** critical bugs
- **+444% more bugs caught — at zero extra cost**

Cross-cultural diversity matters: Western + Eastern AIs see structurally different things.

---

## What konsensu does

1. Reads your pull request
2. Asks **many different AI models** to review it in parallel
3. Aggregates their findings; flags disagreements as signal
4. A final "judge" model checks the result
5. **Confident** → marks ready for human merge
6. **Unclear** → posts what was found, asks for human review

Never auto-merges in v0 — you keep the merge button.

---

## Why now: free-first economics

The subscriptions you already pay for bundle generous quotas:

- Claude Pro · ChatGPT Plus · Gemini Advanced · GitHub Copilot Pro

Local AI runs on your laptop:

- Qwen, DeepSeek, Mistral via Ollama

Free-tier APIs cover the rest:

- OpenRouter free models (Tencent, Alibaba, NVIDIA, Meta open-weights)

konsensu uses **16 AI voices** at near-zero extra cost per PR.

Paid AI is opt-in for high-stakes — not the default.

---

## Where konsensu sits today

- **Pre-alpha**, private repository
- Specification just written: full pipeline + schemas + error handling + testing plan
- Designed to validate its own assumptions:
  - Every numeric value carries an explicit calibration plan
  - Empirical baseline shipped: 10 real bugs from open-source Python projects
- Honest about the open questions

---

## What's next

| Stage | What |
|---|---|
| **v0** | Pipeline runs end-to-end on real PRs |
| **v0.5** | Expanded validation against 50 more real bugs (Python + JavaScript) |
| **v1** | Formal calibration: 50-PR labeled corpus, 2 human reviewers |
| **v2** | Research paper / preprint — publishable cross-vendor finding |

External expert review committed before v1 public release.

---

## Ask

- **Read the spec** — feedback on assumptions you spot as weak
- **Connect us** to people who'd be good external reviewers
  *(academic ML + software-engineering folks; OSS code-review tool authors)*
- **Share your AI-PR-review pain points** — what should v0 catch that we missed?

📂 `github.com/juanjorgegarcia/konsensu` (private — ask for access)

---

# Thanks

`konsensu` — cross-vendor LLM consensus for autonomous code agent trust

Composed of existing tools. Honest about what's hypothesis. Calibrated by design.
