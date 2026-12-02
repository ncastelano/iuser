# iUser Conquistas — arquitetura, decisões e etapas

Documento vivo do projeto de gamificação. Atualize a cada etapa (o que foi feito, o que mudou, o que falta).

## 1. Decisões do dono (01/12/2026)

| # | Decisão |
|---|---------|
| D1 | **Patente e graduação são UMA coisa só.** A escada da graduação (`network_levels`) vira a escada de patentes. A gamificação pode modificar, mesclar ou evoluir a hierarquia (`user_statuses`) e a graduação: eram os primeiros níveis da gamificação. |
| D2 | **Bordas:** podem ser as bordas das patentes e também bordas exclusivas (sazonais, de campanha, de conquista). Reaproveitar `avatar_borders` / `user_avatar_borders` / `equip_avatar_border`. |
| D3 | **Refazer ou reaproveitar** o que existe (pontos, Outdoor, missões, níveis) para ter uma gamificação sem erros. Nada de dois placares concorrentes. |
| D4 | **Missões da loja** (`store_missions`) viram as missões da trilha Comerciante. |
| D5 | **Fuso:** um fuso só para o "dia" do iUser — `America/Porto_Velho` (`public._iuser_tz()`). |
| D6 | **XP só por atividade real:** atividade cancelada, estornada, apagada ou ocultada tira os pontos. |
| D7 | **Contra contas falsas:** uma conta por aparelho, explicado na criação da conta. |
| D8 | **Convidado ativo** = a 1ª atividade real que faz a pessoa criar conta (compra num comércio, corrida com um motorista, serviço). |
| D9 | **Recompensas são bancadas pelo dono do iUser**, mas a conta precisa garantir que o iUser sempre ganhe sobre o serviço (orçamento de recompensas = parte da receita do iUser). |
| D10 | **Só o administrador** gerencia o Conquistas. |
| D11 | **Platina = 65% de comissão** (entre Ouro 60% e Diamante 70%). |
| D12 | **Recompensas físicas** (camisetas, bonés, placas…) são entregues pelo próprio dono do iUser. |
| D13 | O **limite de contas por aparelho** fica no painel (Admin → Conquistas). |

## 2. O que já existia (auditoria, Fase 1)

- **Livro de pontos idempotente:** `_award_points(perfil, evento, ref)` → `profile_points_events` (chave única pessoa + ação + ref) e `profile_points.total`. Regras em `point_rules` (pontos, limite diário, limite total, vigência), eventos em `point_events`. Quem dá pontos são gatilhos do banco.
- **Outdoor / placar:** `outdoor_rules`, `outdoor_scores`, `profile_scores`, `get_profile_scoreboard` (bônus de diversidade), atualizado a cada 5 min.
- **Missões da loja:** `store_missions`, `store_mission_awards`, `get_store_missions`, `StoreMissions.tsx`.
- **Níveis de loja:** `store_levels` + `StoreFrame` (moldura do logo).
- **Bordas de avatar:** `avatar_borders` (com `grant_mode`, `available_from/until`, `required_level_id`), `user_avatar_borders` (`source`), `claim_avatar_border`, `equip_avatar_border`.
- **Graduação:** `network_levels` (Inicial, Bronze, Prata, Ouro, Diamante — 40% a 70% de comissão por indicados diretos), `user_network_state`, `commissions`.
- **Hierarquia:** `user_statuses` (Usuário 0 … Administrador 4), `permissions`, `status_permissions`, `user_permissions`.
- **Créditos do iUser:** `iuser_credit_campaigns/codes`, `iuser_store_credits` (desconto bancado pelo iUser, pago à loja).
- **Avisos:** `profile_notifications` + `_notify` (chave anti-duplicação), ilha e push.

Problemas achados (e resolvidos na etapa 1): pontos nunca eram estornados; convite pontuava no cadastro (fazenda de contas); fuso misturado (São Paulo × Porto Velho).

## 3. Arquitetura proposta

**Princípio:** UM livro-caixa (o atual), com a dimensão **trilha**. Toda pontuação nasce de gatilho do banco em evento confirmado, com estorno. O app nunca escreve XP, patente, conquista, crédito ou resgate: só lê e chama funções.

