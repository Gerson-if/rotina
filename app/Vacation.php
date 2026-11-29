<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Férias e AFASTAMENTOS dos técnicos.
 *
 * O afastamento (atestado médico, licença, treinamento...) é registrado só pelo ADM, com motivo, e funciona exatamente como as
 * férias: o técnico fica fora das verificações e da redistribuição no período. A diferença é o rótulo e que pode começar numa data
 * que já passou (atestado retroativo). O ADM também pode prorrogar (extend) e limpar o histórico (clearHistory).
 *
 * Quem está de férias (período APROVADO que inclui hoje) fica FORA das verificações:
 *   - não recebe pela redistribuição automática, nem pela designação do ADM, nem pela atribuição automática de novas demandas;
 *   - o ADM não consegue reatribuir/criar verificação para ele e ele não consegue "assumir" pendências;
 *   - as verificações que ele já tinha em aberto e NÃO iniciou voltam para a fila central (se o ADM deixou marcado), e a
 *     redistribuição dispensa a espera mínima nelas, porque quem as deixou está ausente.
 * A equipe vê o status no cartão e no perfil. Ao fim do período o técnico volta a receber sozinho (nada a fazer).
 *
 * Fluxos: o ADM registra direto (nasce APROVADA) ou o técnico solicita (SOLICITADA) e o ADM aprova ou recusa.
 */
final class Vacation
{
    public const MAX_DAYS = 90;      // por período
    public const NOTE_MAX = 300;
    public const AHEAD_DAYS = 366;   // quanto no futuro pode ser agendada
    public const LEAVE_MAX_DAYS = 365;   // afastamento: período maior (atestados longos)
    public const LEAVE_BACK_DAYS = 60;   // afastamento: pode começar até 60 dias atrás (registro retroativo)
    /** Motivos de afastamento (chave => rótulo). */
    public const REASONS = ['MEDICO' => 'Atestado médico', 'LICENCA' => 'Licença', 'TREINAMENTO' => 'Treinamento', 'FOLGA' => 'Folga / compensação', 'OUTRO' => 'Outro motivo'];

    /** @var array<string, ?array{0:string,1:string}> cache por requisição (o Sync consulta o mesmo técnico muitas vezes numa planilha) */
    private static array $cache = [];

    /** SQL: o técnico do alias informado está de férias hoje. */
    public static function activeSql(string $alias = 'u'): string
    {
        return "EXISTS (SELECT 1 FROM vacations va_x WHERE va_x.user_id = $alias.id AND va_x.status = 'APROVADA' AND CURDATE() BETWEEN va_x.start_date AND va_x.end_date)";
    }

    /** Último dia das férias em andamento (AAAA-MM-DD) ou null. */
    public static function activeUntil(string $userId): ?string
    {
        return self::active($userId)[0] ?? null;
    }

    /** "de férias" ou "afastado": como a pessoa aparece nas mensagens ("está de férias até..."). */
    public static function word(string $userId): string
    {
        return (self::active($userId)[1] ?? 'FERIAS') === 'AFASTAMENTO' ? 'afastado' : 'de férias';
    }

    /** @return ?array{0:string,1:string} [último dia, tipo] do período em andamento */
    private static function active(string $userId): ?array
    {
        if (array_key_exists($userId, self::$cache)) return self::$cache[$userId];
        $r = Db::one("SELECT MAX(end_date) AS d, MAX(kind = 'AFASTAMENTO') AS leave_ FROM vacations WHERE user_id = ? AND status = 'APROVADA' AND CURDATE() BETWEEN start_date AND end_date", [$userId]);
        return self::$cache[$userId] = ($r && $r['d'] ? [(string) $r['d'], (int) $r['leave_'] === 1 ? 'AFASTAMENTO' : 'FERIAS'] : null);
    }

    /** Erro padrão ao tentar enviar trabalho a quem está de férias ou afastado. */
    public static function refuse(string $name, string $until, string $word = 'de férias'): HttpError
    {
        return new HttpError(409, "$name está $word até " . self::br($until) . ' e não recebe verificações. Escolha outro técnico.', 'CONFLICT');
    }

