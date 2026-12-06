# Histórico de versões

## 1.14.11
- **Correção: avisos de `open_basedir` no log.** Em hospedagens que limitam o PHP às pastas do site (aaPanel/OpenLiteSpeed, `open_basedir`), o atualizador e o agendador conferiam caminhos fora da pasta (o PHP do servidor e `/etc/cron.d/rotina`) e cada conferência gravava um *Warning* no log. Agora essas conferências são silenciosas; o comportamento não muda (o PHP continua sendo achado pelo `PATH`).
- **Correção: log cheio de "Deprecated" no PHP 8.5.** As constantes `PDO::MYSQL_ATTR_USE_BUFFERED_QUERY` e `PDO::MYSQL_ATTR_INIT_COMMAND` foram aposentadas (agora são `Pdo\Mysql::ATTR_*`) e, no PHP 8.5, cada conexão com o banco gravava 2 avisos em `php-error.log` (dezenas por minuto). `Db.php` passa a usar a constante nova quando existe e a antiga nos PHP mais velhos, então não há aviso em nenhuma versão (8.0 a 8.5). Nada muda no comportamento da conexão.
- Só correções de log (nada de banco nem de tela). Quem já está na 1.14.10 atualiza normalmente, sem `--force`.

## 1.14.10
- **Logs com limite de tamanho: chega de arquivo imenso.** Quando um log passa de **5 MB** (padrão), ele é **arquivado** (`app.20261206-112233.log`) e um novo começa. A checagem é de um `stat` a cada gravação (e a cada requisição para o `php-error.log`, que pode encher rápido com um erro repetido). Vale para `app.log`, `update.log` e `php-error.log`.
- **Limpeza automática** a cada 10 minutos (pelo agendador do servidor ou "de carona"): guarda **5 arquivos antigos por log**, apaga os com mais de **30 dias** e respeita um **teto de 100 MB** para a pasta inteira (se passar, apaga os antigos mais velhos primeiro). Tudo configurável em `config/config.php` na chave `logs` (`max_mb`, `keep_files`, `keep_days`, `max_total_mb`; veja `config.sample.php`).
- **Sistema → Logs ganhou:** quanto os logs ocupam (barra *x de y*), a lista **Arquivos antigos** (ver, baixar e apagar cada um), **Limpar este log** (esvazia o atual; o arquivo continua e volta a receber registros), **Apagar este arquivo**, **Apagar antigos** (todos, ou só os com mais de 30, 7 ou 1 dia) e **Aplicar limites agora**. Toda ação pede confirmação, os logs atuais nunca são apagados (só esvaziados) e cada ação fica na auditoria (`LOG_CLEAR`, `LOG_DELETE`, `LOG_PURGE`, `LOG_ENFORCE`).
- **Linha de comando:** `./rotina logs` lista os arquivos, o espaço usado e os limites; `./rotina logs-clean` aplica os limites agora, `--old [--days=N]` apaga os antigos e `--clear` esvazia também os atuais (não precisa de banco).
- **API:** `admin/logs` agora devolve `usage` (total, atuais, antigos e limites) e cada arquivo traz `archived` e `base`; novas rotas `admin/logs/clear`, `admin/logs/delete`, `admin/logs/purge` e `admin/logs/enforce` (POST, só ADM). Os nomes continuam vindo da lista da pasta: caminhos como `../config/config.php` seguem recusados.
- Sem migration e sem mudança de banco. Novo teste de integração (acesso, validações e apagar/limpar de verdade; com `ROTINA_ROOT=/caminho/do/projeto` ele cria arquivos antigos reais). Suíte completa: 36 de 36 num banco novo.

## 1.14.9
- **Sistema → Logs:** nova tela para o administrador ler os logs do sistema sem acessar o servidor. Mostra o final do arquivo (mais novo embaixo) de **Sistema** (`app.log`), **Atualizações** (`update.log`) e **Erros do PHP** (`php-error.log`), com filtro *Tudo / Avisos e erros / Só erros*, busca com destaque, 100 a 1000 linhas, modo **Ao vivo** (5 s), cores por gravidade, copiar, baixar o que está na tela e baixar o arquivo inteiro.
- **Segurança dos logs:** só o ADM; só arquivos `.log` dentro de `storage/logs` (nomes como `../config/config.php` são recusados); senhas, tokens, cookies e `Authorization` aparecem como `***`; lê só o fim do arquivo (~512 KB), então um log gigante não pesa; o download completo é auditado (`LOG_DOWNLOAD`). Não exige a extensão `mbstring`.
- **Os erros agora ficam registrados onde dá para ver:** `Util::log` cria `storage/logs` quando a pasta não existe (em instalações novas ela não existia e os avisos iam parar no log do servidor web), e os erros do PHP passam a ir para `storage/logs/php-error.log`. Se a pasta não puder ser gravada, o PHP segue o log padrão do servidor, como antes.
- **Filtro "Prazo / Data Filtro" de volta**, como era. O painel abre em hoje e o título acompanha a data: *Verificações de Hoje* quando é hoje e *Verificações de 30/11* para outra data. Na virada do dia a tela pega o novo "hoje" do servidor. Continua valendo a correção da 1.14.8 (a busca é limpa ao concluir).
- Novo teste de integração dos logs (acesso, permissões e caminhos recusados). Suíte completa: 35 de 35 num banco novo.

## 1.14.8
- **Correção: ao concluir uma verificação, a fila "sumia" e aparecia "Tudo limpo!".** A causa era o campo **Buscar PPPoE…**: o texto buscado ficava no campo depois de concluir a verificação, então a lista continuava filtrada por um PPPoE que já tinha saído da fila, mesmo com várias esperando (o contador ainda mostrava "Faltam 19"). O F5 limpava o campo e a fila "voltava". Agora a **busca e o filtro de prioridade são limpos sozinhos** ao concluir ou ao deixar pendente de contato.
- **Mensagem certa quando a busca esconde a fila:** em vez de "Tudo limpo!", aparece *"Nenhuma verificação encontrada para “texto”. Você tem N na fila."* com o botão **Limpar busca e filtros**. "Tudo limpo!" só aparece quando a fila está realmente vazia.
- **Removido o filtro "Prazo / Data Filtro".** No lugar entra só o dia de hoje (somente leitura). Os números de *Verificações de Hoje* são sempre do dia atual, no fuso do servidor, e na virada do dia a tela busca o novo "hoje" sozinha. Isso evita o contador "zerado" de quem deixava a tela aberta de um dia para o outro ou tinha uma data antiga no filtro. A fila em si nunca dependeu desse filtro.

## 1.14.7
- **Quem deixa uma verificação pendente de contato agora ganha um XP pequeno** (padrão: 2 XP; a regra *Pendência deixada (sem concluir)* fica em Ranking & Habilidades → Níveis, junto das outras). Vale **uma vez por verificação** (deixar a mesma pendente de novo não soma outra vez) e **não paga duas vezes**: se o próprio técnico concluir essa verificação depois, vale só a conclusão. O XP aparece no total e nos últimos 30 dias, e já conta para quem ainda não concluiu nada.
- **O técnico não é avisado:** a regra não aparece na tela dele nem nos "Como ganhar XP" (o servidor nem envia esse número ao técnico). O sistema só soma. Só o administrador vê e ajusta o valor.
- **Administrador escreve a própria bio:** o botão *Ver meu perfil e escrever minha bio* agora aparece no *Meu Perfil (ADM)* e leva ao perfil, onde está *Editar bio* (até 500 caracteres). O editor e a gravação já existiam; faltava o caminho até eles.
- Migration `025_pending_xp_index.sql`: índice que mantém o ranking rápido com a nova conta (leva alguns segundos em tabelas grandes). Teste de XP atualizado (novo padrão com `pend`).

## 1.14.6
- **Correção: posições repetidas no Ranking da equipe.** Técnicos com o mesmo XP (por exemplo vários com 0) apareciam com o mesmo número. Agora cada um tem a sua posição (1º, 2º, 3º...), com desempate pelo outro período (todo o período / 30 dias) e depois pelo nome.

## 1.14.5
- **Ranking da equipe redesenhado.** Pódio com o **1º, 2º e 3º lugar** em destaque (coroa e medalhas ouro, prata e bronze, degraus de alturas diferentes) e, abaixo, as **demais colocações numa coluna só**, com a posição grande à esquerda e uma barra de XP em relação ao líder. Antes a lista ia em duas colunas em tela larga e a ordem ficava difícil de ler. As posições são sempre únicas (1º, 2º, 3º...): no empate de XP vale o outro período e, depois, o nome. O resumo mostra "você está em Nº · faltam X XP para o 1º". Vale para técnicos e administradores.

## 1.14.4
- **Três elos novos em SVG:** *Titã do Abismo*, *Soberano Glacial* e *Singularidade Cósmica* entram na lista de **artes prontas** do emblema (o editor de níveis, técnicos e administradores). São desenhos vetoriais: ficam nítidos em qualquer tamanho e funcionam com todas as animações.
- **Três animações novas:** **Brasas**, **Cristais** e **Singularidade**, escolhidas no cartão do nível junto com as outras (estilo e velocidade). Em CSS puro, sem canvas por emblema, então não pesam com a equipe grande. Respeitam *movimento reduzido* e também desenham o selo da Equipe. Não entram no *Automático*: os níveis que já existem continuam iguais.
- Servidor: `Rank::PRESETS` e `Rank::FX` aceitam as chaves novas (`abismo`, `glacial`, `cosmico`; `brasas`, `cristais`, `singular`). Sem migration: a coluna `fx` já comporta os nomes.

## 1.14.3
- **Níveis e Ranking da equipe agora estão na barra lateral.** A janela *Níveis e ranking* (4 abas) foi removida. *Ranking & Habilidades* ganhou subitens diretos: **ADM** → Níveis · Ranking da equipe · Habilidades; **técnico** → Meu nível · Níveis · Ranking da equipe (item próprio; *Meu Dashboard* voltou a ser um item simples).
- **Técnicos | Administradores dentro da página**, em vez de duas abas a mais; níveis em duas colunas e ranking em lista (duas colunas em tela larga), com "você está em Nº".
- **Rascunho do ADM preservado** ao trocar entre os subitens de Ranking & Habilidades.
- **Elos alinhados.** Cada elo fica numa **caixa de tamanho fixo** (cartão do ranking, lista de níveis, linhas do ranking e cartões do editor) e a coluna de XP tem **largura fixa**, então o emblema não muda de lugar nem de tamanho conforme o número de XP ou o texto ao lado.
- **"Meu ranking" abre na hora.** A tela usa o que já está carregado (só consulta o servidor se os dados tiverem mais de 30 s), o esqueleto agora tem o formato do cartão, e o conteúdo só é redesenhado quando muda (a atualização periódica não recria os elos nem reinicia a animação).
- Atalhos do perfil e do cartão *Meu ranking* levam direto à página. Só `public/index.html` e a documentação: sem migration e sem mudança de API ou banco.

## 1.14.2
- **Correção: número da Equipe errado até clicar.** O número ao lado de *Equipe & Aprovações* (menu e cartão *Equipe*) contava só os técnicos até a aba ser aberta e, ao clicar, "pulava" para o total certo, com os administradores. Agora é sempre a mesma conta (**técnicos + administradores aprovados**) e o ADM carrega a equipe **já ao entrar**, então o número (e o *online/total*) sai certo desde o começo. Fora da aba Equipe, o número do menu se renova a cada 1 minuto (dentro dela, a cada 15 s, como antes).
- **Equipe separa técnicos e administradores.** Em vez de tudo misturado, a Equipe mostra a seção **Técnicos** e, logo abaixo, a seção **Administradores · (categoria)**, cada uma com a sua contagem e a sua hierarquia de níveis (a dos administradores continua separada e editável em *Ranking & Habilidades*). Dentro de cada seção a ordem é a de antes (presença e nome). Vale para a Equipe do ADM e a do técnico.
- **Fim da sensação de trava nos cartões da Equipe.** A lista era **reescrita inteira** a cada batimento (15 s) e a cada atualização do ranking: todos os cartões eram recriados, as animações dos selos recomeçavam do zero e as fotos eram redecodificadas. Agora cada cartão tem uma chave e só o que mudou é ajustado no próprio elemento (ex.: *Visto há 3 min*), então os selos seguem animando sem solavanco. A barra de modos da Equipe também só é redesenhada quando muda.
- **Mais leve com equipe grande.** Cartão fora da tela não é pintado (as animações dele param até aparecer), e com **mais de 8 cartões** os efeitos mais pesados dos selos (filtros, sombras animadas e o brilho do texto) ficam desligados; o giro e o reflexo continuam. Respeita *reduzir movimento*, como antes.
- **Janela *Níveis e ranking*: abas dos administradores.** A aba *Administradores* virou **Ranking dos administradores** (categoria e ranking) e, ao lado, nova aba **Níveis dos administradores** (a hierarquia: faixas de XP e descrições de cada nível).
- Só `public/index.html` e a documentação: sem migration e sem mudança de API ou banco.

## 1.14.1
- **Cartões de *Ranking & Habilidades* abrem em janela (modal).** Clicar em um **nível**, **grau** ou **habilidade** abre uma janela para editar, como no resto do sistema, em vez de abrir o formulário dentro da página. A janela trabalha numa **cópia**: **Aplicar** leva a alteração para o rascunho da página (que continua só valendo em *Salvar*), e **Cancelar**, o X ou a tecla **Esc** descartam. O cartão tracejado *Adicionar* abre a mesma janela em branco (cancelar não cria nada) e o **Remover** fica dentro da janela, com a confirmação das consequências de sempre.
- **Animação do elo dentro da janela do nível.** O editor de estilo e velocidade da 1.14.0 agora fica na janela do nível, com a prévia ao vivo; o cartão do nível mostra o emblema já animado. O seletor de emblema abre por cima da janela, e vincular técnicos a uma habilidade continua valendo na hora.
- Correção de texto: eram **28** ícones novos de habilidade (o changelog dizia 31).
- Só `public/index.html` e a documentação: sem migration e sem mudança de API ou banco.