### Trilhas
`xp_tracks` (consumidor, comerciante, motorista, prestador, recrutador; novas trilhas = nova linha). `point_rules` ganha `track`; o lançamento herda a trilha da regra. `track_progress(perfil, trilha, xp, patente)` mantido por gatilho. Pontuação geral = soma das trilhas (o placar atual).

### Patentes (D1)
Escada única de nomes (Bronze, Prata, Ouro, Platina, Diamante), com XP mínimo **por trilha** (configurável). Na trilha **Recrutador**, a patente É a graduação: a escada de `network_levels` ganha Platina e continua definindo a comissão. Patente nunca desce por temporada. Cada patente pode liberar uma borda (D2).

### Missões (D4)
Tabela geral de missões (diária, semanal, mensal, especial, comunitária, sazonal), com trilha, categoria, dificuldade, XP, meta, prazo, limite de participantes, critério verificável (código conferido no banco, como `_store_mission_status`) e status de publicação. As missões da loja migram para cá como trilha Comerciante.

### Conquistas
Catálogo de itens (medalha, título, placa — digital e física) + concessões por pessoa; título e borda equipáveis no perfil. Bordas seguem em `avatar_borders` (nova origem "conquista").

### Temporadas e rankings
`seasons` (30 dias, configurável) + placar sazonal separado do XP permanente; ao fechar, guarda o ranking final e zera só o sazonal.

### Recompensas (D9)
Catálogo com estoque, validade e elegibilidade; resgate transacional (trava de estoque, um resgate por pedido de resgate). **Orçamento de recompensas:** cada receita do iUser (taxa do Pós-pago, plano Pré-pago) alimenta um fundo com uma porcentagem configurável; recompensas com custo só podem ser resgatadas enquanto o fundo tem saldo — assim o iUser sempre fica com a maior parte do que ganhou. **Créditos promocionais:** saldo próprio por pessoa, sem saque nem transferência, usado como desconto no pedido pelo mesmo caminho dos cartões do iUser.

### Segurança
Tabelas com `REVOKE ALL` (sem acesso do app), funções `SECURITY DEFINER` que conferem `auth.uid()` ou só do serviço, idempotência por chave única, estorno por lançamento negativo, auditoria em `admin_config_audit`, cenários em `supabase/tests`, rollback em `supabase/rollbacks`.

## 4. Etapas

| Etapa | Conteúdo | Estado |
|-------|----------|--------|
| **E1** | Fuso único, estorno de pontos, convite ativo, uma conta por aparelho, textos (Termos, Privacidade, Fórum) | **feita (01/12/2026)** |
| E2 | Trilhas + XP por trilha (coluna `track`, progresso por trilha, placar por trilha em "Minha pontuação"); painel Admin → Conquistas (trilhas e aparelho) | **feita (01/12/2026)** |
| E3 | Patentes por trilha (XP mínimo editável); graduação = patente do Recrutador; Platina (65%) na escada, desligada; bordas por patente | **feita (01/12/2026)** |
| E4 | Graduação pelo XP do Recrutador (decisão do dono); Platina ligada (18 indicados = 3.600 XP, 65%); painel da graduação em XP | **feita (01/12/2026)** |
| E5 | Missões unificadas (migrar as da loja) | **feita localmente (02/12/2026, migration `20261130000207`, rollback `missions_engine_rollback.sql`, cenários `supabase/tests/missions_engine_scenarios.sql` (11/11)).** Catálogo `missions` com 51 missões (42 ativas, 9 inativas com motivo), `mission_completions` (uma por missão e período), XP pelo motor de pontos (regra `mis_<código>`, `counts_person` falso), teto de 300 XP por trilha por dia nas repetíveis, `check_my_missions()` e `my_missions()` para o app, agendamento `missions-evaluate` a cada 15 min. **Tela `/missoes` feita (02/12/2026, módulo `modules/mission-board`, `npm run test:mission-board`), com atalho em Minha pontuação.** Falta o coração de favorito nas telas de produto e motorista. As missões da loja (`store_missions`) continuam no motor antigo; migrar para a trilha Comerciante fica para a etapa seguinte. |
| E6 | Medalhas, títulos e placas + vitrine no perfil | **feita (02/12/2026)** |
| E7 | Temporadas e rankings por trilha | **feita (local, 02/12/2026)** |
| E8 | Recompensas, orçamento, créditos promocionais e resgates | **feita (local, 02/12/2026)** |
| E9 | Painel do administrador completo + auditoria | **feita (local, 02/12/2026)** |
| E10 | Finalização, documentação e revisão de segurança | **feita (local, 02/12/2026): este documento; publicação pendente** |

