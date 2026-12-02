# iUser Conquistas — política de XP, frequência e catálogo de missões

**Status:** proposta para aprovação. Nada foi cadastrado no sistema.
**Escopo:** a E5 (missões unificadas). Este documento define a regra; o cadastro vem depois da sua aprovação.

---

## 1. O que já existe no iUser (verificado no banco local)

Antes de propor uma missão, confirmei se o evento real que a valida existe. Resultado:

| Ideia de missão | Evento real | Estado |
|---|---|---|
| Completar o perfil | nome, foto (`avatar_url`), descrição (`description`/`bio`), endereço (`address`) | **existe** |
| Primeira compra / compras em lojas distintas | `orders` (status `paid`, `buyer_id`, `store_id`) | **existe** (120 pessoas já têm 3+ lojas) |
| Nova compra em loja já usada | mesmo `orders` | **existe** (2.327 pares pessoa-loja com 2+ pedidos) |
| Avaliar pedidos | `product_reviews` | **existe** |
| Avaliações positivas | `product_reviews`, `ride_reviews`, `appointment_reviews` (nota) | **existe** |
| Favoritar 10 produtos | não há favorito de produto; só `order_favorites` (pedidos) e `likes` (publicações) | **NÃO existe** |
| Descobrir loja nova | `store_visits` (com `viewer_id`, quando logado) | **existe**, mas as visitas anônimas precisam ficar de fora |
| Mensagens em comunidades | `community_messages` (39 mil mensagens) | **existe** |
| Corrida como passageiro / motorista | `ride_requests` (`status`, `driver_id`, `requester_id`) | **existe** |
| Corrida sem cancelamento | `ride_requests.cancelled_by` | **existe** |
| Entrega de loja | `ride_requests` com `order_id` | **existe** |
| Documentos e veículo do motorista | `driver_vehicles`, `driver_pricing` | **existe** |
| Cadastrar produtos / oferta | `products` (inclui `compare_at_price` e `is_combo`) | **existe** |
| Horário de funcionamento | `stores.business_hours` | **existe** (confirmar se guarda a data da última edição) |
| Serviço publicado / concluído | `products` (`listing_type='service_offer'`), `appointments` (`status='completed'`) | **existe** |
| Avaliação de serviço | `appointment_reviews` | **existe** |
| Clientes recorrentes de serviço | `appointments` por `customer_id` | **existe** |
| Disponibilidade do prestador | `profiles.working_hours` | **existe** (confirmar o histórico de edição) |
| Convites e rede | `profiles.upline_id` e a regra `invite_signup` | **existe** (já dá 200 XP, ver seção 5) |
| Compartilhar **loja** | `share_count` só existe em `products` | **NÃO existe para loja** |
| Compartilhar **perfil profissional** | não há contador | **NÃO existe** |
| Responder pedidos de serviço | candidaturas existem, mas não confirmei a tabela de resposta | **a confirmar** |
| Ficar online por tempo | não há registro de tempo online | **NÃO existe** |
| Vitrine completa / banner da loja | não confirmei o campo de banner de loja | **a confirmar** |

**Resumo:** 18 das ideias têm evento real. 4 não existem (favoritar produto, compartilhar loja, tempo online, compartilhar perfil profissional) e 2 precisam de confirmação (responder pedidos de serviço e banner da vitrine).

---

## 2. Política de XP por dificuldade

Usei as suas faixas:

| Dificuldade | XP |
|---|---|
| Muito fácil | 10–25 |
| Fácil | 30–60 |
| Média | 70–120 |
| Difícil | 150–250 |
| Muito difícil | 300–500 |
| Lendária | 600–1.000 |

**Regras de frequência** (como você propôs):

| Tipo | Quantas vezes | Reinício |
|---|---|---|
| Inicial | 1 vez por conta | nunca |
| Diária | 1 por dia | meia-noite (horário de Porto Velho) |
| Semanal | 1 por semana | segunda-feira |
| Mensal | 1 por mês | dia 1 |
| Especial | conforme campanha | fim da campanha |
| Sazonal | conforme temporada | fim da temporada (30 dias) |
| Progressiva | uma recompensa por marco | não reinicia |
| Lendária | conforme regra específica | nunca |

