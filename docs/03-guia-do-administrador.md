# 3. Guia do administrador

[← Guia do técnico](02-guia-do-tecnico.md) · Próximo: [Regras e fluxos →](04-regras-e-fluxos.md)

Este guia percorre o menu lateral do administrador, na ordem em que você costuma usar. As regras por trás de cada tela
(pendência, redistribuição, observações) estão explicadas com mais detalhe em [Regras e fluxos](04-regras-e-fluxos.md).

> **Dica geral:** nas telas de formulário (Atribuição, Procedimentos, Redistribuição) a **barra de ações fica fixa no topo**:
> você salva, importa ou limpa sem rolar até o fim. Janelas (modais) fecham com **Esc** ou pelo botão; clicar fora **não** fecha.
> As confirmações (distribuir, excluir, atualizar...) são **avisos do próprio sistema**, não o pop-up do navegador. Nos campos de **data**, clicar em qualquer ponto do campo abre o calendário.

---

## 1. Analytics & Tendências

A visão geral da operação, com um seletor de período **Semana / Mês / Ano**. Atualiza sozinha quando chegam dados novos.

| Gráfico | O que mostra |
|---|---|
| **Produção por período e resultado** | Concluídas por dia, semana ou mês, separadas em *Resolvido direto*, *Ordem de serviço (O.S.)* e *Outros tratamentos* |
| **Procedimentos aplicados** | Quais procedimentos foram mais usados |
| **Cumprimento do prazo** | Quantas foram concluídas **até** o prazo e quantas **depois** (compara a data da conclusão com a data do prazo) |
| **Tempo médio de atendimento** | Média entre *Iniciar* e *Concluir*. Atendimentos com mais de 8 h (esquecidos abertos) não entram na média |
| **Em aberto por tempo de atraso** | Verificações não concluídas em faixas: *a vencer*, *vence hoje*, *atrasada hoje*, *1 dia*, *2–3 dias*, *4–7 dias* e *mais de 7 dias de atraso* |
| **Carga por turno** | Quanto trabalho em aberto cada turno tem |
| **Desempenho por técnico** | Produção por pessoa no período, com a coluna **Reabertas** (verificações concluídas por aquele técnico que voltaram para a fila no período) |
| **Retrabalho** (cartão) | Quantas verificações concluídas foram **reabertas** no período. Não altera nenhum outro número: as conclusões continuam contando para quem as fez |

---

## 2. Verificação (Conjuntos e Atribuições únicas)

Duas listas do que foi atribuído e do andamento de cada conjunto:

- **Conjuntos:** o que veio de *Atribuição por Planilha*.
- **Atribuições únicas:** o que foi criado um a um em *Atribuição Única*.

Os números ao lado de **Conjuntos** e **Atribuições únicas** no menu contam **só o que ainda tem verificação em aberto**: um conjunto
100% concluído (ou uma atribuição única concluída) deixa de contar e, quando não resta nada em aberto, o número some. Assim ele não
cresce para sempre. Os concluídos continuam na lista, com o filtro *Concluídas*.

**PPPoE reaberto (retrabalho):** nos Conjuntos e nas Atribuições únicas ele aparece **uma vez só**, com o selo **REABERTA** (e `2×`, `3×`...
nas reaberturas seguintes) e o estado da verificação mais recente; os totais e a barra de progresso contam o PPPoE uma vez. A verificação
original continua concluída e preservada (veja o resultado antigo em *Auditoria → Outras verificações deste PPPoE*). No **Banco de Verificações**
cada verificação segue em linha própria, e o filtro *Reabertas* mostra só as reaberturas.

Use a **busca** (conjunto, login PPPoE ou técnico) e os filtros: **situação** (**em aberto** = não concluídas, não iniciadas,
**pendentes de contato**, em execução, concluídas, atrasadas), **turno**, **prioridade**, **datas** (De/Até) e **ordenação** (mais recentes, mais
pendentes, mais atrasadas, menor conclusão, nome A–Z). *Limpar filtros* volta ao padrão.

## 3. Banco de Verificações

A lista global de **todas** as verificações, com busca por PPPoE e filtros por conjunto, técnico, prioridade e status
(atrasadas, aguardando início no prazo, pendentes de contato, em execução, concluídas). Aqui você pode:

- **Reatribuir** a verificação a outro técnico, com **prazo individual**. O técnico que recebe vê o selo **REATRIBUÍDA · por (seu nome)** e um aviso no atendimento; a sua nota de motivo continua só na auditoria;
- **Reabrir** uma verificação concluída: o sistema pergunta **para qual técnico direcionar**. Ele sugere **outro técnico** (do mesmo turno e com menos verificações em aberto); escolher o mesmo que concluiu a anterior é permitido, mas aparece um aviso;
- abrir o **Raio-X** (os detalhes da verificação) e, dali, a linha do tempo;
- **excluir** com confirmação (a exclusão apaga a verificação e o histórico dela).