### Pendências de decisão
- Nenhuma no momento (Platina, entrega das recompensas físicas e painel do aparelho decididos em 01/12/2026).

## 5. Etapa 1 — o que foi feito

| Migration | O quê |
|-----------|-------|
| `20261130000186_iuser_timezone` | `_iuser_tz()` = America/Porto_Velho e `_iuser_day_start()`; as funções que usavam São Paulo para "o dia" passam a usar o fuso do iUser (as comunidades seguem com o fuso da própria cidade, de propósito). |
| `20261130000187_signup_device_limit` | `account_devices` (só o hash do código do aparelho), `signup_device_settings` (ligado, 1 conta por aparelho), gatilho `auth_users_device_guard` em `auth.users` (recusa a 2ª conta e não guarda o código na conta), `signup_device_allowed` (pergunta antes), `register_my_device` (ao entrar), `_same_device`. Isentos: aparelhos do dono do iUser e de Administradores. |
| `20261130000188_points_reversal_invite` | Estorno por lançamento negativo (`kind` award/reversal/restore, `base_ref`, `reason`): `_revoke_points`, `_restore_points`; gatilhos de estorno (pedido que sai de pago, disputa decidida com culpa, avaliação apagada, deixar de seguir, publicação/serviço apagado, moderação ocultar/restaurar). Convite ativo: `_award_invite_activity` na 1ª compra paga, corrida ou serviço concluído com outra pessoa, nunca no mesmo aparelho nem para o dono do iUser como convidador padrão; estorno do convite se a atividade cai. `get_my_points` desconta estornos. |
| `20261130000189_forum_release_3_0_38_conquistas` | Novidade 3.0.38 no Fórum. |

App: `src/lib/signupDevice.ts` (código do aparelho, `signUpWithDevice` nas 7 telas que criam conta, `registerMyDevice` no `ProfileContext`), aviso nas telas de cadastro, Termos e Privacidade atualizados, guia do Fórum.

Testes: `supabase/tests/conquistas_etapa1_scenarios.sql` (15 cenários, transação desfeita, só LOCAL). Rollbacks: `supabase/rollbacks/{points_reversal_invite,signup_device_limit,iuser_timezone}_rollback.sql` (nessa ordem).

**Limite honesto da regra do aparelho:** o código vive no aparelho; limpar os dados do navegador, aba anônima ou outro navegador geram código novo. É a 1ª barreira; a principal é o convite e os pontos só contarem com atividade real e com estorno.

## 6. Etapa 2 — o que foi feito

| Migration | O quê |
|-----------|-------|
| `20261130000190_xp_tracks` | `xp_tracks` (Comunidade, Comerciante, Motorista, Prestador, Recrutador). `point_events`/`point_rules` ganham `track` e `counts_person` (regra criada sem trilha herda a do evento). Cada lançamento guarda `track` e `counts_person` (estorno/devolução herdam do original). `profile_track_points` = XP por trilha; XP geral = soma. Os totais (pessoa e trilha) são mantidos por UM gatilho (`profile_points_events_totals`); as 3 funções do motor só lançam. Atividades novas (só daqui para frente): venda paga (Comerciante), corrida e entrega concluídas (Motorista), serviço concluído (Prestador), corrida como passageiro (Comunidade) — nunca com a própria conta nem no mesmo aparelho; estornam quando a atividade deixa de valer. As atividades profissionais NÃO entram nos pontos de pessoa (`profile_points.total`), porque o placar já conta vendas/corridas/serviços nas áreas do Outdoor: nada é contado duas vezes. `get_my_points` devolve `tracks` e `xp_total`. |
| `20261130000191_conquistas_admin` | `admin_conquistas_overview()` (só o serviço): pessoas e XP por trilha e números do aparelho, contados no banco. |
| `20261130000192_forum_release_3_0_39_trilhas` | Novidade 3.0.39 no Fórum. |