**Teto diário de XP de missões repetíveis: 250 XP por trilha por dia** (sua proposta, sujeita a revisão). Missões iniciais, progressivas e lendárias não entram no teto, porque são uma vez só.

**Regra de ouro:** nenhuma missão dá XP por uma ação que já dá XP pela regra normal (ver seção 5).

---

## 3. Catálogo proposto (47 missões)

Você pediu até 250. Escrevi **47** com os 12 campos completos, porque cada missão precisa de uma validação própria no banco e escrever 250 sem revisão seria enchimento. Depois que você aprovar esta política, o restante das trilhas é a mesma conta, aplicada aos eventos da tabela da seção 1. Os campos: nome, trilha, dificuldade, XP, meta, período, quantas vezes, repetível, reinício, limite de XP, evento que valida e proteção.

### 3.1 Consumidor (Comunidade)

| # | Nome | Dif. | XP | Meta | Período | Vezes | Repetível | Reinício | Limite | Evento | Proteção |
|---|---|---|---|---|---|---|---|---|---|---|---|
| C1 | Complete seu perfil | Fácil | 40 | nome, foto, descrição e endereço | inicial | 1 | não | — | — | campos do perfil | foto não pode ser a padrão |
| C2 | Primeira compra | Muito fácil | 25 | 1 pedido pago | inicial | 1 | não | — | — | `orders` paid | loja de outra pessoa |
| C3 | Compre em 3 lojas | Fácil | 50 | 3 lojas diferentes | inicial | 1 | não | — | — | `orders` paid por loja | lojas de donos diferentes |
| C4 | Avalie 5 pedidos | Fácil | 50 | 5 avaliações de pedidos pagos | inicial | 1 | não | — | — | `product_reviews` | 1 por pedido; pedido estornado não conta |
| C5 | Nova compra na mesma loja | Fácil | 40 | 1 pedido pago em loja já usada | mensal | 1 | sim | dia 1 | 40/mês | `orders` paid | 24 h entre pedidos |
| C6 | Descubra uma loja nova | Muito fácil | 20 | 1 loja nunca visitada | semanal | 1 | sim | segunda | 20/semana | `store_visits` logado | só loja ativa; visita anônima não conta |
| C7 | Converse em comunidades | Fácil | 30 | 5 mensagens | semanal | 1 | sim | segunda | 30/semana | `community_messages` | máx. 3 por dia; mínimo 10 caracteres |
| C8 | Corrida como passageiro | Fácil | 40 | 1 corrida concluída | semanal | 1 | sim | segunda | 40/semana | `ride_requests` completed | motorista de outra conta e aparelho |
| C9 | Compra do mês | Média | 80 | 1 pedido pago | mensal | 1 | sim | dia 1 | 80/mês | `orders` paid | conta e aparelho distintos do vendedor |
| C10 | Favorite 3 pedidos | Muito fácil | 20 | 3 pedidos favoritados | inicial | 1 | não | — | — | `order_favorites` | — (substitui "favorite 10 produtos", que não existe) |
| C11 | Compre em 20 lojas | Lendária | 600 | 20 lojas diferentes | inicial | 1 | não | — | — | `orders` paid | mesma regra de C3 |

### 3.2 Comerciante