## 1.14.0
- **Cada elo tem a sua animação, escolhida pelo ADM.** Em *Ranking & Habilidades*, ao abrir o cartão de um nível (técnicos e administradores), há uma nova área **Animação do elo** com os estilos: **Borda giratória**, **Pulso** (o emblema respira e o ícone bate), **Raios**, **Faíscas**, **Órbita**, **Aurora**, **Ondas**, **Reflexo** e **Sem animação**. Cada botão já mostra a animação funcionando, e o emblema do cartão acompanha a escolha na hora (vale ao salvar). Vale também para imagem enviada e para o selo da Equipe.
- **Raios.** Novo estilo: raios elétricos estalam em volta do emblema em **momentos irregulares** (três clarões por ciclo, cada um em posição diferente), com um brilho que acende junto e arcos por dentro do emblema. No selo da Equipe, os raios cruzam a pílula e ela dá um clarão.
- **Nada mais igual.** O padrão agora é **Automático**: cada nível ganha um estilo diferente (Reflexo, Borda giratória, Faíscas, Pulso, Ondas, Órbita, Raios, Aurora...), então a lista da Equipe não parece mais tudo igual. Escolhendo um estilo, o ADM fixa o do nível.
- **Tempo das animações.** Cada nível tem **velocidade de 50% a 200%** (controle deslizante, com atalhos *Lenta*, *Normal* e *Rápida*), que vale para o anel, o brilho, o reflexo, os raios e o texto do selo. E **cada pessoa começa a animação em um ponto diferente** (a defasagem vem do código da pessoa), então os selos da Equipe não piscam nem giram todos ao mesmo tempo.
- **Leve e acessível, como antes.** Só CSS, sem canvas por emblema; abaixo de 24px continua só um brilho fixo. Respeita *reduzir movimento* do sistema (os raios e as ondas ficam escondidos e o selo parado).
- **Migration `024_rank_fx.sql`** (aditiva): colunas `fx` (padrão `auto`) e `fx_speed` (padrão 100) em `rank_levels` e `adm_rank_levels`. Quem já usa não precisa fazer nada: tudo começa em Automático / Normal. A API `admin/rank` aceita `fx` e `speed` em cada nível (sem eles, vale `auto`/100, então telas antigas continuam funcionando); `rank` devolve `fx` e `fxSpeed`.
- **Testes:** novas verificações em `tests/rank.test.php` (estilos e limites de velocidade) e no `tests/api.test.js` (escolher, salvar, ler e recusar valores inválidos).

## 1.13.0
- **Elos animados nos emblemas do ranking.** Os emblemas de nível ganham os efeitos do catálogo de elos: borda giratória, brilho pulsante, reflexo e partículas, com cor, brilho e velocidade que **crescem a cada nível** (1 a 13). O efeito vem do **nível**, não da arte: vale para os emblemas prontos e também para a imagem enviada pelo ADM. Os administradores usam os temas extras (Celestial, Glacial, Abissal, Prismático), acima dos técnicos.
- **Visível na Equipe.** O selo de nível dos cartões da Equipe (técnicos e administradores) virou a **pílula animada** do catálogo (borda giratória, reflexo e texto com brilho). No ranking, cada linha ganhou um emblema animado de 36px.
- **Leve.** Só CSS (sem canvas por emblema), então não pesa com muita gente na tela. Cada tamanho recebe o que cabe (abaixo de 24px só um brilho fixo; a partir de 40px também as partículas). Respeita *reduzir movimento* do sistema do usuário. As amostras do seletor de arte do ADM ficam paradas.
- Sem migration e sem mudança de API ou banco: só `public/index.html`.

## 1.12.0
- **Confirmação antes de excluir, com as consequências.** Remover um **nível**, um **grau** ou uma **habilidade** agora pergunta antes e mostra o efeito real: quantas pessoas estão no nível e para onde vão; quantos vínculos de técnicos estão no grau e o que acontece com os ajustes fixos; quantos técnicos perdem a habilidade e quantos vínculos definidos pelo ADM são apagados; e se há imagem de emblema que será apagada. Descartar um item novo ainda não salvo também avisa que ninguém é afetado. Ao **Salvar**, a remoção de graus e de habilidades pede uma segunda confirmação (é o momento irreversível).
- **Ajustes do ADM acompanham o grau certo.** Ao remover ou reordenar graus, os ajustes fixos do ADM seguem o **grau** (não o número): quem tinha fixo o grau removido passa ao anterior, e os graus seguintes sobem de número mantendo nome e ajustes. A API de graus aceita `lvl` (o grau de origem) em cada item.
- **Equipe (visão do ADM):** o nível dos técnicos aparece no mesmo lugar do nível dos administradores (logo abaixo da linha de presença). A visão do técnico não mudou.
- **Ranking & Habilidades em cartões.** Níveis, graus e habilidades agora são **cartões**: um clique abre o cartão para editar (um aberto por vez), e há um cartão tracejado para **adicionar** e o botão de **remover** dentro de cada um. O cartão fechado mostra só o emblema, o nome e o resumo (regra e quantos técnicos têm), então a página fica leve.
- **Vincular habilidade a técnico.** Dentro do cartão de cada habilidade, o ADM vê os **técnicos que a têm** e muda o grau de maestria de cada um (Auto, ocultar ou 1..N) na hora, e pode **vincular um técnico novo** escolhendo o grau. Vale para habilidades automáticas e "só o administrador atribui". Também continua possível ajustar pelo perfil do técnico.
- **Tela muito mais rápida.** Com 200 mil verificações concluídas e 400 mil linhas de auditoria, o ranking caiu de ~1,2 s para ~0,25 s e as habilidades de ~0,65 s para ~0,15 s. O XP e as habilidades agora saem de **uma só consulta** (`Agg`) coberta por índice, em vez de duas varreduras completas; o ranking dos ADM faz 2 consultas em vez de 4; e a página usa o que já está carregado em vez de buscar de novo ao abrir.
- **Migration `023_speed_ranking.sql`** (aditiva): colunas virtuais `on_time` e `doc_ok` em `verifications` (mesma regra de antes), índices `ix_verif_agg` e `ix_verif_agg30` em `verifications` e `ix_audit_event_user` em `audit_log`. Em bases muito grandes, criar os índices leva alguns segundos na atualização. O backup já ignora colunas geradas.

## 1.11.1
- **Adicionar e remover níveis.** Nos dois rankings (técnicos e administradores) o ADM agora pode **adicionar** níveis (de 2 a 10) e **remover** os que não quiser. A numeração se refaz sozinha pela posição na lista e a **imagem de emblema acompanha o nível** certo. Nada é gravado por pessoa, então o nível de cada um é só recalculado pelo XP. Antes, a quantidade era fixa (6 e 4). A API de `admin/rank` aceita `levels` com `lvl: null` (nível novo) e qualquer subconjunto dos existentes.
- **Equipe sem separação.** Administradores e técnicos aparecem **juntos**, na mesma ordem (presença e nome); o ADM não fica mais no topo. O cartão do ADM continua com o selo e o nível dele.
- **Nomes padrão neutros.** Os níveis do ranking não levam mais a marca do projeto original: **Recruta**, Guardião da Conexão, Cavaleiro de Elite, Mestre do Suporte, **Lenda do Suporte** e **Lendário** (técnicos) e Capitão da Operação, Comandante, Almirante e **Soberano** (administradores). Todos continuam editáveis pelo ADM em *Ranking & Habilidades* (nome, XP, descrição e emblema).
- **Migration `022_neutral_rank_names.sql`** (aditiva): renomeia **só** quem ainda estiver com o nome padrão antigo; nomes que o ADM já personalizou não são tocados. As migrations 020 e 021 **não foram alteradas** (migration já aplicada nunca se edita; o instalador e a atualização por pacote recusam). Em instalação nova elas criam os nomes antigos e a 022 os troca logo em seguida, então o resultado final é o mesmo para todos.
- Docs, testes e o código sem a marca (restam só os textos históricos das migrations 020 e 021, que não podem ser editadas).

## 1.11.0
- **Administradores aparecem na Equipe.** Técnicos e ADM agora veem os administradores na aba **Equipe** (cartão próprio, com a categoria superior e o nível no ranking dos ADM) e podem abrir o **perfil** deles (bio, presença e ranking; sem fila nem indicadores de atendimento). O e-mail e o último acesso continuam só para o ADM.
- **Habilidades automáticas.** O sistema passa a **identificar sozinho** as habilidades de cada técnico e o **grau**, a partir das verificações concluídas. Cada habilidade do catálogo tem uma **regra**: *procedimentos escolhidos*, *verificações resolvidas*, *O.S. criadas*, *contato com o cliente*, *observações completas* (80+ caracteres) ou *só o administrador atribui*. O grau N exige **base x multiplicador do grau** atividades (padrão: base 5 e multiplicadores 1, 4, 10 e 25 = 5, 20, 50 e 125); para passar da metade dos graus o técnico também precisa de um **mínimo de resolvidas** (padrão 50%). Como o XP, é **calculado** na hora, nunca gravado.
  - **O técnico não escolhe mais nada.** Quem edita é o **ADM**, no perfil do técnico (**Ajustar**): define um grau fixo, **oculta** ou volta ao **automático**; o ponto amarelo no emblema marca o que foi ajustado. As marcações antigas (`user_skills`) ficam no banco, sem uso: nada é apagado.
  - **Graus e emblemas personalizáveis:** em *Ranking & Habilidades* o ADM adiciona, renomeia, recolore e remove os **graus** (de 1 a 6), e em cada habilidade escolhe nome, **ícone**, **cor**, descrição, regra, base e taxa mínima.
- **Emblemas mais bonitos e discretos.** As habilidades no perfil viram **emblemas** (ícone de traço fino + número do grau, com a cor da habilidade no ícone e a do grau no anel), sem texto. **Ao passar o mouse (ou tocar)** abre o detalhe: grau, atividades, taxa de resolvidas, quanto falta para o próximo grau e se é automático ou ajustado pelo ADM. 28 ícones novos em SVG.
- **Ranking exclusivo dos administradores.** Todo ADM pertence, por padrão, a uma **categoria superior** (nome editável, padrão *Comando*), separada do ranking dos técnicos, com **níveis próprios** (Capitão da Operação, Comandante, Almirante e Soberano), emblemas e regra de XP editáveis. O XP vem do trabalho de gestão registrado na auditoria (dias de acesso, pessoas/férias/afastamentos, operação e sistema). Nova aba **Administradores** no modal de ranking e na página *Ranking & Habilidades*.
- **Afastamentos e limpeza do histórico de férias.** O ADM registra **afastamentos** (atestado médico, licença, treinamento, folga ou outro motivo) de um técnico, inclusive **retroativos** (até 60 dias, até 365 dias de duração). Valem como férias: o técnico fica **fora das verificações e da redistribuição** e o que ele tinha aberto e não iniciou volta à fila central. A equipe vê só "afastado"; o **motivo** é do ADM e do próprio técnico. Também dá para **alterar o último dia** (prorrogar/antecipar) e **limpar o histórico** (tudo, ou só o que terminou há mais de 30/90 dias; ou um registro): nunca apaga o que está em andamento, agendado ou aguardando.
- **Banco de dados:** migration `021_skills_auto_adm_leave.sql` (aditiva): novas colunas em `skills` e `vacations`; novas tabelas `skill_grades`, `user_skill_overrides` e `adm_rank_levels`. Novas classes `AdmRank` e a `Skills` reescrita.
- **API:** `profile/skills` agora é **só do ADM** (corpo `{userId, skills:[{id, level, note}]}`; `level` nulo = automático, 0 = ocultar); `admin/skills` aceita também `grades`; `admin/rank` e `admin/rank/art` aceitam `track: "adm"`; `rank` traz o bloco `adm`; `rank/art` aceita `track=adm`; novas `vacations/extend` e `vacations/clear`; `team` e `profile` incluem administradores.
- **Testes:** novo `tests/skills.test.php` (63 verificações das regras puras) e novos testes em `tests/api.test.js` (ADM na equipe, ranking dos ADM, habilidades automáticas e ajustes, graus, afastamento de ponta a ponta). Corrigido no `api.test.js` o teste de retrabalho (colisão de id e sessão antiga).
- **Para quem já usa:** atualizar normalmente (a migration roda sozinha). Os técnicos passam a ver as habilidades calculadas; o que eles tinham marcado antes deixa de valer.

## 1.10.1
- **Ranking e Habilidades em tela própria.** No menu do técnico, **Meu Dashboard** agora é um item com submenu: **Painel** (os gráficos e indicadores, exatamente como eram antes da 1.10.0) e **Ranking & Habilidades** (cartão **Meu ranking**, hierarquia de níveis, ranking da equipe e as **Habilidades**). O dashboard voltou a ser exclusivo dos gráficos, sem misturar com o ranking.
- Só front-end: **não há migration nova**, nem mudança de rotas ou de regras. O submenu lembra se estava aberto ou fechado. Nada a fazer além de atualizar.
- Documentação atualizada (`docs/01` e `docs/02`).

## 1.10.0
- **Ranking de níveis (XP) com emblemas.** Cada verificação concluída rende XP e o técnico sobe de nível: **Recruta** (0–499), **Guardião da Conexão** (500–999), **Cavaleiro de Elite** (1.000–1.999), **Mestre do Suporte** (2.000–3.499), **Lenda do Suporte** (3.500–4.999) e **Lendário** (5.000+). Padrão de XP: 10 por conclusão, +5 resolvida, +3 no prazo, +2 prioridade Alta, +5 Urgente.
  - **O XP é calculado, não gravado:** sai sempre das verificações concluídas (uma linha por conclusão, como a produtividade), então vale também para o histórico anterior a esta versão e nunca "descola". Reabrir um PPPoE não tira XP de quem concluiu antes.
  - **Onde aparece:** *Meu Dashboard* (cartão **Meu ranking** com emblema, barra até o próximo nível, posição e como ganhar XP), **perfil do técnico**, **cartões da Equipe** (técnico e ADM) e **cabeçalho**. Janela **Níveis e ranking** com a hierarquia (faixas de XP e descrições) e o **ranking da equipe** (todo o período ou últimos 30 dias). O técnico recebe um aviso ao subir de nível.
  - **ADM escolhe as artes dos emblemas:** nova página **Ações rápidas → Ranking & Habilidades**. Para cada nível, escolhe uma das **16 artes prontas** ou **envia a própria imagem** (JPG/PNG/WebP, cortada em 256×256, transparência preservada; dá para voltar à imagem enviada ou removê-la). Também edita **nome, XP mínimo e descrição** de cada nível e os **pontos de XP**; mudar a regra recalcula tudo.