App: `src/modules/conquistas` (regras puras das trilhas, `npm run test:conquistas`, no CI), cartão "Suas trilhas" e "Como ganhar mais" por trilha em `MyPoints.tsx` (Convidados → Pontuação; sem a migration a tela fica como antes), Admin → Conquistas (`ConquistasSection.tsx`, rota `/api/admin/conquistas`: trilhas com ligar/desligar e o limite de contas por aparelho, tudo auditado em `admin_config_audit` scope `conquistas`).

Testes: `supabase/tests/conquistas_etapa2_scenarios.sql` (10 cenários) + os 16 da etapa 1; rollbacks (`xp_tracks`, depois os da etapa 1) testados em cadeia. Pontos e limites das atividades novas são PROPOSTA (Admin → Pontuação).

**Decisão técnica:** a atividade antiga (vendas, corridas, serviços de antes de 01/12/2026) NÃO virou XP — as trilhas profissionais começam do zero, para ninguém começar com XP de simulação ou de um tempo em que as regras eram outras. Dá para lançar o histórico depois, se o dono quiser.

## 7. Etapa 3 — patentes por trilha

| Migration | O quê |
|-----------|-------|
| `20261130000193_track_ranks` | `track_ranks` (Bronze, Prata, Ouro, Platina, Diamante por trilha, XP mínimo editável; PROPOSTA: consumidor 0/1.000/5.000/15.000/40.000; demais 0/100/500/1.500/4.000). Recrutador não tem patente por XP: a patente dele é a graduação. Platina entra na escada (`network_levels`) com comissão 65%, 18 indicados e **DESLIGADA** (ativar = decisão do dono, muda quem ganha 65%). Diamante passa para a ordem 6. `track_rank_info` (patente, próxima e quanto falta; interna, não liberada ao app) e `_rank_reached`. Bordas: `avatar_borders.required_track/required_rank` (um sem o outro não vale) e checagem em `_avatar_border_block_reason`. `get_my_points` traz a patente de cada trilha. `admin_conquistas_overview` traz as patentes. |
| `20261130000194_forum_release_3_0_40_patentes` | Novidade 3.0.40 no Fórum. |

App: `modules/conquistas` (patente da trilha, progresso até a próxima); "Suas trilhas" mostra a patente, o que falta e a barra da faixa; Admin → Conquistas edita o XP mínimo de cada patente (em ordem crescente, auditado); Admin → Bordas aceita trilha + patente exigidas (a lista mostra); rota `avatar-borders/save` e `list` aceitam os campos.

**Decisões pendentes:**
- **Critério da graduação:** continua por indicados diretos (não muda comissão de quem já está na escada). Para a patente Recrutador virar XP, é preciso decidir o critério novo e o que acontece com quem já tem graduação.
- **Ativar a Platina:** escolher o número de indicados (proposta 18) e confirmar o efeito na comissão.
- **Números de XP** das patentes: são propostas; o admin ajusta em Conquistas.

Testes: `supabase/tests/conquistas_etapa3_scenarios.sql` (10 cenários), `npm run test:conquistas` (9). Rollback: `supabase/rollbacks/track_ranks_rollback.sql` (testado: volta à etapa 2). Pré-existente, não criado aqui: 5 erros de lint em `AvatarBordersSection.tsx`.

## 8. Etapa 4 — graduação pelo XP do Recrutador (decisões de 01/12/2026)