| # | Nome | Dif. | XP | Meta | Período | Vezes | Repetível | Reinício | Limite | Evento | Proteção |
|---|---|---|---|---|---|---|---|---|---|---|---|
| M1 | Cadastre 5 produtos | Fácil | 50 | 5 produtos ativos | inicial | 1 | não | — | — | `products` da loja | foto real; nome não repetido |
| M2 | Primeira oferta | Muito fácil | 20 | 1 produto com preço promocional | inicial | 1 | não | — | — | `products` (`compare_at_price`) | preço real |
| M3 | Conclua 5 pedidos | Média | 100 | 5 vendas pagas | inicial | 1 | não | — | — | `orders` paid | comprador diferente do dono e do aparelho |
| M4 | Primeiro cliente recorrente | Média | 100 | 1 cliente com 2+ pedidos pagos | inicial | 1 | não | — | — | `orders` por comprador | comprador de outro aparelho |
| M5 | 5 avaliações positivas | Média | 120 | 5 avaliações de 4 ou 5 estrelas | inicial | 1 | não | — | — | `product_reviews` | 1 por comprador e produto; o dono não conta |
| M6 | Complete sua vitrine | Fácil | 40 | logo, descrição de 20+ letras e horário | inicial | 1 | não | — | — | campos da loja | — |
| M7 | Atualize o horário | Muito fácil | 15 | horário mudou de fato | mensal | 1 | sim | dia 1 | 15/mês | `business_hours` | só conta se o horário for diferente |
| M8 | Venda do dia | Muito fácil | 15 | 1 pedido pago no dia | diária | 1 | sim | meia-noite | 15/dia | `orders` paid | fuso de Porto Velho |
| M9 | Venda da semana | Média | 120 | 10 pedidos pagos | semanal | 1 | sim | segunda | 120/semana | `orders` paid | — |
| M10 | Venda do mês | Difícil | 250 | 50 pedidos pagos | mensal | 1 | sim | dia 1 | 250/mês | `orders` paid | — |
| M11 | Divulgue sua loja | Muito fácil | 20 | 3 compartilhamentos da loja | semanal | 1 | sim | segunda | 20/semana | **não existe para loja** | 1 por pessoa por dia |
| M12 | 100 vendas | Lendária | 800 | 100 pedidos pagos | inicial | 1 | não | — | — | `orders` paid | — |

### 3.3 Motorista

| # | Nome | Dif. | XP | Meta | Período | Vezes | Repetível | Reinício | Limite | Evento | Proteção |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D1 | Primeira corrida ou entrega | Muito fácil | 25 | 1 concluída | inicial | 1 | não | — | — | `ride_requests` completed (motorista) | chegada confirmada perto do destino |
| D2 | 10 corridas sem cancelar | Difícil | 200 | 10 concluídas e 0 canceladas por você | inicial | 1 | não | — | — | `ride_requests.cancelled_by` | — |
| D3 | 5 corridas na semana | Média | 100 | 5 concluídas | semanal | 1 | sim | segunda | 100/semana | `ride_requests` completed | — |
| D4 | 20 entregas no mês | Difícil | 250 | 20 entregas de loja | mensal | 1 | sim | dia 1 | 250/mês | entrega concluída com prova | prova de entrega obrigatória |
| D5 | 5 avaliações positivas | Média | 100 | 5 avaliações de 4 ou 5 estrelas | inicial | 1 | não | — | — | `ride_reviews` | de passageiros diferentes |
| D6 | Complete seu perfil de motorista | Fácil | 50 | selfie, veículo e chave Pix | inicial | 1 | não | — | — | cadastro do motorista | — |
| D7 | Atualize o veículo | Muito fácil | 15 | foto do veículo trocada | mensal | 1 | sim | dia 1 | 15/mês | `driver_vehicles` (foto nova) | foto precisa ser diferente (não basta salvar) |
| D8 | 40 corridas no mês | Difícil | 250 | 40 concluídas | mensal | 1 | sim | dia 1 | 250/mês | `ride_requests` completed | — |
| D9 | 300 corridas | Lendária | 1.000 | 300 concluídas | inicial | 1 | não | — | — | `ride_requests` completed | — |

### 3.4 Prestador de serviços

