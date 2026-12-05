# Skills do Claude instaladas neste projeto

Instaladas em 05/12/2026 a pedido do Lucas. Ficam em `.claude/skills/` para que
todas as sessões do Claude Code neste repositório possam usá-las.

Cada pasta foi copiada do repositório oficial do autor, no commit indicado,
depois de lida. Nada aqui roda sozinho: não há hooks, nem mudança em
`settings.json`, nem instalação de dependências. Cada skill só é usada quando é
chamada (ex.: `/ponytail`) ou quando o pedido combina com a descrição dela.

| Skill | Autor e origem | Commit | Licença |
|---|---|---|---|
| `hallmark` | Together AI, github.com/Nutlope/hallmark | 04977e1 | MIT |
| `ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help` | Dietrich Gebert, github.com/DietrichGebert/ponytail | ebd8654 | MIT |
| `impeccable` | Paul Bakaus, github.com/pbakaus/impeccable | fd00b34 | Apache 2.0 (ver `impeccable/NOTICE.md`) |
| `ask-matt`, `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grill-me`, `grill-with-docs`, `grilling`, `handoff`, `implement`, `implement-spec`, `improve-codebase-architecture`, `pr`, `prototype`, `research`, `retro`, `setup-matt-pocock-skills`, `tdd`, `teach`, `to-questionnaire`, `to-spec`, `to-tickets`, `triage`, `wait-what`, `wayfinder`, `wizard`, `writing-for-agents` | Matt Pocock, github.com/mattpocock/skills (pastas `engineering` e `productivity`) | 72188b2 | MIT |
| `security-audit` | Cloudflare, github.com/cloudflare/security-audit-skill | c1c8a8c | MIT |

O arquivo LICENSE original vai dentro de cada pasta.

## O que ficou de fora, e por quê

- **Impeccable, pasta `scripts/` inteira.** O lançador `scripts/impeccable`
  baixa um programa binário do GitHub na primeira execução, e o modo `live`
  injeta um script no navegador. O programa também tem login numa conta
  Impeccable para guardar críticas. A skill prevê esse caso ("Launcher
  unavailable") e segue lendo os arquivos direto, então as revisões
  (`critique`, `audit`, `polish`) funcionam; `live`, `generate`, `hooks`,
  `pin`, `doctor` e o histórico de notas não funcionam.
- **Hallmark:** `imagegen.mjs` (manda o texto para a API da Together AI),
  `install.mjs`, `install-hook.mjs` e `lint-hook.mjs` (instalam a skill fora
  do projeto e um hook automático), testes, fixtures e `agents/`. Ficaram os
  scripts locais (`sloplint`, `theme`, `capture`, `picture`, `refcheck`).
  Observação: `theme.mjs photos --save` baixa fotos públicas do Wikimedia
  Commons, e só quando pedido.
- **Ponytail:** hooks e barra de status. O plugin original liga o modo
  ponytail sozinho em toda sessão; aqui ele só liga com `/ponytail`.
- **Matt Pocock:** as pastas `in-progress` (experimentais), `misc` (ferramentas
  pessoais dele, ou que instalam hooks e dependências) e a skill
  `code-review`, que tem o mesmo nome da revisão que já vem no Claude Code.
- **Cloudflare:** só os testes dos validadores (`*.test.cjs`).

## Atenção ao usar

- As skills de design (Hallmark, Impeccable) não devem ser aplicadas ao site
  sem o Lucas pedir: o redesign do PR #34 foi recusado em 05/12/2026.
- `security-audit` só roda a auditoria completa quando pedida com essas
  palavras; ela grava o relatório fora do repositório
  (`~/security-audit-skill/...`).
