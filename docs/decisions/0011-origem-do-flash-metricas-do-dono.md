# 0011 — De onde vêm as pessoas: origem do Flash e métricas do dono

Data: 19/12/2026. Status: aprovado pelo dono (decisões 1 a 4); em construção.

## O que é
Quando alguém toca num flash e depois abre a loja ou o perfil, adiciona algo ao carrinho ou faz um pedido, o banco guarda que aquilo veio do flash. Os painéis do dono mostram esses números.

## Decisões
1. **Com nome, nas visitas que já existem.** O flash entra na lista de visitantes do perfil e da loja ("veio pelo flash X"). Não é um painel novo.
2. **Quem não está logado conta** como "visitante não identificado", no total, sem nome.
3. **Origem de compra vale 7 dias.** Compra depois disso não é atribuída ao flash.
4. **Guarda tudo.** Os eventos brutos (cada visualização, cada toque, cada item no carrinho) não são apagados, para o dono ter métricas, dados e informações.

## Condições para lançar (decorrem da decisão 4)
- Termos de Uso e Privacidade dizem que a medição existe, para quê e por quanto tempo fica guardada.
- A pessoa pode **desligar** a medição no próprio perfil. Quando desligada, não gera mais eventos vinculados a ela.
- O dono só vê dados das próprias lojas, perfis e flashes (regra no banco, não só na tela).
- Não guarda localização mais precisa do que a que já existe no app.

## Não faz
- Não conta visita do próprio dono nem de robôs (limite por pessoa e por hora).
- Não mostra a lista de quem viu para outras pessoas.