| Migration | O quê |
|-----------|-------|
| `20261130000195_graduacao_por_xp` | `network_levels.min_track_xp` (Inicial 0, Bronze 1.000, Prata 2.000, Ouro 3.000, Platina 3.600, Diamante 4.000 = os limites antigos de indicados × 200 XP). A Platina fica LIGADA com 18 indicados e 65%. `_level_requirements_met` passa a exigir o XP do Recrutador (`_recruiter_xp`). Cada ponto do Recrutador recalcula a graduação na hora. A graduação só sobe (`highest_level_id`), como sempre. Recalcula quem tem XP ou indicados. `get_my_graduation` mostra o XP e o progresso por XP. `track_rank_info` (Recrutador) mostra o próximo nível e quanto falta. |
| `20261130000196_level_track_xp` | `admin_set_level_track_xp`: XP mínimo do nível, com as regras de ordem (Inicial = 0; cada nível entre o anterior e o próximo). Auditado. |
| `20261130000197_forum_release_3_0_41_graduacao` | Novidade 3.0.41 no Fórum. |

App: Admin → Graduação edita o XP do nível (o número de indicados vira só referência); "Minha graduação" mostra o XP do Recrutador e o que falta; o texto do painel e o guia explicam a regra.

**Como a migração mexe em quem já está na escada:** nada desce. Quem já chegou a um nível continua nele. O XP de Recrutador só vale para atividades reais (E1): um indicado sem atividade não dá XP, então não sobe de nível por ele. Quem tem XP suficiente para um nível que ainda não tinha sobe no recálculo.

Testes: `supabase/tests/conquistas_etapa4_scenarios.sql` (7 cenários, todos passaram) e as etapas 1 a 3 (16, 10, 10). Rollback: `supabase/rollbacks/graduacao_por_xp_rollback.sql` (testado; não desfaz as subidas já feitas). Rollback da 196: `level_track_xp_rollback.sql`.

## 9. Etapa 6 — medalhas, títulos e placas

| Migration | O quê |
|-----------|-------|
| `20261130000198_achievements` | `achievements` (catálogo: medalha, título ou placa; regra `track_xp` (XP da trilha ≥ valor), `action_count` (atividades que deram pontos ≥ valor) ou `manual`; placa física marcada). `profile_achievements` (concessão: origem regra ou admin; data de envio da placa). `profile_title_equipped` (o título que aparece). `_check_achievements` concede sozinho a cada lançamento do livro (gatilho), idempotente. **Conquistas são permanentes**: estorno não tira. Leitura: `get_profile_achievements` (pública, pelo @), `my_achievements`, `equip_title`. Admin: `admin_achievements_overview`, `admin_set_achievement`, `admin_grant_achievement`, `admin_revoke_achievement`, `admin_ship_plate` (cada uma auditada). Catálogo inicial: 6 medalhas, 4 títulos, 1 manual (Embaixador) e 2 placas físicas (propostas). |
| `20261130000199_achievements_pending_plates` | O resumo do admin traz TODAS as placas pendentes de envio. Concessão retroativa: quem já tinha atividade recebe o que as regras já permitem. |
| `20261130000200_forum_release_3_0_42_conquistas` | Novidade 3.0.42 no Fórum. |

App: `AchievementsShelf` (vitrine no perfil, abaixo do cabeçalho; o dono escolhe o título); Admin → Conquistas tem o cartão "Medalhas, títulos e placas" (ligar/desligar, conceder/tirar, marcar placa enviada). Módulo `modules/conquistas` (`shelfFromRow`, `titlesOf`).

Testes: `supabase/tests/conquistas_etapa6_scenarios.sql` (8 de 8) e as etapas 1 a 4 (16, 10, 10, 7). `npm run test:conquistas` (10). Rollbacks: `achievements_rollback.sql` (testado) e `achievements_pending_plates_rollback.sql`.

**Decisões técnicas:** conquistas não são tiradas por estorno (como as patentes). O título é escolhido pela pessoa, mas só entre os que ela tem. A vitrine pública não mostra a data de envio das placas.

**Pendências:** a E5 (missões unificadas) segue pendente. Os valores do catálogo são propostas: o admin ajusta e cria outras pelo banco, por enquanto (criação de conquista pela tela fica para a próxima).

## 10. Etapa 7 — temporadas e rankings por trilha