---

## 4. Equipe & Aprovações

- **Equipe: presença e perfis.** Quem está online, em atendimento ou ocioso, último acesso e desempenho. Clique em um técnico
  para abrir o perfil completo. **Técnicos** e **administradores** aparecem em seções separadas (os administradores logo abaixo,
  com a categoria e os níveis próprios), e o número do menu conta os dois grupos desde o login. **Técnicos** e **administradores** aparecem em seções separadas (os administradores logo abaixo,
  com a categoria e os níveis próprios), e o número do menu conta os dois grupos desde o login.
- **Solicitações de acesso pendentes.** Os cadastros feitos na tela de login ficam aqui. **Aprove** para liberar o acesso
  ou **rejeite**. Um cadastro não aprovado não entra no sistema.
- **Gestão de usuários e técnicos.** Cadastre colaboradores (**Novo Técnico / Usuário**) e, em cada um, edite **nome, e-mail,
  perfil (Técnico ou Administrador) e turno** (a lista inclui *Geral (ADM)*) e **redefina a senha**. Há **busca** por nome,
  e-mail ou turno e atalhos *Todos / Técnicos / ADM* com a contagem de cada um. A lista é **paginada** (10, 20 ou 50 por página,
  com *Ir para*); mudar a busca ou o filtro volta à primeira página. O sistema **não permite ficar sem nenhum administrador ativo**.
- **Férias e afastamentos.** Subseção própria (e botões **Férias** e **Afastamento** em cada técnico, em *Gerenciar usuários*). O **afastamento** (atestado médico, licença, treinamento, folga, outro) é só seu: vale como férias (o técnico sai das verificações e da redistribuição), pode ser **retroativo** (até 60 dias atrás, até 365 dias de duração), tem **motivo** (visível só para você e para o técnico) e pode ser **prorrogado** (*Alterar fim*). **Limpar histórico** apaga o que já terminou (tudo, ou só o de mais de 30/90 dias) e nunca mexe no que está em andamento, agendado ou aguardando. **Quem está de férias não recebe
  verificações**: nem pela redistribuição, nem por designação sua, nem pela atribuição automática; você também não consegue reatribuir
  ou criar verificação para ele, e ele não consegue assumir pendências. Dois caminhos:
  - **Você registra** (*Registrar férias*): escolhe o técnico e o período e já fica **aprovada**.
  - **O técnico solicita** no próprio perfil (*Minhas férias → Solicitar férias*). A solicitação aparece em **Aguardando sua decisão**
    (com selo no menu): **Aprove** ou **Recuse** (com motivo opcional, que o técnico vê).
  - Regras: até **90 dias** por período, início **hoje ou depois**, sem sobreposição com outra férias do mesmo técnico.
  - **Ao começar** (ou ao aprovar, se já começou), o que ele tem em aberto e **não iniciou** volta para a **fila central** e a
    redistribuição passa a outro técnico **sem esperar o tempo mínimo** (quem deixou está ausente). O atendimento em andamento não é mexido.
    Ao aprovar você pode escolher **não devolver** as abertas. Cada devolução aparece na linha do tempo da verificação.
  - Dá para **cancelar** as agendadas e **encerrar** as que já começaram (o técnico volta a receber na hora). Ao fim do período
    ele volta a receber sozinho; não há nada a fazer.
  - **A equipe vê** o status: o cartão e o perfil do técnico mostram *De férias até dd/mm*, e *Férias de dd/mm a dd/mm* até 30 dias antes.
    Solicitações ainda não aprovadas só você e o próprio técnico veem.
- **Excluir um usuário definitivamente.** O botão **Excluir** (vermelho, em cada linha; você não aparece na sua própria linha) abre
  um aviso que mostra **o que vai acontecer antes** de você confirmar:
  - **Não tem volta**: a conta é apagada e a pessoa perde o acesso na hora (só um backup restaura). Vale fazer um backup antes.
  - **Verificações em aberto** dela precisam de novo responsável: você **escolhe o técnico** que vai recebê-las. O prazo e as observações
    já escritas ficam; o atendimento em andamento recomeça; a troca aparece na linha do tempo. Sem outro técnico aprovado, não há como excluir.
  - **Verificações concluídas** ficam nos totais, gráficos e no histórico dos PPPoE, mas passam a constar como **“Usuário removido”**
    (o nome dela deixa de aparecer ali e no ranking de técnicos).
  - A **produtividade individual por dia** dela é apagada; os totais da equipe não mudam.
  - A **auditoria** continua mostrando o que ela fez, com o e-mail e “(excluído)”, e registra a exclusão com o seu nome.
  - Para confirmar, **digite o e-mail** do usuário. Tudo acontece numa única operação: se algo falhar, nada é alterado.
  - Não é possível excluir a si mesmo, nem o único administrador ativo.

