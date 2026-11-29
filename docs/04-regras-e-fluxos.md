# 4. Regras e fluxos

[← Guia do administrador](03-guia-do-administrador.md) · Próximo: [Arquitetura e API →](05-arquitetura-e-api.md)

Este documento é a **fonte de verdade das regras de negócio**: o que o sistema permite, proíbe e faz sozinho.

## 1. Estados de uma verificação

| Estado | Como se reconhece | Onde aparece |
|---|---|---|
| **Aguardando início** | Aberta, com técnico, ainda não iniciada | *Minha Verificação* do técnico |
| **Em atendimento** | O técnico clicou em *Iniciar* | *Minha Verificação* |
| **Pendente de contato** | O técnico deixou na fila central | *Pendentes de contato* (técnicos) e *Pendências* (ADM) |
| **Concluída** | O técnico concluiu | *Histórico Concluído* e *Banco de Verificações* |
| **Atrasada** | Aberta e com prazo **anterior a hoje** | Selo no cartão e filtros "Atrasadas" |

**"Em aberto" não é o mesmo que "pendente de contato".** *Em aberto* é tudo o que ainda não foi concluído (aguardando início, em atendimento ou pendente de contato); *pendente de contato* é só o caso em que o técnico deixou a verificação na fila central. Nos filtros e nos números do menu o sistema usa "em aberto" para o primeiro e "pendente de contato" para o segundo.

"Atrasada" não é um estado separado: é uma marcação que vale para qualquer verificação **não concluída** cujo prazo já passou.

```mermaid
stateDiagram-v2
    state "Aguardando início" as Aguardando
    state "Em atendimento" as Atend
    state "Pendente de contato (fila central)" as Pend
    state "Concluída" as Conc
    [*] --> Aguardando: ADM atribui
    Aguardando --> Atend: Iniciar
    Atend --> Conc: Concluir (com observação nova)
    Aguardando --> Pend: Deixar pendente
    Atend --> Pend: Deixar pendente
    Pend --> Aguardando: Assumida, redistribuída ou designada
    Conc --> [*]
```

**O que acontece em cada passagem:**

- **Iniciar:** grava o horário de início (só na primeira vez).
- **Concluir:** grava o horário de conclusão e leva ao histórico. O tempo de atendimento é *início → conclusão*.
- **Deixar pendente:** sai da fila do técnico, guarda a nota e o momento (`pendente desde`), e encerra o "em atendimento".
- **Assumir / receber pendência:** o novo técnico passa a ser o dono; a pendência sai da fila central; **o relógio de atendimento recomeça**
  (o tempo parado na fila nunca conta como atendimento).
- **Reabrir:** não "desfaz" a conclusão. Cria uma **nova** verificação (veja a seção 3). Quando é o **ADM** que reabre, ele escolhe **para qual técnico** ela vai (a tela sugere outro técnico, não o que concluiu a anterior; o mesmo técnico é permitido, com aviso). O técnico que reabre a própria verificação continua recebendo-a na sua fila.
- **Reatribuir (ADM):** troca o dono da verificação aberta. O novo técnico recebe o selo **REATRIBUÍDA · por X**; o selo sai quando ela é concluída, deixada pendente, assumida por outro técnico ou entregue pela redistribuição.

## 2. Quem pode fazer o quê

O servidor confere tudo isso; a tela apenas esconde o que a pessoa não pode usar.

| Ação | ADM | TEC |
|---|---|---|
| Criar verificações (planilha ou única) | Sim | Não (só **reabrir** as suas) |
| Alterar prazo, prioridade, turno e conjunto; reatribuir; excluir | Sim | Não |
| Preencher o atendimento (checklist, procedimento, observações), iniciar, concluir, deixar pendente | Sim | **Só o dono** da verificação |
| Assumir uma pendência da fila central | Sim (designando) | Sim, para si mesmo |
| Assumir uma verificação aberta de outro técnico | Sim (reatribuindo) | Sim, **para si mesmo** |
| Designar pendência a alguém; ligar e configurar a Redistribuição | Sim | Não |
| Gerenciar procedimentos, usuários, backup, atualização, marca | Sim | Não |
| Ver o banco global, o ranking e os gráficos de toda a equipe | Sim | Não (vê o próprio dashboard) |

## 3. Classes e duplicidade

