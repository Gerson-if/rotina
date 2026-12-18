<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Conquistas por MISSÕES e títulos de perfil.
 *
 * Cada missão tem uma META medida nos dados reais do sistema. Ao cumprir a meta, a pessoa ganha a CONQUISTA (registrada com a data em
 * user_missions) e o TÍTULO da missão, que ela pode usar no perfil (users.title_mission). Como o XP, o PROGRESSO não é gravado: é sempre
 * calculado dos dados (verificações, eventos, auditoria); só o desbloqueio fica gravado. Isso evita contadores que saem de sincronia.
 *
 * Quando se avalia: a pessoa abre o perfil dela, o navegador pergunta "tem conquista nova?" (GET missions/me, depois de concluir
 * verificações e ao abrir o sistema) e a manutenção diária recalcula para todos. Conquistas são permanentes: perder XP não as tira.
 *
 * O ADM gerencia o catálogo (criar, editar, ligar/desligar, apagar, ordenar). Missão desligada ou apagada some de todos os perfis e o título
 * deixa de valer sozinho. As funções puras (validate, progress, bestStreak...) não tocam no banco: tests/missions.test.php.
 */
final class Missions
{
    public const RARITIES = ['comum', 'raro', 'epico', 'lendario'];
    public const TRACKS = ['tec', 'adm', 'all'];
    public const NAME_MAX = 40;
    public const DESC_MAX = 160;
    public const TITLE_MAX = 30;
    public const MAX_MISSIONS = 80;

    /**
     * Métricas que uma missão pode usar. chave => [rótulo, unidade, comparação, usa "mínimo"?, para quem ('tec', 'adm' ou 'both'), ajuda]
     * cmp '>=' = quanto maior melhor; '<=' = quanto menor melhor (ex.: TMA).
     * "mínimo" = amostra mínima para valer (ex.: taxa de sucesso só conta com X verificações concluídas), para ninguém ganhar com 1 de 1.
     */
    public const METRICS = [
        'done'         => ['Verificações concluídas',            'verificações', '>=', false, 'tec',  'Total de verificações que a pessoa concluiu.'],
        'resolved'     => ['Verificações resolvidas',            'verificações', '>=', false, 'tec',  'Concluídas marcadas como resolvidas.'],
        'success_rate' => ['Taxa de sucesso',                    '%',            '>=', true,  'tec',  'Resolvidas ÷ concluídas. Use o mínimo para exigir uma amostra (ex.: 30 concluídas).'],
        'os'           => ['O.S. criadas',                       'O.S.',         '>=', false, 'tec',  'Ordens de serviço abertas nas verificações concluídas.'],
        'ontime'       => ['Concluídas dentro do prazo',         'verificações', '>=', false, 'tec',  'Concluídas até o dia do prazo.'],
        'pend_took'    => ['Pendências retomadas',               'retomadas',    '>=', false, 'tec',  'Verificações pendentes que a pessoa retomou.'],
        'streak'       => ['Dias seguidos com conclusões',       'dias',         '>=', false, 'tec',  'A MAIOR sequência de dias seguidos concluindo ao menos uma verificação.'],
        'day_best'     => ['Recorde de conclusões em um dia',    'verificações', '>=', false, 'tec',  'O maior número de verificações concluídas em um único dia.'],
        'tma_minutes'  => ['TMA médio (menor é melhor)',         'min',          '<=', true,  'tec',  'Tempo médio de atendimento, em minutos. Use o mínimo para exigir atendimentos medidos.'],
        'level'        => ['Nível alcançado',                    'nível',        '>=', false, 'tec',  'Nível do técnico no ranking.'],
        'xp'           => ['XP total',                           'XP',           '>=', false, 'tec',  'XP acumulado do técnico.'],
        'tenure'       => ['Dias na equipe',                     'dias',         '>=', false, 'both', 'Dias desde o cadastro.'],
        'adm_ops'      => ['Ações de operação (ADM)',            'ações',        '>=', false, 'adm',  'Ações do administrador em verificações, distribuição e filas.'],
        'adm_people'   => ['Ações com pessoas (ADM)',            'ações',        '>=', false, 'adm',  'Aprovações, férias, ajustes de habilidades e cadastros.'],
        'adm_sys'      => ['Ações no sistema (ADM)',             'ações',        '>=', false, 'adm',  'Configurações, níveis, regras e identidade visual.'],
        'adm_day'      => ['Dias de acesso (ADM)',               'dias',         '>=', false, 'adm',  'Dias distintos em que o administrador entrou no sistema.'],
        'adm_level'    => ['Nível de administrador',             'nível',        '>=', false, 'adm',  'Nível no ranking dos administradores.'],
        'adm_xp'       => ['XP de administrador',                'XP',           '>=', false, 'adm',  'XP acumulado no ranking dos administradores.'],
    ];