## 5. Sistema

| Bloco | Para que serve |
|---|---|
| **Plano de fundo da tela de login** | Imagem (JPG, PNG ou WebP, reduzida a até 1920 px) ou vídeo (MP4 H.264 ou WebM, até 40 MB, sem som e em repetição). Dá para trocar ou remover; volta ao visual padrão |
| **Conexão com o banco de dados** | Botão *Testar conexão*: abre uma conexão nova com a configuração do servidor e mostra o resultado |
| **Backup** | O sistema já faz um backup automático por dia. Aqui você gera um agora, baixa uma cópia e escolhe quantos manter (3, 5, 10 ou 20); *Limpar antigos* apaga o excedente. Baixe de vez em quando e guarde **fora do servidor** |
| **Atualização do sistema** | Envie o `.zip` da nova versão: o sistema faz backup, atualiza e, se algo falhar, volta sozinho. Há *Permitir reaplicar a mesma versão (ou uma mais antiga)* e *Voltar versão anterior* |

---

### Logs (ver o que o sistema registrou, sem abrir o servidor)
Menu **Sistema → Logs**. Mostra o **final** de cada arquivo de `storage/logs`, com o mais novo embaixo:
- **Sistema** (`app.log`): avisos e erros das rotinas (férias, redistribuição, backup...) e falhas da API.
- **Atualizações** (`update.log`): o passo a passo de cada atualização, útil quando o atualizador recusa um pacote (por exemplo, o erro 422).
- **Erros do PHP** (`php-error.log`): erros e avisos do próprio PHP.

Você pode filtrar por **Tudo / Avisos e erros / Só erros**, buscar um texto (PPPoE, nome, parte do erro), escolher quantas linhas ver e ligar o **Ao vivo** (atualiza a cada 5 segundos). Linhas com erro ficam em vermelho e avisos em amarelo. Há botões para **copiar** ou **baixar o que está na tela** e para **baixar o arquivo inteiro** (este download fica registrado na auditoria).

Segurança: só o administrador acessa; só são lidos arquivos `.log` dessa pasta; e **senhas, tokens e cookies aparecem como `***`**. Em arquivos muito grandes a tela mostra só o final (cerca de 512 KB); use *Baixar o arquivo inteiro* para ver tudo.

**Os logs não crescem sem limite.** Quando um log passa de **5 MB**, ele é guardado como **arquivo antigo** (por exemplo `app.20261206-112233.log`) e um novo começa. O sistema mantém os **5 antigos mais recentes de cada log**, apaga os que têm **mais de 30 dias** e não deixa a pasta passar de **100 MB** (nesse caso apaga os antigos mais velhos primeiro). Essa limpeza roda sozinha a cada 10 minutos. A barra *Os logs ocupam x de y* mostra o espaço usado.

O que você pode fazer pela tela:
- **Arquivos antigos** (lista recolhível): clique num para **ver** o conteúdo (somente leitura), use o ícone de download para **baixar** ou o de lixeira para **apagar** aquele arquivo.
- **Apagar antigos**: apaga **todos** os antigos ou só os com **mais de 30, 7 ou 1 dia**. Os logs atuais não são tocados.
- **Limpar este log**: esvazia o log atual (o arquivo continua e volta a receber registros). Baixe antes se quiser guardar uma cópia.
- **Aplicar limites agora**: faz na hora a limpeza automática (arquiva o que passou do tamanho e apaga o excedente).

Toda ação pede confirmação, é definitiva e fica registrada na auditoria (`LOG_CLEAR`, `LOG_DELETE`, `LOG_PURGE`, `LOG_ENFORCE`). Os limites mudam em `config/config.php` (chave `logs`: `max_mb`, `keep_files`, `keep_days`, `max_total_mb`).

## 6. Procedimentos

São as opções que o técnico escolhe no atendimento (ex.: "Troca de equipamento").

- **Criar:** escreva o nome em *Novo procedimento* e clique em **Adicionar**. Não aceita dois com o mesmo nome.
- **Renomear:** lápis. Os registros antigos passam a mostrar o nome novo. `Esc` cancela a edição.
- **Apagar:** lixeira. O sistema **pede confirmação** e informa quantas verificações usam esse procedimento (elas ficam sem procedimento no histórico).
- **"Nenhuma Ação"** é o valor padrão e não pode ser apagado.