- **Só pode existir uma verificação aberta por PPPoE.** Isso é garantido pelo banco de dados, não só pela tela.
  Ao atribuir um PPPoE que já tem verificação aberta, o sistema **reatribui** a existente (planilha: ou **mantém**, se você marcar
  *Não mexer nas que ainda estão em aberto*).
- **Normal:** primeira verificação do PPPoE.
- **Adicional:** o PPPoE **já teve** verificação concluída. A classe vem do **histórico real** (quantas verificações anteriores existem), não só do que estava gravado.
- **Reaberta:** nasce ao reabrir uma concluída. É uma verificação **nova**, ligada à anterior; a anterior permanece intacta, com o resultado que teve. É o que o sistema chama de **retrabalho** (veja a subseção abaixo).
- **Cada verificação é independente**: o contador de trocas (seção 6) **recomeça em 0** na reaberta ou na adicional. O contador da anterior fica guardado nela.

### Retrabalho: um PPPoE, várias verificações

**Princípio:** no **banco**, cada reabertura é uma verificação própria; na **tela**, o PPPoE reaberto aparece **uma vez só**, com o status de retrabalho no próprio PPPoE.

| | No banco de dados | Na tela |
|---|---|---|
| Original (concluída) | Continua como estava: mesmo técnico, mesma data de conclusão, mesmo resultado e tempo. **Não é editada** ao ser reaberta (nem a versão dela muda). | Some como linha separada quando a reaberta está na mesma lista; o status vai para o PPPoE. |
| Reaberta | Uma **linha nova** (`kind = REABERTA`), ligada à anterior (`repeat_of`) e à primeira da cadeia (`root_id`). | É a linha que representa o PPPoE enquanto ele está em retrabalho. |
| Produtividade | **Cada conclusão conta**, para o técnico que a fez, no dia em que foi feita. | Não muda. |
| Auditoria | Cada verificação tem a sua linha do tempo (a 1ª, a 2ª, a 3ª...). | Não muda. |

**Onde o PPPoE reaberto é agrupado (uma linha por PPPoE):**

| Tela | Como aparece |
|---|---|
| **Conjuntos** (lista e detalhe do conjunto) | Uma linha por PPPoE, com o estado da verificação **mais recente** dele. Os totais e a barra de progresso contam o PPPoE **uma vez**. |
| **Atribuições únicas** | Igual aos Conjuntos. |
| **Histórico Concluído** (técnico) | O PPPoE reaberto **continua na lista**, com o selo **REABERTA · EM ANDAMENTO** e o botão *Reabrir* trocado por *Em andamento*. Quando a reabertura termina, a linha mostra a conclusão mais recente. O contador diz quantas reaberturas estão em andamento. |

**Onde NÃO é agrupado (de propósito):**

- **Banco de Verificações:** continua com **uma linha por verificação** (é o registro bruto). Nele o filtro *Reabertas* e a coluna *Classe* mostram cada reabertura.
- **Minha Verificação, Pendentes de contato e Verificações dos outros técnicos:** a reaberta é trabalho real a fazer, então é um cartão normal (com a faixa *Reaberta*).
- **Auditoria:** mostra a 1ª, a 2ª, a 3ª... verificação do PPPoE, como sempre.
- Original e reaberta em **conjuntos diferentes** (ou uma em conjunto e outra em atribuição única) **não** são juntadas: o agrupamento só acontece dentro da mesma lista.

**O selo:** `REABERTA` na primeira reabertura; `REABERTA 2×`, `3×`... quando o PPPoE já foi reaberto mais vezes; `· EM ANDAMENTO` enquanto existe uma reabertura aberta. Passar o mouse mostra a explicação.

**Indicador de retrabalho (único):** *quantas verificações concluídas foram reabertas no período* (reaberturas **criadas** no período). Aparece no Analytics do ADM (cartão **Retrabalho** e coluna **Reabertas** na tabela de técnicos) e é devolvido também para o técnico, com as reaberturas das **suas** verificações. Por técnico, conta no dono da verificação que foi **reaberta** (quem teve o trabalho devolvido), não em quem reabriu. No CSV, a coluna **Reaberturas do PPPoE** diz quantas vezes aquele PPPoE foi reaberto.

> Como isso se reflete no banco (colunas, consultas e o que precisa ser mantido em futuras atualizações) está em
> [docs/05, seção *Retrabalho: cadeia de reaberturas*](05-arquitetura-e-api.md).

