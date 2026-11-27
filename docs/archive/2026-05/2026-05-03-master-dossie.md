# MASTER DOSSIÊ: PROJETO KONSENSU
**Tópico:** Engenharia de Confiabilidade em Agentes de IA via Consenso Ortogonal.

## 1. Tese Central (Core Thesis)
O Konsensu é um framework de orquestração de agentes de IA focado em **Calibração de Confiança**. Ele parte da premissa de que modelos de IA individuais (LLMs) possuem vieses correlacionados por linhagem (Anthropic, OpenAI, Alibaba, Google). O sistema utiliza a **Ortogonalidade Epistêmica** para filtrar alucinações: se modelos de linhagens rivais (Ocidente vs. Oriente) concordam sobre um bug, a probabilidade de ser um erro real é estatisticamente superior.

## 2. Arquitetura Técnica (System Design)
*   **Barramento de Consenso:** Despacho paralelo para 16+ provedores (CLIs e APIs).
*   **Deduplicação por Âncora de Hash:** Agrupamento de achados via `file_path + category + content_hash`.
*   **Calibração de Severidade:** Aplicação de pesos CVSS e bônus de ortogonalidade (1.3x para Western+Eastern).
*   **Oráculo Determinístico:** Validação de fixes via compiladores, linters e testes unitários (`lib/verify-fix.ts`).
*   **Loop de 3 Rounds:** Limite de iteração review-fix para evitar "Convergence Theater" (alucinações polidas).

## 3. Evidências Empíricas (Current Data)

### A. Meta-Validation PR #5 & #6 (Konsensu on Konsensu)
*   **PR #5 Finding (84d9afdd):** Identificou bug crítico em `scripts/run-mini-baseline.sh` (Duplicação de dicionário Python em heredoc). O segundo dicionário sobrescrevia silenciosamente o primeiro, perdendo mapeamentos de erro e invalidando o benchmark BugsInPy.
*   **PR #6 Finding (f4b90eba):** Detectou uso incorreto de `xargs` sem a flag `-r`. Em diretórios vazios, o comando executava `ls` sobre o CWD (Current Working Directory), causando falsos positivos em arquivos de agregação.

### B. PoeAltCrafter Validation (External Project)
*   **PR #57 (8c9e2655):** **Consenso Multi-Vendor.** Anthropic, Google e Tencent (Hy3) concordaram independentemente sobre um mismatch entre a implementação do log de erro (`internal_error`) e as expectativas do teste unitário (`async_future_error`). Isso impediria o merge de um código que quebraria a suíte de testes.
*   **PR #58 (576ab0bb):** Detectou ausência de null-check em componente React (`CodexTopbar.tsx`), prevenindo um crash de runtime no mount do componente.

### C. Estudo Spec R M3 (Pilar de Fundação)
*   **Uplift de +444%:** A união de 8 linhagens encontrou 71 achados P0/P1 adicionais sobre a baseline da Anthropic (union de 16).
*   **Jaccard Similarity $\le 0.31$:** Prova estatística de que linhagens diferentes não compartilham os mesmos "pontos cegos", validando a tese de ortogonalidade.

## 4. Currículo de Deep Research (Fontes e Referências)

### A. Fundamentos Matemáticos e Sociais
1.  **Condorcet’s Jury Theorem:** Teoria sobre como grupos de tomadores de decisão independentes superam indivíduos.
2.  **The Diversity Prediction Theorem (Scott Page):** Por que a diversidade de modelos é superior à habilidade individual.
3.  **Epistemic Uncertainty vs. Aleatoric Uncertainty:** Diferenciação entre falha de modelo e ambiguidade do problema.

### B. Papers Fundamentais de IA (State of the Art)
*   **Mixture-of-Agents (MoA):** Zhang et al. (2024). *"Mixture-of-Agents Enhances Large Language Model Capabilities"*. [arXiv:2406.04692]
*   **Self-Correction Failures:** Huang et al. (2023). *"Large Language Models Cannot Self-Correct Reasoning Yet"*. [arXiv:2310.01798]
*   **Calibration & Trust:** Kadavath et al. (2022). *"Language Models (Mostly) Know What They Know"*. [arXiv:2207.05221]

### C. Engenharia de Software (Oráculos e Verificação)
*   **Metamorphic Testing:** Técnica para testar sistemas com outputs ambíguos.
*   **Property-Based Testing:** Uso de geradores de teste automáticos para encontrar casos de borda (Edge cases).
*   **Symbolic Execution:** Análise de caminhos de código para prova de correção.

---

### Instruções para NotebookLM:
*   **Pergunta Sugerida 1:** *"Explique como o bug do 'xargs' no PR #6 exemplifica o risco de falha silenciosa em pipelines de automação."*
*   **Pergunta Sugerida 2:** *"Com base nos dados do PoeAltCrafter PR #57, como o consenso entre Anthropic e Tencent (linhagens rivais) aumenta a confiança no achado?"*
*   **Pergunta Sugerida 3:** *"Analise a relação entre o Jaccard Similarity baixo e o ganho de recall de +444%."*
