<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Habilidades dos técnicos: AUTOMÁTICAS.
 *
 *  - O ADM define o CATÁLOGO: cada habilidade tem um nome, um ícone, uma cor e uma REGRA (metric) que diz quais verificações
 *    concluídas contam para ela:
 *        action    concluídas com um dos procedimentos escolhidos (ex.: "Redefinição de senha PPPoE")
 *        resolved  concluídas e resolvidas
 *        os        concluídas com O.S. criada
 *        contact   concluídas em que o técnico falou com o cliente (ligou)
 *        docs      concluídas com observação completa (80 caracteres ou mais)
 *        manual    nada é calculado: só o ADM atribui
 *  - O GRAU sai do volume: o grau N exige  base x mult(N)  atividades (base é da habilidade; mult é do grau, e o ADM edita os dois).
 *    Para passar da metade dos graus o técnico também precisa de pelo menos min_rate % de resolvidas nessas atividades.
 *  - O técnico NÃO escolhe nada. O ADM pode adicionar, trocar o grau ou esconder uma habilidade de qualquer técnico
 *    (user_skill_overrides); sem ajuste vale o automático. Como o XP, o automático é CALCULADO, nunca gravado.
 *
 * As funções "puras" (gradeFor, nextFor, tally, validate*) não tocam no banco: são testadas em tests/skills.test.php.
 */
final class Skills
{
    public const MAX_CATALOG = 40;
    public const MAX_GRADES = 6;
    public const DOC_MIN_CHARS = 80;
    public const METRICS = ['manual', 'action', 'resolved', 'os', 'contact', 'docs'];
    private const ICON_RE = '/^fa-[a-z0-9]+(-[a-z0-9]+){0,4}$/';
    private const COLOR_RE = '/^#[0-9a-fA-F]{6}$/';

    // ------------------------------------------------------------------ regras puras

    /** Grau (0 = nenhum) para n atividades com taxa de resolvidas $rate (0 a 100). $grades ordenados por lvl: [['lvl','mult'],...] */
    public static function gradeFor(int $n, float $rate, array $grades, int $base, int $minRate): int
    {
        $lvl = 0;
        foreach ($grades as $g) {
            if ($n >= $base * (int) $g['mult']) $lvl = (int) $g['lvl'];
        }
        $cap = max(1, intdiv(count($grades), 2));   // sem a taxa mínima, o teto é a metade dos graus
        if ($lvl > $cap && $rate < $minRate) $lvl = $cap;
        return $lvl;
    }

    /** O que falta para o grau seguinte: ['lvl' => N+1, 'need' => atividades, 'left' => faltam] ou null no último grau. */
    public static function nextFor(int $n, int $lvl, array $grades, int $base): ?array
    {
        foreach ($grades as $g) {
            if ((int) $g['lvl'] === $lvl + 1) {
                $need = $base * (int) $g['mult'];
                return ['lvl' => $lvl + 1, 'need' => $need, 'left' => max(0, $need - $n)];
            }
        }
        return null;
    }

    /**
     * Quantas atividades contam para a regra da habilidade, a partir dos agregados por (técnico, procedimento).
     * @param array $rows linhas: ['action_id','n','res','os','os_res','contact','contact_res','docs','docs_res']
     * @return array{0:int,1:float} [atividades, % resolvidas]
     */
    public static function tally(string $metric, array $actions, array $rows): array
    {
        $n = 0; $ok = 0; $all = 0; $allRes = 0;
        foreach ($rows as $r) {
            $all += (int) $r['n']; $allRes += (int) $r['res'];
            switch ($metric) {
                case 'action':   if (in_array($r['action_id'], $actions, true)) { $n += (int) $r['n']; $ok += (int) $r['res']; } break;
                case 'resolved': $n += (int) $r['res']; break;
                case 'os':       $n += (int) $r['os']; $ok += (int) $r['os_res']; break;
                case 'contact':  $n += (int) $r['contact']; $ok += (int) $r['contact_res']; break;
                case 'docs':     $n += (int) $r['docs']; $ok += (int) $r['docs_res']; break;
            }
        }
        if ($metric === 'manual') return [0, 0.0];
        if ($metric === 'resolved') return [$n, $all > 0 ? round($allRes * 100 / $all, 1) : 0.0];
        return [$n, $n > 0 ? round($ok * 100 / $n, 1) : 0.0];
    }