- **Habilidades dos técnicos.** Área **Habilidades** no *Meu Dashboard*: o técnico marca o que sabe fazer e o grau (1 Iniciante, 2 Intermediário, 3 Avançado, 4 Referência); **Habilidades da equipe** mostra quem tem cada uma. Aparecem também no perfil. O ADM define o **catálogo** (até 40, com ícone; sete padrão) e pode ajustar as habilidades de qualquer técnico pelo perfil dele. Remover uma habilidade do catálogo apaga a marcação dos técnicos (o ADM é avisado antes).
- **Banco de dados:** migration `020_rank_skills.sql` (aditiva): tabelas `rank_levels` (com os 6 níveis padrão), `skills` e `user_skills`. A regra de XP fica em `app_state` (`rank_xp`). Novas classes `Rank` e `Skills`; rotas `rank`, `rank/art`, `skills`, `profile/skills`, `admin/rank`, `admin/rank/art` e `admin/skills`; `profile` passou a devolver `rank` e `skills`.
- **Para quem já usa:** nada a fazer além de atualizar (a migration roda sozinha). Os emblemas padrão são artes prontas (ícone + degradê); para usar as imagens do seu projeto, envie-as em *Ranking & Habilidades*.
- **Testes:** `tests/rank.test.php` (regras puras, sem banco) e novo teste em `tests/api.test.js`. Também corrigido, no teste de exclusão de usuário, o login do técnico com a senha anterior à troca.
- Documentação atualizada (`docs/01`, `02`, `03`, `04`, `05`, `06` e README).