Procedimentos que já vêm configurados: *Troca de equipamento*, *Ajuste de DBM*, *Necessário visita técnica ao local*,
*Feito procedimento no equipamento*, *Outros* e *Sem sucesso no contato*.

---

## 7. Atribuição Única

Cria **uma** verificação para um PPPoE.

| Campo | Observação |
|---|---|
| Login PPPoE | O cliente a verificar |
| Problema detectado / observações iniciais (opcional) | Texto seu, que vai para o campo de observações da verificação |
| Técnico responsável | Quem atende |
| Turno, Prazo da rotina, Prioridade | Quando e com que urgência |
| Conjunto (opcional) | Nome para agrupar (ex.: "Avulsas") |

O que o sistema faz por você:

- Se o PPPoE **já tem verificação aberta**, ela é **reatribuída** (não cria uma segunda).
- Se o PPPoE **já teve verificação concluída**, a nova entra como **Adicional** e a tela mostra o histórico antes de você confirmar.
- Registra na auditoria que a verificação foi criada por **Atribuição única** (essa informação **não** vai para as observações do técnico).

## 8. Atribuição por Planilha

Cria **várias** verificações de uma vez.

1. Defina **Nome do conjunto**, **Prazo**, **Turno padrão** (ou *Respeitar turno de cada técnico*) e **Prioridade inicial**.
2. Envie a **planilha** (`.csv`, `.xlsx`, `.xls`, `.ods` ou `.txt`; **só a coluna de login é usada**) ou **cole os logins**.
3. O sistema consulta o **histórico** desses PPPoE. Os já verificados antes entram como **Adicional**. Para os que **ainda
   estão em aberto**, você escolhe: mover para o novo técnico (padrão) ou marcar **"Não mexer nas que ainda estão em aberto"**
   (mantém com o técnico atual). Dá para **ver quais já foram verificados e como terminaram**.
4. Escolha a **regra de divisão** e os técnicos participantes:
   - **Divisão igualitária:** partes iguais entre os técnicos marcados;
   - **Definir cotas:** você diz quantos cada um recebe.
5. Confira a **prévia** e clique em **Importar e atribuir**.

Cada verificação criada guarda na auditoria a **origem** (planilha ou planilha com cotas). Isso **não** aparece nas observações.

---

## 9. Pendências (a fila central)

Mostra as verificações que técnicos **deixaram pendentes de contato**. A que espera há mais tempo aparece primeiro.

**Cartões** (clique para filtrar a lista):

| Cartão | O que conta |
|---|---|
| **Pendentes** | Todas as pendências na fila |
| **Acima de 24h** | As que esperam há 24 horas ou mais |
| **Prazo vencido** | As cujo prazo já passou |
| **Já redistribuídas** | As que o sistema já passou a outro técnico ao menos uma vez |
| **Precisam de você** | As que **esgotaram o limite de trocas**: o sistema parou de mexer, cabe a você decidir |
| **Quem deixa / retoma** | Troca a lista por um **ranking por técnico** (com busca, período, ordenação e paginação): quantas pendências cada um deixou e quantas retomou. Quando o sistema ou o ADM designa, isso **não** conta como "retomou" |

**Ações:**

- **Designar** (em cada linha): abre uma janela com a nota de quem deixou e duas formas de resolver.
  **Redistribuição automática** (recomendada) escolhe pela regra; ou **escolha um técnico** (a lista mostra o turno e quantas
  verificações cada um tem na fila, do menos ao mais ocupado; vale qualquer técnico aprovado). A designação manual **zera** o contador de trocas.
- **Distribuir todas pelo automático** (barra superior): passa a fila inteira pela regra, depois de um aviso de confirmação do sistema (com atalho para **Ajustar a regra**). As que esgotaram o limite continuam na fila para você designar.
- **Histórico:** abre a linha do tempo da verificação.
- **Regra:** atalho para a página *Redistribuição*.

Quem recebe uma pendência (por qualquer caminho) começa com as **observações em branco** e vê o **aviso** de que ela estava pendente.

### Acompanhamento (pendências que já estão com um técnico)

Na própria tela *Pendências* há duas abas: **Fila central** (o que está acima) e **Acompanhamento**. Quando uma pendência sai da
fila (redistribuição automática, designação sua, reatribuição ou técnico que assumiu), ela deixa de aparecer na fila central. Como
o técnico pode **nem abrir o sistema**, e algumas pendências são urgentes, o *Acompanhamento* mostra o que já foi entregue e
**se alguém realmente pegou**.