    /**
     * Para onde vai cada grau antigo depois de salvar os graus: [grau antigo => grau novo]. Quem continua existe vai para a nova posição;
     * quem foi removido vai para o grau que fica logo abaixo dele (ou para o 1º, se não sobrou nenhum abaixo).
     * @param int[] $oldLevels graus gravados hoje · @param array<int, ?int> $kept posição nova (1..N) => grau antigo (null = novo)
     */
    public static function levelMap(array $oldLevels, array $kept): array
    {
        $m = [];
        foreach ($kept as $pos => $old) if ($old !== null) $m[(int) $old] = (int) $pos;
        foreach ($oldLevels as $o) {
            if (isset($m[$o])) continue;
            $lower = array_filter(array_keys($m), static fn($k) => $k < $o);
            $m[$o] = $lower ? $m[max($lower)] : 1;
        }
        return $m;
    }

    private static function text($s, int $max, string $what, bool $required = true): string
    {
        $s = is_string($s) ? trim((string) preg_replace('/\s+/u', ' ', preg_replace('/[\x00-\x1F\x7F<>"`\\\\]/u', '', $s) ?? '')) : '';
        if ($required && $s === '') throw new HttpError(400, "$what: preencha.", 'VALIDATION');
        if (Util::len($s) > $max) throw new HttpError(400, "$what: no máximo $max caracteres.", 'VALIDATION');
        return $s;
    }

    private static function int($v, int $min, int $max, string $what): int
    {
        if (is_string($v) && preg_match('/^\d{1,6}$/', $v)) $v = (int) $v;
        if (!is_int($v) || $v < $min || $v > $max) throw new HttpError(400, "$what: informe um número inteiro de $min a $max.", 'VALIDATION');
        return $v;
    }

    /**
     * Valida a lista de graus (1 a 6): nome, cor, multiplicador estritamente crescente. Devolve com lvl 1..N e 'old' = número que o grau
     * tinha antes (null = grau novo). Se o item traz 'lvl', ele identifica o grau que já existe (os ajustes do ADM seguem o grau, não o
     * número); sem 'lvl' (clientes antigos), vale a posição. $existing = números dos graus gravados hoje (null = não confere).
     */
    public static function validateGrades($in, ?array $existing = null): array
    {
        if (!is_array($in) || count($in) < 1 || count($in) > self::MAX_GRADES) throw new HttpError(400, 'Use de 1 a ' . self::MAX_GRADES . ' graus.', 'VALIDATION');
        $out = []; $names = []; $prev = 0; $seen = [];
        foreach (array_values($in) as $i => $g) {
            if (!is_array($g)) throw new HttpError(400, 'Grau inválido.', 'VALIDATION');
            $n = $i + 1;
            $old = null;
            if (array_key_exists('lvl', $g)) {
                $old = $g['lvl'];
                if ($old !== null && (!is_int($old) || ($existing !== null && !in_array($old, $existing, true)) || isset($seen[$old]))) throw new HttpError(400, "Grau $n: grau de origem desconhecido ou repetido.", 'VALIDATION');
            } elseif ($existing !== null && in_array($n, $existing, true)) {
                $old = $n;
            }
            if ($old !== null) $seen[$old] = true;
            $name = self::text($g['name'] ?? '', 30, "Grau $n: nome");
            if (isset($names[Util::lower($name)])) throw new HttpError(400, "Grau repetido: $name.", 'VALIDATION');
            $names[Util::lower($name)] = true;
            $color = is_string($g['color'] ?? null) && preg_match(self::COLOR_RE, $g['color']) ? strtolower($g['color']) : '#94a3b8';
            $mult = self::int($g['mult'] ?? null, 1, 1000, "Grau $n: multiplicador");
            if ($mult <= $prev) throw new HttpError(400, "Grau $n: o multiplicador precisa ser maior que o do grau anterior.", 'VALIDATION');
            $prev = $mult;
            $out[] = ['lvl' => $n, 'old' => $old, 'name' => $name, 'mult' => $mult, 'color' => $color, 'desc' => self::text($g['desc'] ?? '', 100, "Grau $n: descrição", false)];
        }
        return $out;
    }