## 1.9.1
- **Monitoramento na seção Sistema.** O diagnóstico da redistribuição saiu da página de regras e foi para uma subseção nova, **Sistema → Monitoramento** (o menu *Sistema* agora tem *Geral*, com o que já existia, e *Monitoramento*). Mostra o estado do motor, o diagnóstico "Está tudo certo?", as últimas movimentações e o histórico dos ciclos, e atualiza a cada 15 s **só enquanto a página está aberta** (sem consulta em segundo plano). Na página da Redistribuição ficou uma faixa de estado com atalho e a contagem de problemas/avisos.
- **Pendências mais limpas e compactas, e contadores desde o login.** A fila central e o Acompanhamento agora usam linhas enxutas: login e etiquetas (urgente, trocas, situação) na primeira linha, os detalhes (quem deixou/recebeu, tempo, prazo, conjunto) em uma linha de texto pequeno com ícones, a nota limitada a 2 linhas (clique para ver tudo) e botões compactos (*Designar*/*Reatribuir* e *Histórico* só com ícone). Cada pendência ocupa bem menos altura e não há mais colunas largas. Cartões do topo também menores. **Os números das abas e o selo vermelho do menu (técnicos que ainda não abriram o sistema) agora aparecem já ao entrar no sistema**, e não só depois de abrir a tela de Pendências; seguem atualizados a cada 45 s.
- Só front-end: **não há migration nova** (as 018 e 019 do 1.9.0 continuam valendo). Nada a fazer além de atualizar.

## 1.9.0
- **Novo: férias dos técnicos.** O ADM registra (já aprovada) ou o técnico **solicita no próprio perfil** (*Minhas férias*) e o ADM aprova/recusa em *Equipe & Aprovações → Férias* (selo no menu quando há solicitação). Quem está de férias **fica fora das verificações**: não recebe pela redistribuição, designação, atribuição automática, reatribuição nem "assumir" (o servidor recusa com mensagem clara). Ao começar, o que ele tinha em aberto e **não iniciou volta para a fila central** (opcional ao aprovar) e a redistribuição dispensa a espera mínima nelas. Até 90 dias por período, sem sobreposição; dá para cancelar as agendadas e encerrar as em andamento. **A equipe vê o status** no cartão e no perfil (*De férias até dd/mm*, e *Férias de dd/mm a dd/mm* até 30 dias antes). Rotas `vacations`, `vacations/request|create|decide|cancel`; classe `Vacation`; evento `FERIAS_DEVOLVIDA` na linha do tempo.
- **Redistribuição: agora dá para ver quando ela está acontecendo e se está tudo certo.** Antes só aparecia "última execução" quando o motor movia algo; rodando sem mover (ainda na espera, sem técnico elegível, todos no limite) a tela não mostrava nada. Agora cada ciclo é registrado com o motivo, a tela se atualiza sozinha a cada 15 s e mostra: faixa de estado do motor (rodando / parou / desligado), **diagnóstico** com ✔/⚠/✖ (motor e agendador, turnos sem técnico, quantos técnicos podem receber e por que os outros não, fila: prontas × aguardando × esgotadas, pendência pronta sem ninguém para receber), últimas movimentações e histórico de ciclos. Tabela `redistribution_runs` (só grava quando algo muda; 30 dias).
- **Pendências sem rolagem lateral e com paginação melhor.** A fila central, o Acompanhamento e o ranking *Quem deixa/retoma* deixaram de ser tabelas largas: cada pendência é uma linha em grade que se reorganiza no celular (texto longo quebra em vez de empurrar a tela). Páginas de 10/20/50/100 (padrão 10); o paginador ganhou **primeira/última página** e janela maior, e ao trocar de página a lista volta ao topo.
- Migration `019_vacations_and_redist_log.sql` (aditiva). Testes novos (férias de ponta a ponta + diagnóstico). Docs `03`, `04` e `05` atualizadas.
- **Para quem já usa:** atualizar normalmente (a migration roda sozinha). Nada muda para ninguém até haver férias registradas.

## 1.8.17
- **Novo: acompanhamento das pendências que já foram para um técnico.** Quando a pendência sai da fila central (redistribuição, designação, reatribuição ou técnico que assume), o ADM antes não tinha mais como saber se alguém realmente a pegou; o técnico pode nem entrar no sistema, e há pendências urgentes. A tela *Pendências* ganhou a aba **Acompanhamento**: cartões (*Com o técnico*, *Técnico não viu*, *Urgentes*, *Paradas +4h*, *Prazo vencido*, *Concluídas*), busca, filtro de origem e de concluídas, e por linha o técnico (online/visto há/último login/fila), quem enviou e quando, a situação (*Não abriu o sistema*, *Viu, não iniciou*, *Em atendimento*, *Concluída*), a nota de quem deixou e os atalhos **Reatribuir** e **Histórico**. O que exige ação (urgente, atrasada ou parada que o técnico não viu) fica destacado e vem primeiro, e o menu *Pendências* mostra um selo com as entregas ainda não vistas.
  - **Como sabe que o técnico "viu":** nova coluna `verifications.handoff_seen_at`, gravada pelo servidor quando o técnico carrega a própria fila depois da entrega. Não altera a versão da verificação (não gera conflito nem atualização nos outros painéis). Volta a vazio a cada nova entrega e quando a verificação volta para a fila central. Quem assume sozinho já nasce como "viu".
  - Rota nova `GET pending/followup` (só ADM). Migration `018_handoff_followup.sql` (aditiva, com retroativo que evita alerta falso nas entregas antigas já iniciadas, concluídas ou com o técnico ativo depois do envio).
  - Teste de integração novo cobrindo designar → não viu → viu → iniciou → concluiu e o 403 para técnico.
- **Para quem já usa:** atualizar normalmente (a migration roda sozinha). Docs `03` e `05` atualizadas.

## 1.8.16
- **Correção: a redistribuição só funcionava com ADM ou técnico logado.** A rotina só era disparada pelas consultas que o painel faz a cada 5 s (`stamp`/`bootstrap`), e essas exigem sessão. Sem ninguém logado, nada a disparava, e o sistema não trazia agendador próprio (o `cron` era "opcional", só na documentação). A regra de distribuição em si estava certa; faltava quem a chamasse.
  - **Agendador do servidor (a correção de verdade):** novo `sudo ./rotina cron-install` grava `/etc/cron.d/rotina` (a cada minuto, como o usuário do site; sem root usa o crontab do usuário) e `./rotina cron-remove` remove. O `install.sh` oferece instalar (`--cron` / `--no-cron`). Alternativa ao cron: comando `worker` (`php bin/rotina.php worker`) com o serviço `deploy/rotina-worker.service`. Roda 24 h, **sem ninguém logado**.
  - **Gatilho extra sem login:** abrir a **tela de login** também dispara a redistribuição (rota pública `branding/login`), no mesmo limite de 1x por minuto e com a mesma trava.
  - **Aviso no painel:** com a redistribuição ligada e sem sinal do agendador (cron/worker) nos últimos 3 min, a tela **Redistribuição** mostra um aviso amarelo com o comando para ativar. Antes a falha era silenciosa.
  - **Cron a cada minuto não pula mais ciclo:** o intervalo mínimo entre execuções passou de 60 s para 55 s; com 60 exatos, um disparo do cron 1 s adiantado era descartado e a rotina acabava rodando só de 2 em 2 min.
  - **Uma rotina não derruba as outras:** a redistribuição agora roda **primeiro** em cada volta e cada rotina (redistribuição, métricas, fechamento noturno) é isolada; se uma falhar, vai para o log e as demais seguem.
  - **Instalação automática na atualização:** nova classe `Scheduler`. Ao concluir uma atualização (pela tela ou por `./rotina update`) o sistema tenta instalar o agendador no **crontab do usuário que roda o sistema** (não precisa de root). Na **primeira** atualização para esta versão, quem roda é o atualizador antigo (que não sabe disso); por isso o sistema também tenta no primeiro acesso depois de atualizar, no máximo 1x por dia enquanto não houver sinal do agendador. Com `sudo ./rotina update`, ao final é instalado o definitivo em `/etc/cron.d` (e a cópia do crontab do usuário é retirada, sem duplicar). Para desligar: `'auto_cron' => false` em `config/config.php`. Fica registrado na auditoria (`SCHED_INSTALL`) e no log.
- **Para quem já usa:** normalmente nada a fazer, o agendador entra sozinho ao atualizar. Se o servidor não permitir (sem o programa `crontab`, `exec` desabilitado ou usuário sem acesso ao cron), a tela Redistribuição mostra o aviso e basta rodar `sudo ./rotina cron-install`. Sem migration. Quem já tinha `cron` próprio não precisa mudar nada.
- Documentação atualizada (`docs/04`, `05`, `06`), README e `config.sample.php`.

## 1.8.15
- **Tag "Reatribuída por X".** Quando o ADM passa uma verificação em aberto (inclusive uma que já estava em atendimento) para **outro técnico**, o técnico que recebe agora vê o selo **REATRIBUÍDA · por (nome do ADM)** no cartão, um aviso no cartão de *Aguardando início* e uma faixa na janela de atendimento e no detalhe, com há quanto tempo foi reatribuída. O selo sai quando a verificação é concluída, deixada pendente, assumida por outro técnico ou entregue pela Redistribuição. Reatribuir para o **mesmo** técnico não gera selo. A nota de motivo do ADM continua só na auditoria.
- **Reabrir pelo ADM pergunta para quem direcionar.** Antes, a verificação reaberta ia sempre para o técnico que concluiu a anterior. Agora o ADM escolhe o técnico na hora; a tela **sugere outro técnico** (do mesmo turno e com menos verificações em aberto) e, se ele escolher o mesmo que concluiu a anterior, mostra um aviso (não bloqueia). Esc ou *Não, manter concluída* cancelam. O técnico que reabre a **própria** verificação segue como antes (vai para a sua fila, com confirmação).
- **Banco de dados:** migration `017_reassign_tag.sql` (aditiva): colunas `reassigned_by` e `reassigned_at`. A API devolve `reatribuidaPor` e `reatribuidaEm` em cada verificação. Nenhuma regra do servidor para reabrir mudou (o ADM já podia criar a reaberta para qualquer técnico aprovado).
- Documentação atualizada (`docs/02`, `03`, `04`, `05`), README e guia de operação.

## 1.8.14
- **Retrabalho: o PPPoE reaberto aparece uma vez só, com o status no próprio PPPoE.** Antes, reabrir uma verificação fazia o PPPoE aparecer como outra linha nos **Conjuntos**, nas **Atribuições únicas** e no **Histórico Concluído**. Agora:
  - **Conjuntos e Atribuições únicas** (lista e detalhe do conjunto): uma linha por PPPoE, com o estado da verificação mais recente dele; totais, barra de progresso e filtros contam o PPPoE uma vez.
  - **Histórico Concluído:** o PPPoE reaberto **não some mais da lista**; fica com o selo **REABERTA · EM ANDAMENTO** (e o botão vira *Em andamento*) até a reabertura terminar. O contador informa quantas reaberturas estão em andamento.
  - **Selo REABERTA com contagem:** `REABERTA`, `REABERTA 2×`, `3×`... conforme o PPPoE volta; `· EM ANDAMENTO` enquanto há reabertura aberta.
  - **Não mudou (de propósito):** cada reabertura continua sendo uma verificação própria no banco e a original continua concluída e intacta. **A produtividade de cada técnico não muda**: a 1ª conclusão continua sendo de quem a fez. O **Banco de Verificações** continua com uma linha por verificação; as filas do técnico, a auditoria e as regras de reabrir (uma aberta por PPPoE, confirmação antes de reabrir) são as mesmas.
- **Indicador de retrabalho (um só):** cartão **Retrabalho** no Analytics do ADM (reaberturas de verificações concluídas no período) e coluna **Reabertas** na tabela de técnicos (conta no dono da verificação reaberta). A API também devolve `totals.rework` para o técnico (as reaberturas das próprias verificações). Os CSV (do ADM e do detalhe do conjunto) ganharam a coluna de reaberturas do PPPoE.
- **Banco de dados:** migration `016_rework_chain.sql` (aditiva): coluna `root_id` (a primeira verificação da cadeia de reaberturas) com índice, preenchida só nas reabertas, inclusive nas já existentes. A original **não** é alterada. A API passa a devolver `reopens` e `chain` em cada verificação.
- **Documentação:** `docs/04` (seção 3, *Retrabalho: um PPPoE, várias verificações*) e `docs/05` (seção *Retrabalho: cadeia de reaberturas*, com o modelo, consultas SQL e as regras para futuras atualizações); guias do técnico e do ADM e glossário atualizados.
- Teste de integração novo (`tests/api.test.js`): cadeia de reaberturas, original intacta, indicador de retrabalho e coluna do CSV.

## 1.8.13
- **Aviso antes de reabrir uma verificação.** Ao clicar em **Reabrir** (na lista do Histórico Concluído ou dentro do detalhe da verificação), o sistema agora pergunta antes: mostra o PPPoE, explica que será criada uma **nova verificação (REABERTA)**, para a fila de quem ela vai (a sua, ou a do técnico dono, quando é o ADM) e que a atual continua concluída, com o resultado preservado. Só reabre em **Sim, reabrir**; **Não, manter concluída** (ou Esc) cancela e, no detalhe, a janela continua aberta. Se o PPPoE já tiver outra verificação em aberto, o aviso de bloqueio de sempre aparece direto, sem perguntar. Só front-end; sem migration.

## 1.8.12
- **Gerenciar usuários com paginação.** A lista agora é dividida em páginas de **10, 20 ou 50** usuários (com *Ir para* quando há muitas páginas). Mudar a busca, o filtro *Todos/Técnicos/ADM* ou o tamanho da página volta à primeira página, e depois de uma exclusão a página atual se ajusta sozinha.
- **Exclusão definitiva de usuário, sem corromper o sistema.** Novo botão **Excluir** em cada usuário (menos você mesmo). Antes de confirmar, o ADM vê **as consequências**: a conta some e não volta (só por backup); as **verificações em aberto** precisam ir para um técnico escolhido na hora; as **concluídas** ficam nos totais e no histórico como **“Usuário removido”**; a produtividade individual por dia é apagada; a auditoria continua mostrando o que a pessoa fez (com o e-mail e “(excluído)”). A confirmação exige **digitar o e-mail** do usuário. Tudo roda numa **única transação** (ou conclui inteiro, ou nada muda), registra `USER_DELETE` na auditoria e derruba a sessão do excluído na hora. Não exclui a si mesmo, o usuário-sistema nem o único ADM ativo. Antes só era possível excluir quem não tinha nenhuma verificação (o banco recusava os demais).
- Novas rotas `admin/users/delete-preview` e `admin/users/delete`; nova classe `UserDeletion`. Sem migration (o usuário-sistema “Usuário removido”, bloqueado, é criado na primeira exclusão que precisar dele). Documentação atualizada.

## 1.8.11
- **Removido o limite de tentativas por IP.** O login (antes 30 tentativas em 15 min) e o pedido de cadastro (antes 10 por hora) não são mais bloqueados por IP; ninguém recebe mais "Muitas tentativas". A falha de login continua registrada na auditoria. Mantido apenas o limite de trocas de foto por usuário. Sem migration.

## 1.8.10
- **Aviso das observações, menor e mais direto.** Na janela de atendimento, a caixa grande acima do campo ("Muito importante: escreva o que você fez e o que encontrou. Se ficar em branco, ninguém sabe o que foi feito, e você não consegue concluir.") foi trocada por **uma linha curta logo abaixo do campo**, na mesma linha do "Salva sozinho": em amarelo, "Escreva o que fez e o que encontrou para poder concluir." (ou "Já há texto de antes: acrescente o que você fez."); em verde, "Anotado." quando há texto novo. O exemplo dentro do campo também ficou mais curto ("O que o cliente relatou, o que você fez e como ficou."), e o campo ganha mais espaço. A regra não mudou: para concluir é preciso escrever algo novo (mínimo de 5 caracteres), e o selo **Obrigatório** continua no título. Documentação atualizada. Sem migration.

## 1.8.9
- **Aviso de pendência recebida, só informativo.** Quando o técnico recebe uma verificação que estava pendente (por assumir, por redistribuição ou por designação do ADM), o sistema agora **apenas informa** que ela estava pendente de contato; não reforça mais que "agora é sua responsabilidade". No card aparece o selo **RECEBIDA** com "Estava pendente de contato"; na janela de atendimento, "Esta verificação estava pendente de contato", com quem deixou, há quanto tempo e a nota dele (como antes). Documentação atualizada. Sem migration.

## 1.8.8
- **"Pendentes" x "Pendentes de contato" deixaram de se confundir.** Nos filtros e ordenações de **Verificação** (conjuntos e atribuições únicas, inclusive o detalhe do conjunto), no **Banco de Verificações** e no perfil do técnico, o que era "Pendentes" (= não concluídas) agora se chama **"Em aberto"**; no Banco, "Pendentes na Fila" virou **"Aguardando início (no prazo)"**, que é o que ele realmente filtra. "Pendente de contato" fica reservado para a fila central. A ordenação "Mais pendentes" virou "Mais em aberto".
- **Números do menu que não crescem para sempre.** O número ao lado de **Conjuntos** e de **Atribuições únicas** agora conta **só o que ainda tem verificação em aberto**: conjunto 100% concluído e atribuição única concluída saem da conta, e quando não resta nada o número some (o ponteiro mostra "N conjunto(s) com verificação em aberto"). No técnico, o número do **Histórico Concluído** foi removido (tudo ali já está concluído). As listas continuam mostrando os concluídos, com o filtro *Concluídas*.
- **Avisos do sistema no lugar do pop-up do navegador.** "Distribuir agora" (Redistribuição) ganhou um aviso próprio que mostra **quantas pendências** serão distribuídas, o que acontece com elas, quantas esgotaram o limite de trocas (ficam para o ADM) e oferece **Simular primeiro**. O mesmo aviso passou a valer para "Distribuir todas pelo automático" (com atalho *Ajustar a regra*) e para remover o plano de fundo, excluir/limpar backups, aplicar atualização e voltar versão. Esc cancela e clicar fora não fecha; nos avisos de exclusão o foco já começa em *Cancelar*.
- **Campos de data (prazo) abrem ao clicar.** Antes, só o ícone do calendário abria a seleção, e no tema escuro esse ícone ficava praticamente invisível. Agora o calendário usa o tema escuro, o ícone é sempre visível e **clicar em qualquer ponto do campo** abre a seleção (valendo para todos os campos de data do sistema).
- Documentação atualizada (glossário "em aberto" x "pendente de contato", números do menu, avisos e campos de data). Sem migration.

## 1.8.7
- **Documentação reescrita, de ponta a ponta.** O README virou uma porta de entrada curta (o que é, início rápido, índice) e a documentação foi organizada em `docs/`, um documento por assunto:
  1. **Visão geral:** o que o sistema faz, perfis, glossário, mapa de telas e o caminho de uma verificação (com diagrama).
  2. **Guia do técnico:** o dia de trabalho passo a passo (atender, observações obrigatórias, deixar pendente, assumir e receber pendências).
  3. **Guia do administrador:** cada tela do menu (gráficos, atribuições, procedimentos, pendências, redistribuição, usuários, sistema).
  4. **Regras e fluxos:** a fonte de verdade das regras de negócio (estados, permissões, observações, pendência de ponta a ponta, redistribuição justa, limite de trocas, auditoria e indicadores), com diagramas.
  5. **Arquitetura, banco e API:** camadas, tabelas e colunas, as 15 migrations, todas as rotas da API, rotinas, configuração e segurança.
  6. **Instalação, atualização e operação:** o conteúdo operacional do README antigo, preservado e corrigido.
- **Correções na documentação** (o texto antigo não batia com o sistema):
  - Dizia haver **bloqueio da conta após 5 erros de senha**. Não existe: o freio é o limite por IP (30 tentativas de login por 15 min; 10 pedidos de cadastro por hora).
  - Sugeria o `cron` a cada 10 min; a Redistribuição pede **a cada minuto**.
  - Dizia que a tela atualiza a cada 15 s; o sistema confere mudanças a cada **5 s** (a presença é que bate a cada 15 s).
  - Citava os modos "Automática" nas atribuições, que não existem na interface; listava só 3 migrations.
- **Correção na tela de cadastro:** removida a frase "Com técnico "Automático", o turno passa a ser o do técnico escolhido", que sobrou de uma versão anterior e aparecia abaixo do campo de turno.
- Sem migration e sem mudança de regra. A rota `admin/redistribution/suggest` e alguns ramos do front que sobraram do modo "Automático" continuam sem uso e estão listados na seção "Pontos de atenção" da documentação de arquitetura.

## 1.8.6
- **"Quem deixa / quem retoma" agora é uma das visões do painel de Pendências.** Saiu o botão da barra e o bloco que abria solto acima da tabela. No lugar, há um **6º cartão** ao lado de Pendentes, Acima de 24h, Prazo vencido, Já redistribuídas e Precisam de você: ao clicar, o painel de baixo troca para o ranking, e clicar em qualquer outro cartão volta à lista.
- **Feito para muitos técnicos:** o ranking é paginado (10, 20 ou 50 por página), com **busca por técnico**, **período** (7, 30, 90 dias ou 1 ano), **ordenação** (quem mais deixou, quem mais retomou, menor saldo, nome A–Z) e botão de atualizar. Cada linha mostra o turno, barras de "deixou" e "retomou" e o **saldo** (retomou menos deixou; negativo em laranja, positivo em verde). No topo, o total do período.
- Esclarecimento na própria tela: "retomou" é quando o técnico assume uma pendência da fila; quando o **sistema ou o ADM** designa, isso **não** conta como "retomou".
- Sem migration e sem mudança no servidor (usa a mesma rota de estatísticas).

## 1.8.5
- **Nota curta ao deixar pendente:** o campo agora aceita no máximo **200 caracteres**, com contador (0/200, fica amarelo perto do limite) e exemplo curto. O texto pede "em poucas palavras: o que já foi tentado e o que falta". O servidor também recusa nota acima de 200, com mensagem clara. Notas antigas, mais longas, continuam sendo exibidas normalmente.
- **Painel Pendências: o ADM designa a pendência.** Cada linha ganhou o botão **Designar**, que abre uma janela com a nota de quem deixou e duas formas de resolver:
  - **Redistribuição automática** (padrão, marcada como recomendada): usa a regra que já existe (turnos habilitados, menos trabalho, limite por técnico) só para essa pendência.
  - **Técnico à escolha:** lista todos os técnicos aprovados, com o turno e quantas verificações cada um tem na fila, do menos ocupado para o mais ocupado. Vale qualquer técnico, mesmo de turno fora da rotina. O botão diz exatamente o que vai acontecer ("Designar para Fulano").
- **Distribuir todas pelo automático:** novo botão na barra do painel; passa toda a fila pela regra da Redistribuição (as que esgotaram o limite de trocas ficam para o ADM designar). O resultado abre no modal de resultado.
- **Mesmo tratamento de quem recebe:** observações em branco, nota de quem deixou como aviso e o histórico anterior guardado na auditoria. A designação manual **zera** a contagem de trocas da verificação (resolve as que "precisavam de você"). Na auditoria aparece o evento **Designada pelo ADM** (com o ADM como autor) ou **Redistribuída** (quando o ADM usou o automático).
- Proteções: se alguém assumiu ou concluiu a pendência antes, o servidor avisa ("Atualize a tela") e não troca nada; técnico bloqueado ou inexistente é recusado; só ADM pode designar. A tela do ADM atualiza na hora.
- Rota nova `POST admin/pending/assign`. Sem migration.

## 1.8.4
- **Quem recebe uma pendência começa com as observações em branco.** Quando uma verificação que estava pendente de contato é **assumida** por outro técnico ou **redistribuída** pela rotina, o campo *Observações* de quem recebe vem **vazio**: nada do que estava escrito antes aparece nele. O texto anterior **não se perde**: fica na **auditoria** (evento *Pendência retomada* / *Redistribuída*, bloco “Observações anteriores”).
- **Deixar pendente não copia mais a nota para as observações.** A nota (o que já foi tentado e o que falta) fica só em *pendente* e vira o aviso de quem receber.
- **Aviso para quem recebeu:** no card (selo **RECEBIDA** + “Estava pendente · agora é sua responsabilidade”) e na janela de atendimento (“Esta verificação estava pendente de contato e agora é sua responsabilidade”, com quem deixou e há quanto tempo). Se houver nota, ela aparece **dentro do aviso**, nunca nas observações. O aviso agora aparece mesmo quando não há nota.
- **Exceção:** se a mesma pessoa retoma a **própria** pendência (ou a redistribuição só tem ela como opção), nada é limpo e não aparece “recebida”.
- Como as observações de quem recebe começam vazias, a regra de **só concluir depois de escrever a própria observação** passa a valer para essas verificações também.
- Sem migration.

## 1.8.3
- **Nota do técnico anterior chega junto com a verificação (passagem de bastão).** Antes, quando uma pendência ia para outro técnico (ele assumiu ou a Redistribuição enviou), a nota “o que já foi tentado e o que falta” ficava para trás. Agora:
  - A nota é guardada com a verificação (**migration 015**: `handoff_note`, `handoff_from`, `handoff_at`; aditiva, sem chave estrangeira) tanto quando o técnico **assume** quanto quando a **Redistribuição** envia.
  - Para quem recebeu, a verificação aparece **diferente**: selo **RECEBIDA** no card, caixa âmbar **“Recebida de [nome] · o que falta fazer”** no lugar de “Aguardando início” e, ao abrir, um destaque com o texto completo, quem deixou e há quanto tempo. Some quando a verificação é concluída; se for deixada pendente de novo, vale a nota nova.
- **Nova seção “Pendências” no menu do ADM** (ao lado de Redistribuição), no lugar do painel que ficava misturado na Verificação:
  - Cartões que também filtram: *Pendentes*, *Acima de 24h*, *Prazo vencido*, *Já redistribuídas* e *Precisam de você* (esgotaram o limite de trocas da Redistribuição). Mostra se a redistribuição automática está ligada.
  - Tabela com login/conjunto, quem deixou, há quanto tempo, prazo, número de trocas e **a nota do técnico**; busca, **paginação** (8, 15, 30 ou 50 por página) e botão **Histórico** (linha do tempo). Ranking *quem deixa / quem retoma* movido para cá. Selo no menu com a quantidade.
  - Saiu da Verificação o painel de pendentes e o cartão “Pend. de contato”; o filtro de situação continua nas tabelas.
- **Pendentes de contato do técnico agora tem paginação** (6, 12, 24 ou 48 por página; “ir para” quando há muitas páginas).
- **Barra de ações fixa no topo** em *Procedimentos*, *Redistribuição*, *Atribuição Única* e *Atribuição por Planilha*: os botões (Salvar/Atribuir/Importar, Limpar, Simular, Distribuir agora e o interruptor da Redistribuição) acompanham a rolagem, sem precisar descer até o fim. Em Procedimentos, o campo de novo procedimento fica na barra. Atribuição Única reorganizada em dois blocos (*Cliente* e *Quem atende e quando*).
- **Indicador “Tempo médio” do topo do ADM** estava fixo em `9m`; agora vem do servidor (período do gráfico). Os demais cartões informam o período que usam.
- Verificados com dados simulados todos os gráficos do ADM (tendência, procedimentos, prazo, tempo médio, turnos, desempenho, em aberto).

## 1.8.2
- **Desempenho com grande volume de dados e gráficos que não atualizavam.**
  - **Gráficos/indicadores muito mais rápidos:** as consultas filtravam por `DATE(finished_at)`, que impede o uso de índice e fazia o banco ler a tabela inteira a cada gráfico (5 consultas por abertura da tela). Agora filtram direto pela data (`finished_at >= ...`) e há índices novos para isso.
  - **Gráficos que “não atualizavam”:** o resultado ficava guardado por 45 s no navegador, então uma conclusão recente não aparecia. Agora o cache é descartado **na hora** em que chegam dados novos (de outro usuário ou seus) e o tempo máximo caiu para 20 s. Os gráficos passam a ser **atualizados no lugar** (sem recriar nem reanimar), o que também elimina o “pisca” a cada atualização.
  - **Menos carga no servidor:** o carimbo de sincronização (consultado a cada 5 s por cada pessoa com o sistema aberto) é calculado **uma vez a cada 3 s** e compartilhado entre todos, em vez de uma varredura por pessoa.
  - **Menos dados trafegados:** as respostas da API agora vão **compactadas (gzip)** quando o navegador aceita e o servidor ainda não comprime (em geral reduz ~10x a lista de verificações).
  - **Migration 014 (aditiva, só índices):** `ix_verif_done`, `ix_verif_tech_done`, `ix_verif_pend_queue`, `ix_verif_tech_redist`. Em bancos muito grandes pode levar alguns segundos para aplicar.
- **Card da fila do técnico:** o botão **Continuar Verificação** (verificação já iniciada) agora é **verde**, diferente do **Iniciar Verificação** (azul/índigo). Antes eram quase da mesma cor e confundiam.
- **Atribuição por Planilha, visual:** o envio da planilha virou uma **área grande de upload** (arraste o arquivo ou clique em *Escolher arquivo*; depois de carregar, mostra o nome do arquivo). A regra de divisão ganhou **dois cartões** (*Divisão igualitária* e *Definir cotas*) com ícone, explicação curta e marca de selecionado, no lugar dos botões pequenos.
- **Redistribuição, linguagem mais simples:** *Máximo de trocas por verificação* virou **Quantas vezes pode mudar de técnico**, com explicação clara; *Máximo de verificações por técnico* virou **Limite de verificações por técnico**.
- **Listas de Conjuntos e Atribuições únicas com 4 por página** (antes 8 e 15), para a tela não ficar enorme. Na paginação, agora há **Por página** (4, 8, 15, 30 ou 50) e, com mais de 5 páginas, **Ir para** a página desejada (digite o número e Enter), pensando em milhares de itens.

## 1.8.1
- **Redistribuição é onde a rotina automática vive (correção da 1.8.0).** A divisão automática estava no lugar errado. Agora:
  - **Rotina sozinha, a cada ciclo:** ligada, o sistema distribui a fila central (*Pendentes de contato*) de forma justa entre os **turnos habilitados**, depois do **tempo de espera** para o técnico assumir (padrão 30 min). Acabou a “janela de abertura do turno”: não há mais horários de abertura nem “continuar tentando por X minutos”, então nada fica parado esperando você executar.
  - **Você decide se fica ligada:** o interruptor *Redistribuição automática* liga e desliga.
  - **Sem Salvar:** o interruptor e os campos **salvam sozinhos** (o botão Salvar saiu). *Simular* e **Distribuir agora, sem esperar** (antes “Executar agora”; só serve para adiantar a distribuição, não é necessário para o sistema funcionar) ficam sempre disponíveis e salvam o que estiver na tela antes de rodar.
  - **Justa entre os turnos:** recebe primeiro o turno com menor carga média por técnico, depois quem tem menos trabalho; o desempate gira (ou rodízio, se escolhido). Respeita o limite de fila e o máximo de trocas.
- **Atribuição por Planilha e Atribuição Única voltaram ao que eram:** removidos o modo *Automática* (planilha) e a opção *Automático* (técnico, na única). A divisão volta a ser *Igualitária* ou *Cotas*.
- Configurações antigas continuam válidas (o modo “na abertura” passa a funcionar como contínuo). Sem migration. `php tests/redistribution.test.php` atualizado.

## 1.8.0
- **Menu lateral sem modais para navegar:** *Procedimentos*, *Redistribuição*, *Atribuição Única* e *Atribuição por Planilha* agora são **páginas** do menu lateral, no mesmo padrão das demais opções (item ativo, título na barra superior). Depois de atribuir, o sistema leva para a lista de Verificação. O 1º Esc, na página de Procedimentos, cancela a edição em andamento.
- **Modais:** o fundo **não rola** mais com um modal aberto (a rolagem fica só dentro da janela, sem “pulo” da barra de rolagem) e **clicar fora não fecha** nenhum modal; use o botão Fechar ou a tecla Esc.
- **Simulação da Redistribuição:** o resultado abre em um **segundo modal** (com a lista de quem receberia cada pendência e, se estiver ligada, o botão *Executar agora*). A execução real também mostra o resultado nesse modal.
- **Redistribuição, textos simples:** frases curtas e diretas; removida a expressão “não cobrar ninguém”. Nova explicação sobre novas demandas na própria página.
- **Divisão automática para novas demandas (nova rotina):** em *Atribuição por Planilha* há o modo **Automática** (agora o padrão) e em *Atribuição Única* a opção de técnico **Automático**. O servidor aplica a regra da Redistribuição sobre a **carga atual**: escolhe primeiro o turno com menor carga média por técnico e, dentro dele, quem tem menos trabalho; o desempate **gira**, então o mesmo técnico não é sempre o primeiro. Prévia da divisão (por turno e por técnico) antes de confirmar. Nova rota `POST admin/redistribution/suggest`. O mesmo critério passou a valer para as pendências redistribuídas.
- **Observações exclusivas do técnico:** o sistema não escreve mais nada automático em Observações (antes entravam “Atribuído por planilha...”, “Verificação adicional...”, “[Reatribuído para...]”, “[Assumido por...]”, “[Retomado por...]” e o cabeçalho “[Pendente de contato — ...]”). Isso fica **só na auditoria**: a criação registra a **origem** (planilha, cotas, automática, única) e a reatribuição registra a **nota do ADM**. Ao deixar pendente, só o texto escrito pelo técnico entra nas observações.
- Sem migration. Teste das regras puras atualizado: `php tests/redistribution.test.php`.
- Não alterado: o campo “Problema detectado / Observações iniciais” da Atribuição Única continua indo para as observações (é texto escrito pelo ADM, não automático).

## 1.7.1
- **Redistribuição não depende mais de o técnico estar online.** Antes, só recebia pendência quem tinha dado sinal nos últimos ~75 s; se ninguém estivesse com o sistema aberto, tudo ficava na fila central. Agora a escolha usa apenas:
  - **Turno elegível:** o turno do técnico precisa estar habilitado em *Redistribuição* (técnico “Geral” vale para qualquer turno habilitado) e, no modo *na abertura do turno*, dentro da janela de abertura;
  - **Parâmetros:** técnico aprovado e não bloqueado, abaixo do **limite de fila**, respeitando o máximo de trocas por verificação;
  - **Carga de trabalho:** *quem tem menos trabalho* (empate: quem recebeu menos hoje) ou *rodízio*.
- O painel mostra, em cada turno, quantos técnicos estão **liberados** (aprovados e não bloqueados) em vez de “online de total”; textos do modal e do README atualizados. A presença online continua existindo na Equipe, só não influencia mais a distribuição.
- Sem migration.
## 1.7.0
- **Redistribuição automática de pendências entre turnos (novo, desligado por padrão).** Em **Ações rápidas → Redistribuição**, o ADM liga o recurso e escolhe:
  - **Quando distribuir:** *na abertura do turno* (continua tentando por uma janela configurável, para quem entrar depois) ou *aos poucos, durante o dia* (após uma espera mínima, que respeita um “tentar de novo depois das 7h”).
  - **Como escolher o técnico:** *quem tem menos trabalho* (empate: quem recebeu menos hoje) ou *rodízio* (ordem fixa, lembra onde parou).
  - **Turnos que recebem** e o **horário de abertura de cada um** (padrão: Manhã 06:00, Tarde 12:00, Noite 18:00, Madrugada 00:00; o ADM pode ajustar). Técnico “Geral” recebe em qualquer turno ligado.
  - **Limites:** máximo de verificações na fila de cada técnico e máximo de trocas por verificação.
- **Como funciona:** a fila central é a própria área *Pendentes de contato*. O sistema troca o dono **da mesma verificação** (como o “Assumir” manual): histórico, prazo, observações e classe ficam intactos e não há duplicidade (o índice único por PPPoE continua valendo). Só recebe quem está **online**, aprovado e abaixo do teto; ninguém recebe de volta o que acabou de deixar (se houver outro técnico). Sem elegível, a verificação **continua na fila central**. Cada troca é um `UPDATE` condicional (pendente, não concluída, mesma `version`): se um técnico assumir à mão no mesmo instante, a redistribuição é ignorada. Um lock no banco impede duas execuções ao mesmo tempo.
- **Segurança:** botão **Simular** (mostra quem receberia o quê, sem gravar) e **Executar agora** (com confirmação). Rotas só para ADM, com CSRF e validação (horários HH:MM, limites).
- **Sem cobrança individual:** o evento `REDISTRIBUIDA` aparece na linha do tempo como ação do *Sistema* e só informa o destino. Quem deixou a pendência fica apenas na auditoria do ADM. O painel mostra números da equipe (fila central, distribuídas hoje, última execução).
- **Execução automática** a cada ~1 min, de carona no uso normal do sistema (`/stamp`, depois de responder) e também pelo `cron`. Se usar cron em vez do automático, agende a cada minuto.
- **Migration 013** (aditiva): `verifications.redist_count` e `redist_at`. A configuração fica em `app_state` (chave `redist`).
- Teste das regras puras, sem banco: `php tests/redistribution.test.php`.
- Não alterado: o ranking “quem deixa / quem retoma” do painel de pendentes continua como era.

## 1.6.7
- **Gerenciar usuários com busca:** novo campo para achar o técnico por **nome, e-mail ou turno** (ignora acentos e maiúsculas), mais botões **Todos / Técnicos / ADM** com o total de cada um e o aviso *Mostrando X de Y*. Se nada for encontrado, aparece uma mensagem clara. A busca continua preenchida quando a lista se atualiza sozinha.
- **Modal de Procedimentos com linguagem mais simples:** textos curtos e diretos (ex.: *“São as opções que o técnico escolhe ao atender”*), exemplo mais claro no campo, contador de opções e botões *Mudar o nome* / *Apagar*. Ao editar, aparece um aviso amarelo com o nome antigo e o botão **Cancelar**; **Enter** salva. Não deixa criar dois procedimentos com o mesmo nome. Os nomes agora são exibidos de forma segura (sem interpretar HTML).
- **Confirmação ao apagar procedimento:** o ADM vê uma janela *“Apagar este procedimento?”* com o nome e, se houver, **quantas verificações usam** esse procedimento (elas ficam sem procedimento no histórico). O foco já vem no botão **Não, manter**, então um Enter sem querer não apaga.
- **Tecla Esc para voltar em qualquer janela:** o Esc fecha a janela que está por cima, uma de cada vez. No atendimento, o que foi escrito é guardado antes de fechar; na edição de procedimentos, o 1º Esc cancela a edição e o 2º fecha a janela. Sem janela aberta, o Esc continua fechando o menu no celular.
- **Observações obrigatórias no atendimento:** o campo agora se chama *Observações: o que você fez?* com a etiqueta **Obrigatório** e um aviso em destaque (amarelo) explicando que, em branco, ninguém sabe o que foi feito. Quando já existe texto de antes (de outro técnico ou de uma pendência), o aviso diz que **aquele texto não conta** e pede que o técnico escreva embaixo a parte dele. O aviso fica verde quando há texto novo. O botão **Concluir verificação** só conclui se o técnico escreveu algo novo (mínimo de 5 caracteres); caso contrário o campo fica destacado em vermelho e recebe o cursor.
- Sem migration.

## 1.6.6
- **Modal de verificação pendente / atendimento sem textos sobrepostos:** a faixa de avisos no topo dos modais tinha altura fixa de uma linha. O aviso de **Pendente de contato** (título, quem deixou e a nota) é maior que isso e invadia o conteúdo abaixo, deixando tudo embolado e ilegível. Agora a faixa **cresce conforme o aviso** (e mantém o mínimo de antes quando não há nada, então o layout não pula). Vale para o *Raio-X* (verificação pendente, de outro técnico ou concluída) e para a tela de atendimento.
- **Atualização do navegador:** o `api-adapter.js` era carregado com um carimbo de versão antigo (`?v=1.5.21`), então o navegador podia continuar usando uma cópia em cache, sem as melhorias de sincronização da 1.6.5. O carimbo foi atualizado.
- Sem migration.

## 1.6.5
- **Status do técnico corrigido:** **Online** agora significa *sem verificações pendentes (tudo em dia)*; **Ocioso** só aparece quando o técnico tem fila a fazer e não iniciou nada; **Em atendimento** quando há uma verificação em andamento. Correções: (1) o **perfil** do técnico sempre mostrava "ocioso" (valor fixo no código) e agora usa a situação real; (2) o servidor contava como pendente também o que está em *Pendente de contato*, que sai da fila do técnico, então a equipe aparecia "ociosa" mesmo com tudo em dia: agora conta só a fila real, igual à tela do técnico; (3) a barra superior do técnico mostrava "Fila zerada" e agora mostra **Online · Tudo em dia**.
- **Sincronização sem precisar de F5:** a atualização automática passou de 15 s para **5 s** (a consulta é só um carimbo de poucos bytes; os dados só são baixados quando algo mudou). Antes ela era **cancelada** sempre que havia qualquer campo focado (inclusive a busca da fila), o que deixava a tela parada; agora campos de busca, filtro e data não bloqueiam, e só formulários em edição e janelas abertas adiam a atualização (que acontece no ciclo seguinte). Também atualiza ao **voltar para a aba**, ao **recuperar a internet** (reenvia o que ficou pendente) e detecta mudanças em usuários (nome, turno, aprovação), não só em verificações. O status da equipe (online / ocioso / em atendimento) passou a atualizar a cada 15 s e **na hora** após qualquer ação sua ou mudança recebida.
- **Perfil e Sair juntos no cabeçalho:** o botão **Sair** agora fica ao lado do seu perfil, no topo. O rodapé do menu lateral (que repetia *Meu perfil e configurações* e *Sair*) foi removido, evitando a duplicidade.
- Sem migration.

## 1.6.4
- **Submenus independentes:** cada menu com submenu (*Verificação* e *Equipe & Aprovações*) abre e fecha **por conta própria**. Abrir um não fecha o outro, e ir para outra seção também não fecha nenhum: só fecham quando você clica neles. O clique no item pai leva à seção (e mantém o submenu aberto) quando ela ainda não está aberta; se já está, alterna o submenu. A **setinha** abre/fecha só o submenu, sem trocar de tela (alvo de toque maior). O estado (aberto/fechado) é **lembrado** ao recarregar a página.
- **Animações mais suaves:** os submenus abrem e fecham deslizando em altura (com fade, e os itens entram em sequência); a setinha gira; os itens do menu ganham transições no hover/clique e uma **barrinha animada** no item ativo; o fundo escuro da gaveta (celular) aparece e some em fade; e a seção que abre entra com um leve fade. Menus fechados ficam fora do alcance do teclado (não recebem foco). Para quem usa o aparelho com "reduzir movimento", as animações são praticamente desligadas.
- Sem migration.

## 1.6.3
- **Nomes mais diretos para o técnico:** *Fila de Verificação* agora é **Minha Verificação** e *Fila de Outros Técnicos* agora é **Verificações dos outros técnicos** (menu lateral, título da barra superior e título da tela). O botão de assumir pendência virou **Assumir para mim**. Os avisos e textos de apoio acompanham os novos nomes (ex.: "já está em Minha Verificação", "já está com Fulano, aguardando início; assuma pela aba Verificações dos outros técnicos"; "Nenhum outro técnico tem verificação em aberto no momento").
- Os nomes do menu lateral agora podem ocupar até duas linhas, para os títulos completos caberem sem serem cortados.
- Sem migration.

## 1.6.2
- **Submenus agora recolhem e expandem ao clicar no item pai:** em *Verificação* e *Equipe & Aprovações*, o primeiro clique leva para a seção e abre o submenu; clicar de novo no mesmo item **recolhe** o submenu (a tela continua onde estava) e outro clique expande. O chevron (seta) gira conforme aberto/fechado, e o estado é anunciado para leitores de tela (`aria-expanded`). Se você sair da seção e voltar, o submenu reabre sozinho. Funciona também com a barra recolhida (alterna os ícones sob o item).
- Sem migration.

## 1.6.1
- **Submenus na barra lateral do ADM:** o item ativo se abre mostrando suas seções internas, com contador em cada uma.
  - **Verificação:** *Conjuntos* e *Atribuições únicas*.
  - **Equipe & Aprovações:** *Equipe* (online/total), *Aprovações* (selo âmbar quando há solicitações esperando) e *Gerenciar usuários*.
  Clicar numa subseção já abre a tela naquela seção; clicar no item pai volta para a última subseção usada. A barra superior mostra o caminho (ex.: *Verificação · Atribuições únicas*). Com a barra recolhida, os submenus viram ícones logo abaixo do item pai; no celular aparecem dentro da gaveta e ela fecha ao escolher.
- Os cartões de seleção que ficavam dentro dessas páginas (Conjuntos / Atribuições únicas e Equipe / Aprovações / Gerenciar) foram escondidos, pois o menu lateral agora faz esse papel; o conteúdo e os filtros de cada seção continuam iguais.
- A barra lateral ficou 12 px mais larga (272 px) para "Equipe & Aprovações" caber ao lado do selo. Sem migration.

## 1.6.0
- **Novo visual com barra lateral (ADM e técnico), baseado no protótipo enviado:** o menu saiu do topo e agora fica numa **barra lateral escura com ícones**, que **recolhe para uma coluna só de ícones** (botão no topo da barra; a escolha é lembrada neste aparelho). Cada item tem ícone em quadradinho, destaque azul no item ativo, contadores (fila, pendentes, em aberto, online) e dica ao passar o mouse quando recolhida (os contadores viram um selinho sobre o ícone).
  - **ADM:** Analytics & Tendências · Verificação · Banco de Verificações · Equipe & Aprovações (com o contador de solicitações) · Sistema; e o bloco **Ações rápidas** com Procedimentos, Atribuição Única e Atribuir por Planilha (antes ficavam soltos na barra de cima).
  - **Técnico:** Fila de Verificação · Pendentes de contato · Fila de Outros Técnicos · Histórico Concluído · Equipe · Meu Dashboard.
  - **Rodapé da barra:** Meu perfil e configurações e Sair.
- **Barra superior enxuta:** mostra o **nome da seção atual**, o status/presença do técnico, o filtro de **Prazo / Data** (técnico) e o usuário logado. No celular o filtro e a presença descem para uma segunda linha, sem espremer o título.
- **Celular e tablet:** a barra vira uma **gaveta** aberta pelo botão de menu, fecha ao escolher uma seção, ao tocar fora ou com Esc. Em telas grandes fica fixa ao lado do conteúdo, que ocupa o espaço que sobrar.
- Tudo o que já existia continua igual por dentro (mesmos menus, telas, atalhos e dados); só a navegação mudou de lugar. Sem migration. A tela de login não muda.

## 1.5.30
- **Assumir uma pendência não inicia mais a verificação:** o técnico assume e ela vai para a **sua fila** como *Aguardando início*; a tela é levada até o card (destacado por instantes) e ele começa com **Iniciar Verificação** quando estiver pronto. Antes, assumir já iniciava o atendimento e abria a tela de atendimento. A janela de confirmação e os botões foram reescritos para isso (*Assumir para minha fila*).
- **Tempo de atendimento correto:** ao assumir, o início do atendimento anterior é zerado; o relógio só começa quando o novo técnico clicar em Iniciar (o tempo de espera nunca vira tempo de atendimento nem distorce o *Tempo médio*). A observação do colega continua nas observações da verificação e na auditoria.
- Sem migration.

## 1.5.29
- **Período (turno) sempre visível no card do técnico:** o período ficava no fim da linha de selos (prioridade, classe, execução, atrasada...), que não quebra linha e rola para o lado, então com vários selos ele ficava escondido. Agora **Prazo** e **Período** (com o nome por extenso: Manhã, Tarde, Noite, Madrugada) têm uma linha própria, sempre à mostra, logo abaixo do cabeçalho do card; a linha de selos ficou só com prioridade, classe e situação. O card ficou 2 rem mais alto para nada ser cortado.
- Sem migration.

## 1.5.28
- **Reabrir uma verificação que já está com outra pessoa agora diz com quem está:** antes o aviso só falava que o PPPoE já tinha uma verificação em aberto. Agora informa **quem** está com ela e **em que situação**, e o que fazer: *sendo atendida agora por Fulano* (aguarde ou combine com ele), *na fila de Fulano* (assuma pela aba "Fila de Outros Técnicos"), *em Pendentes de contato, deixada por Fulano* (assuma pela aba Pendentes de contato), ou *na sua fila / em atendimento por você*. A mensagem do servidor para o caso de duas pessoas criarem ao mesmo tempo também passa a dizer com quem ficou. Avisos longos ficam mais tempo na tela (até 10 s).
- Sem migration.

## 1.5.27
- **Equipe & Aprovações em sub-seções:** no topo da aba há três cartões, no mesmo modelo da aba Verificação, e cada um carrega só o seu conteúdo (chega de rolar a página até o fim): **Equipe** (presença, último acesso e perfis, com o contador online/total), **Aprovações** (solicitações de acesso; o cartão fica em destaque âmbar com a quantidade quando há pedidos esperando) e **Gerenciar usuários** (cadastrar, editar, turnos e senhas). Na primeira vez na sessão, se houver solicitações pendentes, a aba já abre em *Aprovações*. Os contadores se atualizam ao aprovar, cadastrar ou mudar a presença. A consulta de presença só roda com a sub-seção *Equipe* aberta.
- Sem migration.

## 1.5.26
- **Plano de fundo da tela de login (ADM):** na aba **Sistema**, novo card para escolher uma **imagem** (JPG, PNG, WebP) ou um **vídeo** (MP4 ou WebM, até 40 MB) que aparece atrás do login, com prévia, informações do arquivo e o botão **Remover e voltar ao padrão** quando quiser. Imagens são reduzidas automaticamente (até 1920 px) antes de enviar. O vídeo toca sem som e em repetição; para quem prefere menos movimento no aparelho ele aparece parado. O login ganhou uma película escura sobre o fundo para o texto continuar legível. Quem já está logado não baixa o fundo.
- **Envio seguro e sem depender dos limites do servidor:** o arquivo vai em pedaços de 1 MB (com nova tentativa se a rede falhar e barra de progresso), então não esbarra em `upload_max_filesize`/`post_max_size` do PHP nem no limite do Nginx. O formato é conferido pelo **conteúdo** do arquivo (um arquivo qualquer renomeado para .mp4 é recusado). O vídeo é entregue com suporte a trechos (Range), necessário para tocar no Safari/iPhone. Só o ADM envia, troca ou remove; a tela de login só lê. O arquivo fica em `storage/branding/` (fora da pasta pública) e **sobrevive a atualizações** do sistema. Sobras de envios abandonados são limpas pela manutenção automática. Auditoria registra *LOGIN_BG_SET* e *LOGIN_BG_REMOVE*. Sem migration.
- **Olhinho para ver/ocultar a senha** no login, no pedido de acesso e na alteração de senha do perfil. A senha volta a ficar oculta ao trocar de tela.

## 1.5.25
- **ADM vê os perfis dos técnicos (Equipe & Aprovações):** novo bloco **Equipe: presença e perfis** com todos os técnicos: online / em atendimento / ocioso / offline, **visto por último** (data e hora), **último login**, e-mail, turno, fila, concluídas hoje e em atendimento. Busca por nome ou e-mail e filtro *Só online*; atualiza sozinho a cada 30 s enquanto a aba está aberta. Clicar abre o **perfil completo** (indicadores, gráfico, verificações). Para o ADM o perfil ganha a *Visão do administrador*: último login, em aberto, atendendo, atrasadas, pendentes de contato (agora) e quantas pendências **deixou e retomou nos últimos 30 dias**. A lista de usuários ganhou o botão **Ver perfil**. E-mail e último login continuam visíveis **só para o ADM**.
- **Gráficos do ADM refeitos, com métricas que fazem sentido:** a série "Pendentes / Abertas por prazo" saiu (uma verificação não deve ficar pendente muito tempo, então essa linha distorcia a análise). Agora: **Indicadores do período** (concluídas, % resolvidas direto, % entregues no prazo, tempo médio, em aberto agora) · **Produção por período e resultado** (resolvida direto / O.S. / outro desfecho) · **Procedimentos** · **Cumprimento do prazo** (% no prazo por período) · **Tempo médio de atendimento** · **Em aberto por tempo de atraso** (foto de agora: a vencer, vence hoje, atraso de 1 dia, 2–3, 4–7, +7) · **Carga por turno** (atribuídas x concluídas) · **Desempenho por técnico** (barras por resultado + tabela com % resolução, % no prazo e tempo médio).
- **"Ano" agora é real:** o navegador só carrega ~120 dias, então semana/mês/ano calculados na tela ficavam incompletos. Os gráficos (ADM e técnico) passam a usar números agregados **no servidor** (`/api/analytics`), cobrindo 7 dias, 30 dias ou 12 meses completos. O painel do técnico ganhou *Entregues no prazo* e *Tempo médio* e o gráfico de produção por resultado.
- Sem migration.

## 1.5.24
- **Pendentes de contato (continuidade entre turnos/técnicos):** quando o técnico não consegue concluir (ex.: turno da noite/madrugada, cliente não atendeu), na tela de atendimento há o novo botão **Deixar pendente de contato**, com observação obrigatória (o que já foi tentado e o que falta). A verificação **continua a mesma** (histórico, prazo e atraso preservados), sai da fila dele e vai para a nova aba **Pendentes de contato**, visível a todos os técnicos.
- **Assumir e continuar:** qualquer técnico (inclusive quem deixou) assume com um clique: vira o dono, entra em atendimento e abre a tela de atendimento. A observação do colega fica no histórico e nas observações. O tempo de espera **não conta** como tempo de atendimento. Se dois tentarem ao mesmo tempo, só um assume (o outro vê o aviso de conflito).
- **Sem virar depósito:** a lista mostra primeiro quem espera há mais tempo, com o tempo de espera em cada cartão e **alerta vermelho a partir de 24 h**. Pendente continua contando como atrasada se passar do prazo.
- **Visão do ADM:** painel na aba *Verificação* com o total de pendentes, a mais antiga e quantas passam de 24 h, botão *Ver só pendentes* e o ranking **quem deixa / quem retoma** (últimos 30 dias). Também há cartão de indicador, selo *PENDENTE DE CONTATO* e filtro "Pendentes de contato" no Banco e nas listas. Se o ADM reatribuir uma pendente, ela ganha dono e sai do pool. A auditoria registra *Deixada pendente de contato* (com a observação) e *Pendência retomada*.
- **Ajustes visuais (técnico):** o botão *Pendente de contato* passou para o grupo da esquerda do rodapé da tela de atendimento (junto de Auditoria e Soluções), que quebra linha quando falta espaço, e as abas do técnico também quebram em telas médias: nada se sobrepõe. O botão *Iniciar atendimento* agora é **Iniciar verificação** (no card e na tela de atendimento).
- **Copiar o PPPoE com um toque, sem abrir o card:** ícone de copiar ao lado do login nos cards da fila, na barra de atendimento, nas abas Fila Geral, Histórico e Pendentes, no cabeçalho da tela de atendimento e do Raio-X, nas Soluções da equipe e nas listas do ADM. Clicar no ícone só copia (não abre a verificação) e mostra "PPPoE copiado". Funciona também quando o sistema é acessado por `http://IP` (o navegador bloqueia a cópia moderna nesse caso, então há um método alternativo).
- **Confirmação ao assumir uma pendência:** antes de assumir, o técnico vê uma janela com quem deixou, há quanto tempo e a observação, e confirma com *Assumir e começar* (ou cancela). Se a pendência já tiver sido assumida por outro, ele é avisado e a lista atualiza.
- **Soluções da equipe legível:** ao abrir sem digitar nada (lista das mais recentes), o destaque do termo buscado inseria uma marcação vazia entre cada letra, espaçando o texto e quebrando acentos, aspas e apóstrofos (apareciam códigos soltos). O destaque agora só age com termo de 2+ letras e trabalha no texto original, então as observações aparecem normais, com ou sem busca.
- Migration `012_pending_contact.sql` (aditiva): colunas `pending_contact`, `pending_since`, `pending_note` em `verifications`.

## 1.5.23
- **Banco de Verificações por conjunto:** novo filtro **Conjunto** (ao lado da busca), com todos os conjuntos lançados do mais recente para o mais antigo e a quantidade de logins de cada um. Também há as opções *Só conjuntos de planilha* e *Só atribuições únicas*. Ao escolher um conjunto aparece um resumo (logins, concluídas, em execução, não iniciadas, atrasadas).
- **Duas visões, no mesmo banco:** **Lista** (o modelo de sempre, agora com o nome do conjunto embaixo de cada PPPoE; clicar nele filtra) e **Por conjunto** (os PPPoE agrupados sob o cabeçalho de cada conjunto, com andamento e o botão *Só este conjunto*). Todos os outros filtros, a busca e a paginação continuam valendo nas duas.
- **Exportar CSV:** o botão baixa **tudo o que está filtrado** (não só a página), na ordem da tela, com conjunto, PPPoE, técnico, prazo, turno, prioridade, classe, origem (planilha ou atribuição única), situação, atraso, resultado, procedimento, criada/concluída em e observação. Protegido contra fórmula do Excel.
- **"Lote" agora é "Conjunto"** nos textos da tela (aba Verificação, detalhes, exclusão, nome ao atribuir por planilha, atribuição única, auditoria, raio-X), nas mensagens de erro do servidor e no CSV do servidor. Nada muda nos dados já salvos. Sem migration.

## 1.5.22
- **Verificação nova sempre no topo (ADM):** a aba *Verificação* ordenava "Mais recentes" pelo **prazo** mais distante do lote, então uma verificação criada agora com prazo próximo caía no fim da fila. Agora a ordem é pela **data de criação**: o que acabou de ser lançado aparece primeiro, mesmo com prazo anterior ao das demais. O prazo só desempata.
- **Duas seções na aba Verificação:** no topo há dois cartões com contagem. **Verificações** mantém o visual de sempre (lotes lançados por planilha). **Atribuições únicas** é exclusiva para o que é lançado em *Atribuição Única* (um login por vez), em lista própria, da mais recente para a mais antiga, com a mesma barra de filtros, indicadores, auditoria, reatribuição e exclusão. As duas deixam de se misturar.
- **Gráficos com período (ADM e técnico):** novo seletor **Semana** (7 dias, por dia), **Mês** (30 dias, por dia) e **Ano** (12 meses, por mês). Vale para todos os gráficos; no técnico, também para os indicadores (efetividade, concluídas, média/dia e O.S.). Concluídas passam a contar no dia em que foram **concluídas** (antes, no prazo). Datas do eixo usam o fuso local (antes o dia podia andar à noite) e os rótulos de procedimento só levam "…" quando são cortados.
- **Sem bloqueio de conta por tentativas falhas:** errar a senha não trava mais o usuário (antes: 5 erros = 15 min bloqueado). Contas que estavam bloqueadas são liberadas na hora. A falha continua registrada na auditoria. Fica apenas o limite por IP (30 tentativas em 15 min) contra robôs.
- Migration `011_single_assignment.sql` (aditiva): coluna `verifications.is_single`. O que já estava no grupo padrão **Avulso** passa a contar como atribuição única; as demais continuam em *Verificações*. Reabrir uma verificação mantém a seção da original.

## 1.5.21
- **Verificações da data:** o cartão que mostrava "Meta da Data Selecionada" agora mostra **"X de Y verificações"** (feitas do total da data) e, abaixo da barra, **quantas faltam** (ex.: "Faltam 7 verificações (30% feito)"). O total continua contando o que vence na data mais o que foi concluído nela.
- **Novos procedimentos:** Troca de equipamento, Ajuste de DBM, Necessário visita técnica ao local, Feito procedimento no equipamento, Outros e Sem sucesso no contato. Migration `010_actions_v2.sql` aposenta os antigos e migra as verificações já registradas (Reinício de ONU e Troca de canal Wi-Fi/DNS → Feito procedimento no equipamento; Ajuste de sinal → Ajuste de DBM; Agendamento de visita → Necessário visita técnica; Sem sucesso → Sem sucesso no contato; Redefinição de senha → Outros). Procedimentos criados pelo ADM não são alterados e a auditoria antiga continua legível.
- **Checklist:** o botão **Criar O.S.** passou a **O.S. Aberta** (mesmo rótulo na linha do tempo da auditoria).
- **Cabeçalho:** removido o selo TELECOM e o subtítulo agora é "Gestão e Distribuição de Rotinas de verificação".
- **Mais recente primeiro:** a fila do técnico (com *Em atendimento* sempre no topo), a lista de verificações do lote e o Banco de Verificações passam a ordenar da mais recente para a mais antiga. Uma verificação nova aparece no início, não no fim. Prioridade e atraso continuam marcados nos cartões, mas não reordenam mais a fila.
- **Botões do modal de atendimento:** **Concluir verificação** (e **Iniciar atendimento**) ficaram maiores, com destaque de cor, ícone e efeito ao tocar; Auditoria, Soluções da equipe e Continuar depois viraram botões secundários mais discretos. No celular o botão principal ocupa a largura toda, no topo do rodapé. Os botões do checklist ficaram mais altos e mostram um marcador (marcado / desmarcado).
- **Modais com layout fixo:** atendimento, raio-X, auditoria e soluções da equipe agora usam as mesmas medidas reservadas: título numa linha só (2xl), linha de selos com altura fixa e sem quebra (o que não couber rola de lado), faixa de aviso (REABERTA / ADICIONAL) de altura fixa e rodapé com altura mínima igual. Um selo ou legenda a mais não muda mais o tamanho nem o alinhamento de nenhum modal. A auditoria ganhou a mesma faixa de aviso, vazia quando não há nada a avisar.
- **Cartões da fila com tamanho fixo:** todos os cartões têm a mesma altura, com faixas pré-definidas: cabeçalho, linha de selos (uma linha só; o que não couber rola de lado), faixa de aviso (REABERTA / ADICIONAL), faixa de status (a mesma altura em *Aguardando início* e *Em atendimento*) e botão de ação. Um cartão REABERTA, ADICIONAL ou atrasado não fica mais maior que os demais.
- **Estabilidade (evita travamentos):**
  - Toda chamada ao servidor tem **tempo limite** (20 s para leituras, 45 s para salvar). Antes, uma resposta que não voltava deixava o salvamento preso para sempre; agora é tratada como falta de conexão e reenviada sozinha.
  - **Reenvio com espera crescente** (5, 10, 20, 40, 60 s) e o aviso "Sem conexão" aparece uma vez por queda, não a cada 5 s.
  - **Sem sobreposição:** a atualização automática (15 s) e o pulso da equipe (30 s) não disparam uma nova consulta enquanto a anterior ainda não terminou.
  - **Atualização automática bem mais leve:** a cada 15 s o painel consulta só um carimbo de poucos bytes (nova rota `stamp`) e baixa os dados completos apenas quando algo mudou. Com vários técnicos conectados, o servidor deixa de montar e enviar todas as verificações a cada ciclo.
  - Bloqueios no banco desistem em 10 s (antes 50 s), antes de o navegador abortar a requisição. Sem migration.
  - Cronômetros não rodam com a aba escondida (atualizam na hora ao voltar).
  - **Digitação mais leve:** as buscas e a pré-visualização do lote esperam uma pausa na digitação em vez de redesenhar a cada tecla.
  - **Criação de lote grande:** deixou de varrer todas as verificações a cada PPPoE (de O(n×m) para O(n+m)) e insere tudo de uma vez. Leitura de planilha com muitas linhas não estoura mais a pilha do navegador.
- **Perfis (aba Equipe):** clicar em qualquer parte do cartão do técnico abre o perfil; no perfil, clicar fora da janela fecha.

## 1.5.20
- **Perfil do técnico mais enxuto:** o perfil agora tem duas abas, **Visão geral** (bio e indicadores) e **Verificações**. A aba traz um contador de concluídas e de pendentes, mesmo antes de abrir.
- **Lista compacta:** cada verificação é uma linha única (situação, PPPoE, resultado, hora). Ao clicar, a linha se abre com lote, procedimento, duração, observação completa e os botões **Abrir auditoria** e **Outras deste PPPoE**. Só uma fica aberta por vez.
- **Agrupada:** as concluídas por dia (Hoje, Ontem, data e dia da semana); as pendentes por situação (Em atendimento, Atrasadas, Para hoje, Próximas).
- **Paginação:** 20 por página, com números de página e "1–20 de 241". Não carrega tudo de uma vez, então continua leve com centenas de PPPoEs.
- **Filtros rápidos com contagem:** concluídas (Resolvidas, Não resolvidas, Com O.S., Não atendeu) e pendentes (Em atendimento, Atrasadas, Aguardando). A busca por PPPoE/observação continua, e o período fica atrás do botão de calendário.
- API: `profile/verifications` aceita `limit` (10–50) e `result`, e devolve contadores por situação. A contagem de *atrasadas* agora exclui as que estão em atendimento. Sem migration.

## 1.5.19
- **Concluídas e pendentes no perfil do técnico:** o perfil (aba Equipe → *Ver perfil*, ou *Ver meu perfil*) ganhou a seção **Verificações do técnico**, com duas abas:
  - **Concluídas:** todas as verificações que o técnico finalizou, da mais recente para a mais antiga, com resultado (Resolvido / O.S. / Não atendeu), procedimento, lote, data e duração do atendimento e a observação completa.
  - **Pendentes:** o que ainda está com ele, com *Em atendimento* primeiro, depois por prazo, e destaque para as **atrasadas**.
- **Auditoria a um clique:** cada linha tem o botão **Auditoria**, que abre a linha do tempo completa daquela verificação (quem fez o quê e quando). Vale para o perfil de qualquer colega, com a mesma permissão que a auditoria já tinha.
- **Busca e filtros:** por PPPoE ou texto da observação e por período (data de conclusão nas concluídas, prazo nas pendentes). Lista paginada de 30 em 30 (*Carregar mais*). Diferente do histórico do técnico, aqui **não há deduplicação por PPPoE**: toda conclusão aparece (pensado para auditar).
- Nova rota `profile/verifications` (somente leitura, sem migration). Teste de integração acrescentado em `tests/api.test.js`.

## 1.5.18
- **Concluídas dos colegas:** o técnico pode navegar pelas verificações concluídas de outros técnicos sem precisar pesquisar: a janela *Soluções da equipe* abre listando as mais recentes, com filtro por técnico (um específico, todos os outros ou todos) e por observação. Pesquisar por PPPoE ou palavra continua funcionando. Também abre pelo botão **Ver concluídas dos colegas** na aba Equipe.

## 1.5.17
- **Excluir de verdade:** ao excluir uma verificação (ou um lote inteiro) agora também são apagados a linha do tempo e os registros de auditoria dela. Antes a verificação sumia, mas o histórico ficava no banco por 1 ano e ainda aparecia na auditoria do PPPoE. Fica apenas uma linha *TASK_DELETE* (quem excluiu, quando, qual PPPoE e lote) como registro administrativo.
- Migration `009_purge_orphan_history.sql` limpa o histórico órfão que já sobrou de exclusões antigas.

## 1.5.16
- **Histórico sem PPPoE repetido:** cada PPPoE aparece uma vez só no histórico do técnico (a conclusão mais recente). As anteriores ficam na auditoria. Um PPPoE que você reabriu e está de volta na fila deixa de aparecer no histórico. Os indicadores e gráficos continuam contando cada verificação.
- **Soluções da equipe:** nova janela para comparar como os técnicos resolveram os casos. Pesquisa por login PPPoE ou por palavra nas observações, em todas as verificações concluídas, mostrando técnico, data, resultado, procedimento e a observação completa (com o termo destacado). Filtros: "só de outros técnicos" e "só com observação". Abre pelo botão **Soluções da equipe** no histórico ou dentro da verificação (já pesquisando aquele PPPoE).
- **Auditoria liberada entre técnicos:** qualquer técnico pode abrir a auditoria de verificações concluídas por colegas (antes dava "sem permissão"), e as observações aparecem completas.

## 1.5.15
- **Reabrir = nova verificação (classe REABERTA):** ao reabrir uma verificação concluída (técnico no próprio histórico, ou ADM), o sistema cria uma **nova** verificação do tipo especial *REABERTA*, ligada à anterior. A anterior continua concluída, com o resultado preservado, e a auditoria mostra a nova como a "2ª", "3ª"... com o "Estamos aqui" nela. Quando o técnico reabre, cai na fila dele; quando o ADM reabre, fica com o mesmo técnico (e pode reatribuir depois). Não dá para reabrir se o PPPoE já tem uma verificação em aberto.
- Selo roxo **REABERTA**, faixa própria no card/modais, filtro *Reabertas* no Banco de Verificações e coluna Classe do CSV.
- **Reatribuir** continua dentro da mesma verificação (só troca o técnico).
- Migration `008_kind_reaberta.sql` (aditiva: só acrescenta o valor REABERTA).

## 1.5.14
- **Correção: "1ª verificação" em PPPoE com várias:** a auditoria numerava as verificações pela ordem em que os registros foram gravados no banco. Como o histórico antigo foi gravado em blocos pela migration 004, a verificação atual podia cair como "1ª" mesmo havendo outras. Agora tudo é ordenado pela data real em que cada acontecimento ocorreu, e a numeração (1ª, 2ª, 3ª...) segue a ordem cronológica.

## 1.5.13
- **Correção: PPPoE já verificado aparecia como "primeira":** a classe era gravada só na criação, então PPPoE com verificações anteriores à v1.3 (ou lançados de novo) ficavam como NORMAL. Agora o servidor calcula pelo histórico real quantas verificações anteriores existem, e a migration `007_backfill_kind.sql` corrige os registros antigos. PPPoE inédito (lote novo, sem histórico) continua sem nenhum aviso.
- **Sem total fixo na auditoria:** removido o "2ª de 3". Aparece só "2ª verificação"; a contagem cresce naturalmente se o ADM lançar o mesmo PPPoE outras vezes.

## 1.5.12
- **Aviso só com dado real:** removido o texto "Primeira verificação deste PPPoE". Para PPPoE sem verificação anterior o espaço reservado fica vazio (só mantém o tamanho do card/modal). O aviso de adicional continua aparecendo apenas quando o servidor confirma verificações anteriores, mostrando a quantidade real.

## 1.5.11
- **Faixa reservada para "verificação adicional":** card da fila, modal de atendimento e raio-X agora sempre têm uma faixa de altura fixa para esse aviso. Para PPPoE novo mostra "Primeira verificação deste PPPoE"; para repetido, "Já verificado N× antes — esta é a Nª verificação" com o atalho para a auditoria. Nada muda de tamanho nem desloca o layout.

## 1.5.10
- **Modais padronizados:** atendimento, raio-X e auditoria agora têm o mesmo tamanho fixo (largura e altura), com cabeçalho com ícone, corpo com rolagem interna e rodapé fixo. O aviso de "verificação adicional" não muda mais o tamanho da janela.

## 1.5.9
- **Iniciar não abre o modal:** *Iniciar Atendimento* só inicia (cronômetro começa). O modal abre ao clicar no card — não precisa mais do botão *Continuar Verificação*.
- **Clicar fora fecha:** nos modais de atendimento, detalhes e auditoria. O modal de atendimento também tem *Iniciar Atendimento* dentro, para quem abrir antes de começar.
- **Salvamento em tempo real:** o que é digitado nas observações é salvo enquanto escreve (e ao esconder a aba ou sair da página). Fechar sem querer não perde nada. Na auditoria, as gravações seguidas da observação do mesmo técnico (15 min) viram um único registro, sem encher a linha do tempo.

## 1.5.8
- **Card da fila mais limpo:** o card mostra só o PPPoE, os selos e o status (aguardando / em atendimento com cronômetro). Todo o preenchimento (checklist, procedimento e observações) acontece no **modal de atendimento**, que abre ao clicar em *Iniciar Atendimento* ou *Continuar Verificação*. O que foi preenchido fica salvo mesmo fechando com "Continuar depois".
- **Histórico do técnico:** as verificações concluídas aparecem da mais recente para a mais antiga; a última que você terminou fica sempre no topo.
- **Auditoria única por PPPoE:** a segunda verificação (e as seguintes) do mesmo PPPoE entra na mesma auditoria, com todas as alterações e reatribuições no mesmo lugar. Cada verificação aparece como um bloco (1ª, 2ª, 3ª...) e a atual vem marcada com **"Estamos aqui"**. A aba *Outras verificações deste PPPoE* continua como estava.

## 1.5.7
- **Engrenagem só ao iniciar:** ao clicar em *Iniciar Atendimento* a engrenagem gira rápido e vai desacelerando até parar suavemente. Todas as outras animações (ociosidade, equalizador, brilho, sino etc.) foram mantidas.
- **Saudação e status na barra fixa:** o bloco de boas-vindas do técnico saiu do corpo da página. A barra do topo agora mostra "Olá, nome", o turno e um status compacto (*Em atendimento* com login e cronômetro, *Ocioso* com botão para iniciar a próxima, ou *Fila zerada*), com as mesmas animações de antes.
- **Meu perfil dentro de Configurações do Perfil:** o atalho "Meu perfil" foi removido da fila; o botão **Ver meu perfil** agora fica na janela onde o técnico já edita foto, nome e senha.

## 1.5.6
- **"rotinaApi is not defined":** a interface agora cria a função de acesso à API por conta própria caso o `api-adapter.js` não tenha carregado, e o arquivo é chamado com `?v=` para o navegador nunca usar uma cópia antiga em cache.

## 1.5.5
- **Foto de perfil:** falhas no envio agora mostram o código e o motivo reais (sessão expirada, sem conexão, erro do banco) em vez de mensagem genérica. Se a foto for salva mas a tela falhar ao atualizar, a página recarrega sozinha.

## 1.5.4
- **Testar conexão com o banco, a qualquer hora:** novo cartão em **Sistema → Conexão com o banco de dados** (somente administrador). Mostra destino, versão do MySQL/MariaDB, tempo de resposta, tabelas e migrations, ou o motivo da falha (senha errada, banco inexistente, servidor fora do ar). Antes o botão existia só no assistente de instalação, que se bloqueia e se apaga depois de instalar.

## 1.5.3
- **Foto de perfil:** corrigido o erro "Não foi possível ler esta imagem" em fotos JPG/PNG normais. A política de segurança do site bloqueava a leitura temporária (`blob:`); agora a imagem é lida diretamente, sem alterar a política.

## 1.5.2
- **Atualização pelo navegador no Windows (Apache/XAMPP):** corrigido o falso "Erro de sintaxe no pacote". Dentro do Apache o `PHP_BINARY` aponta para o `httpd.exe`; o atualizador agora localiza o `php.exe` de verdade e, se não achar, apenas pula a verificação de sintaxe (com aviso) em vez de bloquear a atualização.

## 1.5.1
- **Foto de perfil mais fácil:** o técnico agora troca ou remove a foto também direto em **Meu perfil** (botões *Adicionar/Trocar foto* e *Remover foto*), além de *Configurações do Perfil*. Pode trocar quantas vezes quiser. O seletor aceita qualquer imagem (a foto é reduzida no navegador) e avisa quando o formato não é suportado (ex.: HEIC). Gravação da imagem no banco reforçada.
- **Meta da Data Selecionada:** passa a contar o que vence na data **e** o que foi concluído nela (mesmo com prazo antigo). A data do filtro e o "atrasadas" viram sozinhos à meia-noite, sem precisar recarregar a página.

## 1.5.0
- **Novo turno: Madrugada.** Disponível no cadastro, na edição de usuários, na criação/reatribuição de verificações, na distribuição em lote e em todos os filtros (Verificação e Banco). Ícone próprio nos cards do técnico.
- **Foto de perfil:** técnicos **e administradores** podem enviar a própria foto em *Meu Perfil* (clique no seu nome no topo). A imagem é recortada em quadrado e reduzida para 256x256 no navegador; aparece no topo, na aba Equipe e no perfil do técnico. Dá para trocar ou remover a qualquer momento. Sem foto, continuam as iniciais coloridas.
- Migration `006_madrugada_avatar.sql` (aditiva: amplia o turno e adiciona as colunas da foto). Novas rotas: `profile/avatar` e `avatar`.

## 1.4.0
- **Auditoria:** a linha do tempo agora abre do **mais recente para o mais antigo**, com opção de inverter. Novos filtros por **data (de/até)** e por **técnico** (quem fez), valendo também para a aba "Outras verificações deste PPPoE". O tempo "depois do anterior" continua correto em qualquer ordem.
- **Equipe (técnicos):** nova aba **Equipe** mostra os colegas com presença em tempo real: **Online**, **Em atendimento** (com o login), **Online · ocioso** ou **Visto há X**. Atualiza sozinha a cada ~30 s; ao sair, a pessoa fica offline na hora. Há contador de colegas online na aba, busca e filtro "Só online".
- **Perfil do técnico:** foto de iniciais, **bio** (até 500 caracteres, editada pelo próprio técnico), turno, tempo de equipe e indicadores com período de 30 dias ou total: **taxa de sucesso**, **TMA** (tempo médio de atendimento), concluídas, O.S. criadas e gráfico dos últimos 14 dias. Qualquer técnico pode visitar o perfil dos outros (o e-mail só o administrador vê). Atalho "Meu perfil" no topo da fila.
- Migration `005_profiles_presence.sql` (aditiva). Novas rotas: `team`, `profile`, `profile/bio`.

## 1.3.0
- **PPPoE já verificados (planilha e atribuição única):** ao carregar uma lista, o sistema consulta o histórico e **avisa o administrador** quais logins já foram verificados antes e quais ainda estão em aberto. Os já concluídos são **reatribuídos como nova verificação da classe ADICIONAL** (sem duplicar PPPoE e preservando o histórico). O administrador escolhe: atribuir todos, atribuir só os que **não foram resolvidos** ou **não atribuir nenhum** dos já feitos; pode ainda manter as que estão em aberto com o técnico atual. Há uma lista para **ver como cada um terminou** (resolvido, O.S., procedimento, observação, técnico e data), com busca e filtros.
- **Classe "Adicional":** selo nos cards, tabelas e detalhes; filtro "Adicionais" no Banco de Verificações; coluna "Classe" nos CSV. A classe é decidida pelo servidor.
- **Auditoria por verificação:** cada PPPoE passa a ter uma **linha de histórico por acontecimento** (criação, início, checklist, procedimento, observação, reatribuição/assunção, conclusão, reabertura) com quem fez e quando. Fica num **modal exclusivo** (botão Auditoria no detalhe, nos cards e na tabela), com abas *Linha do tempo* e *Outras verificações deste PPPoE*. As telas principais continuam limpas. O que já existia ganhou as linhas básicas (criada/iniciada/concluída).
- **Cards do técnico redesenhados**, com ícones animados: engrenagem girando, equalizador, cronômetro e brilho quando **em execução**; ampulheta virando e "zzz" quando **ocioso/aguardando**; sino balançando quando atrasado. A fila agora ordena por: em atendimento, atrasadas, prioridade e prazo.
- **Faixa de presença do técnico:** *Em atendimento* (com cronômetro), *Ocioso* (há quanto tempo parado, botão "Iniciar a próxima") ou *Fila zerada*.
- **Favicons:** ícone SVG/PNG/ICO, apple-touch-icon e manifesto; o mesmo logo no cabeçalho e no instalador.
- Migration `004_verification_history.sql` (aditiva). Novas rotas: `pppoe/check` e `verification/audit`.

## 1.2.0
- **Backups:** agora é possível **excluir** um backup (ícone de lixeira) e **limpar os antigos** mantendo só os N mais recentes (3, 5, 10 ou 20). A aba Sistema mostra a quantidade e o espaço ocupado.
- **Importação de planilha inteligente:** aceita `.csv`, `.txt`, `.tsv`, `.xlsx`, `.xls` e `.ods`, com ou sem título, separados por vírgula, `;`, TAB ou `|`. Importa **somente os logins PPPoE**: ignora o título, a pontuação/sinal do Wi-Fi e qualquer outra coluna, remove repetidos e linhas vazias, e mostra um resumo antes de distribuir. (Para `.xlsx` a biblioteca é carregada sob demanda.)
- **Barra de navegação fixa** nos painéis do administrador e do técnico: logo, usuário, menus e ações ficam sempre visíveis ao rolar. Compacta e com rolagem horizontal no celular. (Corrigido também o motivo de a barra antiga não fixar: o `body` tinha altura de 1 tela.)
- **"Lotes" virou "Verificação"** em todo o sistema.
- **Nova tela Verificação (administrador):** indicadores clicáveis (não iniciadas, em execução, concluídas, atrasadas), pesquisa por verificação/login/técnico, filtros por técnico, situação, turno, prioridade e período, ordenação e paginação. Cada verificação mostra barra de progresso e quem **não iniciou**, está **em execução** ou **concluiu**. O detalhe traz tabela por técnico, lista de logins com busca/filtros/paginação e **exportação CSV**.

## 1.1.0
- **Mensagens de erro/aviso** agora aparecem *acima* de qualquer janela (antes ficavam escondidas atrás dos modais). Erros ficam mais tempo na tela e fecham com um clique.
- **Área do técnico:** os cards têm tamanho fixo; iniciar ou concluir um atendimento não deforma mais os cards vizinhos. O campo de **Observações Técnicas** ficou bem maior (ocupa todo o espaço livre do card).
- Todas as janelas (modais) passaram a ter altura máxima com rolagem interna.
- **Senhas simples:** por ser um sistema interno, a senha precisa ter apenas **4 caracteres** (antes 8–10). Vale para instalação, cadastro, administrador e migração do sistema antigo.
- **Instalador web redesenhado:** só pergunta o essencial (banco + seu acesso), opções avançadas recolhidas, botão *Testar conexão*, mostrar/ocultar senha, e **cria o banco sozinho** quando o usuário tem permissão.
- **`install.sh` simplificado:** 3 etapas, modo navegador por padrão, no máximo uma pergunta.
- **Nova aba "Sistema"** (administrador): gerar backup, baixar, **restaurar** (com confirmação digitada e cópia de segurança automática) e **enviar o .zip de atualização** direto pelo navegador, com opção de voltar à versão anterior.

## 1.0.0
- Reescrita do servidor em **PHP 8 + MySQL/MariaDB** para rodar em Apache ou Nginx já existentes.
  Sem Docker, sem Node.js, sem Composer, sem processos em segundo plano.
- Instalador web (`install.php`) e de terminal (`./rotina install`), com `install.sh` para permissões e site Apache.
- Banco **idêntico** ao da versão Node/Docker (migrations 001 e 002 inalteradas) + migration 003 (`rate_limits`, `app_state`).
- Atualização segura: `./rotina update pacote.zip` (backup, migrations, troca de código, rollback automático).
- Backup em PHP puro (não precisa de `mysqldump`), com validação e teste de restauração; restauração por terminal ou phpMyAdmin.
- Rotinas agendadas sem cron (opcional usar cron).
- Interface original mantida; apenas as chamadas à API passaram a usar `api.php?r=...` (funciona por IP e em subpasta, sem `mod_rewrite`).