## 4. Observações: a regra de ouro

**O campo de observações é exclusivo do técnico.** O sistema não escreve nada automático nele.

| Informação | Onde fica |
|---|---|
| O que o técnico fez | **Observações** (só ele escreve) |
| Nota de pendência ("o que tentei / o que falta", 3 a 200 caracteres) | No aviso de **passagem de bastão**, para quem receber |
| Observações que existiam quando a pendência foi recebida | **Auditoria** (evento da troca, bloco "Observações anteriores", até 2000 caracteres) |
| Origem da atribuição (planilha, cotas, única) | **Auditoria** (evento *Verificação criada*) |
| Nota do ADM ao reatribuir | **Auditoria** (evento *Reatribuída*) |
| Quem reatribuiu e quando | Selo **REATRIBUÍDA · por X** e aviso para o técnico que recebeu (só enquanto a verificação não for concluída ou deixada pendente) e **Auditoria** |
| Quem assumiu, retomou, designou ou redistribuiu | **Linha do tempo** da verificação |

Exceção intencional: o campo **"Problema detectado / observações iniciais"** da *Atribuição Única* é texto escrito pelo ADM e vai para as observações.

**Para concluir**, o técnico precisa escrever algo **novo** (mínimo de 5 caracteres). Texto que já existia quando ele abriu a verificação não vale.
Quem recebe uma pendência já começa com o campo vazio, então essa regra vale para ele também.

## 5. Pendência de ponta a ponta

```mermaid
sequenceDiagram
    participant A as Técnico A
    participant S as Sistema
    participant R as Rotina automática ou ADM
    participant B as Técnico B
    A->>S: Deixar pendente (nota curta)
    S->>S: Vai para a fila central (trocas = 0)
    alt B assume sozinho
        B->>S: Assumir
    else Passou a espera e a Redistribuição está ligada
        R->>S: Entrega a um técnico elegível (trocas + 1)
    else ADM designa
        R->>S: Designar (escolha ou automático)
    end
    S->>B: Observações em branco + aviso "estava pendente" + nota de A
    B->>S: Escreve a própria observação e conclui
```

**Quatro caminhos para sair da fila central:**

1. **Um técnico assume** (aba *Pendentes de contato*). Não conta como "troca".
2. **A rotina automática** entrega (se estiver ligada e já passou o tempo de espera). Conta +1 troca.
3. **O ADM designa um técnico** (*Pendências → Designar*). Zera as trocas.
4. **O ADM usa o automático** para uma só pendência (*Designar → Redistribuição automática*) ou para todas (*Distribuir todas pelo automático*). Conta +1 troca. *Distribuir todas* respeita o limite de trocas; *Designar → automático* não (veja a seção 6).

**Passagem de bastão:** quem recebe vê um aviso informativo, "Esta verificação estava pendente de contato", com
quem deixou, há quanto tempo e a nota. O cartão ganha o selo **RECEBIDA**. O aviso some quando a verificação é concluída.
Se a mesma pessoa retoma a **própria** pendência, nada é limpo e não aparece "recebida".

## 6. Redistribuição automática

A rotina entrega as pendências da fila central a técnicos, **de forma justa**, sem ninguém precisar clicar. Vem **desligada**.

### Quando roda

- No máximo **uma vez por minuto**.
- **Sem ninguém logado:** pelo **agendador do servidor**, que é o jeito certo de operar. Instale uma vez com `sudo ./rotina cron-install`
  (ou use o serviço `deploy/rotina-worker.service`). Com ele, a redistribuição roda 24 h, mesmo de madrugada e com todo mundo deslogado.
- **De carona**, enquanto houver acesso: cada navegador logado consulta o servidor a cada 5 s, e abrir a tela de login também dispara.
  Isso é só um complemento: **sem o agendador do servidor e sem ninguém acessando, nada roda**. Por isso, ligada a redistribuição e
  sem agendador ativo, a tela **Redistribuição** mostra um aviso amarelo.
- Só age se estiver **ligada**. Um **bloqueio** no banco impede duas execuções ao mesmo tempo.

### O que entra na distribuição

Pendências que estão na fila central, **não concluídas**, ainda **abaixo do limite de trocas** e, na rotina automática, que
**esperam há pelo menos o tempo configurado** (padrão 30 min). *Distribuir agora, sem esperar* ignora só essa espera.
Ordem: **Urgente → Alta → Normal** e, dentro de cada uma, a que espera há mais tempo. Até 200 por execução.