    private static function trackOf(array $user): string { return ($user['role'] ?? '') === 'ADM' ? 'adm' : 'tec'; }

    // ------------------------------------------------------------------ regras puras

    /** Cabe nessa trilha? tec/adm usam métricas da trilha (ou 'both'); 'all' só aceita métricas que valem para as duas. */
    public static function metricFits(string $metric, string $track): bool
    {
        if (!isset(self::METRICS[$metric])) return false;
        $for = self::METRICS[$metric][4];
        return $track === 'all' ? $for === 'both' : ($for === 'both' || $for === $track);
    }

    /** Valida e normaliza uma missão vinda do painel do ADM. */
    public static function validate(array $in): array
    {
        $name = LevelUp::cleanText($in['name'] ?? '');
        if ($name === '' || Util::len($name) > self::NAME_MAX) throw new HttpError(400, 'O nome da missão precisa ter de 1 a ' . self::NAME_MAX . ' caracteres.', 'VALIDATION');
        $descr = LevelUp::cleanText($in['descr'] ?? '');
        if (Util::len($descr) > self::DESC_MAX) throw new HttpError(400, 'A descrição pode ter até ' . self::DESC_MAX . ' caracteres.', 'VALIDATION');
        $icon = LevelUp::cleanText($in['icon'] ?? '');
        if ($icon === '') $icon = '🏆';
        if (Util::len($icon) > 8) throw new HttpError(400, 'O ícone deve ser um emoji (até 8 caracteres).', 'VALIDATION');
        $metric = $in['metric'] ?? '';
        if (!is_string($metric) || !isset(self::METRICS[$metric])) throw new HttpError(400, 'Escolha o que a missão mede.', 'VALIDATION');
        $track = $in['track'] ?? 'tec';
        if (!is_string($track) || !in_array($track, self::TRACKS, true)) throw new HttpError(400, 'Trilha inválida.', 'VALIDATION');
        if (!self::metricFits($metric, $track)) throw new HttpError(400, $track === 'all' ? 'Para valer para técnicos e administradores, use uma métrica comum (ex.: dias na equipe).' : 'Essa métrica não vale para esta trilha.', 'VALIDATION');
        $target = $in['target'] ?? null;
        if (is_string($target) && preg_match('/^\d{1,8}$/', $target)) $target = (int) $target;
        $max = $metric === 'success_rate' ? 100 : ($metric === 'tma_minutes' ? 600 : 10000000);
        if (!is_int($target) || $target < 1 || $target > $max) throw new HttpError(400, "A meta deve ser um número inteiro de 1 a $max.", 'VALIDATION');
        $min = $in['min_n'] ?? 0;
        if (is_string($min) && preg_match('/^\d{1,6}$/', $min)) $min = (int) $min;
        if (!is_int($min) || $min < 0 || $min > 100000) throw new HttpError(400, 'O mínimo de amostra deve ser um inteiro de 0 a 100000.', 'VALIDATION');
        if (!self::METRICS[$metric][3]) $min = 0;   // só as métricas que usam amostra mínima guardam esse valor
        $rarity = $in['rarity'] ?? 'comum';
        if (!is_string($rarity) || !in_array($rarity, self::RARITIES, true)) throw new HttpError(400, 'Raridade inválida.', 'VALIDATION');
        $title = LevelUp::cleanText($in['title'] ?? '');
        if ($title === '') $title = Util::cut($name, self::TITLE_MAX);
        if (Util::len($title) > self::TITLE_MAX) throw new HttpError(400, 'O título pode ter até ' . self::TITLE_MAX . ' caracteres.', 'VALIDATION');
        $active = $in['active'] ?? true;
        if (!is_bool($active)) throw new HttpError(400, 'Opção "ligada" inválida.', 'VALIDATION');
        return ['name' => $name, 'descr' => $descr, 'icon' => $icon, 'metric' => $metric, 'target' => $target, 'min_n' => $min, 'rarity' => $rarity, 'title' => $title, 'track' => $track, 'active' => $active];
    }