| # | Nome | Dif. | XP | Meta | Período | Vezes | Repetível | Reinício | Limite | Evento | Proteção |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1 | Primeiro serviço | Muito fácil | 20 | 1 serviço publicado com descrição | inicial | 1 | não | — | — | `products` (service_offer) | — |
| P2 | 5 serviços concluídos | Média | 120 | 5 agendamentos concluídos | inicial | 1 | não | — | — | `appointments` completed | cliente diferente do prestador |
| P3 | 5 avaliações positivas | Média | 120 | 5 avaliações de 4 ou 5 estrelas | inicial | 1 | não | — | — | `appointment_reviews` | clientes diferentes |
| P4 | 3 clientes recorrentes | Difícil | 200 | 3 clientes com 2+ serviços | inicial | 1 | não | — | — | `appointments` por cliente | — |
| P5 | Atualize a disponibilidade | Muito fácil | 15 | horário mudou de fato | mensal | 1 | sim | dia 1 | 15/mês | `profiles.working_hours` | — |
| P6 | 10 serviços no mês | Difícil | 220 | 10 concluídos | mensal | 1 | sim | dia 1 | 220/mês | `appointments` completed | — |
| P7 | Responda 5 pedidos na semana | Média | 80 | 5 respostas a pedidos de serviço | semanal | 1 | sim | segunda | 80/semana | **a confirmar** | — |
| P8 | 100 serviços | Lendária | 800 | 100 concluídos | inicial | 1 | não | — | — | `appointments` completed | — |

### 3.5 Recrutador

| # | Nome | Dif. | XP | Meta | Período | Vezes | Repetível | Reinício | Limite | Evento | Proteção |
|---|---|---|---|---|---|---|---|---|---|---|---|
| R1 | Primeiro convite | Muito fácil | 20 | 1 convidado com 1ª atividade | inicial | 1 | não | — | — | `invite_signup` | **duplica a regra de 200 XP** (ver seção 5) |
| R2 | Convide 5 pessoas | Fácil | 60 | 5 convidados ativos | inicial | 1 | não | — | — | `invite_signup` | mesma observação |
| R3 | Ative 3 comerciantes | Média | 150 | 3 convidados com loja ativa e 1 venda | inicial | 1 | não | — | — | `stores` dos convidados | loja de aparelho diferente |
| R4 | Ajude um recrutador | Média | 100 | 1 convidado que também convidou alguém | inicial | 1 | não | — | — | `upline_id` em cadeia | — |
| R5 | Rede de 10 ativos | Difícil | 250 | 10 convidados com atividade | inicial | 1 | não | — | — | `invite_signup` | mesma observação de R1 |
| R6 | 3 convidados no mês | Média | 120 | 3 convidados com 1ª atividade no mês | mensal | 1 | sim | dia 1 | 120/mês | `invite_signup` | conta e aparelho distintos |
| R7 | 50 ativos | Lendária | 1.000 | 50 convidados com atividade | inicial | 1 | não | — | — | `invite_signup` | — |

**Missões sem evento (não entram até existir o evento):** C10 usa favoritos de pedido, e M11 e P7 dependem de evento que ainda não existe ou não foi confirmado. "Favoritar 10 produtos", "Divulgar perfil profissional", "Ficar online" e "Vitrine com banner" ficam de fora desta lista.

---

## 4. Simulação de progressão

Rodei a simulação de 3 anos por trilha e perfil, com o script `scratchpad/simulacao_xp.py`. Ela usa **só as missões do catálogo** (não as ações que já dão XP), o teto de 250 por dia, e as patentes que você propôs. Premissas:

- **Ativo:** faz as repetíveis em 90% dos dias elegíveis; as missões iniciais em 30 dias.
- **Moderado:** 40% dos dias de diárias, 60% das semanais, 70% das mensais; iniciais em 60 dias.
- **Ocasional:** 10%, 25% e 30%; iniciais em 120 dias.

Patentes (suas): Bronze 0 · Prata 500 · Ouro 1.500 · Platina 3.500 · Diamante 7.000.

| Trilha | Perfil | Prata | Ouro | Platina | Diamante |
|---|---|---|---|---|---|
| Consumidor | ativo | dia 28 | dia 84 | dia 203 | dia 406 |
| Consumidor | moderado | dia 40 | dia 120 | dia 315 | dia 690 |
| Consumidor | ocasional | dia 77 | dia 240 | dia 630 | não chega em 3 anos |
| Comerciante | ativo | dia 14 | dia 30 | dia 84 | dia 175 |
| Comerciante | moderado | dia 30 | dia 66 | dia 177 | dia 350 |
| Comerciante | ocasional | dia 66 | dia 120 | dia 300 | dia 602 |
| Motorista | ativo | dia 19 | dia 49 | dia 119 | dia 245 |
| Motorista | moderado | dia 30 | dia 70 | dia 180 | dia 360 |
| Motorista | ocasional | dia 35 | dia 119 | dia 406 | dia 750 |
| Prestador | ativo | dia 21 | dia 60 | dia 168 | dia 357 |
| Prestador | moderado | dia 49 | dia 90 | dia 240 | dia 553 |
| Prestador | ocasional | dia 60 | dia 105 | dia 660 | não chega em 3 anos |
| Recrutador | ativo | dia 18 | dia 240 | dia 750 | não chega |
| Recrutador | moderado | dia 42 | dia 600 | não chega | não chega |
| Recrutador | ocasional | dia 116 | dia 990 | não chega | não chega |

