<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Ranking de níveis dos técnicos.
 *
 * O XP NÃO é gravado: é sempre CALCULADO das verificações concluídas (finalizado = 1), uma linha por conclusão
 * (mesma regra da produtividade: reabrir um PPPoE não apaga o XP de quem concluiu a primeira vez).
 *
 *   XP de uma conclusão = base
 *                       + bônus "resolvida"   (resolvido = 1)
 *                       + bônus "no prazo"    (concluída até o dia do prazo)
 *                       + bônus de prioridade (ALTA ou URGENTE)
 *
 * Os valores são do ADM (app_state 'rank_xp'); o nível é o maior cujo XP mínimo o técnico já atingiu.
 * Os níveis, os nomes e a ARTE de cada emblema ficam na tabela rank_levels (migration 018).
 *
 * As funções "puras" (rules, xpOf, levelFor, progress, validateLevels...) não tocam no banco: são testadas em tests/rank.test.php.
 */
final class Rank
{
    public const KEY = 'rank_xp';
    public const IMG_MAX_BYTES = 358400;      // 350 KB (o navegador já reduz para 256x256)
    public const IMG_MAX_SIDE = 512;
    public const XP_MAX = 10000000;

    /** Artes prontas do sistema (a tela desenha cada uma com um ícone e um degradê). Chave => arte padrão de qual nível. */
    public const PRESETS = ['recruta', 'escudo', 'cavaleiro', 'mago', 'dragao', 'coroa', 'estrela', 'raio', 'fogo', 'gema',
                            'trofeu', 'medalha', 'foguete', 'aguia', 'lobo', 'fenix', 'comando', 'torre', 'rei', 'sol',
                            'abismo', 'glacial', 'cosmico'];   // as três últimas são desenhos em SVG
    private const DEFAULT_ART = [1 => 'recruta', 2 => 'escudo', 3 => 'cavaleiro', 4 => 'mago', 5 => 'dragao', 6 => 'coroa'];
    public const MIN_LEVELS = 2;
    public const MAX_LEVELS = 10;
    /** Animações do elo que o ADM pode escolher ('auto' = o sistema dá um estilo diferente a cada nível). A tela desenha cada uma em CSS (public/index.html). */
    public const FX = ['auto', 'giro', 'pulso', 'raios', 'faiscas', 'orbita', 'aurora', 'onda', 'reflexo', 'nenhum', 'brasas', 'cristais', 'singular'];
    public const FX_SPEED_MIN = 50;
    public const FX_SPEED_MAX = 200;
    private const DEFAULT_ART_ADM = [1 => 'comando', 2 => 'torre', 3 => 'rei', 4 => 'sol'];

    /** Tabela dos níveis: 'tec' (técnicos) ou 'adm' (administradores: categoria superior, ranking à parte). */
    private static function tbl(string $track): string { return $track === 'adm' ? 'adm_rank_levels' : 'rank_levels'; }
    private static function defArt(string $track, int $lvl): string
    {
        $m = $track === 'adm' ? self::DEFAULT_ART_ADM : self::DEFAULT_ART;
        return 'preset:' . ($m[$lvl] ?? ($track === 'adm' ? 'comando' : 'recruta'));
    }

    // ------------------------------------------------------------------ regras puras

    public static function defaultRules(): array
    {
        return ['base' => 10, 'res' => 5, 'time' => 3, 'alta' => 2, 'urg' => 5, 'pend' => 2];   // pend: verificação deixada pendente (só o ADM vê esta regra)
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
        if ($strict && $out['base'] + $out['res'] + $out['time'] + $out['alta'] + $out['urg'] < 1) {
            throw new HttpError(400, 'Pelo menos uma das regras precisa valer pontos.', 'VALIDATION');
        }
        return $out;
    }

    /** XP de um conjunto de conclusões agregadas: n (concluídas), res (resolvidas), ont (no prazo), alta, urg. 'pend' (opcional): pendências deixadas. */
    public static function xpOf(array $a, array $rules): int
    {
        return (int) $a['n'] * $rules['base'] + (int) $a['res'] * $rules['res'] + (int) $a['ont'] * $rules['time']
             + (int) $a['alta'] * $rules['alta'] + (int) $a['urg'] * $rules['urg'] + (int) ($a['pend'] ?? 0) * (int) ($rules['pend'] ?? 0);
    }