    /**
     * Progresso de uma missão. $value = o que a pessoa tem; $sample = quantas amostras sustentam o valor (para o "mínimo").
     * @return array{pct:int, done:bool}
     */
    public static function progress($value, int $target, string $cmp, int $min = 0, int $sample = 0): array
    {
        if ($value === null) return ['pct' => 0, 'done' => false];
        $enough = $sample >= $min;
        if ($cmp === '<=') {   // quanto menor, melhor (TMA)
            $ok = $enough && $value <= $target;
            $pct = $value <= 0 ? 100 : (int) floor(min(100, $target * 100 / max($value, 0.0001)));
        } else {
            $ok = $enough && $value >= $target;
            $pct = (int) floor(min(100, $value * 100 / max($target, 1)));
        }
        if (!$ok && $pct >= 100) $pct = 99;   // faltou a amostra mínima: nunca mostra 100% sem estar cumprida
        return ['pct' => max(0, $pct), 'done' => $ok];
    }

    /** A maior sequência de dias seguidos. $days = datas 'YYYY-MM-DD' distintas (qualquer ordem). */
    public static function bestStreak(array $days): int
    {
        $days = array_values(array_unique($days));
        sort($days);
        $best = 0; $cur = 0; $prev = null;
        foreach ($days as $d) {
            $cur = ($prev !== null && (strtotime($d . ' UTC') - strtotime($prev . ' UTC')) === 86400) ? $cur + 1 : 1;
            $best = max($best, $cur);
            $prev = $d;
        }
        return $best;
    }

    // ------------------------------------------------------------------ medição (dados reais)