**O que a simulação mostra:**
- **Comerciante e Motorista são a trilha mais rápida:** a venda do mês (250 XP) e a entrega do mês pesam muito. Quem vende pouco, mas com constância, chega ao Diamante em um ano.
- **Recrutador é a trilha mais lenta,** porque depende de convidados com atividade real. Para quem não tem rede, o Diamante não chega. É coerente com a graduação, mas vale saber antes de anunciar.
- **Consumidor fica no meio** e depende de compras frequentes.
- **Patente Bronze vem no dia 1 nas trilhas,** porque as missões iniciais já cobrem o começo. Se a Bronze deveria exigir algum esforço, é preciso subir o piso (ver decisão 3).

---

## 5. Duplicidade com as regras que já existem

Esta é a parte mais importante da política. Hoje, estas ações **já dão XP**:

| Ação | XP já dado hoje | Missão que se sobrepõe |
|---|---|---|
| Convidar alguém que faz a 1ª atividade | 200 XP em Recrutador | R1, R2, R5, R6, R7 |
| Concluir compra | 100 pts de pessoa | C2, C3 |
| Publicar serviço | 20 XP em Prestador | P1 |
| Publicar imagem | 5 pts | — |
| Avaliar compra | 50 pts | C4 |
| Concluir corrida (motorista) | 20 XP em Motorista | D1, D3, D8 |
| Venda paga | 20 XP em Comerciante | M1, M3, M8 |
| Serviço concluído | 30 XP em Prestador | P2, P6 |

**Proposta:** as missões desta lista **não dão XP de novo** pela mesma atividade. Elas somam **bônus** para o marco (por exemplo, "5 vendas" dá um bônus além do XP de cada venda). Isso evita que a missão e a regra normal contem a mesma ação duas vezes. A alternativa é reduzir a regra normal; é mais limpo, mas muda o XP que as pessoas já têm.

---

## 6. Como o sistema pode ser explorado

Para cada risco, a proteção que proponho:

| Exploração | Por que funcionaria | Proteção proposta |
|---|---|---|
| **Pedido falso entre contas próprias** (C5, C9, M3, M4) | o pagamento é declarado (Pix), não confirmado pelo banco | conta e aparelho distintos; 24 h entre pedidos; valor mínimo; limite de 1 por dia |
| **Corridas combinadas** (C8, D1, D3, D8) | a mesma pessoa pode ser passageiro e motorista com duas contas | aparelho distinto (já existe para convites); corrida só conta com chegada perto do destino |
| **Avaliações falsas** (M5, D5, P3) | uma conta cria várias avaliações de 5 estrelas | 1 por comprador e produto; aparelho distinto; o dono não conta |
| **Mensagens em comunidade** (C7) | enviar "oi" repetidamente | mínimo de caracteres; máximo de 3 por dia; mensagens apagadas não contam |
| **Visitas a lojas** (C6) | recarregar a página | só visita logada; uma loja por dia conta |
| **Edição sem mudança** (D7, M7, P5) | salvar sem trocar nada | conta só se o dado mudou de fato (comparar com o valor anterior) |
| **Convites em massa** (R1–R7) | criar contas falsas | já existe: 1 conta por aparelho e XP só com atividade real. Falta: exigir telefone verificado. |
| **Online sem trabalhar** | ficar com o app aberto | não entra (o evento não existe) |
| **Temporada e multi-conta** | duas contas correndo no ranking | o mesmo aparelho bloqueia; o ranking só mostra quem tem atividade real |
| **Compartilhamento em massa** (M11) | compartilhar para si mesmo | limite de 1 por pessoa por dia; não conta o próprio link |

