# Roteiro de recuperação de dados (auditoria A5)

Objetivo: saber, antes de um incidente, o que o iUser consegue restaurar, quem faz cada passo e em quanto tempo.

## 1. Confirmar o que está ativo (fazer uma vez e a cada mudança de plano)

No painel do Supabase, em **Project → Database → Backups** (ou o equivalente da versão atual):

- [ ] Plano do projeto de **produção** (anotar o nome do plano).
- [ ] Backups automáticos: ativos? Qual a frequência e por quantos dias ficam guardados?
- [ ] Recuperação a um ponto no tempo (PITR): disponível no plano? Ativa? Qual a janela?
- [ ] Mesmo checklist para o projeto de **staging**.

Registrar a resposta aqui com a data:

| Projeto | Plano | Backup automático | Retenção | PITR | Conferido em |
|---|---|---|---|---|---|
| Produção | Free (sem backups de projeto) | **Não** (a página diz: "Free Plan does not include project backups") | Nenhuma | **Não** (exige Pro) | 08/12/2026 |
| Staging | Free (sem backups de projeto) | **Não** | Nenhuma | **Não** (exige Pro) | 08/12/2026 |

Staging é descartável (pode ser recriado a partir do baseline e do seed), por isso o risco no Free é menor. Ainda assim, nada de dado real de cliente deve ser carregado nele.

Se **não houver** backup recuperável no plano atual, a decisão de subir de plano (ou de exportar backups por conta própria) é do dono. Enquanto isso, o risco está aceito por escrito aqui.

**Pendência (08/12/2026, fim da sessão):** o dump de produção **ainda não foi feito** (`~/Desktop/backup-2026-12-08.sql` ficou com 0 bytes). A senha do banco foi redefinida no painel. Para retomar: fechar todas as abas de terminal, abrir um novo, e rodar uma única vez `docker exec -it supabase_db_iuser-local pg_dump ... -f /tmp/backup.sql` com a senha nova, depois `docker cp` para o Desktop. Conferir tamanho e `CREATE TABLE`. Só depois disso, rodar o teste de restauração.

**Decisão (08/12/2026, dono do projeto): produção fica no plano Free, sem backup automático nem PITR.** Risco aceito por escrito. Compensação obrigatória: o `pg_dump` da seção 2 é feito **antes de cada migration de produção** e guardado fora do repositório. Revisar esta decisão se o volume de pedidos ou de usuários crescer, ou se houver incidente de dados.

## 2. Backup manual antes de cada migration de produção

O workflow de produção deve ser precedido de um dump da base:

```bash
# com o acesso de produção do dono (nunca compartilhar a senha)
pg_dump --no-owner --no-privileges "$DATABASE_URL_PRODUCAO" > backup-AAAA-MM-DD.sql
```

Guardar o arquivo fora do repositório (ele contém dados pessoais). Conferir o tamanho e abrir o começo do arquivo para ver se tem o esquema.

## 3. Roteiro de restauração

**Cenário A — dado apagado ou alterado por engano (poucas linhas):**
1. Parar a ação que está alterando dados (desligar o simulador/rota, se for o caso).
2. Restaurar só a tabela afetada, a partir do backup ou do ponto no tempo, numa **cópia** do banco (nunca direto na produção).
3. Conferir a contagem e alguns registros na cópia.
4. Copiar as linhas corretas de volta, em transação, com `WHERE` que cubra só os ids afetados.

**Cenário B — banco inteiro comprometido ou corrompido:**
1. Abrir incidente e avisar os usuários pelo canal do app (se houver indisponibilidade longa).
2. Restaurar um **projeto novo** a partir do backup mais recente anterior ao problema (ou do ponto no tempo).
3. Apontar o app para o projeto restaurado (variáveis de ambiente na Vercel), só depois de conferir.
4. Reaplicar as migrations que não estão no backup (lista em `supabase/migrations`, pelo workflow aprovado).
5. Registrar o período perdido (entre o backup e o incidente) e o que foi feito.

**Cenário C — migration de produção que deu errado:**
1. Usar o rollback da migration (pasta `supabase/rollbacks/`).
2. Se o rollback não bastar, restaurar a tabela afetada do dump feito no passo 2 da seção anterior.

## 4. Testes deste roteiro

- Restaurar o dump mais recente numa cópia local e confirmar que o app sobe e as contagens batem (fazer pelo menos uma vez, e anotar a data).

## 5. Responsáveis

- Quem tem acesso ao painel e ao Supabase: _a preencher_.
- Quem decide a restauração: o dono do projeto.