| Cartão | O que conta |
|---|---|
| **Com o técnico** | Entregues e ainda não concluídas |
| **Técnico não viu** | O técnico **não abriu o sistema** desde que recebeu e ainda não iniciou |
| **Urgentes** | Prioridade urgente, em aberto |
| **Paradas +4h** | Há mais de 4 h com o técnico, sem iniciar |
| **Prazo vencido** | Já atrasadas |
| **Concluídas** | Fechadas nos últimos 7/30/90 dias (escolha no filtro), para ver quanto demorou |

Cada linha mostra o **técnico que recebeu** (online agora, visto há quanto tempo, último login, quantas tem na fila), **quem enviou**
(redistribuição automática, designada ou reatribuída por você, ou técnico que assumiu sozinho), **quando**, a **situação**
(*Não abriu o sistema* / *Viu, não iniciou* / *Em atendimento* / *Concluída*), o prazo e a nota de quem deixou. As linhas que pedem
ação ficam em **vermelho** (urgente, atrasada ou parada que o técnico não viu) e vêm primeiro. Em cada linha: **Reatribuir** (passa a
outro técnico, ex.: quem não está acessando) e **Histórico**. O menu *Pendências* ganha um **selo vermelho** com quantas entregas o técnico ainda não viu.

> “Abriu o sistema” significa que o técnico **carregou a própria fila depois do envio**; não prova que leu aquela verificação.
> A tela se atualiza sozinha (a cada ~45 s) e tem o botão de atualizar. Entregas feitas antes da versão 1.8.17 passam a ser
> acompanhadas a partir da atualização (as que o técnico já iniciou, ou que ele já abriu depois de receber, não geram alerta).

---

## 10. Redistribuição

Liga e configura a **rotina automática** que passa as pendências da fila central a técnicos, de forma justa.
**Vem desligada**: nada muda até você ligar. As mudanças são **salvas automaticamente**; você não precisa clicar em nada para a rotina funcionar.

| Campo | O que faz | Padrão |
|---|---|---|
| **Liga/desliga** | Ativa a rotina automática | Desligada |
| **Esperar antes de distribuir (min)** | Tempo para um técnico assumir sozinho. Passou disso, o sistema distribui | 30 |
| **Como escolher o técnico** | *Quem tem menos trabalho* ou *um de cada vez (rodízio)* | Menos trabalho |
| **Turnos que recebem** | Quais turnos podem receber. Técnico "Geral" recebe em qualquer turno marcado | Todos |
| **Limite de verificações por técnico** | Quem já tem esse tanto na fila não recebe mais | 15 |
| **Quantas vezes pode mudar de técnico** | Cada entrega do sistema conta 1; ao chegar nesse número o sistema para de mexer e ela fica na fila central para você | 3 |

Botões opcionais:

- **Simular:** mostra o que seria feito agora, **sem alterar nada**. O resultado abre num segundo modal.
- **Distribuir agora, sem esperar:** adianta a rotina, ignorando o tempo de espera. Antes de executar, o sistema abre um aviso que mostra **quantas pendências** serão distribuídas, o que vai acontecer com elas (inclusive as que esgotaram o limite de trocas e ficam para você) e oferece **Simular primeiro**.

Na página de regras há uma faixa com o **estado do motor** e um atalho para **Sistema → Monitoramento**, onde fica o acompanhamento completo, **ao vivo** (atualiza a cada 15 s), para você não precisar adivinhar o que o motor está fazendo:

- **Faixa de estado:** verde = motor rodando (com o resultado do último ciclo, mesmo quando ele **não moveu nada**); vermelho = parou de
  rodar há mais de 3 min; cinza = desligado.
- **Diagnóstico ("Está tudo certo?")**, com ✔ ok, ⚠ atenção, ✖ problema e ℹ informação: redistribuição ligada; motor e agendador ativos;
  turnos habilitados sem técnico disponível; **quantos técnicos podem receber agora e por que os outros não** (limite de fila, férias,
  turno não habilitado); como está a fila (prontas, aguardando a espera, esgotadas); e se há pendência pronta **sem ninguém para receber**.
- **O que o sistema fez há pouco:** as últimas movimentações (redistribuída, designada, devolvida por férias, para quem) e o histórico
  dos ciclos que tinham pendência para olhar, com o motivo de cada um (*aguardando a espera, sem técnico elegível, todos no limite…*).