### Quem pode receber

Técnico **aprovado**, **não bloqueado**, **fora de férias**, de um **turno marcado** (ou "Geral") e com a fila **abaixo do limite por técnico**
(padrão 15). A "carga" de uma pessoa é o número de verificações abertas dela que não estão pendentes.
**Presença online não conta**: o que decide é turno, limite e carga.

**Férias.** Quem está de férias (período aprovado que inclui hoje) nunca é elegível, em nenhum caminho (rotina, designação manual,
atribuição automática de novas demandas, reatribuição e "assumir"). As verificações abertas e não iniciadas dele voltam à fila central
na entrada das férias (`Vacation::sweep`, 1x por período, evento `FERIAS_DEVOLVIDA`) e, enquanto o dono estiver de férias, a **espera
mínima é dispensada** para elas. Detalhes em `app/Vacation.php`.

### Como sabemos o que o motor fez (diagnóstico)

Cada ciclo grava o resultado em `app_state.redist_run` (sinal de vida: `at`, `st`, `mv`, `pool`) e, **só quando algo mudou** (moveu ou mudou
o motivo/tamanho da fila), uma linha em `redistribution_runs` (30 dias). Estados: `ok`, `partial_full`, `waiting` (todas na espera),
`empty`, `stuck` (trocas esgotadas), `no_eligible`, `all_full`, `no_shift`, `error`. `admin/redistribution` devolve `status.engine`,
`breakdown` (fila: total/prontas/aguardando/esgotadas), `techs` (podem receber/no limite/férias/fora de turno/travados), `recent`, `runs` e `checks`.

### Como escolhe (a regra justa)

Modo **Quem tem menos trabalho** (padrão), nesta ordem:

1. o **turno** com menor carga média por técnico (equilibra os turnos);
2. dentro dele, o técnico com **menos verificações**;
3. em empate, quem **recebeu menos hoje**;
4. persistindo o empate, **passa a vez**: vai para o próximo na ordem fixa, depois de quem recebeu por último. Assim o mesmo nome nunca fica sempre na frente.

Modo **Rodízio**: ordem fixa de técnicos, cada um na sua vez, continuando de onde parou, sem olhar a carga.

Em ambos: **não devolve** a pendência a quem acabou de deixá-la, a menos que seja o único elegível.
Se ninguém puder receber (todos no limite ou nenhum turno com técnico), a pendência **continua na fila central**; nada se perde.

### O limite de trocas

Cada vez que o **sistema** passa a verificação a outro técnico, o contador **Trocas** soma 1. A rotina só pega pendências com
`trocas < limite` (padrão 3), então ela pode ser entregue **3 vezes** pelo sistema (e passar por até 4 técnicos contando o original).
Depois disso, o sistema **para** e ela fica na fila central, no cartão **Precisam de você**.

- **Não soma:** o técnico deixar pendente; um técnico assumir sozinho; reatribuição comum do ADM.
- **Zera:** o ADM **designar** a um técnico escolhido.
- **Soma 1 e ignora o limite de trocas:** *Designar → Redistribuição automática* numa pendência só (decisão explícita do ADM). Ele continua respeitando os turnos marcados e o limite de verificações por técnico.
- Mudar o limite na tela vale na hora para todas (subir "libera" as paradas; descer trava mais).
- O contador pertence à **verificação**; uma reaberta nasce com 0.

Note que o limite impede o **sistema** de mexer, mas **qualquer técnico ainda pode assumir** uma pendência parada pela aba *Pendentes de contato*.

### Como a troca é feita (segurança)

- É **a mesma verificação** que muda de dono: nada é copiado, o histórico, o prazo e a classe permanecem.
- É um `UPDATE` **condicional** (ainda pendente, não concluída, mesma versão). Se um técnico assumir no mesmo instante, quem chegou primeiro vence e a outra tentativa é ignorada, sem duplicar nada.
- Quem recebe: observações em branco, nota como aviso, relógio de atendimento zerado.
- Fica registrado o evento **Redistribuída automaticamente** (sem autor: é o sistema) e, na auditoria do ADM, de quem para quem. O texto que a equipe vê é neutro e só diz o destino.
- A troca **não** conta como "retomou" no ranking.