    /** Valida o catálogo. $validActions = ids de procedimentos existentes; $have = ids de habilidades já gravadas. */
    public static function validateCatalog($items, array $validActions, array $have): array
    {
        if (!is_array($items)) throw new HttpError(400, 'Lista de habilidades inválida.', 'VALIDATION');
        if (count($items) > self::MAX_CATALOG) throw new HttpError(400, 'No máximo ' . self::MAX_CATALOG . ' habilidades.', 'VALIDATION');
        $out = []; $labels = [];
        foreach (array_values($items) as $i => $it) {
            if (!is_array($it)) throw new HttpError(400, 'Habilidade inválida.', 'VALIDATION');
            $label = self::text($it['label'] ?? '', 60, 'O nome da habilidade');
            $k = Util::lower($label);
            if (isset($labels[$k])) throw new HttpError(400, "Habilidade repetida: $label.", 'VALIDATION');
            $labels[$k] = true;
            $metric = is_string($it['metric'] ?? null) && in_array($it['metric'], self::METRICS, true) ? $it['metric'] : 'manual';
            $acts = [];
            if ($metric === 'action') {
                foreach (is_array($it['actions'] ?? null) ? $it['actions'] : [] as $a) {
                    if (is_string($a) && in_array($a, $validActions, true) && !in_array($a, $acts, true)) $acts[] = $a;
                }
                if (!$acts) throw new HttpError(400, "$label: escolha pelo menos um procedimento para a regra automática.", 'VALIDATION');
            }
            $out[] = [
                'id' => is_string($it['id'] ?? null) && in_array($it['id'], $have, true) ? $it['id'] : null,
                'label' => $label,
                'icon' => is_string($it['icon'] ?? null) && preg_match(self::ICON_RE, $it['icon']) ? $it['icon'] : 'fa-star',
                'metric' => $metric, 'actions' => $acts,
                'base' => self::int($it['base'] ?? 5, 1, 1000, "$label: atividades para o 1º grau"),
                'minRate' => self::int($it['minRate'] ?? 50, 0, 100, "$label: taxa mínima de resolvidas"),
                'color' => is_string($it['color'] ?? null) && preg_match(self::COLOR_RE, $it['color']) ? strtolower($it['color']) : '#38bdf8',
                'desc' => self::text($it['desc'] ?? '', 160, "$label: descrição", false),
                'sort' => $i + 1,
            ];
        }
        return $out;
    }

    // ------------------------------------------------------------------ leitura

    public static function grades(): array
    {
        return array_map(static fn($r) => ['lvl' => (int) $r['lvl'], 'name' => $r['name'], 'mult' => (int) $r['mult'], 'color' => $r['color'], 'desc' => $r['descr']],
            Db::all('SELECT lvl, name, mult, color, descr FROM skill_grades ORDER BY lvl'));
    }

    public static function catalog(): array
    {
        return array_map(static function ($r) {
            $a = $r['actions'] ? json_decode((string) $r['actions'], true) : [];
            return ['id' => $r['id'], 'label' => $r['label'], 'icon' => $r['icon'], 'metric' => $r['metric'], 'actions' => is_array($a) ? $a : [],
                    'base' => (int) $r['base'], 'minRate' => (int) $r['min_rate'], 'color' => $r['color'], 'desc' => $r['descr']];
        }, Db::all('SELECT id, label, icon, metric, actions, base, min_rate, color, descr FROM skills ORDER BY sort_order, label'));
    }

    /** Agregados das verificações concluídas por técnico e procedimento (uma consulta coberta por índice, compartilhada com o ranking). */
    private static function activity(array $ids, bool $all): array
    {
        return $ids ? Agg::techActions($all ? null : $ids) : [];
    }

