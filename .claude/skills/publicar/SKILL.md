---
name: publicar
description: Checa se uma mudança está pronta para ir à produção (banco ligado às telas, migrações aplicadas, variáveis configuradas) antes de qualquer PR para staging ou main. Use quando o usuário pedir para publicar, levar para produção ou "subir" uma mudança.
---

# Publicar (checagem antes de produção)

Objetivo: nunca mais levar uma tela para produção sem o banco que ela usa. Esta skill só checa e conduz os passos. Não aplica nada no banco e não faz merge sem o usuário pedir.

## Passos

1. Rode a checagem contra a `main`:
   ```bash
   npm run check:publicacao -- --base origin/main
   ```
2. **Se sair com código 1** (`FALTAM NO BANCO`): pare. Mostre ao usuário cada função/tabela e em qual arquivo ela é chamada. Não abra PR. Crie a migração que define o que falta, aplique no staging e rode a checagem de novo.
3. **Se passar**, mostre o relatório completo e liste em português:
   - migrações novas que precisam ser aplicadas em staging e produção, nesta ordem;
   - variáveis de ambiente novas que precisam existir na Vercel (projetos `iuser` e `iuser-1`, Production).
4. Rode também os testes e a checagem de tipos que o CI roda: `npx tsc --noEmit` e, se a mudança mexe em áreas com teste, o `npm run test:...` correspondente.
5. Ordem de publicação (não mude):
   1. Migrações no **staging** (workflow "Banco de staging", ou merge do PR para `staging`).
   2. Código para **staging** (PR para `staging`).
   3. Migrações na **produção** (workflow "Banco de produção", branch `staging`, digitando `APLICAR` e com aprovação do revisor).
   4. Código para **produção** (PR `staging` → `main`), só quando o CI do PR estiver verde.
6. Antes de cada merge, peça confirmação ao usuário. O merge para `main` publica o app de verdade.

## O que a skill não faz

- Não digita `APLICAR` no workflow de produção: isso é do usuário.
- Não publica novidade do fórum (isso manda push para todo mundo): só com o OK explícito do usuário.
- Não mexe em backup: a decisão de ter ou não backup de produção é do usuário.