## 7. Auditoria e retenção

- **Linha do tempo da verificação** (`verification_events`): criada, atendimento iniciado, checklist, procedimento, observação, ajustes, deixada pendente, retomada, designada, redistribuída, reatribuída, assumida, concluída, reaberta. Fica **enquanto a verificação existir**.
- **Auditoria geral** (`audit_log`): ações do sistema e dos usuários (login, criação, alterações, backups, configuração). Mantida por **365 dias** (configurável).
- Excluir uma verificação remove também a linha do tempo dela.

## 8. Edição simultânea

Cada verificação tem um número de **versão**. Se duas pessoas alteram a mesma verificação ao mesmo tempo, a segunda recebe o aviso
*"Esta verificação foi alterada por outra pessoa. Os dados foram recarregados — refaça a ação."*; nada é sobrescrito. Se a conexão
cair, o navegador guarda as alterações e **reenvia sozinho** ao voltar.

## 9-B. Ranking de níveis (XP)

O XP **não é gravado**: é sempre recalculado das verificações com `finalizado = 1`, **uma linha por conclusão**, para quem concluiu (mesma regra da produtividade; ver `docs/05`).

| Parte | Padrão | Observação |
|---|---|---|
| Por conclusão | 10 | |
| Resolvida (`resolvido = 1`) | +5 | |
| No prazo (dia da conclusão ≤ prazo) | +3 | |
| Prioridade Alta / Urgente | +2 / +5 | |

- Valores de 0 a 1000, definidos pelo ADM (pelo menos um precisa valer ponto). Mudar a regra vale também para o passado.
- **Nível** = o maior cujo XP mínimo o técnico atingiu. O ADM edita nome, XP mínimo (crescente, o 1º em 0), descrição e arte; não cria nem remove níveis.
- Só **técnicos aprovados** aparecem no ranking. Excluir um usuário apaga também as habilidades dele; as concluídas passam ao "Usuário removido" e saem do ranking.
- **Habilidades (automáticas):** o ADM define o catálogo e a regra de cada habilidade; o sistema **calcula** o grau a partir das verificações concluídas (`finalizado = 1`): o grau N exige `base x mult(N)` atividades e, acima da metade dos graus, `min_rate`% de resolvidas nelas. O técnico não edita; o ADM ajusta por técnico em `user_skill_overrides` (0 = oculta, N = grau fixo; sem linha = automático).
- **Ranking dos administradores:** categoria superior própria (`app_state.adm_rank_cat`), níveis em `adm_rank_levels` e XP calculado da auditoria (`audit_log`, 365 dias): `day` (dias com LOGIN), `people`, `ops` e `sys` (eventos em `AdmRank::GROUPS`), com pesos em `app_state.adm_rank_xp`. O ADM não entra no ranking dos técnicos.
- **Afastamento:** linha em `vacations` com `kind = AFASTAMENTO` e `reason`; passa pelo mesmo `activeSql`/`sweep` das férias, então bloqueia verificação, designação, reatribuição, "assumir" e redistribuição. O motivo só sai para o ADM e para o próprio técnico.

## 9. Indicadores (como são calculados)

| Indicador | Cálculo |
|---|---|
| **Concluídas** | Verificações com data de conclusão no período. **Cada conclusão conta**, inclusive as de PPPoE reabertos (a original e a nova contam separadamente, para quem as fez) |
| **Retrabalho** | Reaberturas **criadas** no período (verificações concluídas que voltaram para a fila). Por técnico, conta no dono da verificação reaberta |
| **Resolvido direto** | Concluídas marcadas como *Resolvido* (sem O.S.) |
| **O.S.** | Concluídas com *O.S. aberta* |
| **Cumprimento do prazo** | Concluídas em que a **data da conclusão ≤ data do prazo** |
| **Tempo médio de atendimento** | Média de *início → conclusão*, ignorando atendimentos acima de 8 h |
| **Atrasadas** | Abertas com prazo anterior a hoje |
| **Em aberto por atraso** | Abertas em faixas: a vencer, vence hoje, atrasada hoje, 1 dia, 2–3, 4–7 e mais de 7 dias de atraso |
| **Pendências "Acima de 24h"** | Pendentes há 24 h ou mais |
| **Quem deixa / retoma** | Eventos *Deixada pendente* e *Pendência retomada* por técnico no período |