    /**
     * Habilidades de cada técnico aprovado (automático + ajustes do ADM), só as que valem (grau > 0):
     *   [techId => [['id','level','src' => auto|adm,'n','rate','next' => ?{lvl,need,left},'note'], ...]]
     * $all = true devolve TODAS as habilidades do catálogo (inclusive grau 0), com o automático e o ajuste: é o que o ADM edita.
     */
    public static function compute(?array $techIds = null, bool $all = false): array
    {
        $catalog = self::catalog(); $grades = self::grades();
        $sql = "SELECT id FROM users WHERE role = 'TEC' AND status = 'APROVADO'";
        $users = $techIds === null ? Db::all($sql) : ($techIds ? Db::all("$sql AND id IN (" . Db::marks($techIds) . ')', $techIds) : []);
        $ids = array_column($users, 'id');
        $act = self::activity($ids, $techIds === null || count($techIds) > 5);
        $ov = [];
        if ($ids) {
            foreach (Db::all('SELECT user_id, skill_id, level, note FROM user_skill_overrides WHERE user_id IN (' . Db::marks($ids) . ')', $ids) as $r) {
                $ov[$r['user_id']][$r['skill_id']] = ['level' => (int) $r['level'], 'note' => (string) ($r['note'] ?? '')];
            }
        }
        $max = $grades ? (int) end($grades)['lvl'] : 0;
        $out = [];
        foreach ($ids as $uid) {
            $out[$uid] = [];
            foreach ($catalog as $S) {
                [$n, $rate] = self::tally($S['metric'], $S['actions'], $act[$uid] ?? []);
                $auto = $S['metric'] === 'manual' ? 0 : self::gradeFor($n, $rate, $grades, $S['base'], $S['minRate']);
                $o = $ov[$uid][$S['id']] ?? null;
                $lvl = $o !== null ? min($o['level'], $max) : $auto;
                if ($lvl <= 0 && !$all) continue;
                $row = ['id' => $S['id'], 'level' => $lvl, 'src' => $o !== null ? 'adm' : 'auto', 'n' => $n, 'rate' => $rate,
                        'next' => $S['metric'] === 'manual' ? null : self::nextFor($n, $lvl, $grades, $S['base']), 'note' => $o['note'] ?? ''];
                if ($all) $row += ['auto' => $auto, 'override' => $o === null ? null : min($o['level'], $max)];
                $out[$uid][] = $row;
            }
        }
        return $out;
    }

    /** Só as habilidades que valem, de todos (ou de um) técnico: [techId => lista]. */
    public static function byUser(?string $onlyUser = null): array
    {
        return self::compute($onlyUser === null ? null : [$onlyUser]);
    }

    // ------------------------------------------------------------------ gravação (só o ADM)

