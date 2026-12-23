# Flash: regras do ciclo de conteúdo (demonstração `/homepage/flashdemo`)

Data: 23/12/2026. Estado (23/12/2026): implementado na demo `/homepage/flashdemo` (tela `src/v4/screens/FlashCicloV4.tsx`).
- Regras no banco: `flash_cycle_slots` (ordem, título, motivo, tipo, ligada) e `flash_cycle_settings` (janela do autor, janela do item, mesmo tipo não seguido, pular posição vazia em silêncio). Leitura: `get_flash_cycle_config()`. Migration `20261230000200_flash_cycle_rules.sql`.
- Itens: `get_flash_cycle_items(tipo, limite, já_mostrados, loja_anterior)`. Migration `20261230000201_flash_cycle_items.sql`. Os "mais perto" (pessoa, loja, serviço, produto) usam `fetchNearest` (lib/radarNearest).
- Regras puras: `src/modules/flashCycle/domain.ts` (`npm run test:flash-cycle`, 9 casos).
- Social de loja (migração `20261230000202_flash_cycle_social.sql`): tabelas `store_follows`, `store_likes`, `store_comments` (sem acesso direto do app). Regras nas funções `store_set_like`, `store_set_follow`, `store_add_comment` (a loja não curte nem segue a si mesma; comentário de 1 a 300 caracteres; loja ativa e visível). Leitura: `get_store_social`, `get_store_comments`. Seguir loja é separado de seguir pessoa.
- O Flash é a posição 2 do ciclo (kind `flash`): flashes de quem está no iUser, com curtir (`flash_likes`) e comentar (funções do Flash). Sem mídia por enquanto (o card mostra o texto).
- Pendente para produção: as migrations `20261230000200`, `...201` e `...202`, pelo caminho aprovado (staging → main → workflow).

## Ordem do ciclo (15 posições, volta para o começo)

1. **Novidades da loja que segui** — a última novidade (`store_items`) de cada loja seguida.
2. **Novidades do perfil que segui** — a última novidade de pessoa seguida.
3. **Promoção** — `get_store_promotions`.
4. **Chegou agora** — `joined` (quem entrou no iUser).
5. **Loja que adicionou seu último item** — a loja cujo item mais recente foi adicionado agora.
6. **Último produto adicionado que não seja da loja mostrada na posição 5** — evita a mesma loja em duas posições seguidas.
7. **Publicação de perfil** — `person_post`.
8. **Publicação de loja** — `store_post`.
9. **Nova loja que se inscreveu e adicionou o primeiro produto** — loja criada recentemente com o primeiro produto publicado.
10. **Itens do Desapegando** — anúncios do Desapegando.
11. **Conteúdo digital** — `get_digital_showcase`.
12. **Pessoa mais próxima de mim** — `get_people_on_map`, com distância a partir do local da pessoa.
13. **Loja mais próxima de mim**.
14. **Serviço mais próximo de mim**.
15. **Produto mais próximo de mim**.

## Regras

- **Mesmo tipo não repete seguido.** Se o tipo da posição anterior for igual, a posição é pulada.
- **Filtro não repete no ciclo seguinte.** Cada filtro guarda o que já mostrou. No ciclo seguinte mostra outro item, até não ter mais nenhum.
- **Filtro esgotado:** a posição é pulada nos ciclos seguintes. Quando todos esgotam, o feed termina.
- **Item e autor:** continuam valendo o não repetir o mesmo item nas últimas 10 entradas e a mesma pessoa ou loja nas últimas 5.
- **Proximidade:** os filtros de "mais próximo" usam a localização da pessoa (GPS, se já permitido, ou o local salvo). Sem localização, a posição é pulada.
- **Cada cartão diz o motivo** (ex.: "Novidades da loja que você segue").

## Pontos em aberto

- Quais posições já têm fonte pronta e quais precisam de consulta nova no banco: "novidades de quem eu sigo", "nova loja com primeiro produto" e "loja que adicionou o último item".
- Confirmar a fonte de "Itens do Desapegando".
- Como o feed carrega: cada posição é uma fila própria, então a carga é por fila, não por página geral.
