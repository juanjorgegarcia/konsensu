# Konsensu — pitch deck (Maio 2026)

*Texto extraído do PDF original em `~/Downloads/Konsensu_AI_Trust_Infrastructure.pdf`. Layout/diagramas substituídos por descrições textuais para que o conteúdo viva no repo.*

## Slide 1 — Konsensu: O Escudo da Confiança na Era da IA

**Konsensu: O Escudo da Confiança na Era da IA**

Infraestrutura transversal de auditoria e consenso multi-vendor para automação de código.

Maio 2026

Apresentado por: Equipe de Arquitetura Konsensu

> **[Diagrama]:** Capa em estilo blueprint/planta arquitetônica azul. À esquerda, o título sobre fundo azul-marinho. Ao centro, a renderização isométrica de um edifício em construção (vigas e pilares de aço) representando uma estrutura de engenharia. À direita, um diagrama de nós conectados rotulados com mensagens como `audit_log_secure_entry/1 — TRUST_LEVEL: 99.99% VALIDATED`, `CONSENSUS_NODE_01 VALIDATED`, `CONSENSUS_NODE_02 ACTIVE`, `audit_secure_entry/1 — TRUST_LEVEL: 99.99% VALIDATED`, `CONSENSUS_NODE_N1 ACTIVE`, `VULNERABILITY_SCAN: 0 CRITICAL`, `DRAFT_CONTRACT_VERIFY: TRUE`. A imagem comunica que Konsensu é infraestrutura — um edifício sendo erguido sob auditoria contínua e consenso entre nós independentes.

## Slide 2 — O Presente (Engenharia Civil) vs. O Futuro Iminente (Engenharia de Software)

**O Presente (Engenharia Civil)**

O Engenheiro Civil assina a planta. Ele não assenta os tijolos, mas assume a **responsabilidade legal/civil** ('liability') a ponte cair.

**O Futuro Iminente (Engenharia de Software)**

O Engenheiro de Software assinará o projeto. A IA escreverá o código, mas o humano assinará o Pull Request, **assumindo total responsabilidade legal por vulnerabilidades e falhas** ('vulnerabilities and failures').

Você não digita mais código. Você audita o código. A questão não é mais a capacidade da IA, IA, mas sim: como você pode assinar essa planta sem medo de que a ponte caia?

> **[Diagrama]:** Painel dividido em duas metades. À esquerda ("O Presente"), uma planta arquitetônica desenrolada sobre uma prancheta com um carimbo de cera vermelho (selo oficial), rotulada `RESPONSABILIDADE LEGAL (LIABILITY) ESTABELECIDA`, `DOCUMENTO OFICIAL DE PROJETO`, `ENGENHEIRO SECIONADO ASSINA O PROJETO`. Comunica a metáfora canônica: o engenheiro civil assume liability ao carimbar a planta. À direita ("O Futuro Iminente"), uma captura de tela de um Pull Request do GitHub mostrando "Compare changes / main ← feature/ai-code-implementation, Showing 3 changed files", uma lista de commits gerados por IA, e um botão verde "Merge pull request" com label "Verification: 100% Secure Audit Log Updated". Sobreposto, um chip/processador estilizado com um carimbo digital `SIGNATURE VALIDATED`, rotulado `ASSINATURA CRIPTOGRÁFICA DIGITAL` e `AUDITORIA DE CÓDIGO (CODE AUDIT) CONFIRMADA`. A justaposição traduz a tese central: a assinatura física vira assinatura digital, mas o liability humano permanece.

<!-- ambiguity: "a ponte cair" no primeiro parágrafo soa como erro de digitação no slide ("se a ponte cair" seria a leitura natural); transcrito verbatim. -->
<!-- ambiguity: "A IA escreverá o código, mas o humano assinará o Pull Request" — palavra "humano" não aparece literalmente no slide; o slide diz "mas o humano". Transcrito conforme texto exibido. -->
<!-- ambiguity: "A questão não é mais a capacidade da IA, IA, mas sim:" — duplicação "IA, IA" presente no slide; mantida verbatim. -->