**O risco que nenhuma regra resolve sozinha:** pedido pago por declaração. Enquanto o iUser não confirmar o pagamento (a Asaas, hoje, só faz o plano), as missões que dependem de venda ou compra podem ser inflacionadas por quem controla duas contas. A proteção principal é aparelho distinto e valor mínimo; a definitiva é confirmar o pagamento pelo banco.

---

## 7. Decisões que preciso de você

1. **Patentes:** você propôs Bronze 0–499, Prata 500–1.499, Ouro 1.500–3.499, Platina 3.500–6.999 e Diamante 7.000+. O sistema tem hoje Bronze 0, Prata 1.000, Ouro 5.000, Platina 15.000 e Diamante 40.000 em Comunidade, e 0, 100, 500, 1.500, 4.000 nas outras. **Qual você quer?** Se for a sua, faço a troca.
2. **Duplicidade:** as missões dão **bônus** (recomendado) ou eu reduzo o XP da regra normal? A segunda opção mexe no XP que as pessoas já têm.
3. **Piso de Bronze:** hoje Bronze começa em 0 e a pessoa chega nela no primeiro dia. Quer que Bronze exija algum XP (por exemplo, 100)?
4. **Favoritar produto:** não existe. Quer que eu crie (com a regra de favorito de produto) ou fico com "favoritar pedido" (C10)?
5. **Compartilhar loja e perfil profissional:** quer que eu crie o contador? Hoje só existe para produto.
6. **Tempo online:** quer que eu crie o registro de tempo online ou tiro essa missão?
7. **Teto de 250 XP por dia:** mantém, ou sobe para 300?
8. **Catálogo completo:** aprovando esta política, eu escrevo as missões que faltam (até 250) já com a validação de cada uma no banco. Você prefere revisar as 47 antes?

---

## 8. Próximos passos depois da sua aprovação

1. Você responde as 8 decisões.
2. Eu ajusto a política e escrevo o restante do catálogo.
3. Cadastro das missões no banco (tabela, status de publicação, validação por evento e teto diário), com cenários de teste e reversão, como nas etapas anteriores.
4. Teste no local, depois staging e produção, como combinado.

*Simulação e script: rodáveis com `python3 scratchpad/simulacao_xp.py`. Números de progressão dependem das premissas da seção 4.*

---

## 9. Decisões de 02/12/2026 (aplicadas)

| # | Decisão | Como ficou |
|---|---|---|
| 1 | Escolher a melhor patente | **Uma escala só para as quatro trilhas:** Bronze 0–499 · Prata 500–1.499 · Ouro 1.500–3.499 · Platina 3.500–6.999 · Diamante 7.000+. Aplicada na migration `20261130000205`. Títulos e placas ligados a patente acompanham. **Pendente:** a trilha Recrutador ainda usa a graduação (seis níveis); a conversão para as cinco faixas encosta na comissão, então vai para você decidir. |
| 2 | Bônus (não XP extra) | Missões que repetem uma ação com XP normal **somam bônus de marco**, sem contar a ação de novo. |
| 3 | Piso de Bronze | **Não.** Bronze começa em 0. |
| 4 | Favoritar | **Criado** para produto e para motorista (`product_favorites`, `driver_favorites`, funções `toggle_product_favorite` e `toggle_driver_favorite`, com `my_favorites`). Missões novas: **C12 Favorite 10 produtos** (Fácil, 60 XP, inicial) e **C13 Favorite 3 motoristas** (Muito fácil, 25 XP, inicial). |
| 5 | Contador de compartilhamento | **Já existe** para loja (`stores.share_count`) e perfil (`profiles.share_count`), com limite de uma contagem por dia por pessoa e item. Não precisou criar. Missões: **M11 Divulgue sua loja** (já possível) e **P9 Divulgue seu perfil profissional** (Muito fácil, 20 XP, 3 compartilhamentos por semana). |
| 6 | Tempo online | **Registrado** (`driver_online_minutes`, função `record_driver_online`: 4 minutos por batida, no máximo uma batida a cada 4 minutos, só com modo motorista ligado). Missão nova: **D10 Fique online 4 horas** (diária, Média, 40 XP por dia, uma vez por dia). |
| 7 | Teto diário | **Sobe para 300 XP por trilha por dia.** Não afeta nada, porque o motor de missões ainda não foi criado. |
| 8 | Revisão do catálogo | Não é preciso revisar. O restante do catálogo (até 250) segue a mesma regra e será escrito depois. |