    public static function br(string $ymd): string
    {
        return substr($ymd, 8, 2) . '/' . substr($ymd, 5, 2) . '/' . substr($ymd, 0, 4);
    }

    // ------------------------------------------------------------------ consultas

    /**
     * Férias APROVADAS que importam para a equipe: em andamento ou que começam em até 30 dias.
     * Devolve [userId => ['from','to','active']] (a mais próxima de cada técnico).
     */
    public static function forTeam(bool $withReason = false): array
    {
        $out = [];
        foreach (Db::all("SELECT user_id, kind, reason, start_date, end_date, CURDATE() BETWEEN start_date AND end_date AS active
                            FROM vacations
                           WHERE status = 'APROVADA' AND end_date >= CURDATE() AND start_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
                           ORDER BY start_date") as $r) {
            if (isset($out[$r['user_id']])) continue;
            // o motivo (ex.: atestado médico) só vai para o ADM e para o próprio técnico; a equipe vê apenas "afastado"
            $out[$r['user_id']] = ['from' => $r['start_date'], 'to' => $r['end_date'], 'active' => (int) $r['active'] === 1, 'kind' => $r['kind'],
                                   'reason' => $withReason && $r['kind'] === 'AFASTAMENTO' ? (string) ($r['reason'] ?? '') : null];
        }
        return $out;
    }

    /** Lista para o ADM (todas, ou de um técnico) ou para o próprio técnico. */
    public static function list(?string $userId = null): array
    {
        $rows = Db::all("SELECT va.*, u.name AS user_name, u.shift AS user_shift, dn.name AS decided_name, rq.name AS requested_name,
                                (va.status = 'APROVADA' AND CURDATE() BETWEEN va.start_date AND va.end_date) AS is_active,
                                (va.status = 'APROVADA' AND va.start_date > CURDATE()) AS is_upcoming,
                                (SELECT COUNT(*) FROM verifications v WHERE v.tech_id = va.user_id AND v.finalizado = 0) AS open_n
                           FROM vacations va
                           JOIN users u ON u.id = va.user_id
                           LEFT JOIN users dn ON dn.id = va.decided_by
                           LEFT JOIN users rq ON rq.id = va.requested_by" . ($userId !== null ? ' WHERE va.user_id = ?' : '') . "
                          ORDER BY (va.status = 'SOLICITADA') DESC, (va.status = 'APROVADA' AND va.end_date >= CURDATE()) DESC, va.start_date DESC
                          LIMIT 500", $userId !== null ? [$userId] : []);
        return array_map(static function ($r) {
            $phase = $r['status'];
            if ((int) $r['is_active'] === 1) $phase = 'ATIVA';
            elseif ((int) $r['is_upcoming'] === 1) $phase = 'AGENDADA';
            elseif ($r['status'] === 'APROVADA') $phase = 'CONCLUIDA';
            return [
                'id' => $r['id'], 'userId' => $r['user_id'], 'user' => $r['user_name'], 'shift' => $r['user_shift'],
                'kind' => $r['kind'], 'reason' => (string) ($r['reason'] ?? ''), 'reasonLabel' => self::REASONS[$r['reason'] ?? ''] ?? '',
                'from' => $r['start_date'], 'to' => $r['end_date'], 'status' => $r['status'], 'phase' => $phase,
                'note' => (string) ($r['note'] ?? ''), 'requestedBy' => $r['requested_name'] ?? '', 'byTech' => $r['requested_by'] === $r['user_id'],
                'decidedBy' => $r['decided_name'] ?? '', 'decidedAt' => $r['decided_at'], 'decisionNote' => (string) ($r['decision_note'] ?? ''),
                'returnOpen' => (int) $r['return_open'] === 1, 'returnedN' => (int) $r['returned_n'], 'openNow' => (int) $r['open_n'], 'createdAt' => $r['created_at'],
            ];
        }, $rows);
    }

    // ------------------------------------------------------------------ ações

    /** Valida as datas. $leave = afastamento (ADM): pode começar no passado recente e durar mais. */
    private static function dates(array $b, bool $leave = false): array
    {
        $from = is_string($b['from'] ?? null) ? $b['from'] : '';
        $to = is_string($b['to'] ?? null) ? $b['to'] : '';
        foreach ([$from, $to] as $d) {
            if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                throw new HttpError(400, 'Informe a data de início e a data final' . ($leave ? ' do afastamento.' : ' das férias.'), 'VALIDATION');
            }
        }
        if ($to < $from) throw new HttpError(400, 'A data final não pode ser antes da inicial.', 'VALIDATION');
        if ($leave) {
            if ($from < Db::today(-self::LEAVE_BACK_DAYS)) throw new HttpError(400, 'O afastamento pode começar, no máximo, ' . self::LEAVE_BACK_DAYS . ' dias atrás.', 'VALIDATION');
            if ($to < Db::today()) throw new HttpError(400, 'O afastamento precisa terminar hoje ou depois (para um período que já acabou não há o que bloquear).', 'VALIDATION');
        } elseif ($from < Db::today()) {
            throw new HttpError(400, 'O início das férias não pode ser em uma data que já passou.', 'VALIDATION');
        }
        if ($from > Db::today(self::AHEAD_DAYS)) throw new HttpError(400, 'O início está longe demais (máximo de 1 ano à frente).', 'VALIDATION');
        $days = (int) round((strtotime($to) - strtotime($from)) / 86400) + 1;
        $max = $leave ? self::LEAVE_MAX_DAYS : self::MAX_DAYS;
        if ($days > $max) throw new HttpError(400, 'Cada período ' . ($leave ? 'de afastamento' : 'de férias') . " pode ter no máximo $max dias.", 'VALIDATION');
        return [$from, $to];
    }

    private static function note(array $b, string $k = 'note'): ?string
    {
        $n = trim((string) ($b[$k] ?? ''));
        if ($n === '') return null;
        if (preg_match('/[<>]/', $n)) throw new HttpError(400, 'A observação não pode ter os caracteres < ou >.', 'VALIDATION');
        if (Util::len($n) > self::NOTE_MAX) throw new HttpError(400, 'A observação aceita até ' . self::NOTE_MAX . ' caracteres.', 'VALIDATION');
        return $n;
    }

    private static function insert(string $userId, string $from, string $to, ?string $note, string $status, string $by, bool $returnOpen, string $kind = 'FERIAS', ?string $reason = null): string
    {
        return (string) Db::tx(static function () use ($userId, $from, $to, $note, $status, $by, $returnOpen, $kind, $reason): string {
            $u = Db::one("SELECT id, role, status FROM users WHERE id = ? FOR UPDATE", [$userId]);
            if (!$u || $u['role'] !== 'TEC' || $u['status'] !== 'APROVADO') throw new HttpError(400, 'Férias valem para técnicos com acesso aprovado.', 'VALIDATION');
            $clash = Db::val("SELECT COUNT(*) FROM vacations WHERE user_id = ? AND status IN ('SOLICITADA', 'APROVADA') AND start_date <= ? AND end_date >= ?", [$userId, $to, $from]);
            if ((int) $clash > 0) throw new HttpError(409, 'Já existe férias ou afastamento (solicitado ou aprovado) que se sobrepõe a este período.', 'CONFLICT');
            $id = Util::newId('vac');
            Db::q('INSERT INTO vacations (id, user_id, kind, reason, start_date, end_date, status, requested_by, note, decided_by, decided_at, return_open) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                [$id, $userId, $kind, $reason, $from, $to, $status, $by, $note, $status === 'APROVADA' ? $by : null, $status === 'APROVADA' ? date('Y-m-d H:i:s') : null, $returnOpen ? 1 : 0]);
            return $id;
        });
    }

    /** O técnico pede as próprias férias; o ADM decide. */
    public static function request(array $me, array $b, string $ip): array
    {
        if ($me['role'] !== 'TEC') throw new HttpError(403, 'Só técnicos solicitam férias. O ADM registra direto em Gerenciar usuários.', 'FORBIDDEN');
        [$from, $to] = self::dates($b);
        $id = self::insert($me['id'], $from, $to, self::note($b), 'SOLICITADA', $me['id'], true);
        Util::audit($me['id'], 'VACATION_REQUEST', 'vacation', $id, ['de' => $from, 'ate' => $to], $ip ?: null);
        return ['id' => $id, 'status' => 'SOLICITADA'];
    }

    /** O ADM registra férias ou um AFASTAMENTO (kind = AFASTAMENTO + reason) de um técnico, já aprovado. */
    public static function create(array $adm, array $b, string $ip): array
    {
        $uid = is_string($b['userId'] ?? null) ? $b['userId'] : '';
        if (!preg_match(Util::ID_RE, $uid)) throw new HttpError(400, 'Escolha o técnico.', 'VALIDATION');
        $leave = ($b['kind'] ?? 'FERIAS') === 'AFASTAMENTO';
        $reason = null;
        if ($leave) {
            $reason = is_string($b['reason'] ?? null) ? $b['reason'] : '';
            if (!isset(self::REASONS[$reason])) throw new HttpError(400, 'Escolha o motivo do afastamento.', 'VALIDATION');
        }
        [$from, $to] = self::dates($b, $leave);
        $ret = !array_key_exists('returnOpen', $b) || !empty($b['returnOpen']);
        $id = self::insert($uid, $from, $to, self::note($b), 'APROVADA', $adm['id'], $ret, $leave ? 'AFASTAMENTO' : 'FERIAS', $reason);
        Util::audit($adm['id'], $leave ? 'LEAVE_CREATE' : 'VACATION_CREATE', 'vacation', $id,
            ['tecnico' => $uid, 'de' => $from, 'ate' => $to, 'motivo' => $reason, 'devolver_abertas' => $ret ? 1 : 0], $ip ?: null);
        self::$cache = [];
        return ['id' => $id, 'status' => 'APROVADA', 'returned' => self::sweep()];
    }

    /** O ADM prorroga (ou antecipa) o último dia de férias/afastamento aprovado que ainda não terminou. */
    public static function extend(array $adm, array $b, string $ip): array
    {
        $id = is_string($b['id'] ?? null) ? $b['id'] : '';
        $to = is_string($b['to'] ?? null) ? $b['to'] : '';
        if (!preg_match(Util::ID_RE, $id) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $to, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            throw new HttpError(400, 'Informe a nova data final.', 'VALIDATION');
        }
        Db::tx(static function () use ($id, $to): void {
            $v = Db::one('SELECT id, user_id, kind, status, start_date, end_date FROM vacations WHERE id = ? FOR UPDATE', [$id]);
            if (!$v) throw new HttpError(404, 'Registro não encontrado.', 'NOT_FOUND');
            if ($v['status'] !== 'APROVADA' || $v['end_date'] < Db::today()) throw new HttpError(409, 'Só dá para alterar o período de férias/afastamento aprovado que ainda não terminou.', 'CONFLICT');
            if ($to < $v['start_date']) throw new HttpError(400, 'A data final não pode ser antes da inicial.', 'VALIDATION');
            if ($to < Db::today()) throw new HttpError(400, 'A nova data final não pode ser anterior a hoje. Para encerrar agora, use "Encerrar".', 'VALIDATION');
            $max = $v['kind'] === 'AFASTAMENTO' ? self::LEAVE_MAX_DAYS : self::MAX_DAYS;
            if ((int) round((strtotime($to) - strtotime((string) $v['start_date'])) / 86400) + 1 > $max) throw new HttpError(400, "O período pode ter no máximo $max dias.", 'VALIDATION');
            $clash = Db::val("SELECT COUNT(*) FROM vacations WHERE user_id = ? AND id <> ? AND status IN ('SOLICITADA', 'APROVADA') AND start_date <= ? AND end_date >= ?", [$v['user_id'], $id, $to, $v['start_date']]);
            if ((int) $clash > 0) throw new HttpError(409, 'A nova data final se sobrepõe a outro período deste técnico.', 'CONFLICT');
            Db::q('UPDATE vacations SET end_date = ? WHERE id = ?', [$to, $id]);
        });
        Util::audit($adm['id'], 'VACATION_EXTEND', 'vacation', $id, ['ate' => $to], $ip ?: null);
        self::$cache = [];
        return ['id' => $id, 'to' => $to];
    }

    /**
     * O ADM limpa o histórico: apaga os registros que já não valem mais para nada (recusados, cancelados, encerrados e os aprovados
     * que já terminaram). NUNCA apaga o que está aguardando decisão, em andamento ou agendado. Opcional: só de um técnico (userId),
     * só os anteriores a uma data (before) ou um único registro (id).
     */
    public static function clearHistory(array $adm, array $b, string $ip): array
    {
        $where = ["(va.status IN ('RECUSADA', 'CANCELADA', 'ENCERRADA') OR (va.status = 'APROVADA' AND va.end_date < CURDATE()))"];
        $args = [];
        if (isset($b['id']) && $b['id'] !== null && $b['id'] !== '') {
            if (!is_string($b['id']) || !preg_match(Util::ID_RE, $b['id'])) throw new HttpError(400, 'Registro inválido.', 'VALIDATION');
            $where[] = 'va.id = ?'; $args[] = $b['id'];
        }
        if (isset($b['userId']) && $b['userId'] !== null && $b['userId'] !== '') {
            if (!is_string($b['userId']) || !preg_match(Util::ID_RE, $b['userId'])) throw new HttpError(400, 'Técnico inválido.', 'VALIDATION');
            $where[] = 'va.user_id = ?'; $args[] = $b['userId'];
        }
        if (isset($b['before']) && $b['before'] !== null && $b['before'] !== '') {
            if (!is_string($b['before']) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $b['before'], $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) throw new HttpError(400, 'Data inválida.', 'VALIDATION');
            $where[] = 'va.end_date < ?'; $args[] = $b['before'];
        }
        $n = Db::q('DELETE va FROM vacations va WHERE ' . implode(' AND ', $where), $args)->rowCount();
        Util::audit($adm['id'], 'VACATION_CLEAR', 'vacation', isset($b['id']) && is_string($b['id']) ? $b['id'] : null,
            ['apagados' => $n, 'tecnico' => $b['userId'] ?? null, 'antes_de' => $b['before'] ?? null], $ip ?: null);
        self::$cache = [];
        return ['deleted' => $n];
    }

    /** O ADM aprova ou recusa uma solicitação. */
    public static function decide(array $adm, array $b, string $ip): array
    {
        $id = is_string($b['id'] ?? null) ? $b['id'] : '';
        $ok = ($b['decision'] ?? '') === 'APROVAR';
        if (!preg_match(Util::ID_RE, $id) || (!$ok && ($b['decision'] ?? '') !== 'RECUSAR')) throw new HttpError(400, 'Solicitação inválida.', 'VALIDATION');
        $note = self::note($b, 'decisionNote');
        $ret = !array_key_exists('returnOpen', $b) || !empty($b['returnOpen']);
        Db::tx(static function () use ($id, $ok, $note, $ret, $adm): void {
            $v = Db::one('SELECT id, status, end_date FROM vacations WHERE id = ? FOR UPDATE', [$id]);
            if (!$v) throw new HttpError(404, 'Solicitação não encontrada.', 'NOT_FOUND');
            if ($v['status'] !== 'SOLICITADA') throw new HttpError(409, 'Esta solicitação já foi decidida ou cancelada. Atualize a tela.', 'CONFLICT');
            if ($ok && $v['end_date'] < Db::today()) throw new HttpError(409, 'O período solicitado já terminou. Recuse e peça uma nova solicitação.', 'CONFLICT');
            Db::q('UPDATE vacations SET status = ?, decided_by = ?, decided_at = NOW(), decision_note = ?, return_open = ? WHERE id = ?',
                [$ok ? 'APROVADA' : 'RECUSADA', $adm['id'], $note, $ret ? 1 : 0, $id]);
        });
        Util::audit($adm['id'], $ok ? 'VACATION_APPROVE' : 'VACATION_REJECT', 'vacation', $id, array_filter(['nota' => $note], static fn($x) => $x !== null), $ip ?: null);
        self::$cache = [];
        return ['id' => $id, 'status' => $ok ? 'APROVADA' : 'RECUSADA', 'returned' => $ok ? self::sweep() : 0];
    }

    /**
     * Cancela. O técnico cancela a própria solicitação ou férias que ainda não começaram; o ADM também encerra as que já estão
     * em andamento (viram ENCERRADA e o técnico volta a receber já).
     */
    public static function cancel(array $me, array $b, string $ip): array
    {
        $id = is_string($b['id'] ?? null) ? $b['id'] : '';
        if (!preg_match(Util::ID_RE, $id)) throw new HttpError(400, 'Férias inválidas.', 'VALIDATION');
        $isAdm = $me['role'] === 'ADM';
        $new = Db::tx(static function () use ($id, $me, $isAdm): string {
            $v = Db::one('SELECT id, user_id, kind, status, start_date, end_date FROM vacations WHERE id = ? FOR UPDATE', [$id]);
            if (!$v || (!$isAdm && $v['user_id'] !== $me['id'])) throw new HttpError(404, 'Férias não encontrada.', 'NOT_FOUND');
            if (!$isAdm && $v['kind'] === 'AFASTAMENTO') throw new HttpError(403, 'Afastamentos são geridos pelo administrador.', 'FORBIDDEN');
            $today = Db::today();
            if (!in_array($v['status'], ['SOLICITADA', 'APROVADA'], true) || $v['end_date'] < $today) throw new HttpError(409, 'Estas férias não podem mais ser canceladas.', 'CONFLICT');
            $started = $v['status'] === 'APROVADA' && $v['start_date'] <= $today;
            if ($started && !$isAdm) throw new HttpError(403, 'As férias já começaram. Peça ao administrador para encerrar.', 'FORBIDDEN');
            $st = $started ? 'ENCERRADA' : 'CANCELADA';
            Db::q('UPDATE vacations SET status = ? WHERE id = ?', [$st, $id]);
            return $st;
        });
        Util::audit($me['id'], $new === 'ENCERRADA' ? 'VACATION_END' : 'VACATION_CANCEL', 'vacation', $id, null, $ip ?: null);
        self::$cache = [];
        return ['id' => $id, 'status' => $new];
    }

    /**
     * Devolve à fila central o que o técnico de férias tinha em aberto e NÃO começou (uma vez por período). Roda junto da
     * redistribuição (a cada ciclo) e logo depois de aprovar/registrar. Não mexe no que está em atendimento.
     */
    public static function sweep(): int
    {
        $total = 0;
        $list = Db::all("SELECT va.id, va.user_id, va.kind, va.end_date FROM vacations va
                          WHERE va.status = 'APROVADA' AND va.return_open = 1 AND va.returned_at IS NULL AND CURDATE() BETWEEN va.start_date AND va.end_date LIMIT 50");
        foreach ($list as $v) {
            $total += (int) Db::tx(static function () use ($v): int {
                $mine = Db::all('SELECT id, pppoe FROM verifications WHERE tech_id = ? AND finalizado = 0 AND pending_contact = 0 AND em_execucao = 0 FOR UPDATE', [$v['user_id']]);
                $note = ($v['kind'] === 'AFASTAMENTO' ? 'Técnico afastado até ' : 'Técnico de férias até ') . self::br((string) $v['end_date']) . ': devolvida à fila central.';
                $n = 0;
                foreach ($mine as $r) {
                    $ok = Db::q('UPDATE verifications SET pending_contact = 1, pending_since = NOW(), pending_note = ?, version = version + 1
                                  WHERE id = ? AND finalizado = 0 AND pending_contact = 0 AND em_execucao = 0', [$note, $r['id']])->rowCount();
                    if ($ok !== 1) continue;
                    Db::q('INSERT INTO verification_events (verification_id, pppoe, user_id, event, details) VALUES (?, ?, NULL, ?, ?)',
                        [$r['id'], $r['pppoe'], 'FERIAS_DEVOLVIDA', Util::json(['ferias_ate' => $v['end_date'], 'tipo' => $v['kind']])]);
                    $n++;
                }
                Db::q('UPDATE vacations SET returned_at = NOW(), returned_n = ? WHERE id = ?', [$n, $v['id']]);
                if ($n > 0) Util::audit(null, 'VACATION_RETURN_OPEN', 'vacation', $v['id'], ['devolvidas' => $n, 'tecnico' => $v['user_id']]);
                return $n;
            });
        }
        return $total;
    }
}