| Migration | O quê |
|-----------|-------|
| `20261130000201_seasons` | `seasons` (uma ativa por vez), `season_settings` (30 dias; 7 a 120), `season_track_points` (XP da temporada por pessoa e trilha), `season_results` (ranking final de cada trilha, guardado ao fechar). Cada lançamento guarda `season_id`; estorno/devolução herdam a temporada do original. Gatilho de totais soma no ranking da temporada. `_season_close` guarda o ranking e abre a próxima (o XP permanente não muda). `season_roll()` fecha a temporada vencida (job horário `season-roll`). Leitura pública: `get_season_ranking(trilha, n)` (nome, @, foto). Pessoa: `my_season_position`. Admin: `admin_season_overview`, `admin_season_length` (7 a 120 dias), `admin_season_restart` (auditado). |
| `20261130000202_forum_release_3_0_43_temporadas` | Novidade 3.0.43 no Fórum. |

App: `SeasonRankingCard` em "Minha pontuação" (top 10 por trilha e a sua posição); Admin → Conquistas tem o cartão "Temporadas e rankings" (temporada atual, duração, fechar agora, histórico).

**Decisão técnica:** a temporada 1 começa no momento da migração. As atividades antes disso ficam fora do ranking sazonal (o XP permanente conta tudo). Se você quiser que o histórico entre no ranking da temporada 1, dá para lançar depois.

Testes: `supabase/tests/conquistas_etapa7_scenarios.sql` (7 de 7) e as etapas 1, 2, 3, 4 e 6 (16, 10, 10, 7, 8). Rollback: `seasons_rollback.sql` (testado).

## 11. Etapa 8 — recompensas, orçamento, créditos promocionais e resgates

| Migration | O quê |
|-----------|-------|
| `20261130000203_rewards` | **Orçamento do dono** (`reward_budget_entries`, append-only: crédito, débito e devolução). Recompensas (`rewards`): `credito` (vira saldo promocional), `conquista` (dá uma conquista do catálogo) e `fisico` (pedido que a equipe entrega). Cada uma com custo, estoque, validade, uma por pessoa e condição (conquista exigida, trilha com XP mínimo). **Créditos promocionais** (`promo_credit_ledger`): saldo próprio, sem saque e sem transferência, fora de `wallet_transactions`. **Resgate** (`redeem_reward`): confere tudo sob trava (estoque, validade, orçamento, condição, uma por pessoa) e debita. **Físico cancelado** devolve o custo e o estoque. Admin (só o serviço, auditado): `admin_reward_overview`, `admin_budget_add`, `admin_reward_upsert`, `admin_redemption_status`. Catálogo inicial: crédito de R$ 5 (exige a 1ª compra) e camiseta (exige a 1ª venda, estoque 50, custo R$ 35). |
| `20261130000204_forum_release_3_0_44_recompensas` | Novidade 3.0.44 no Fórum. |

App: `RewardsCard` em "Minha pontuação" (saldo promocional, catálogo e resgate); Admin → Conquistas tem "Recompensas e orçamento" (saldo disponível, lançar orçamento, pausar, pedidos físicos para entregar ou cancelar).

**Decisões técnicas:** o dono é quem põe o orçamento (nada sai do bolso de ninguém). O crédito promocional nunca vira dinheiro. **Pendente:** o crédito promocional ainda NÃO é descontado automaticamente no pedido (liga no checkout em uma etapa própria, com o mesmo cuidado dos cartões do iUser). O endereço para entregar a camiseta ainda não está no painel (decidir de onde a equipe pega o endereço, que é dado privado).

Testes: `supabase/tests/conquistas_etapa8_scenarios.sql` (9 de 9) e as etapas 1, 2, 3, 4, 6 e 7 (16, 10, 10, 7, 8, 7). Rollback: `rewards_rollback.sql` (testado).

## 12. Etapa 9 — painel do administrador e auditoria

Admin → Conquistas agora mostra, numa tela só: **Resumo** (pessoas com XP, trilhas ligadas, conquistas dadas, placas a enviar, orçamento disponível, temporada atual); **Trilhas** (ligar/desligar); **Patentes** (XP mínimo editável); **Uma conta por aparelho**; **Medalhas, títulos e placas**; **Temporadas e rankings**; **Recompensas e orçamento**; e **Auditoria** (últimas mudanças de Conquistas e Graduação, com data e o que mudou). Tudo numa chamada de leitura (`action: 'panel'`), que evita a renovação de sessão em cadeia (causa do 403 que aparecia antes). Erro agora aparece como erro, com "Tentar de novo" (antes ficava escondido e dizia "não está neste banco").