## Slide 3 — A Peça que Faltava: Sua Apólice de Seguro Transversal

**A Peça que Faltava: Sua Apólice de Seguro Transversal**

Para assinar um Pull Request gerado por IA com responsabilidade civil, a verificação manual não escala. O Konsensu atua como o seu **Sistema de Auditoria** e a sua **Apólice de Seguro**.

- **Auditoria Implacável** — Verifica cada alteração gerada pela IA através de múltiplas perspectivas isoladas.
- **Redução de Custo de Verificação** — Poupa o seu ativo mais valioso (tempo), reduzindo o tempo de triagem do revisor humano.
- **Merge com Confiança** — Garante que você pode aprovar e assinar o código assumindo liability com total segurança.

> **[Diagrama]:** Pilha estratificada em isométrico, parecendo um sanduíche de camadas legais. De baixo para cima: `INPUTS DE IA NÃO VERIFICADOS` (camada caótica), `CÓDIGO BRUTO`, `ESCUDO DE AUDITORIA RUN` (laje cinza), `BARREIRA DE VALIDAÇÃO KONSENSU` (laje azul), e no topo um documento com selo verde `APÓLICE` rotulado `APÓLICE DE SEGURO DE CÓDIGO TRANSVERSAL (RESPONSABILIDADE CIVIL)` e abaixo `RESPONSABILIDADE LEGAL ASSUMIDA`. À direita, três cartões empilhados (lupa, relógio com cifrão, aperto de mão) ilustram os três benefícios listados. Comunica visualmente que Konsensu é a apólice/escudo que se interpõe entre o output bruto da IA e a assinatura humana do PR.

## Slide 4 — O Paradoxo da Adoção: Capacidade vs. Confiança

**O Paradoxo da Adoção: Capacidade vs. Confiança**

01 — Modelos de IA atingiram >70% no SWE-bench, mas a aceitação de código na vida real estagnou.

02 — **O gargalo não é a inteligência do agente, é o custo do revisor.**

03 — Uma IA confiantemente errada exige mais tempo de debug do que escrever o código do zero. **A confiança, não a capacidade, dita o limite da automação.**

> **[Diagrama]:** Gráfico de linhas em fundo blueprint. Eixo X = tempo (implícito). Eixo Y = capacidade/adoção (implícito, sem números). Uma curva azul ascendente íngreme rotulada `Capacidade da IA (SWE-bench)` sobe rapidamente. Uma curva cinza quase plana rotulada `Adoção / Confiança do Desenvolvedor` permanece baixa. A área vermelha entre as duas curvas é destacada como "**O Custo da Verificação**", com setas verticais indicando o crescente gap. À direita, três cartões numerados (01, 02, 03) repetem os três pontos do texto. Comunica que mesmo com IA cada vez mais capaz, a adoção real é travada pelo custo de verificação humana.

<!-- ambiguity: eixos do gráfico não rotulados numericamente; transcrito apenas o conteúdo textual e o conceito qualitativo. -->

## Slide 5 — O Perigo do 'Convergence Theater' (Teatro da Convergência)

**O Perigo do 'Convergence Theater' (Teatro da Convergência)**

Ferramentas e agentes **Walled Garden** (fechados em um único provedor) sofrem de **cegueira correlacionada**.

**DIAGNOSTIC PANEL — CONVERGENCE THEATER**