    /** @return array<string, int|float|null> métricas + 'sample_done' e 'sample_tma' (amostras para o "mínimo") */
    public static function metricsFor(array $user): array
    {
        $id = (string) $user['id'];
        $created = (string) (Db::val('SELECT created_at FROM users WHERE id = ?', [$id]) ?? date('Y-m-d H:i:s'));
        $tenure = max(0, (int) floor((time() - strtotime($created)) / 86400));
        if (self::trackOf($user) === 'adm') {
            $p = AdmRank::forUser($id, Rank::levels('adm'), AdmRank::rules());
            $c = $p['counts'] ?? [];
            return ['tenure' => $tenure, 'adm_ops' => (int) ($c['ops'] ?? 0), 'adm_people' => (int) ($c['people'] ?? 0), 'adm_sys' => (int) ($c['sys'] ?? 0),
                    'adm_day' => (int) ($c['day'] ?? 0), 'adm_level' => (int) $p['lvl'], 'adm_xp' => (int) $p['xp']];
        }
        $ok = 'started_at IS NOT NULL AND finished_at IS NOT NULL AND finished_at >= started_at AND TIMESTAMPDIFF(SECOND, started_at, finished_at) <= ' . Api::TMA_MAX_SECONDS;
        $r = Db::one("SELECT COUNT(*) AS done, COALESCE(SUM(resolvido = 1), 0) AS resolved, COALESCE(SUM(os_criada = 1), 0) AS os, COALESCE(SUM(on_time), 0) AS ontime,
                             AVG(CASE WHEN $ok THEN TIMESTAMPDIFF(SECOND, started_at, finished_at) END) AS tma, COALESCE(SUM($ok), 0) AS tma_n
                        FROM verifications WHERE tech_id = ? AND finalizado = 1", [$id]);
        $days = []; $best = 0;
        foreach (Db::all('SELECT DATE(finished_at) AS d, COUNT(*) AS n FROM verifications WHERE tech_id = ? AND finalizado = 1 AND finished_at IS NOT NULL GROUP BY DATE(finished_at)', [$id]) as $x) {
            $days[] = (string) $x['d']; $best = max($best, (int) $x['n']);
        }
        $took = (int) Db::val("SELECT COUNT(DISTINCT verification_id) FROM verification_events WHERE user_id = ? AND event = 'RETOMADA'", [$id]);
        $p = Rank::forUser($id, Rank::levels(), Rank::rules());
        $done = (int) $r['done'];
        return [
            'done' => $done, 'resolved' => (int) $r['resolved'], 'os' => (int) $r['os'], 'ontime' => (int) $r['ontime'], 'pend_took' => $took,
            'success_rate' => $done ? round((int) $r['resolved'] * 100 / $done, 1) : null,
            'streak' => self::bestStreak($days), 'day_best' => $best,
            'tma_minutes' => $r['tma'] === null ? null : round((float) $r['tma'] / 60, 1),
            'level' => (int) $p['lvl'], 'xp' => (int) $p['xp'], 'tenure' => $tenure,
            'sample_done' => $done, 'sample_tma' => (int) $r['tma_n'],
        ];
    }

    private static function sampleOf(string $metric, array $m): int
    {
        return $metric === 'success_rate' ? (int) ($m['sample_done'] ?? 0) : ($metric === 'tma_minutes' ? (int) ($m['sample_tma'] ?? 0) : 0);
    }

    /** Quando a pessoa REALMENTE cumpriu (para contagens simples, a data da N-ésima conclusão); senão, agora. */
    private static function unlockMoment(array $user, array $mis): string
    {
        $where = ['done' => '', 'resolved' => ' AND resolvido = 1', 'os' => ' AND os_criada = 1'][$mis['metric']] ?? null;
        if ($where !== null && self::trackOf($user) === 'tec' && (int) $mis['target'] >= 1 && (int) $mis['target'] <= 100000) {
            $at = Db::val('SELECT finished_at FROM verifications WHERE tech_id = ? AND finalizado = 1' . $where . ' AND finished_at IS NOT NULL ORDER BY finished_at, id LIMIT 1 OFFSET ' . ((int) $mis['target'] - 1), [$user['id']]);
            if (is_string($at) && $at !== '') return $at;
        }
        return date('Y-m-d H:i:s');
    }

    // ------------------------------------------------------------------ catálogo e avaliação

    private static function row(array $m): array
    {
        return ['id' => (int) $m['id'], 'name' => $m['name'], 'descr' => $m['descr'], 'icon' => $m['icon'], 'metric' => $m['metric'], 'target' => (int) $m['target'], 'min' => (int) $m['min_n'],
                'rarity' => $m['rarity'], 'title' => $m['title'] !== '' ? $m['title'] : $m['name'], 'track' => $m['track'], 'active' => (int) $m['active'] === 1, 'pos' => (int) $m['pos']];
    }

    /** Missões ligadas que valem para a trilha da pessoa. */
    public static function activeFor(string $track): array
    {
        return array_map([self::class, 'row'], Db::all("SELECT * FROM missions WHERE active = 1 AND track IN (?, 'all') ORDER BY pos, id", [$track]));
    }

    /**
     * Mede a pessoa, grava as conquistas NOVAS e devolve a lista com o progresso.
     * @return array{list: array, fresh: int[]} fresh = ids desbloqueados NESTA chamada
     */
    public static function evaluate(array $user): array
    {
        $track = self::trackOf($user);
        $missions = self::activeFor($track);
        if (!$missions) return ['list' => [], 'fresh' => []];
        $m = self::metricsFor($user);
        $have = [];
        foreach (Db::all('SELECT mission_id, unlocked_at, notified_at, seen_at FROM user_missions WHERE user_id = ?', [$user['id']]) as $r) $have[(int) $r['mission_id']] = $r;
        $out = []; $fresh = [];
        foreach ($missions as $x) {
            $meta = self::METRICS[$x['metric']] ?? null;
            if (!$meta || !self::metricFits($x['metric'], $track)) continue;
            $v = $m[$x['metric']] ?? null;
            $p = self::progress($v, $x['target'], $meta[2], $x['min'], self::sampleOf($x['metric'], $m));
            $row = $have[$x['id']] ?? null;
            if (!$row && $p['done']) {
                $at = self::unlockMoment($user, $x);
                Db::q('INSERT IGNORE INTO user_missions (user_id, mission_id, unlocked_at) VALUES (?, ?, ?)', [$user['id'], $x['id'], $at]);
                $row = ['unlocked_at' => $at, 'notified_at' => null, 'seen_at' => null];
                $fresh[] = $x['id'];
            }
            $out[] = $x + ['value' => $v, 'pct' => $row ? 100 : $p['pct'], 'unlocked' => (bool) $row, 'unlockedAt' => $row['unlocked_at'] ?? null,
                           'isNew' => $row && ($row['seen_at'] ?? null) === null, 'sample' => self::sampleOf($x['metric'], $m)];
        }
        return ['list' => $out, 'fresh' => $fresh];
    }

    /** Conquistas de uma pessoa para o PERFIL: o próprio vê tudo com progresso; os outros veem só o que foi conquistado. */
    public static function forProfile(array $viewer, array $target): array
    {
        $track = self::trackOf($target);
        $own = $viewer['id'] === $target['id'];
        if ($own) {
            $ev = self::evaluate($target);
            $list = $ev['list'];
        } else {
            $list = [];
            foreach (Db::all("SELECT m.*, um.unlocked_at FROM user_missions um JOIN missions m ON m.id = um.mission_id
                               WHERE um.user_id = ? AND m.active = 1 AND m.track IN (?, 'all') ORDER BY um.unlocked_at DESC, m.pos", [$target['id'], $track]) as $r) {
                $list[] = self::row($r) + ['unlocked' => true, 'unlockedAt' => $r['unlocked_at'], 'pct' => 100, 'value' => null, 'isNew' => false, 'sample' => 0];
            }
        }
        $total = (int) Db::val("SELECT COUNT(*) FROM missions WHERE active = 1 AND track IN (?, 'all')", [$track]);
        $got = count(array_filter($list, static fn($x) => $x['unlocked']));
        $tm = self::titleMap([(string) $target['id']])[(string) $target['id']] ?? null;
        return ['list' => $list, 'unlocked' => $got, 'total' => $total, 'unseen' => $own ? count(array_filter($list, static fn($x) => $x['isNew'])) : 0,
                'title' => $tm, 'metrics' => $own ? self::metricCatalog() : null];
    }

    /** Para o aviso em tela: o que foi desbloqueado e AINDA não foi avisado (marca como avisado). */
    public static function check(array $user): array
    {
        $ev = self::evaluate($user);
        $fresh = [];
        foreach (Db::all('SELECT m.id, m.name, m.icon, m.rarity, m.title FROM user_missions um JOIN missions m ON m.id = um.mission_id
                           WHERE um.user_id = ? AND um.notified_at IS NULL AND m.active = 1 ORDER BY um.unlocked_at, m.pos', [$user['id']]) as $r) {
            $fresh[] = ['id' => (int) $r['id'], 'name' => $r['name'], 'icon' => $r['icon'], 'rarity' => $r['rarity'], 'title' => $r['title'] !== '' ? $r['title'] : $r['name']];
        }
        if ($fresh) Db::q('UPDATE user_missions SET notified_at = NOW() WHERE user_id = ? AND notified_at IS NULL', [$user['id']]);
        $unseen = (int) Db::val('SELECT COUNT(*) FROM user_missions um JOIN missions m ON m.id = um.mission_id WHERE um.user_id = ? AND um.seen_at IS NULL AND m.active = 1', [$user['id']]);
        return ['fresh' => $fresh, 'unseen' => $unseen];
    }

    public static function markSeen(array $user): void
    {
        Db::q('UPDATE user_missions SET seen_at = NOW(), notified_at = COALESCE(notified_at, NOW()) WHERE user_id = ? AND seen_at IS NULL', [$user['id']]);
    }

    /** Título em uso: user_id => {id (da missão), t (texto), r (raridade)}, só para quem tem um título válido (conquistado e missão ligada). */
    public static function titleMap(?array $ids = null): array
    {
        if ($ids !== null && !$ids) return [];
        $out = [];
        foreach (Db::all('SELECT u.id, m.id AS mid, m.title, m.name, m.rarity FROM users u
                            JOIN missions m ON m.id = u.title_mission AND m.active = 1
                            JOIN user_missions um ON um.user_id = u.id AND um.mission_id = m.id
                           WHERE u.title_mission IS NOT NULL' . ($ids === null ? '' : ' AND u.id IN (' . Db::marks($ids) . ')'), $ids ?? []) as $r) {
            $out[$r['id']] = ['id' => (int) $r['mid'], 't' => $r['title'] !== '' ? $r['title'] : $r['name'], 'r' => $r['rarity']];
        }
        return $out;
    }

    /** POST missions/title: usar o título de uma conquista (ou tirar com null). */
    public static function equip(array $user, $id): ?int
    {
        if ($id === null || $id === '') { Db::q('UPDATE users SET title_mission = NULL WHERE id = ?', [$user['id']]); return null; }
        if (!is_int($id) || $id < 1) throw new HttpError(400, 'Conquista inválida.', 'VALIDATION');
        $ok = Db::one("SELECT m.id FROM user_missions um JOIN missions m ON m.id = um.mission_id WHERE um.user_id = ? AND um.mission_id = ? AND m.active = 1 AND m.track IN (?, 'all')",
            [$user['id'], $id, self::trackOf($user)]);
        if (!$ok) throw new HttpError(403, 'Você ainda não conquistou este título.', 'FORBIDDEN');
        Db::q('UPDATE users SET title_mission = ? WHERE id = ?', [$id, $user['id']]);
        return $id;
    }

    public static function metricCatalog(): array
    {
        $o = [];
        foreach (self::METRICS as $k => [$label, $unit, $cmp, $min, $for, $help]) $o[$k] = ['label' => $label, 'unit' => $unit, 'cmp' => $cmp, 'min' => $min, 'for' => $for, 'help' => $help];
        return $o;
    }

    /** Avalia todos os técnicos e administradores aprovados (manutenção diária e botão do ADM). @return array{people:int, unlocked:int} */
    public static function evaluateAll(): array
    {
        $n = 0; $got = 0;
        foreach (Db::all("SELECT id, role FROM users WHERE role IN ('TEC', 'ADM') AND status = 'APROVADO'") as $u) {
            $got += count(self::evaluate($u)['fresh']);
            $n++;
        }
        return ['people' => $n, 'unlocked' => $got];
    }

    // ------------------------------------------------------------------ administração

    public static function adminState(): array
    {
        $holders = [];
        foreach (Db::all('SELECT mission_id, COUNT(*) AS n FROM user_missions GROUP BY mission_id') as $r) $holders[(int) $r['mission_id']] = (int) $r['n'];
        $rows = array_map(static fn($m) => self::row($m), Db::all('SELECT * FROM missions ORDER BY pos, id'));
        foreach ($rows as &$r) $r['holders'] = $holders[$r['id']] ?? 0;
        unset($r);
        $people = ['tec' => (int) Db::val("SELECT COUNT(*) FROM users WHERE role = 'TEC' AND status = 'APROVADO'"), 'adm' => (int) Db::val("SELECT COUNT(*) FROM users WHERE role = 'ADM' AND status = 'APROVADO'")];
        return ['missions' => $rows, 'metrics' => self::metricCatalog(), 'people' => $people,
                'limits' => ['name' => self::NAME_MAX, 'descr' => self::DESC_MAX, 'title' => self::TITLE_MAX, 'max' => self::MAX_MISSIONS], 'rarities' => self::RARITIES];
    }

    public static function save($id, array $in): array
    {
        $v = self::validate($in);
        if ($id === null) {
            if ((int) Db::val('SELECT COUNT(*) FROM missions') >= self::MAX_MISSIONS) throw new HttpError(409, 'Limite de ' . self::MAX_MISSIONS . ' missões atingido.', 'CONFLICT');
            $pos = (int) Db::val('SELECT COALESCE(MAX(pos), 0) FROM missions') + 10;
            Db::q('INSERT INTO missions (name, descr, icon, metric, target, min_n, rarity, title, track, active, pos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$v['name'], $v['descr'], $v['icon'], $v['metric'], $v['target'], $v['min_n'], $v['rarity'], $v['title'], $v['track'], $v['active'] ? 1 : 0, $pos]);
            return self::adminState();
        }
        if (!is_int($id) || !Db::one('SELECT id FROM missions WHERE id = ?', [$id])) throw new HttpError(404, 'Missão não encontrada.');
        Db::q('UPDATE missions SET name = ?, descr = ?, icon = ?, metric = ?, target = ?, min_n = ?, rarity = ?, title = ?, track = ?, active = ? WHERE id = ?',
            [$v['name'], $v['descr'], $v['icon'], $v['metric'], $v['target'], $v['min_n'], $v['rarity'], $v['title'], $v['track'], $v['active'] ? 1 : 0, $id]);
        return self::adminState();
    }

    public static function delete($id): array
    {
        if (!is_int($id) || !Db::one('SELECT id FROM missions WHERE id = ?', [$id])) throw new HttpError(404, 'Missão não encontrada.');
        Db::q('DELETE FROM missions WHERE id = ?', [$id]);   // user_missions some em cascata; quem usava o título volta a nenhum (SET NULL)
        return self::adminState();
    }

    /** Sobe ou desce uma missão na ordem de exibição (troca a posição com a vizinha). */
    public static function move($id, $dir): array
    {
        if (!is_int($id) || !in_array($dir, ['up', 'down'], true)) throw new HttpError(400, 'Pedido inválido.', 'VALIDATION');
        $all = Db::all('SELECT id, pos FROM missions ORDER BY pos, id');
        $i = null;
        foreach ($all as $k => $r) if ((int) $r['id'] === $id) { $i = $k; break; }
        if ($i === null) throw new HttpError(404, 'Missão não encontrada.');
        $j = $dir === 'up' ? $i - 1 : $i + 1;
        if (!isset($all[$j])) return self::adminState();
        // renumera de 10 em 10 com a troca feita, para nunca haver empate de posição
        [$all[$i], $all[$j]] = [$all[$j], $all[$i]];
        Db::tx(static function () use ($all): void { foreach ($all as $k => $r) Db::q('UPDATE missions SET pos = ? WHERE id = ?', [($k + 1) * 10, (int) $r['id']]); });
        return self::adminState();
    }
}
