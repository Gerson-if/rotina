<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Ranking EXCLUSIVO dos administradores.
 *
 * Todo administrador já pertence, por padrão, a uma CATEGORIA SUPERIOR (o nome é do ADM; padrão "Comando"), separada da
 * hierarquia dos técnicos. Dentro dela há níveis próprios (tabela adm_rank_levels, editáveis como os dos técnicos).
 *
 * O XP também é CALCULADO, nunca gravado: sai da trilha de auditoria (audit_log, que guarda 365 dias por padrão), contando o
 * trabalho administrativo que cada ADM fez:
 *     day     por dia em que entrou no sistema           people  gestão de pessoas (usuários, férias, afastamentos)
 *     ops     operação (atribuições, reatribuições)       sys     sistema (redistribuição, backup, ranking, habilidades...)
 *
 * As funções "puras" (normalizeRules, xpOf) não tocam no banco: são testadas em tests/skills.test.php.
 */
final class AdmRank
{
    public const KEY = 'adm_rank_xp';
    public const CAT_KEY = 'adm_rank_cat';
    public const DEFAULT_CATEGORY = 'Comando';

    /** Eventos da auditoria que contam em cada grupo. */
    public const GROUPS = [
        'people' => ['USER_CREATE', 'USER_APPROVE', 'USER_UPDATE', 'USER_DELETE', 'VACATION_CREATE', 'VACATION_APPROVE', 'VACATION_REJECT',
                     'VACATION_END', 'VACATION_EXTEND', 'VACATION_CLEAR'],
        'ops'    => ['TASKS_CREATE', 'TASK_ASSIGN_PENDING', 'TASK_REASSIGN', 'ACTION_UPSERT', 'ACTION_DELETE'],
        'sys'    => ['REDIST_CONFIG', 'REDIST_RUN', 'BACKUP_MANUAL', 'BACKUP_PRUNE', 'SYSTEM_UPDATE', 'SYSTEM_ROLLBACK', 'RANK_RULES', 'RANK_LEVELS',
                     'RANK_ART', 'SKILLS_CATALOG', 'SKILLS_SET', 'LOGIN_BG_SET'],
    ];

    // ------------------------------------------------------------------ regras puras

    public static function defaultRules(): array
    {
        return ['day' => 5, 'people' => 8, 'ops' => 3, 'sys' => 6];
    }

    /** Valida e completa a regra de XP. $strict = true recusa valores inválidos (gravação); false apenas corrige (leitura). */
    public static function normalizeRules(array $in, bool $strict = false): array
    {
        $out = self::defaultRules();
        foreach ($out as $k => $def) {
            if (!array_key_exists($k, $in)) continue;
            $v = $in[$k];
            $ok = (is_int($v) || (is_string($v) && preg_match('/^\d{1,4}$/', $v))) && (int) $v >= 0 && (int) $v <= 1000;
            if (!$ok) {
                if ($strict) throw new HttpError(400, 'Os pontos de XP devem ser números inteiros de 0 a 1000.', 'VALIDATION');
                continue;
            }
            $out[$k] = (int) $v;
        }
        if ($strict && array_sum($out) < 1) throw new HttpError(400, 'Pelo menos uma das regras precisa valer pontos.', 'VALIDATION');
        return $out;
    }

    /** XP de um conjunto de contagens: ['day','people','ops','sys']. */
    public static function xpOf(array $c, array $rules): int
    {
        $t = 0;
        foreach ($rules as $k => $pts) $t += (int) ($c[$k] ?? 0) * (int) $pts;
        return $t;
    }

    public static function cleanCategory($s): string
    {
        $s = is_string($s) ? trim((string) preg_replace('/\s+/u', ' ', preg_replace('/[\x00-\x1F\x7F<>"`\\\\]/u', '', $s) ?? '')) : '';
        if ($s === '' || Util::len($s) > 40) throw new HttpError(400, 'O nome da categoria precisa ter de 1 a 40 caracteres.', 'VALIDATION');
        return $s;
    }

    // ------------------------------------------------------------------ banco

    public static function rules(): array
    {
        $raw = Db::val('SELECT v FROM app_state WHERE k = ?', [self::KEY]);
        $a = $raw ? json_decode((string) $raw, true) : null;
        return self::normalizeRules(is_array($a) ? $a : []);
    }

