# Cobranças, recompensas e planos: como cada real é dividido (08/12/2026)

Estudo para decisão do dono. Nada aqui está implementado. Valores em reais.

## 1. Regra de ouro: cada real é dividido uma vez, e os caixas não se misturam

- **Venda de plano** (Pré, Loja, Motorista, Prestador, Recrutador, Combo): o valor do plano é dividido em comissão, fundo e operação.
- **Taxa por uso** (Pós-pago): cada taxa é dividida entre a recompensa da ação e a operação.
- **Fundo** (crédito promocional e recompensa do Pré) é alimentado **só** por venda de plano.
- **Recompensa do Pós** é alimentada **só** pelas taxas do Pós.
- A taxa do Pós nunca alimenta o fundo, e a venda de plano nunca paga a recompensa do Pós. Assim um fluxo não sai do outro.

## 2. Pós-pago: taxa de R$ 0,50 por uso

- **Recompensa da pessoa: R$ 0,10 fixo por ação**, paga em 30 dias (R$ 0,0033 por dia).
- **Operação do iUser: R$ 0,40.**
- Para quem usa: paga R$ 0,50 e recebe R$ 0,10, então o saldo líquido é **−R$ 0,40 por ação**.

Esse valor torna o Pós muito caro para quem faz muitas ações. Isso favorece o Pré, que é o objetivo.

## 3. Pré-pago: R$ 100 por mês, sem taxa por uso

Divisão da mensalidade:

| Parte | Valor | Destino |
|---|---|---|
| Comissão do indicador (graduação, só se houver indicador) | R$ 25 (Bronze, 25%) | o indicador |
| Fundo do Pré (20% do líquido, ou seja, 20% de R$ 75) | R$ 15 | crédito promocional e recompensa das ações do Pré |
| Operação do iUser | R$ 60 | o iUser |
| **Total** | **R$ 100** | |

Recompensa das ações do Pré: **R$ 0,10 por ação**, igual ao Pós, mas sem taxa. Assim o Pré recebe o mesmo valor por ação e não paga nada por uso. Saldo líquido: **+R$ 0,10 por ação**.

**Teto mensal de recompensa por ações do Pré: R$ 10** (100 ações). Dentro do fundo de R$ 15, sobram R$ 5 para as missões de crédito.

## 4. Demais planos (venda de plano, mesma regra)

| Plano | Preço | Comissão (Bronze 25%) | Fundo (20% do líquido) | Operação |
|---|---|---|---|---|
| Pré-pago | R$ 100 | R$ 25 | R$ 15 | R$ 60 |
| Loja | R$ 50 | R$ 12,50 | R$ 7,50 | R$ 30 |
| Motorista | R$ 50 | R$ 12,50 | R$ 7,50 | R$ 30 |
| Prestador | R$ 50 | R$ 12,50 | R$ 7,50 | R$ 30 |
| Recrutador | R$ 50 | R$ 12,50 | R$ 7,50 | R$ 30 |
| Combo | R$ 160 | R$ 40 | R$ 24 | R$ 96 |

Cada linha soma o preço do plano. A comissão varia pela graduação do indicador (25% a 45%), e aqui usei o Bronze como exemplo.

**Planos a definir:** Beta (R$ 20 por semana) e Motorista Beta (R$ 5 por ano). Não entram no fundo até o dono decidir.

## 5. Pós-pago: a quitação não é venda de plano

Hoje, a quitação do Pós (R$ 50 por Pix) gera comissão e fundo, como se fosse plano. Isso contradiz a regra de ouro: as taxas já foram divididas quando foram cobradas. Se a quitação gerasse fundo de novo, o mesmo real seria contado duas vezes.

**Proposta:** a quitação do Pós não gera fundo nem comissão. É só o pagamento das taxas que já foram divididas.

**Consequência:** o indicador de um Pós não ganha comissão de plano. Duas opções para decidir (seção 7):
- (A) o indicador não recebe comissão do Pós;
- (B) o indicador recebe uma parte da operação do Pós, por exemplo 25% de R$ 0,40 = R$ 0,10 por ação do indicado.

## 6. Quadro de conferência

| Fonte | Entrada | Vai para a recompensa | Vai para comissão | Vai para fundo | Vai para operação |
|---|---|---|---|---|---|
| Pré-pago (mês) | R$ 100 | R$ 10 (teto) das ações, dentro do fundo | R$ 25 | R$ 15 | R$ 60 |
| Loja / Motorista / Prestador / Recrutador (mês) | R$ 50 | — | R$ 12,50 | R$ 7,50 | R$ 30 |
| Combo (mês) | R$ 160 | — | R$ 40 | R$ 24 | R$ 96 |
| Pós, por ação | R$ 0,50 | R$ 0,10 | — (opção A ou B) | — | R$ 0,40 |

Em toda linha, a soma das saídas é igual à entrada. A recompensa do Pré sai do fundo, e a do Pós sai da própria taxa.

## 7. Decisões do dono

1. **Recompensa do Pós:** R$ 0,10 por ação, paga em 30 dias. Confirma?
2. **Recompensa do Pré:** R$ 0,10 por ação, com teto mensal de R$ 10. Confirma o teto?
3. **Comissão do Pós:** (A) sem comissão, ou (B) 25% da operação do Pós (R$ 0,10 por ação do indicado)?
4. **Quitação do Pós:** confirma que não gera fundo nem comissão?
5. **Planos Beta:** entram no fundo ou ficam de fora?
6. **"Valor aumenta conforme o número de planos":** ainda em aberto. A graduação continua sendo a opção mais simples de explicar.

## 8. Próximo passo

Com as decisões acima, a tabela vira regra no banco (uma linha por tipo de cobrança, com a divisão e o destino de cada parte). O simulador de caixa passa a mostrar as entradas, as saídas e a conferência da seção 6.