    /** O nível de um XP: o maior cujo mínimo foi atingido. $levels ordenados por lvl: [['lvl','min',...], ...] */
    public static function levelFor(int $xp, array $levels): array
    {
        $cur = $levels[0];
        foreach ($levels as $l) { if ($xp >= (int) $l['min']) $cur = $l; }
        return $cur;
    }

    /** Situação do técnico: nível atual, próximo, quanto falta e % da barra. */
    public static function progress(int $xp, array $levels): array
    {
        $cur = self::levelFor($xp, $levels);
        $next = null;
        foreach ($levels as $l) { if ((int) $l['lvl'] === (int) $cur['lvl'] + 1) { $next = $l; break; } }
        if ($next === null) return ['xp' => $xp, 'lvl' => (int) $cur['lvl'], 'next' => null, 'toNext' => 0, 'pct' => 100];
        $span = max(1, (int) $next['min'] - (int) $cur['min']);
        return ['xp' => $xp, 'lvl' => (int) $cur['lvl'], 'next' => (int) $next['lvl'], 'toNext' => max(0, (int) $next['min'] - $xp),
                'pct' => (int) max(0, min(100, floor(($xp - (int) $cur['min']) * 100 / $span)))];
    }

    /**
     * Valida a lista de níveis enviada pelo ADM contra os níveis existentes ($existing = lvl => linha atual).
     * Regras: mesmos níveis (não cria nem remove), nome 1–60, descrição até 160, XP mínimo crescente começando em 0,
     * arte = 'preset:<chave>' conhecida, ou 'upload' (só se o nível já tem imagem enviada).
     * @return array lista normalizada, ordenada por lvl
     */
    public static function validateLevels(array $in, array $existing): array
    {
        if (count($in) < self::MIN_LEVELS || count($in) > self::MAX_LEVELS) throw new HttpError(400, 'Use de ' . self::MIN_LEVELS . ' a ' . self::MAX_LEVELS . ' níveis.', 'VALIDATION');
        $out = []; $seen = [];
        foreach (array_values($in) as $i => $row) {
            if (!is_array($row)) throw new HttpError(400, 'Nível inválido.', 'VALIDATION');
            $n = $i + 1;                      // a posição na lista é o número do nível
            $old = $row['lvl'] ?? null;       // null = nível novo; número = nível que já existe (mantém a imagem enviada)
            if ($old !== null && (!is_int($old) || !isset($existing[$old]) || isset($seen[$old]))) throw new HttpError(400, 'Nível desconhecido ou repetido.', 'VALIDATION');
            if ($old !== null) $seen[$old] = true;
            $name = self::clean($row['name'] ?? '');
            if ($name === '' || Util::len($name) > 60) throw new HttpError(400, "Nível $n: o nome precisa ter de 1 a 60 caracteres.", 'VALIDATION');
            $descr = self::clean($row['desc'] ?? '');
            if (Util::len($descr) > 160) throw new HttpError(400, "Nível $n: a descrição pode ter até 160 caracteres.", 'VALIDATION');
            $min = $row['min'] ?? null;
            if (is_string($min) && preg_match('/^\d{1,8}$/', $min)) $min = (int) $min;
            if (!is_int($min) || $min < 0 || $min > self::XP_MAX) throw new HttpError(400, "Nível $n: o XP mínimo deve ser um número inteiro de 0 a " . self::XP_MAX . '.', 'VALIDATION');
            $art = is_string($row['art'] ?? null) ? $row['art'] : '';
            if ($art === 'upload') {
                if ($old === null || empty($existing[$old]['has_img'])) throw new HttpError(400, "Nível $n: envie a imagem antes de usá-la como emblema.", 'VALIDATION');
            } elseif (!preg_match('/^preset:([a-z]+)$/', $art, $m) || !in_array($m[1], self::PRESETS, true)) {
                throw new HttpError(400, "Nível $n: arte do emblema inválida.", 'VALIDATION');
            }
            // animação do elo e velocidade (%): quem não envia (tela antiga) fica em 'auto' / 100
            $fx = $row['fx'] ?? 'auto';
            if (!is_string($fx) || !in_array($fx, self::FX, true)) throw new HttpError(400, "Nível $n: animação do elo inválida.", 'VALIDATION');
            $sp = $row['speed'] ?? 100;
            if (is_string($sp) && preg_match('/^\d{1,3}$/', $sp)) $sp = (int) $sp;
            if (!is_int($sp) || $sp < self::FX_SPEED_MIN || $sp > self::FX_SPEED_MAX) throw new HttpError(400, "Nível $n: a velocidade da animação deve ficar entre " . self::FX_SPEED_MIN . '% e ' . self::FX_SPEED_MAX . '%.', 'VALIDATION');
            $out[] = ['lvl' => $n, 'old' => $old, 'name' => $name, 'min' => $min, 'desc' => $descr, 'art' => $art, 'fx' => $fx, 'speed' => $sp];
        }
        $prev = null;
        foreach ($out as $l) {
            if ($prev === null && $l['min'] !== 0) throw new HttpError(400, 'O primeiro nível precisa começar em 0 XP.', 'VALIDATION');
            if ($prev !== null && $l['min'] <= $prev) throw new HttpError(400, 'O XP mínimo precisa crescer a cada nível (nível ' . $l['lvl'] . ' deve ser maior que o anterior).', 'VALIDATION');
            $prev = $l['min'];
        }
        return $out;
    }