    public static function saveRules(array $in): array
    {
        $r = self::normalizeRules($in, true);
        Db::q('INSERT INTO app_state (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [self::KEY, Util::json($r)]);
        return $r;
    }

    public static function category(): string
    {
        $v = Db::val('SELECT v FROM app_state WHERE k = ?', [self::CAT_KEY]);
        return is_string($v) && $v !== '' ? $v : self::DEFAULT_CATEGORY;
    }

    public static function saveCategory($name): string
    {
        $c = self::cleanCategory($name);
        Db::q('INSERT INTO app_state (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [self::CAT_KEY, $c]);
        return $c;
    }

    /**
     * Contagens e XP por administrador aprovado (todo o período da auditoria e últimos 30 dias).
     * @return array<string, array{xp:int, xp30:int, acts:int, counts:array}>
     */
    public static function xpByAdm(?array $ids = null, ?array $rules = null): array
    {
        $rules = $rules ?: self::rules();
        $of = [];
        foreach (self::GROUPS as $g => $evs) foreach ($evs as $e) $of[$e] = $g;
        $in = Db::marks(array_keys($of));
        $who = $ids === null ? '' : ($ids ? ' AND a.user_id IN (' . Db::marks($ids) . ')' : ' AND 1 = 0');
        $join = "JOIN users u ON u.id = a.user_id AND u.role = 'ADM' AND u.status = 'APROVADO'";
        $base = ['day' => 0, 'people' => 0, 'ops' => 0, 'sys' => 0];
        $out = [];
        $put = static function (string $uid, string $field, array $c) use (&$out, $base): void {
            $out[$uid][$field] = $c + $base;
        };
        foreach ([['all', ''], ['30', ' AND a.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)']] as [$tag, $when]) {
            $cnt = [];
            foreach (Db::all("SELECT a.user_id, a.event, COUNT(*) AS n FROM audit_log a $join WHERE a.event IN ($in)$who$when GROUP BY a.user_id, a.event",
                array_merge(array_keys($of), $ids ?: [])) as $r) {
                $g = $of[$r['event']] ?? null;
                if ($g) $cnt[$r['user_id']][$g] = ($cnt[$r['user_id']][$g] ?? 0) + (int) $r['n'];
            }
            foreach (Db::all("SELECT a.user_id, COUNT(DISTINCT DATE(a.created_at)) AS d FROM audit_log a $join WHERE a.event = 'LOGIN'$who$when GROUP BY a.user_id",
                $ids ?: []) as $r) {
                $cnt[$r['user_id']]['day'] = (int) $r['d'];
            }
            foreach ($cnt as $uid => $c) $put($uid, $tag, $c);
        }
        $res = [];
        foreach ($out as $uid => $f) {
            $all = $f['all'] ?? $base; $m30 = $f['30'] ?? $base;
            $res[$uid] = ['xp' => self::xpOf($all, $rules), 'xp30' => self::xpOf($m30, $rules), 'acts' => $all['people'] + $all['ops'] + $all['sys'], 'counts' => $all];
        }
        return $res;
    }

    /** Ranking dos administradores aprovados, do maior XP ao menor; empate pelo nome. */
    public static function board(array $levels, array $rules): array
    {
        $users = Db::all("SELECT id, name, shift, avatar_v FROM users WHERE role = 'ADM' AND status = 'APROVADO'");
        $xp = self::xpByAdm(null, $rules);
        $rows = array_map(static function ($u) use ($xp, $levels) {
            $x = $xp[$u['id']] ?? ['xp' => 0, 'xp30' => 0, 'acts' => 0, 'counts' => []];
            return ['id' => $u['id'], 'name' => $u['name'], 'avatarV' => (int) $u['avatar_v'], 'xp' => $x['xp'], 'xp30' => $x['xp30'],
                    'acts' => $x['acts'], 'lvl' => Rank::levelFor($x['xp'], $levels)['lvl']];
        }, $users);
        usort($rows, static fn($a, $b) => $b['xp'] <=> $a['xp'] ?: strcasecmp($a['name'], $b['name']));
        return $rows;
    }

    /** Para o perfil / cartão de um administrador: XP, progresso e o detalhe por grupo. */
    public static function forUser(string $admId, array $levels, array $rules): array
    {
        $x = self::xpByAdm([$admId], $rules)[$admId] ?? ['xp' => 0, 'xp30' => 0, 'acts' => 0, 'counts' => ['day' => 0, 'people' => 0, 'ops' => 0, 'sys' => 0]];
        return Rank::progress($x['xp'], $levels) + ['xp30' => $x['xp30'], 'done' => $x['acts'], 'counts' => $x['counts'], 'category' => self::category()];
    }
}
