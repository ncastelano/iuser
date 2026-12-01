# Saneamento de órfãos (auditoria M9) — plano, sem executar

Data: 01/12/2026 · Banco: local (staging e produção ainda NÃO foram tocados) · Status: APROVADO pelo dono em 01/12. Feito no LOCAL (migration 20261130000181). Falta staging e produção pelo workflow.

Nenhuma linha é apagada ou alterada por este plano antes da aprovação. Cada etapa tem backup, contagem antes/depois e roteiro de volta.

## Diagnóstico (somente leitura, 01/12)

| Relação | Órfãos | Período | Pais ausentes | O que os dados mostram |
|---|---|---|---|---|
| `follows.following_id` → `profiles` | 452 | 13/01 a 18/10/2026 | 8 perfis | Todos os 452 apontam para 8 perfis que não existem mais (um deles com 96 seguidores). Os seguidores (`follower_id`) existem. |
| `product_reviews.order_id` → `orders` | 10.815 | 23/10 a 30/11/2026 | 10.814 pedidos | Os pedidos foram apagados (o app permite apagar pedido `pending` sem corrida). A avaliação do produto é pública e continua válida. Nenhum `order_items` restou para esses ids. |
| `delivery_proofs.order_id` → `orders` | 100 | 09/11/2026 | 100 pedidos | O valor NÃO é o id da corrida nem o pedido dela (0 de 100 batem). A corrida (`ride_id`) está íntegra (FK válida). O `order_id` está errado, não só solto. |

Achados relevantes:
- `delivery_proofs.ride_id` tem FK `ON DELETE CASCADE` para `ride_requests`, então a prova some junto com a corrida. As 100 corridas existem.
- Nenhum dos três casos tem órfão nas tabelas de pedido (`order_items`).
- `follows` sem o perfil seguido não tem uso: não há tela que consiga mostrar esses seguimentos.

## Decisões propostas (para aprovar)

1. **`product_reviews.order_id` → SET NULL (recomendado).** A avaliação é de um produto que continua no ar e de uma compra que existiu. Apagar 10.815 avaliações tiraria conteúdo público. Zerar a referência mantém a avaliação e deixa o vínculo honesto (sem pedido). Alternativa: apagar só as avaliações sem texto nem foto.
2. **`follows` → apagar os 452 seguimentos apontando para perfis inexistentes (recomendado).** Não há o que reatar; o perfil não existe mais. Antes, recalcular o contador de seguidores de quem seguia (se o app guarda contador).
3. **`delivery_proofs.order_id` → recalcular a partir da corrida (recomendado).** Para cada prova: `order_id := ride_requests.order_id` da corrida dela; se a corrida não tiver pedido (entrega sem pedido), `NULL`. Se o valor for `NULL` em todas, criar a FK com `SET NULL`. Não apagar prova de entrega: é evidência de disputa.

Peço sua confirmação das três opções. A única remoção de dado é a da opção 2, e é a única que apaga linha.

## Etapas (depois da aprovação)

1. **Backup antes de qualquer alteração.** Copiar as linhas afetadas para tabelas `saneamento_backup_<relação>_20261201` (ou exportar CSV). Confirmar a contagem.
2. **Dry-run em transação, com `ROLLBACK`**, mostrando a contagem que cada `UPDATE`/`DELETE` afetaria. Conferir com o número do diagnóstico.
3. **Aplicar em transação única por relação**, com `SET`/`DELETE` restritos a `WHERE` com a condição de órfão (`NOT EXISTS` no pai). Conferir a contagem depois (órfãos = 0).
4. **Criar a chave estrangeira** (com `NOT VALID` seguido de `VALIDATE`, para não travar a tabela de uma vez):
   - `follows.following_id` → `profiles(id)` `ON DELETE CASCADE`.
   - `product_reviews.order_id` → `orders(id)` `ON DELETE SET NULL`.
   - `delivery_proofs.order_id` → `orders(id)` `ON DELETE SET NULL`.
5. **Testes**: cenário que confirma órfão = 0 e que apagar pedido/perfil segue o `ON DELETE` escolhido; `npm run test:security-exposure` e a suíte de telas que mostram avaliação e prova.
6. **Rollback**: a chave é removida (`DROP CONSTRAINT`); os dados alterados voltam do backup da etapa 1.

## Riscos
- `follows`: a remoção é irreversível sem o backup. Por isso a etapa 1 é obrigatória.
- Produção: o saneamento só sai por migration pelo workflow aprovado (digitar `APLICAR` + revisor). Não rodar `UPDATE`/`DELETE` direto na produção.
- A prova de entrega é evidência de disputa: a recalculação do `order_id` não pode mudar o `ride_id`.

## Perguntas para você
1. Aprova as três decisões acima (avaliação mantida com `SET NULL`; apagar os 452 seguimentos; recalcular o `order_id` das provas pela corrida)?
2. Quer que eu escreva a migration de saneamento com as etapas 1 a 4 já prontas para o staging?

## Execução (01/12, local)

- Backups em `saneamento.*` (fora da API): 452 seguimentos, 10.815 referências de avaliação, 100 de prova.
- `follows`: 452 seguimentos apagados. Chave `following_id` → `profiles` com `ON DELETE CASCADE`.
- `product_reviews.order_id`: 10.815 zerados (avaliações mantidas: 12.546 no total, como antes). Chave com `ON DELETE SET NULL`.
- `delivery_proofs.order_id`: 100 zerados (provas mantidas: 1.688 no total). A coluna passou a aceitar nulo; a corrida dessas provas não tem pedido, então o recálculo deu nulo. Chave com `ON DELETE SET NULL` e índice.
- Cenários 4/4 OK. Teste de exposição 7/7 OK.
- Rollback: `supabase/rollbacks/orphans_cleanup_rollback.sql` (devolve os dados dos backups e o NOT NULL).

Pendências: staging, depois produção pelo workflow (digitar `APLICAR`, revisor), antes do código. Verificar se algum contador de seguidores precisa ser recalculado após os 452 seguimentos removidos.