**Ficou de fora desta etapa:** tela para criar conquista, trilha ou recompensa nova (hoje é pelo banco, com as mesmas regras), e a visão de "campanhas" como tela própria (as temporadas cumprem esse papel).

## 13. Etapa 10 — fechamento local

**Estado (02/12/2026, no banco local; nada publicado):**

| Etapa | Migrations | Cenários (banco local) | Estado |
|---|---|---|---|
| 1 Fuso, estorno, convite ativo, uma conta por aparelho | 186 a 189 | 16 de 16 | feita |
| 2 Trilhas e XP por trilha | 190 a 192 | 10 de 10 | feita |
| 3 Patentes por trilha, Platina, bordas por patente | 193 a 194 | 10 de 10 | feita |
| 4 Graduação pelo XP do Recrutador | 195 a 197 | 7 de 7 | feita |
| 5 Missões unificadas | — | — | **pendente** (pulada a pedido do dono) |
| 6 Medalhas, títulos e placas | 198 a 200 | 8 de 8 | feita |
| 7 Temporadas e rankings | 201 a 202 | 7 de 7 | feita |
| 8 Recompensas, orçamento e créditos | 203 a 204 | 9 de 9 | feita |
| 9 Painel e auditoria | (sem migration) | — | feita |
| 10 Fechamento | — | — | este documento |

Suítes do app: `test:conquistas` (10), `test:forum` (4), `test:points` (12), `test:outdoor` (7), `test:graduation` (9), `test:security-exposure` (7), `test:missions` (8), `test:safe-redirect` (2): todas passam. Typecheck limpo. Lint limpo nos arquivos desta frente, inclusive `AvatarBordersSection.tsx` e `GraduationSection.tsx`, que tinham erros antes.

**Revisão de segurança (conferida no banco e no código):**
- Todas as tabelas novas têm RLS e `REVOKE ALL` para `anon`/`authenticated`; leitura pública só onde é catálogo (`achievements`, `rewards`) ou pela função de vitrine.
- Toda escrita de pontos, XP, patentes, conquistas, orçamento, crédito e resgate passa por função de banco. O app não tem `INSERT` em nenhuma delas (testado nos cenários).
- Funções administrativas: só o serviço executa; a rota confere se é o administrador geral e pega o id do login, nunca do corpo.
- `track_rank_info`, `_recruiter_xp`, `_check_achievements` e as `admin_*` não são executáveis pelo app.
- Cada mudança do dono gera linha em `admin_config_audit` (escopos `conquistas` e `graduation`).

**Limites conhecidos (que valem a pena ler antes de publicar):**
1. **Atividades antigas não viraram XP.** As trilhas profissionais começam do zero, e a temporada 1 começa no dia da migração.
2. **A graduação subiu por XP.** A migração 195 recalcula quem já tem indicados ou XP. Nada desce, mas pode haver subidas, com mais comissão paga. Vale ver a contagem em produção antes de aplicar.
3. **Crédito promocional ainda não entra no checkout.** Ele aparece no saldo e pode ser resgatado, mas ainda não desconta pedido.
4. **Endereço para entregar placa e camiseta** ainda não tem origem definida (é dado privado).
5. **Medalhas não são tiradas por estorno**, como decidido para as patentes.
6. **Criar conquista, trilha ou recompensa nova** ainda é pelo banco.
7. **Ativar a Platina e mudar o critério da graduação** foram decisões do dono; se mudar de ideia, é uma migration nova.

**Ordem de publicação (quando você decidir):** primeiro o PR #115 (Participações, migration `...185`); depois o PR #116 com as migrations `...186` a `...204`, na ordem, **antes** do código. Os rollbacks estão em `supabase/rollbacks` e foram testados em cadeia. Não rodar `test:security-exposure:db` contra produção: ele usa `--linked`.