Os cartões do topo mostram a fila central, quantas foram distribuídas hoje e o **último ciclo do motor** (não só a última vez que moveu algo).
A regra completa de justiça, o limite de trocas e as proteções estão em [Regras e fluxos](04-regras-e-fluxos.md#6-redistribuição-automática).

---

## 10-B. Ranking & Habilidades

Menu **Ranking & Habilidades**, com três subitens direto na barra lateral (sem janelas): **Níveis** (níveis, emblemas e regra de XP), **Ranking da equipe** (quem tem mais XP, em todo o período ou nos últimos 30 dias) e **Habilidades** (graus e catálogo). Em *Níveis* e *Ranking da equipe*, o alternador **Técnicos | Administradores** fica dentro da página. Trocar de subitem **não descarta** o que você editou e ainda não salvou.

**Pendência (XP pequeno).** Na regra de XP há o campo *Pendência deixada (sem concluir)* (padrão 2). Quem verificou e deixou a verificação pendente de contato ganha esse valor **uma vez por verificação**; se ele mesmo concluir depois, vale só a conclusão. O técnico **não é avisado** disso: o sistema só soma, e o valor não aparece na tela dele. Coloque 0 para desligar.

**Sua bio:** clique no seu nome no canto superior (*Meu perfil e configurações*): a janela de perfil abre direto; use *Editar bio* no estandarte da esquerda (até 500 caracteres). Foto, decoração, plano de fundo, nome, e-mail, senha, cargo e turno ficam nas abas *Personalização* e *Conta & Segurança* da mesma janela.

- **Níveis e emblemas:** os 6 níveis. Para cada um você edita **nome**, **XP mínimo** e **descrição**, e escolhe a **arte do emblema** clicando nele:
  uma das **16 artes prontas** ou **sua própria imagem** (JPG, PNG ou WebP; é cortada em quadrado 256 × 256 e **fica guardada na hora**; fundo transparente é
  preservado). Dá para voltar à imagem enviada depois de testar uma arte pronta, e **Remover** apaga a imagem e volta à arte padrão. Nome, XP e descrição só
  valem ao clicar em **Salvar níveis**. Regras: o 1º nível começa em 0 e o XP mínimo precisa **crescer** a cada nível.
- **Como o XP é calculado:** pontos por conclusão e bônus (*resolvida*, *no prazo*, prioridade *Alta*, *Urgente*). Mudar a regra **recalcula tudo**, inclusive o histórico.
- **Catálogo de habilidades (automático):** crie, renomeie, escolha o **ícone** (31 de traço fino), a **cor**, a descrição e a **regra** que o sistema usa para identificar
  a habilidade nas verificações concluídas: *procedimentos escolhidos*, *resolvidas*, *O.S. criadas*, *contato com o cliente*, *observações completas* ou *só o administrador atribui*.
  **Base** = atividades para o 1º grau; **mín. resolvidas** = taxa necessária para passar da metade dos graus. Até 40 habilidades. **Remover** uma habilidade a tira de todos (e apaga os seus ajustes).
- **Graus das habilidades:** de 1 a 6, cada um com **nome**, **cor** e **multiplicador** (o grau exige base x multiplicador atividades; os multiplicadores precisam crescer). Ao remover um grau, quem o tinha passa ao último.
- **Excluir pede confirmação:** remover um nível, grau ou habilidade abre um aviso com o que vai acontecer (pessoas que mudam de nível, vínculos e ajustes perdidos, imagem apagada). Nada é gravado até **Salvar**, e a remoção de graus e habilidades pede uma segunda confirmação ao salvar. Ao remover um grau, os ajustes fixos seus acompanham o grau: quem tinha o removido passa ao anterior.
- **Cartões e vínculo:** em *Ranking & Habilidades*, níveis, graus e habilidades são cartões; clique em um para abrir a **janela de edição** (**Aplicar** leva ao rascunho da página, **Cancelar**/Esc descarta; o cartão tracejado adiciona e o **Remover** fica na janela, com a confirmação das consequências). Na janela do nível ficam também o emblema e a **animação do elo**. Na janela de uma habilidade você vê os **técnicos que a têm**, muda o **grau de maestria** de cada um na hora e **vincula um técnico novo** com o grau que quiser.
- **Ajustar um técnico:** no **perfil dele → Ajustar** você define um grau fixo, **oculta** ou volta ao **automático**. O técnico não edita as próprias habilidades.
- **Animação do elo (estilo e velocidade):** ao abrir o cartão de um nível você escolhe **como o emblema se anima** e **quão rápido**. Estilos: **Borda giratória**, **Pulso** (o emblema respira), **Raios** (raios elétricos estalam em volta, em momentos irregulares), **Faíscas** (partículas subindo), **Órbita**, **Aurora** (cores que mudam sozinhas), **Ondas**, **Reflexo** e **Sem animação**. Cada botão já mostra a animação funcionando. **Automático** (o padrão) dá um estilo **diferente a cada nível**, para a Equipe não ficar toda igual; escolhendo um estilo você fixa o do nível. A **velocidade** vai de 50% a 200% (atalhos *Lenta*, *Normal* e *Rápida*). Além disso, **cada pessoa começa a animação em um ponto diferente**, então os selos da Equipe nunca piscam todos juntos. Vale ao **Salvar níveis**, para técnicos e administradores, e também para imagem enviada. Desde a 1.14.4 há três estilos novos: **Brasas** (brasas sobem e o brilho tremula), **Cristais** (gelo que cintila, com faixa fria de luz) e **Singularidade** (disco de luz que gira, pontos em sentido contrário e o emblema pulsando para dentro). Eles não entram no *Automático*: só aparecem se você escolher. Combinam com as artes novas **Titã do Abismo**, **Soberano Glacial** e **Singularidade Cósmica** (desenhos em SVG, na lista de artes prontas do emblema).
- **Efeitos animados:** o emblema de cada nível tem cores, brilho e intensidade que crescem a cada nível, e a Equipe mostra o nível numa pílula animada com o mesmo estilo. O efeito acompanha o **nível** e vale para qualquer arte, inclusive imagem enviada. Para quem usa *reduzir movimento* no sistema, o selo fica parado.
- **Adicionar e remover níveis:** em cada ranking (técnicos e administradores) use **Adicionar nível** (o novo entra no fim; ajuste o XP mínimo) e a lixeira de cada nível para remover, de 2 a 10 níveis. A numeração se refaz e a imagem do emblema vai junto com o nível. Vale ao **Salvar**; quem estava num nível removido passa ao mais próximo pelo XP.
- **Aba Administradores:** a **categoria superior** (nome editável, padrão *Comando*), os **níveis** próprios, os emblemas e a **regra de XP** dos ADM (dia de acesso, pessoas/férias/afastamentos, operação e sistema). O ranking dos ADM é separado do dos técnicos.

### Celebração de nível (Ranking & Habilidades → Celebração)

Quando alguém sobe de nível, o sistema mostra uma tela cheia de comemoração (tremor, relâmpagos, fanfarra, emblema, novo elo, mensagem e recompensas). Esta página controla tudo; **cada controle grava na hora**.

- **Geral:** *Celebração ligada* (desligada, ninguém vê a tela e nada fica acumulado), *Também para administradores*, *Suspense antes da revelação* (~2,6 s de tremor e relâmpagos; desligado, a revelação é quase imediata), *Som* e *Volume* (0 a 150%).
- **Sons (opcional):** um para o **suspense** (toca em loop) e outro para a **revelação**. MP3, WAV, OGG, M4A/AAC, WebM ou FLAC de até 8 MB. Sem arquivo, vale o som sintetizado do sistema. Cada pessoa ainda pode silenciar pelo botão da própria tela.
- **Cada nível:** clique no cartão para escolher **celebrar ou não**, o **tema** (dourado, ciberpunk, esmeralda ou automático), a **mensagem** (use `{nome}`, `{nivel}`, `{elo}` e `{xp}`) e até **3 recompensas** (ícone, título e descrição). Sem recompensas, a tela mostra novo elo, XP e próxima meta. O botão **Testar** (no cartão e na janela) mostra a tela como a pessoa verá, **sem registrar nada**.
- **Recompensa = decoração de perfil:** em cada recompensa, escolha *Decoração de perfil* e uma das 8 molduras (Dourada, Prata, Neon, Esmeralda, Em Chamas, Glacial, Aurora, Real). Quem chegar ao nível (o **menor** que a oferece) a desbloqueia e a equipa em **Meu Perfil → Decoração do perfil** (ou no botão *Equipar agora* da própria celebração); ela aparece ao redor da foto para toda a equipe. Tirar a decoração das recompensas a retira de quem a usava. Ela libera mesmo que a celebração do nível esteja desligada.
- **Recompensa = plano de fundo do perfil:** em cada recompensa escolha *Plano de fundo*: um dos 8 prontos ou uma **arte sua**. Em **Planos de fundo (artes)** você envia imagens (JPG, PNG ou WebP, de preferência 1600×500; a tela reduz sozinha) e apaga as que não quer; apagar uma arte retira as recompensas que a usavam. Quem chega ao nível a desbloqueia e escolhe em **Meu Perfil → Plano de fundo do perfil**; ela aparece atrás do cabeçalho do perfil.
### Missões, conquistas e títulos (Ranking & Habilidades → Missões)

Cada **missão** mede uma meta nos dados reais do sistema. Quem a cumpre ganha a **conquista** (permanente, com a data) e um **título** para usar no perfil. O sistema já vem com um conjunto inicial (20 missões); você pode editar, desligar, apagar ou criar outras. Cada controle grava na hora.

- **O que cada missão tem:** nome, descrição, ícone (emoji), **raridade** (comum, raro, épico ou lendário: define a cor), o **título** que concede (vazio = usa o nome), **para quem vale** (técnicos, administradores ou todos), **o que mede**, a **meta** e, nas métricas de taxa, uma **amostra mínima** (ex.: 80% de sucesso só vale com pelo menos 30 concluídas, para ninguém ganhar com 1 de 1).
- **O que dá para medir:** técnicos: verificações concluídas, resolvidas, taxa de sucesso, O.S. criadas, concluídas no prazo, pendências retomadas, maior sequência de dias seguidos, recorde em um dia, TMA médio (menor é melhor), nível, XP e dias na equipe. Administradores: ações de operação, com pessoas e no sistema, dias de acesso, nível e XP.
- **Quando é medido:** quando a pessoa abre o sistema, ao concluir verificações e na manutenção diária (quem não entrou também ganha). **Missão nova vale para o histórico:** quem já cumpriu ganha na próxima vez que abrir o sistema; use **Recalcular para todos** para conferir na hora. Para contagens simples (concluídas, resolvidas, O.S.), a data da conquista é a do dia em que a meta foi realmente atingida.
- **Ligar/desligar e apagar:** desligar **esconde** a missão dos perfis e o título que ela concede deixa de valer, mas nada se perde (dá para religar). Apagar **remove** a conquista de todos. O botão mostra quantas pessoas já conquistaram cada missão.
- **No perfil da pessoa:** a aba **Conquistas** mostra o progresso, a raridade e o botão *Usar título*; o título em uso aparece sob o nome no perfil e nos cartões da Equipe. Quem vê o perfil de outra pessoa enxerga só o que ela conquistou.

- **Plano de fundo animado (GIF):** envie o GIF em **Planos de fundo (artes)**, como uma imagem comum. Limites: até 4 MB, 1000×500 px, 150 quadros e 30 s por ciclo (sugestão: 800×300, até 100 quadros); o painel avisa antes de enviar se passar. Para não pesar, o GIF **só anima no perfil e ao passar o mouse na Equipe**; nas listas e miniaturas aparece o primeiro quadro (e fica parado para quem ativou "reduzir movimento").
- **Quando a pessoa sobe de nível e só abre o sistema depois** (Geral): *Celebração completa* (abre ao entrar), *Só um aviso* (aviso no topo que fica até ela abrir a celebração ou dispensar) ou *Não mostrar*. A celebração nunca se perde: fica guardada até a pessoa abrir o sistema. Com o sistema aberto na hora em que sobe, a celebração completa abre sempre.
- **Níveis intermediários:** com *Mostrar o que foi desbloqueado nos níveis intermediários* ligado, quem pula níveis vê *"Você Subiu N Níveis!"* e também as recompensas dos níveis do caminho (até 6).
- **Quem já viu:** mostra o nível de cada pessoa e se a celebração está *Aguardando ver*, *Já viu* ou *Ainda não conferido*. **Mostrar de novo** repete a do nível atual na próxima vez que a pessoa abrir o sistema; **Marcar como vista** cancela uma pendente; **Marcar todos como vistos** zera as pendências de todos.
- **Regras que ajudam a prever:** cada pessoa vê **uma vez** por nível; se pular níveis, vê só a do final; quem já estava num nível quando a função foi ligada **não** é celebrado retroativamente; quem perde XP e volta ao mesmo nível não é celebrado de novo. Ao **reordenar níveis ou mudar a regra de XP**, use *Marcar todos como vistos* se não quiser que ninguém seja celebrado por causa da mudança. A celebração acompanha o nível se ele mudar de posição.

---

## 11. Rotinas do dia a dia (sugestão)

1. **De manhã:** abra *Analytics* e *Pendências*. Olhe **Precisam de você** e **Acima de 24h**.
2. **Ao criar trabalho novo:** *Atribuição por Planilha* para lotes; *Atribuição Única* para casos avulsos.
3. **Quando faltar alguém:** use *Designar* (ou *Distribuir todas pelo automático*) para a fila não parar.
4. **Toda semana:** conferir *Quem deixa / retoma* para entender onde o fluxo trava, e baixar um backup em *Sistema*.
5. **Quando entrar gente nova:** aprovar em *Solicitações de acesso* e conferir o **turno**.