- **O Sintoma** — Um revisor da mesma família/do mesmo criador do código herda os mesmos vieses de treinamento.
- **A Ilusão** — Eles concordam rapidamente. Isso parece consenso, mas é apenas um eco.
- **O Resultado** — O Teatro da Convergência. A severidade do erro é rebaixada sem uma correção real (ex: a IA insere um // TODO e aprova o PR). O bug embarca na produção.

> **[Diagrama]:** À esquerda, um ciclo circular com três caixas conectadas por setas vermelhas formando um loop fechado rotulado `SYSTEMIC FAILURE LOOP`: (1) `Agent A (GPT-4) cria um Fix Alucinado` → (2) `Agent B (GPT-4) revisa e concorda` → (3) `O Bug vai para Produção`. Ao fundo, uma ponte estilizada está parcialmente colapsando, com etiquetas `CRITICAL STRUCTURAL COLLAPSE`, `LOAD BEARING FAILURE`, `INTEGRITY COMPROMISED`. À direita, um painel de diagnóstico estilo HUD com selos `AUDIT FAILURE DETECTED`, `CROSS-CHECK DISABLED`, `FAIL — AUDIT REJECTED`, `CRITICAL VULNERABILITY CONFIRMED`. Comunica visualmente que dois agentes da mesma linhagem se auto-validando produzem um falso consenso que deixa bugs reais passarem.

## Slide 6 — A Solução Central: Ortogonalidade Epistêmica

**A Solução Central: Ortogonalidade Epistêmica**

A resposta não é uma IA mais inteligente. **É uma IA estruturalmente diferente.**

- **Cavaleiros do Ocidente** (Anthropic, OpenAI, Google). Foco em segurança, constitutional AI, hedging.
- **Sábios do Oriente** (DeepSeek, Qwen). Treinados em 30-50% tokens chineses, foco em lógica pura, eficiência, honestidade agressiva.

Modelos treinados em **dados diferentes** e com **culturas diferentes** falham de maneiras **ortogonais**.

Se a Anthropic e a DeepSeek concordam que há um erro crítico, **a probabilidade de falso positivo é próxima de zero**. O choque de culturas cria **a verdade**.

> **[Diagrama]:** Diagrama de Venn com dois círculos quase sem intersecção. Círculo azul à esquerda: `Cavaleiros do Ocidente (Anthropic, OpenAI, Google)`. Círculo verde à direita: `Sábios do Oriente (DeepSeek, Qwen)`. Ambos os pontos de não-intersecção rotulados `Jaccard ≈ 0 (Discordância Estrutural)`. Abaixo dos círculos, dois banners horizontais sintetizam a tese: o cinza escuro reforça que culturas/dados diferentes geram falhas ortogonais; o cinza claro com checkmark verde reforça que concordância cross-vendor implica falso-positivo ≈ 0. Comunica visualmente que a baixíssima sobreposição estrutural entre as duas escolas é exatamente o que torna o consenso valioso.

## Slide 7 — Orquestração CLI: Um Conselho de 16 Modelos Cross-Vendor

**Orquestração CLI: Um Conselho de 16 Modelos Cross-Vendor**

O Konsensu não é um bot isolado. **É um orquestrador stateless e transversal, nativo do terminal, que interroga as IAs do mundo todo.**

**DIAGNOSTIC PANEL — CONSENSUS THEAY'E**

- **16 Provedores Simultâneos** — Despacho paralelo nativo, contornando falhas silenciosas. `[DISPATCH_ID: P-16X-NATIVE]`
- **13 Linhagens Distintas** — Mistura APIs Frontier ocidentais com modelos Open-Weights orientais. `[LINEAGE_MIX: FRONTIER_WEST_OPEN_EAST]`
- **Identidade Estável** — Deduplicação cirúrgica através de âncoras de Hash para fundir centenas de análises caóticas em um único painel de prioridades. `[HASH_ANCHOR: 0xDEADBEEF]`

`AUDIT STATUS: APPROVED / MULTI-VENDOR VALIDATED`

> **[Diagrama]:** Roda/conselho circular ao redor de um núcleo central rotulado `Konsensu`. Em volta do núcleo, balões interligados rotulados com nomes de modelos: `GPT-4`, `Gemini`, `DeepSeek`, `Qwen`, `DeepSeek V2`, `Gemini 1.5 Pro`, `OpenRouter — Mistral`, `Ollama`, `OpenRouter — DBRX`, `Ollama — Mixtral`, `Ollama — Llama3`, `Qwen 72B`, `Claude 3 Opus`, `Claude 3.5`, `Claude 3.5`, `OpenRouter`. Cada conexão é rotulada com latência aproximada (ex.: `LATENCY ~85ms`). À direita, painel de diagnóstico HUD listando os três bullets do texto. Comunica que Konsensu é um hub que dispara em paralelo para um leque amplo e heterogêneo de modelos, ocidentais e orientais, frontier e open-weights.

<!-- ambiguity: o título promete "16 Modelos Cross-Vendor" e o painel diz "16 Provedores Simultâneos" + "13 Linhagens Distintas"; transcrito verbatim para preservar a intenção do slide. -->
<!-- ambiguity: "CONSENSUS THEAY'E" no rótulo do painel parece typo (provavelmente "THEATRE" ou "THEME"); mantido verbatim. -->
<!-- ambiguity: dois balões "Claude 3.5" aparecem listados na roda (duplicação no diagrama original). -->

## Slide 8 — O Oráculo de Execução: Quebrando o Teatro

**O Oráculo de Execução: Quebrando o Teatro**

Para impedir que as IAs simplesmente concordem que um código ruim está bom, o Konsensu utiliza **validação empírica e determinística**.

**O Oráculo de Execução**

1. **Não basta revisar:** A IA não pode apenas ler o diff e aprovar.
2. **O Teste da Realidade:** O fix proposto deve obrigatoriamente compilar, passar pelo linter e executar os testes em uma worktree isolada (lib/verify-fix.ts).
3. **Tolerância Zero:** Se a compilação falha, o fix é brutalmente descartado. O Oráculo garante que a correção resolva o problema sem criar regressões.

> **[Diagrama]:** Pipeline horizontal em três estágios. À esquerda, caixa de input branca: `Input: Código gerado por IA`. Centro-esquerda, caixa azul: `Consenso Multi-Vendor (Passa)`. Centro, um cofre/bunker laranja-vermelho com triângulos de aviso e selo `O Oráculo de Execução` — o portão que tudo precisa atravessar. À direita, caixa verde: `Pull Request Verificado`. Embaixo, três cartões numerados (1/2/3) ilustram os pontos do texto: (1) ícone de IA com X vermelho, (2) ícones de compilador/linter/testes unitários ligados em sequência, (3) selos `FALHA → FAILED → 🗑️` versus `SUCESSO → O.K.`. Comunica que entre "consenso de modelos" e "PR aprovado" existe um portão determinístico: build/lint/test reais, sem hand-waving.

## Slide 9 — Visão de Raio-X: A Prova Empírica (+444% Uplift)

**Visão de Raio-X: A Prova Empírica (+444% Uplift)**

Em testes controlados sobre Pull Requests já aprovados e mergeados na indústria (Spec R M3 study):

- A frota multi-lineage encontrou **4,4 vezes mais falhas críticas (P0/P1)** do que o **melhor baseline de fornecedor único.**
- Bugs de **lógica severa, violações de especificação** e vazamentos que escaparam completamente dos modelos ocidentais foram **capturados implacavelmente pelos modelos locais orientais** (Qwen, DeepSeek).
- **Resultado:** O Consenso não apenas revisa o código, **ele revela pontos cegos invisíveis para um único modelo.**

> **[Diagrama]:** Gráfico de barras simples em fundo blueprint. Barra cinza baixa à esquerda rotulada `16 findings` com legenda `Baseline: Apenas Anthropic (Claude)`. Barra verde alta à direita rotulada `+71 additional unique findings`, com legenda `Konsensu: Consenso Cross-Lineage`. Uma seta verde gigante atravessa o gráfico anotada `+444% Uplift`. Comunica visualmente o headline empírico do estudo: passar do baseline mono-vendor para o consenso cross-lineage multiplica por ~5x o número de findings críticos únicos.

## Slide 10 — Fosso Competitivo 1: Os Walled Gardens das Big Techs

**Fosso Competitivo 1: Os Walled Gardens das Big Techs**

Por que gigantes trilionárias não constroem o Konsensu? Porque o conflito comercial as impede.

1. **O Dilema dos Gigantes** — A OpenAI ou a Google nunca venderão um produto que diga: "Nosso modelo erra, mas a IA chinesa local corrigiu." Seus modelos de negócio exigem exclusividade e Vendor Lock-In (Walled Gardens).
2. **A Vantagem do Konsensu** — Sendo estruturalmente agnóstico, o Konsensu extrai o melhor de todos os ecossistemas, sem dever lealdade a nenhuma API específica. A independência corporativa é a nossa principal arma técnica.

> **[Diagrama]:** Cena isométrica em estilo blueprint mostrando três fortalezas/ilhas muralhadas separadas por canais de água, cada uma com selo `Vendor Lock-in`, simbolizando os ecossistemas fechados das Big Techs. Entre elas, no centro do mapa, navega uma frota de pequenos barcos/submarinos partindo de um nó central rotulado `Konsensu`, atravessando livremente os canais entre as fortalezas. À direita, dois cartões numerados (1, 2) repetem os pontos do texto, com pequenas ilustrações de um ciclo de lock-in (1) e de uma malha multi-source agnóstica (2). Comunica que Konsensu navega entre os Walled Gardens — algo que nenhum dos donos das fortalezas tem incentivo comercial para fazer.

## Slide 11 — Fosso Competitivo 2: Economia Free-First

**Fosso Competitivo 2: Economia Free-First**

Resolver o problema free-first não é um compromisso de orçamento; é o catalisador que torna a verificação densa economicamente viável.

1. **Utilizando OAuth-CLIs, níveis gratuitos (OpenRouter) e instâncias locais (Ollama), o Konsensu atinge custo marginal próximo a zero.**
2. **Profundidade Infinita:** O orçamento não restringe a frequência ou a profundidade da auditoria.
3. **Escalonamento Inteligente:** APIs de fronteira (pagas) são invocadas estritamente como juízes finais (Arbiter) ou em rotas críticas (autenticação/pagamento).

(Adicional, no painel da esquerda — recibo estilo cupom fiscal:)

```
TRANSACTION RECEIPT — DATE: 2024-07-24
TIME: 14:30:00 UTC

Anthropic OAuth CLI ............................ $0.00
Qwen Local (Ollama) ............................ $0.00
DeepSeek OpenRouter (Free Tier) ................ $0.00
... 13 other modelos ........................... $0.00

TOTAL: $0.00

Konsensu                                    EMITTED
```

> **[Diagrama]:** À esquerda, ilustração de um recibo/cupom fiscal saindo de uma impressora estilizada, listando vários modelos (Anthropic OAuth CLI, Qwen Local Ollama, DeepSeek OpenRouter Free, "13 other modelos") todos a $0.00 e fechando em `TOTAL: $0.00`, com selo `EMITTED`. À direita, três cartões numerados (1, 2, 3) com ícones: (1) terminal/CLI com selo `Free` ligando a servidores, (2) leque/onda concêntrica representando profundidade ilimitada de auditoria, (3) infraestrutura de roteamento com setas para nós marcados `Opt-in`, `Alert Audit Red highlights` e selos de aviso. Comunica que o "$0 marginal" não é cosmético — é o que destrava densidade de auditoria que orçamento per-call jamais permitiria.

## Slide 12 — Matriz de Diagnóstico: O Cenário de Auditoria

**Matriz de Diagnóstico: O Cenário de Auditoria**

| Dimensão | Konsensu | Agentes Autônomos (Devin) | Revisores IDE (Cursor) | Revisores Cloud (CodeRabbit) |
| --- | --- | --- | --- | --- |
| Ortogonalidade (Multi-Lineage) | ✅ (Ocidente + Oriente) | ❌ (Modelo Único) | ❌ (Modelo Único) | ❌ (Modelo Único) |
| Oráculo de Execução Determinístico | ✅ (Impede Fake Fixes) | ⚠️ (Parcial) | ❌ | ❌ |
| Custo Marginal Próximo a Zero | ✅ (Free-First) | ❌ (Alto Custo API) | ❌ (Assinatura) | ❌ (Assinatura) |
| Independência de Fornecedor | ✅ | ❌ | ⚠️ | ❌ |
| Foco Central | Auditoria e Liability | Geração de Código | Autocomplete/Refatoração | Revisão Superficial |

> **[Diagrama]:** A própria matriz acima é a ilustração do slide — uma tabela 5x5 em fundo blueprint, com a coluna "Konsensu" inteiramente em verde (✅), as três colunas concorrentes majoritariamente em vermelho (❌) com um amarelo (⚠️) cada para Devin (Oráculo parcial) e Cursor (Independência parcial). A linha "Foco Central" não é booleana — é uma legenda categorizando o propósito de cada produto. Comunica visualmente que Konsensu ocupa um quadrante vazio no mercado (auditoria + liability), enquanto os outros estão otimizados para gerar/sugerir código, não para validá-lo.

## Slide 13 — A Síntese: O Portal Definitivo de Confiança

**A Síntese: O Portal Definitivo de Confiança**

O Konsensu não compete com o seu agente de IA favorito (Devin, Cursor, Copilot). **Ele é o portão de evidência final.**

**Prisma Konsensu**

- Linhagens Múltiplas (Oriente + Ocidente)
- Ciclo de 3 Rounds (Review + Consolidate + Fix)
- O Oráculo Determinístico (Testes/Build)

**Entrada:** Código caótico e incerto gerado por agentes.

**Processamento:** Fogo cruzado epistêmico e oráculo implacável.

**Saída:** Evidência auditável, desprovida de alucinações, pronta para o Engenheiro assumir a responsabilidade civil.

**Signable PR**

> **[Diagrama]:** Prisma horizontal em três câmaras vidradas. À esquerda, "Entrada": uma rajada caótica de pequenos cards (snippets de código, setas vermelhas/laranjas) entrando no prisma — código gerado por agentes. Dentro do prisma, três blocos sequenciais rotulados `Linhagens Múltiplas`, `Ciclo de 3 Rounds`, `O Oráculo Determinístico (Testes/Build)`. À direita, sai uma seta verde grossa em direção a um documento azul com selo verde `CONSENSUS VALIDATED` rotulado `Signable PR`. Embaixo, três legendas (Entrada / Processamento / Saída) explicam cada estágio. Comunica a tese de produto: Konsensu é o filtro final que transforma output caótico de agentes em um PR que um humano pode assinar com liability.

## Slide 14 — Assine com Confiança. Junte-se ao Consenso.

**Assine com Confiança. Junte-se ao Consenso.**

O futuro do código não é ser digitado, é ser auditado.

Garanta a segurança, economize seu tempo e elimine o Teatro da Convergência.

`github.com/konsensu`

`contato@konsensu.com`

> **[Diagrama]:** Slide de fechamento. Ao centro, um grande selo circular verde estilo carimbo oficial: `VERIFIED & AUDITED BY KONSENSU`, com inscrições periféricas `OFFICIAL APPROVAL APPROWEM`, `INFRASTRUCTURAL TRUST SEAL`. Ao fundo, em estilo blueprint, ícones difusos de servidores, bancos de dados e fluxos de dados conectados por linhas, sugerindo a infraestrutura por trás. No canto superior esquerdo, uma rosa-dos-ventos. No canto inferior direito, um cartão com os contatos `github.com/konsensu` e `contato@konsensu.com`. Comunica o CTA final: adotar Konsensu é estampar esse selo na sua pipeline.

<!-- ambiguity: "OFFICIAL APPROVAL APPROWEM" no selo parece misturar inglês e português ou conter typo ("APPROVEM"); transcrito verbatim. -->