    /** Texto curto sem quebras, sem caracteres de controle e sem os que quebram HTML. */
    private static function clean($s): string
    {
        if (!is_string($s)) return '';
        $s = preg_replace('/[\x00-\x1F\x7F<>"`\\\\]/u', '', $s) ?? '';
        return trim((string) preg_replace('/\s+/u', ' ', $s));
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
        Db::q('INSERT INTO app_state (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
            [self::KEY, json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        return $r;
    }

    /** Níveis para a tela (sem a imagem em si): imgV muda a cada troca e vai na URL (cache longo no navegador). */
    public static function levels(string $track = 'tec'): array
    {
        $rows = Db::all('SELECT lvl, name, min_xp, descr, art, fx, fx_speed, img_v, (img IS NOT NULL) AS has_img FROM ' . self::tbl($track) . ' ORDER BY lvl');
        return array_map(static fn($r) => [
            'lvl' => (int) $r['lvl'], 'name' => $r['name'], 'min' => (int) $r['min_xp'], 'desc' => $r['descr'],
            // 'upload' sem imagem (apagada à mão) cai na arte padrão do nível, para nunca mostrar um emblema quebrado
            'art' => ($r['art'] === 'upload' && !(int) $r['has_img']) ? self::defArt($track, (int) $r['lvl']) : $r['art'],
            'fx' => in_array($r['fx'], self::FX, true) ? $r['fx'] : 'auto',
            'fxSpeed' => max(self::FX_SPEED_MIN, min(self::FX_SPEED_MAX, (int) $r['fx_speed'])),
            'imgV' => (int) $r['img_v'], 'hasImg' => (int) $r['has_img'] === 1,   // hasImg: o ADM pode voltar a usar a imagem enviada mesmo depois de escolher uma arte pronta
        ], $rows);
    }

    /**
     * XP por técnico (todo o período e últimos 30 dias), calculado das verificações concluídas.
     * @param string[]|null $ids só estes técnicos (null = todos que concluíram algo)
     * @return array<string, array{xp:int, xp30:int, done:int}>
     */
    public static function xpByTech(?array $ids = null, ?array $rules = null): array
    {
        $rules = $rules ?: self::rules();
        $out = [];
        foreach (Agg::xpTotals($ids) as $tid => $r) $out[$tid] = ['xp' => self::xpOf($r, $rules), 'xp30' => 0, 'done' => (int) $r['n']];
        // quem deixou verificações pendentes também ganha um pouco (mesmo sem nenhuma conclusão ainda)
        $pend = self::pendingCounts($ids);
        foreach ($pend as $tid => $c) {
            $out[$tid] = $out[$tid] ?? ['xp' => 0, 'xp30' => 0, 'done' => 0];
            $out[$tid]['xp'] += $c['all'] * (int) ($rules['pend'] ?? 0);
            $out[$tid]['xp30'] += $c['d30'] * (int) ($rules['pend'] ?? 0);
        }
        if (!$out) return $out;
        $where = 'finalizado = 1 AND finished_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)' . ($ids === null ? '' : ' AND tech_id IN (' . Db::marks($ids) . ')');
        foreach (Db::all("SELECT tech_id, COUNT(*) AS n, COALESCE(SUM(resolvido = 1), 0) AS res, COALESCE(SUM(on_time), 0) AS ont,
                                 COALESCE(SUM(priority = 'ALTA'), 0) AS alta, COALESCE(SUM(priority = 'URGENTE'), 0) AS urg
                            FROM verifications WHERE $where GROUP BY tech_id", $ids ?? []) as $r) {
            if (isset($out[$r['tech_id']])) $out[$r['tech_id']]['xp30'] += self::xpOf($r, $rules);
        }
        return $out;
    }

    /**
     * Pendências que contam XP: UMA por técnico e verificação (deixar a mesma pendente de novo não soma outra vez).
     * Não conta quando o próprio técnico acabou concluindo essa verificação: aí vale só a conclusão, sem pagar duas vezes.
     * O técnico não é avisado disso na tela; o sistema só soma. Usa o índice ix_vev_pend (migration 025).
     * @return array<string, array{all:int, d30:int}>
     */
    public static function pendingCounts(?array $ids = null): array
    {
        if ($ids !== null && !$ids) return [];
        $rows = Db::all("SELECT e.user_id AS tech_id, COUNT(DISTINCT e.verification_id) AS n,
                                COUNT(DISTINCT CASE WHEN e.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN e.verification_id END) AS n30
                           FROM verification_events e JOIN verifications v ON v.id = e.verification_id
                          WHERE e.event = 'PENDENTE' AND e.user_id IS NOT NULL AND NOT (v.finalizado = 1 AND v.tech_id = e.user_id)"
                        . ($ids === null ? '' : ' AND e.user_id IN (' . Db::marks($ids) . ')') . ' GROUP BY e.user_id', $ids ?? []);
        $out = [];
        foreach ($rows as $r) $out[$r['tech_id']] = ['all' => (int) $r['n'], 'd30' => (int) $r['n30']];
        return $out;
    }

    /** Ranking da equipe (técnicos aprovados), do maior XP ao menor; empate pelo nome. */
    public static function board(array $levels, array $rules): array
    {
        $users = Db::all("SELECT id, name, shift, avatar_v, deco, pbg FROM users WHERE role = 'TEC' AND status = 'APROVADO'");
        $xp = self::xpByTech(null, $rules);
        $decoMap = LevelUp::decoMap('tec'); $bgMap = LevelUp::bgMap('tec'); $titles = Missions::titleMap();
        $rows = array_map(static function ($u) use ($xp, $levels, $decoMap, $bgMap, $titles) {
            $x = $xp[$u['id']] ?? ['xp' => 0, 'xp30' => 0, 'done' => 0];
            $lvl = self::levelFor($x['xp'], $levels)['lvl'];
            return ['id' => $u['id'], 'name' => $u['name'], 'shift' => $u['shift'], 'avatarV' => (int) $u['avatar_v'],
                    'xp' => $x['xp'], 'xp30' => $x['xp30'], 'done' => $x['done'], 'lvl' => $lvl, 'deco' => LevelUp::effectiveDeco($u['deco'], (int) $lvl, $decoMap), 'bg' => LevelUp::effectiveDeco($u['pbg'], (int) $lvl, $bgMap),
                    'title' => $titles[$u['id']]['t'] ?? null, 'titleR' => $titles[$u['id']]['r'] ?? null];
        }, $users);
        usort($rows, static fn($a, $b) => $b['xp'] <=> $a['xp'] ?: strcasecmp($a['name'], $b['name']));
        return $rows;
    }

    /** Para o perfil / cartão de um técnico: XP + progresso. */
    public static function forUser(string $techId, array $levels, array $rules): array
    {
        $x = self::xpByTech([$techId], $rules)[$techId] ?? ['xp' => 0, 'xp30' => 0, 'done' => 0];
        return self::progress($x['xp'], $levels) + ['xp30' => $x['xp30'], 'done' => $x['done']];
    }

    /** ADM: grava nome, XP mínimo, descrição, arte, animação e velocidade de cada nível (a imagem enviada não muda aqui). */
    public static function saveLevels(array $in, string $track = 'tec'): array
    {
        $t = self::tbl($track);
        $existing = [];
        foreach (Db::all("SELECT lvl, (img IS NOT NULL) AS has_img FROM $t") as $r) $existing[(int) $r['lvl']] = ['has_img' => (int) $r['has_img']];
        $list = self::validateLevels($in, $existing);
        // a lista enviada é a nova hierarquia: níveis existentes são renumerados (levando a imagem junto), novos são criados e os que
        // ficaram de fora são removidos. Os números passam por +100 para a chave primária nunca colidir no meio da troca.
        Db::tx(static function () use ($list, $t): void {
            Db::q("UPDATE $t SET lvl = lvl + 100");
            foreach ($list as $l) {
                if ($l['old'] !== null) {
                    // a URL da imagem leva lvl e img_v: se o nível mudou de número, img_v muda para o navegador não mostrar a imagem de outro nível em cache
                    Db::q("UPDATE $t SET lvl = ?, name = ?, min_xp = ?, descr = ?, art = ?, fx = ?, fx_speed = ?, img_v = IF(img IS NOT NULL AND ? <> ?, GREATEST(img_v + 1, UNIX_TIMESTAMP()), img_v) WHERE lvl = ?",
                        [$l['lvl'], $l['name'], $l['min'], $l['desc'], $l['art'], $l['fx'], $l['speed'], $l['lvl'], $l['old'], $l['old'] + 100]);
                } else {
                    Db::q("INSERT INTO $t (lvl, name, min_xp, descr, art, fx, fx_speed) VALUES (?,?,?,?,?,?,?)", [$l['lvl'], $l['name'], $l['min'], $l['desc'], $l['art'], $l['fx'], $l['speed']]);
                }
            }
            Db::q("DELETE FROM $t WHERE lvl > 100");
        });
        return self::levels($track);
    }

    /** ADM: envia (data URL jpeg/png/webp) ou remove (null) a imagem do emblema de um nível. */
    public static function saveArt(int $lvl, $image, string $track = 'tec'): array
    {
        $t = self::tbl($track);
        if (!Db::one("SELECT lvl FROM $t WHERE lvl = ?", [$lvl])) throw new HttpError(404, 'Nível não encontrado.');
        if ($image === null || $image === '') {
            Db::q("UPDATE $t SET img = NULL, img_v = img_v + 1, art = ? WHERE lvl = ?", [self::defArt($track, $lvl), $lvl]);
            return self::levels($track);
        }
        if (!is_string($image) || !preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$#', $image, $m)) {
            throw new HttpError(400, 'Imagem inválida. Use JPG, PNG ou WebP.', 'VALIDATION');
        }
        $bin = base64_decode($m[2], true);
        if ($bin === false || $bin === '') throw new HttpError(400, 'Imagem inválida.', 'VALIDATION');
        if (strlen($bin) > self::IMG_MAX_BYTES) throw new HttpError(413, 'Imagem grande demais (máx. 350 KB após o ajuste).');
        $info = @getimagesizefromstring($bin);
        if (!$info || !in_array($info['mime'], ['image/jpeg', 'image/png', 'image/webp'], true)) throw new HttpError(400, 'O arquivo não é uma imagem válida.', 'VALIDATION');
        if ($info[0] > self::IMG_MAX_SIDE || $info[1] > self::IMG_MAX_SIDE) throw new HttpError(400, 'Imagem com dimensões grandes demais.', 'VALIDATION');
        Db::q("UPDATE $t SET img = UNHEX(?), img_v = img_v + 1, art = 'upload' WHERE lvl = ?", [bin2hex($bin), $lvl]);
        return self::levels($track);
    }

    /** Entrega a imagem do emblema (qualquer usuário logado). A versão (v) na URL permite cache longo. */
    public static function serveArt(int $lvl, string $track = 'tec'): void
    {
        $bin = Db::val('SELECT img FROM ' . self::tbl($track) . ' WHERE lvl = ?', [$lvl]);
        if (!is_string($bin) || $bin === '') throw new HttpError(404, 'Sem imagem.');
        $info = @getimagesizefromstring($bin);
        header('Content-Type: ' . ($info['mime'] ?? 'image/png'));
        header('Cache-Control: private, max-age=604800');
        header('Content-Length: ' . strlen($bin));
        http_response_code(200);
        echo $bin;
    }
}
