<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Soma das verificações CONCLUÍDAS por técnico, em UMA consulta que serve ao XP (Rank) e às habilidades (Skills).
 * A consulta usa o índice ix_verif_agg (migration 023), que cobre todas as colunas: o banco responde sem ler as linhas.
 * O resultado fica na memória durante a requisição, então ranking + habilidades na mesma chamada somam uma vez só.
 */
final class Agg
{
    private static ?array $memo = null;

    /**
     * Linhas agrupadas por (técnico, procedimento, prioridade, no prazo): n, res, os, os_res, contact, contact_res, docs, docs_res.
     * @param ?array $ids só estes técnicos; null = todos (fica em memória na requisição)
     */
    public static function rows(?array $ids = null): array
    {
        if ($ids === null && self::$memo !== null) return self::$memo;
        if ($ids !== null && !$ids) return [];
        $sql = 'SELECT tech_id, action_id, priority, on_time, COUNT(*) AS n, COALESCE(SUM(resolvido = 1), 0) AS res,
                       COALESCE(SUM(os_criada = 1), 0) AS os, COALESCE(SUM(os_criada = 1 AND resolvido = 1), 0) AS os_res,
                       COALESCE(SUM(ligou = 1), 0) AS contact, COALESCE(SUM(ligou = 1 AND resolvido = 1), 0) AS contact_res,
                       COALESCE(SUM(doc_ok = 1), 0) AS docs, COALESCE(SUM(doc_ok = 1 AND resolvido = 1), 0) AS docs_res
                  FROM verifications WHERE finalizado = 1' . ($ids === null ? '' : ' AND tech_id IN (' . Db::marks($ids) . ')') . '
                 GROUP BY tech_id, action_id, priority, on_time';
        $rows = Db::all($sql, $ids ?? []);
        if ($ids === null) self::$memo = $rows;
        return $rows;
    }

    /** Total por técnico no formato do XP: [techId => ['n','res','ont','alta','urg']]. */
    public static function xpTotals(?array $ids = null): array
    {
        $out = [];
        foreach (self::rows($ids) as $r) {
            $t = &$out[$r['tech_id']];
            $t = $t ?? ['n' => 0, 'res' => 0, 'ont' => 0, 'alta' => 0, 'urg' => 0];
            $n = (int) $r['n'];
            $t['n'] += $n; $t['res'] += (int) $r['res'];
            if ((int) $r['on_time'] === 1) $t['ont'] += $n;
            if ($r['priority'] === 'ALTA') $t['alta'] += $n;
            if ($r['priority'] === 'URGENTE') $t['urg'] += $n;
            unset($t);
        }
        return $out;
    }

    /** Por técnico e procedimento (para as habilidades): [techId => [linhas somadas por action_id]]. */
    public static function techActions(?array $ids = null): array
    {
        $acc = [];
        foreach (self::rows($ids) as $r) {
            $k = $r['tech_id'] . "\0" . $r['action_id'];
            if (!isset($acc[$k])) { $acc[$k] = ['tech_id' => $r['tech_id'], 'action_id' => $r['action_id'], 'n' => 0, 'res' => 0, 'os' => 0, 'os_res' => 0, 'contact' => 0, 'contact_res' => 0, 'docs' => 0, 'docs_res' => 0]; }
            foreach (['n', 'res', 'os', 'os_res', 'contact', 'contact_res', 'docs', 'docs_res'] as $f) $acc[$k][$f] += (int) $r[$f];
        }
        $out = [];
        foreach ($acc as $row) $out[$row['tech_id']][] = $row;
        return $out;
    }

    /** Para os testes e para quem altera verificações no meio da requisição. */
    public static function forget(): void { self::$memo = null; }
}