    /**
     * ADM: grava os graus. Os ajustes fixos do ADM acompanham o GRAU (não o número): se o 2º grau for removido, quem tinha esse grau
     * fixo passa ao anterior, e quem tinha os seguintes continua neles (já renumerados).
     */
    public static function saveGrades($in): array
    {
        $existing = array_map('intval', array_column(Db::all('SELECT lvl FROM skill_grades'), 'lvl'));
        $list = self::validateGrades($in, $existing);
        $kept = [];
        foreach ($list as $g) $kept[$g['lvl']] = $g['old'];
        $map = self::levelMap($existing, $kept);
        Db::tx(static function () use ($list, $map): void {
            Db::q('DELETE FROM skill_grades WHERE lvl > ?', [count($list)]);
            foreach ($list as $g) {
                Db::q('INSERT INTO skill_grades (lvl, name, mult, color, descr) VALUES (?,?,?,?,?)
                       ON DUPLICATE KEY UPDATE name = VALUES(name), mult = VALUES(mult), color = VALUES(color), descr = VALUES(descr)', [$g['lvl'], $g['name'], $g['mult'], $g['color'], $g['desc']]);
            }
            // renumera os ajustes passando por +100 (nunca colide no meio da troca); 0 = oculta e não muda
            Db::q('UPDATE user_skill_overrides SET level = level + 100 WHERE level > 0');
            foreach ($map as $old => $new) Db::q('UPDATE user_skill_overrides SET level = ? WHERE level = ?', [$new, $old + 100]);
            Db::q('UPDATE user_skill_overrides SET level = ? WHERE level > 100', [count($list)]);
        });
        return self::grades();
    }

    /** ADM: grava o catálogo inteiro. Quem não vier na lista é excluído (e some dos técnicos, inclusive os ajustes). */
    public static function saveCatalog($items): array
    {
        $have = array_column(Db::all('SELECT id FROM skills'), 'id');
        $rows = self::validateCatalog($items, array_column(Db::all('SELECT id FROM actions'), 'id'), $have);
        $keep = [];
        foreach ($rows as &$r) { $r['id'] = $r['id'] ?? Util::newId('sk'); $keep[] = $r['id']; }
        unset($r);
        Db::tx(static function () use ($rows, $keep, $have): void {
            $gone = array_values(array_diff($have, $keep));
            if ($gone) Db::q('DELETE FROM skills WHERE id IN (' . Db::marks($gone) . ')', $gone);   // CASCADE remove os ajustes
            foreach ($rows as $r) {
                Db::q('INSERT INTO skills (id, label, icon, metric, actions, base, min_rate, color, descr, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?)
                       ON DUPLICATE KEY UPDATE label = VALUES(label), icon = VALUES(icon), metric = VALUES(metric), actions = VALUES(actions),
                         base = VALUES(base), min_rate = VALUES(min_rate), color = VALUES(color), descr = VALUES(descr), sort_order = VALUES(sort_order)',
                    [$r['id'], $r['label'], $r['icon'], $r['metric'], $r['actions'] ? Util::json($r['actions']) : null, $r['base'], $r['minRate'], $r['color'], $r['desc'], $r['sort']]);
            }
        });
        return self::catalog();
    }

    /**
     * ADM: ajusta habilidades de UM técnico. $list = [['id' => skill, 'level' => null|0..N, 'note' => ?string], ...]
     *   level null = volta ao automático (apaga o ajuste) · 0 = esconder · 1..N = grau fixo.
     * @return array habilidades do técnico depois do ajuste (todas as do catálogo, com automático e ajuste)
     */
    public static function setOverrides(string $userId, $list, string $by): array
    {
        if (!is_array($list)) throw new HttpError(400, 'Lista de habilidades inválida.', 'VALIDATION');
        $valid = array_column(Db::all('SELECT id FROM skills'), 'id');
        $max = count(self::grades());
        $rows = [];
        foreach ($list as $it) {
            if (!is_array($it) || !is_string($it['id'] ?? null) || !in_array($it['id'], $valid, true)) throw new HttpError(400, 'Habilidade desconhecida.', 'VALIDATION');
            $lv = $it['level'] ?? null;
            if ($lv !== null) {
                if (is_string($lv) && preg_match('/^\d$/', $lv)) $lv = (int) $lv;
                if (!is_int($lv) || $lv < 0 || $lv > $max) throw new HttpError(400, "Grau inválido (use de 0 a $max).", 'VALIDATION');
            }
            $rows[$it['id']] = [$lv, self::text($it['note'] ?? '', 160, 'Motivo', false)];   // repetida: vale a última
        }
        Db::tx(static function () use ($userId, $rows, $by): void {
            foreach ($rows as $sid => [$lv, $note]) {
                if ($lv === null) { Db::q('DELETE FROM user_skill_overrides WHERE user_id = ? AND skill_id = ?', [$userId, $sid]); continue; }
                Db::q('INSERT INTO user_skill_overrides (user_id, skill_id, level, note, set_by) VALUES (?,?,?,?,?)
                       ON DUPLICATE KEY UPDATE level = VALUES(level), note = VALUES(note), set_by = VALUES(set_by)', [$userId, $sid, $lv, $note !== '' ? $note : null, $by]);
            }
        });
        return self::compute([$userId], true)[$userId] ?? [];
    }
}