**Catálogo:** são agora **50 missões** (as 47 da seção 3 mais C12, C13 e D10), mais P9.

**Ainda não feito (interface):** o coração de favorito nas telas de produto e de motorista ainda não foi colocado; as funções estão prontas. O registro de tempo online também precisa do app chamar `record_driver_online` com o modo motorista ligado.

**Testes:** `supabase/tests/missoes_base_scenarios.sql` (6 de 6) e as etapas 1 a 4, 6, 7 e 8 passaram depois da troca de faixas. Duas expectativas antigas foram atualizadas (etapa 3 e etapa 6), porque testavam os números antigos.

## 10. Graduação unificada com as patentes (02/12/2026, migration `20261130000206`)

Uma escala só: **Bronze · Prata · Ouro · Platina · Diamante**. O "Inicial" deixou de ser um nível: virou o Bronze (entrada).

| Patente | XP (trilha Recrutador) | Comissão |
|---|---|---|
| Bronze | 0–499 | 40% |
| Prata | 500–1.499 | 55% |
| Ouro | 1.500–3.499 | 60% |
| Platina | 3.500–6.999 | 65% |
| Diamante | 7.000+ | 70% |

**Efeito na comissão:** hoje 179 pessoas estavam no Inicial (40%) e continuam em 40%. Uma pessoa estava no Bronze de 50% e passa para 40%. Ninguém subiu agora: quem já tem XP suficiente sobe no próximo ponto recebido.

**Pessoa que já tinha 1.600 XP de Recrutador:** passará para Ouro no próximo ponto (a faixa de Ouro começa em 1.500).

## 11. Motor de missões (02/12/2026, migration `20261130000207`)

Implementado como o catálogo da seção 3 mais C12, C13, D10 e P9 (51 missões). **42 ativas**; **9 inativas** até existir a evidência: C1 (foto padrão), C10 (favorito de pedido), M7 e P5 (histórico de horário e disponibilidade), M11 e P9 (compartilhamento por semana: o contador é acumulado), P7 (evento de resposta), D7 (histórico de foto do veículo) e R6 (data da primeira atividade do convidado).

**Como funciona:** cada missão tem uma métrica no banco (`_mission_metric`), calculada na janela do período em horário de Porto Velho. Quando a meta é atingida, a conquista entra em `mission_completions` (uma por missão e período) e o XP sai pelo motor de pontos, com a regra `mis_<código>` e `counts_person` falso (é XP de trilha, não de pessoa). Estornar a ação não tira a conquista.

**Teto:** missões repetíveis (diária, semanal, mensal) somam no máximo **300 XP por trilha por dia**. Quem passaria do teto não ganha agora; a missão fica pendente até o próximo dia, se o período ainda estiver aberto.

**Desvios conscientes da seção 2 e 5:**
- Bônus, não XP extra: a ação que alimenta a missão continua dando o XP normal da regra de pontos. R1, R2 e R5 contam convidados ativos e, pela decisão 2, o bônus de marco é aceito como está.
- D2 e D4: D2 conta cancelamento do motorista (`cancelled_by = 'driver'`). D4 não exige a prova de entrega, porque ela não existe neste ramo.
- C7 aplica o limite de 3 mensagens por dia e o mínimo de 10 letras, como a política pede.
- Verificação: o app chama `check_my_missions()`; o agendamento `missions-evaluate` roda a cada 15 min para quem teve atividade nos últimos 2 dias.

**Ainda não:** tela das missões no app, coração de favorito nas telas de produto e motorista, a missão de loja (`store_missions`) migrada para a trilha Comerciante, e as missões inativas acima.
