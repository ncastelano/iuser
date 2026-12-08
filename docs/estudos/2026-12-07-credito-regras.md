# Crédito promocional e rede: regras aprovadas (07/12/2026)

Documento de referência das regras aprovadas com o dono. Valores em reais. Quando o código divergir daqui, este documento vale e o código é corrigido.

## 1. Os quatro blocos da tela (Convidados e painel do perfil)

1. **Saldo (resgatável).** Acumula de um mês para o outro. Sai por Pix a partir de R$ 100. Só recebe o que é de "saldo direto" (seção 2).
2. **Neste mês (potencial).** O que a pessoa ainda pode ganhar até o fim do mês, dentro dos tetos. Zera no fim do mês se não for conquistado. Só conta o que é de "neste mês" (seção 2).
3. **Missões.** Só as que pagam crédito. Cada uma mostra valor, limite e estado (feita, em andamento ou bloqueada pelo limite). Fica perto do saldo.
4. **Pontuação.** Pontos do Outdoor e a posição da pessoa, com as ações que só dão pontos (ex.: publicar Flash, seguir pessoas). Fica perto da pontuação.
5. **Minha rede.** Árvore de **um nível**: quem a pessoa convidou diretamente, com loja, veículo ou serviço de cada um, o valor que cada um rendeu e um selo com quantas pessoas cada convidado trouxe. Sem nomes de segundo nível.

## 2. Dois tipos de crédito

- **Saldo direto (acumula, sem teto mensal).** Ações que acontecem uma vez: indicação de pessoa, indicação de loja, indicação de motorista, indicação de serviço, cadastro de veículo, cadastro de loja, primeira venda da loja e marcos de vendas. Vai direto para o saldo e **não entra** no "Neste mês".
- **Neste mês (com teto).** Ações que podem se repetir no mês: cliente trazido (uma vez por cliente) e, no futuro, missões recorrentes. Entra no "Neste mês" e segue os tetos.

## 3. Missões que pagam crédito

| Missão | Vale | Tipo | Limite |
|---|---|---|---|
| Cadastro do veículo (selfie, foto do carro e chave Pix) | R$ 10 | saldo direto | uma vez por pessoa |
| Cadastro da loja completo | R$ 10 | saldo direto | uma vez por loja |
| Pessoa indicada (cadastro, 1ª compra ou corrida e 2 missões de pontuação) | R$ 2 | saldo direto | uma vez por pessoa indicada |
| Motorista indicado (1ª corrida com veículo aprovado) | R$ 2 | saldo direto | uma vez por pessoa indicada |
| Serviço indicado (1ª contratação paga) | R$ 2 | saldo direto | uma vez por pessoa indicada |
| Loja indicada (cadastro e 1ª venda) | R$ 2 | saldo direto | uma vez por loja indicada |
| Primeira venda da loja pelo iUser | R$ 5 | saldo direto | uma vez por loja |
| Marco de 10 pedidos pagos | R$ 2 | saldo direto | uma vez por loja |
| Marco de 50 pedidos pagos | R$ 5 | saldo direto | uma vez por loja |
| Marco de 100 pedidos pagos | R$ 10 | saldo direto | uma vez por loja |
| Cliente trazido (1ª compra ou corrida de R$ 20 ou mais) | R$ 2 | neste mês | uma vez por cliente |

Pessoa indicada precisa de 2 das missões de pontuação: descrição no perfil, seguir 3 perfis ou lojas, avaliar uma compra ou serviço, publicar um Flash. Essas quatro **não pagam crédito**: aparecem na Pontuação.

## 4. Teto diário (muda por tipo de pessoa)

O teto é da pessoa que **recebe**, não de quem ela convidou. Ele depende do que a pessoa faz de verdade no iUser.

| Tipo | Base por dia | Sobe com | Teto máximo |
|---|---|---|---|
| Só indica (sem loja, veículo ou serviço) | R$ 10 | nada | R$ 10 |
| Motorista | R$ 10 | + R$ 2 por corrida concluída no dia | R$ 50 |
| Prestador de serviço | R$ 10 | + R$ 5 por contratação paga no dia | R$ 50 |
| Loja | R$ 20 | faixas de vendas pagas no mês: até 10 pedidos = R$ 20; de 10 a 50 = R$ 35; acima de 50 = R$ 50 | R$ 50 |

Regras do teto diário:
- O teto máximo global é **R$ 50 por dia**, para todos.
- O que passa do teto **é perdido**: não fica guardado para o dia seguinte.
- Quem atinge o teto vê no card de missões a mensagem "você já atingiu o limite de hoje".
- Os limites ficam no banco, editáveis no Admin.

## 5. Teto mensal (revisado em 08/12/2026)

- **R$ 2 por pessoa por mês**, somando só as ações que se repetem (regras com `credit_earning_rules.recurring = true`; hoje: cliente trazido). Missões do dia e as demais que se repetem entram aqui também.
- Cadastros e marcos (saldo direto) **não** entram nesse teto.
- O mês é o calendário, em America/Porto_Velho.

## 5b. Sustentabilidade (08/12/2026)

- **Fundo de missões:** `credit_settings.fund_percent_bp` (padrão 20%) da **receita líquida** de cada plano pago (pagamento − comissão de indicação) vai automaticamente para o orçamento de recompensas. Sem indicador, a líquida é o pagamento inteiro. Reentrega do mesmo pagamento não funda de novo.
- **Trava:** quando o orçamento acaba, o ganho para (`budget_empty`). O caixa do programa nunca fica negativo por missões.
- **Comissões da graduação:** Bronze 25%, Prata 30%, Ouro 35%, Platina 40%, Diamante 45% (migration `20261130000232`). Valem para pagamentos novos; cada comissão congela a taxa no momento do registro.
- **Painel:** Admin → Crédito promocional mostra o caixa do mês (receita, comissões, líquida, fundo, gasto e sobra) e tem um simulador de caixa (pessoas ativas, % pagantes, preço, comissão média, % que chega ao teto). Função pura: `src/modules/credit-sim/fund.ts`, teste `npm run test:credit-fund`.
- **Conta de referência:** com 100 pessoas ativas, 10% pagantes de R$ 100, comissão média de 25%, fundo de 20% e teto de R$ 2 com 60% de adesão, o fundo gera ~R$ 150 e as missões custam ~R$ 120. São necessários 8 pagantes para o fundo cobrir o teto.
- **Consequência a acompanhar:** com teto de R$ 2 por mês, "cliente trazido" (R$ 2) paga uma vez por mês por pessoa.

## 6. Pontuação (Outdoor)

Ações que só dão pontos, sem crédito: publicar Flash, seguir pessoas ou lojas, avaliar compra ou serviço. A pontuação segue o motor atual do Outdoor (`point_rules`, `outdoor_rules`). A seção mostra os pontos por área e a posição da pessoa.

## 7. Itens a construir (depois de aprovado)

1. Separar o crédito em "saldo direto" e "neste mês" no banco (nova coluna de tipo na regra).
2. Teto diário calculado por tipo de pessoa (base + sobe com atividade do dia ou com a faixa de vendas da loja), com o máximo de R$ 50.
3. Estado da pessoa no teto: "atingiu o limite de hoje" e "neste mês: disponível" no card.
4. Card de missões e pontuação separados, com estado de cada missão.
5. Árvore de um nível na "Minha rede", com o selo de quantas pessoas cada convidado trouxe.
6. Testes de cenário no banco para cada tipo de teto e para a separação saldo direto x neste mês.
