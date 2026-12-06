<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Leitura dos logs pela tela do administrador (Sistema → Logs).
 *
 * Segurança:
 *  - só lê arquivos *.log que existem DENTRO de storage/logs (o nome vem da lista da pasta, nunca do caminho enviado);
 *  - lê só o FIM do arquivo (no máximo ~512 KB), então um log gigante não derruba o servidor;
 *  - senhas, tokens, cookies e cabeçalhos de autorização são ocultados antes de sair daqui.
 *
 * Tamanho (os logs nunca crescem sem limite) — limites em config 'logs':
 *  - passou de max_mb: o arquivo vira "antigo" (app.20261206-112233.log) e um novo começa (rotateIfNeeded);
 *  - os antigos são apagados por quantidade (keep_files por log), por idade (keep_days) e pelo teto da pasta (max_total_mb) (enforce);
 *  - o administrador pode esvaziar o log atual (clear), apagar um antigo (delete) ou vários de uma vez (purge).
 */
final class Logs
{
    private const MONTHS = ['jan' => '01', 'feb' => '02', 'mar' => '03', 'apr' => '04', 'may' => '05', 'jun' => '06', 'jul' => '07', 'aug' => '08', 'sep' => '09', 'oct' => '10', 'nov' => '11', 'dec' => '12'];
    public const MAX_BYTES = 524288;   // janela lida do fim do arquivo
    public const MAX_LINES = 1000;

    /** Nome amigável de cada arquivo que o sistema conhece (os demais aparecem pelo nome). */
    private const LABELS = [
        'app.log'       => 'Sistema',
        'update.log'    => 'Atualizações',
        'php-error.log' => 'Erros do PHP',
    ];

    public static function dir(): string { return ROOT . '/storage/logs'; }

    /** Limites efetivos (config 'logs'), já com valores seguros. */
    public static function limits(): array
    {
        $c = (array) Config::get('logs', []);
        $mb = static fn($v, int $min, int $max, int $def): int => max($min, min($max, is_numeric($v) ? (int) $v : $def));
        return [
            'maxBytes'      => $mb($c['max_mb'] ?? 5, 1, 500, 5) * 1048576,
            'keepFiles'     => $mb($c['keep_files'] ?? 5, 0, 50, 5),
            'keepDays'      => $mb($c['keep_days'] ?? 30, 0, 3650, 30),
            'maxTotalBytes' => $mb($c['max_total_mb'] ?? 100, 10, 5000, 100) * 1048576,
        ];
    }

    /** Arquivo antigo (arquivado)? Devolve [base 'app.log', carimbo 'Ymd-His'] ou null para o log atual. */
    public static function parseArchive(string $name): ?array
    {
        if (!preg_match('/^([A-Za-z0-9_-]{1,60})\.(\d{8}-\d{6})(?:-\d{1,3})?\.log$/', $name, $m)) return null;
        return [$m[1] . '.log', $m[2]];
    }

    /**
     * Todos os arquivos de log. Os atuais primeiro (Sistema, Atualizações, PHP e depois os outros) e, depois, os antigos
     * (arquivados) do mais novo para o mais velho.
     * @return array<int, array{name:string,label:string,size:int,mtime:string,archived:bool,base:string}>
     */
    public static function files(): array
    {
        $out = [];
        $dir = self::dir();
        if (!is_dir($dir)) return $out;
        foreach (new \DirectoryIterator($dir) as $f) {
            if ($f->isDot() || !$f->isFile()) continue;
            $n = $f->getFilename();
            if (!preg_match('/^[A-Za-z0-9._-]{1,80}\.log$/', $n)) continue;
            $arc = self::parseArchive($n);
            $base = $arc ? $arc[0] : $n;
            $out[] = [
                'name' => $n, 'label' => self::LABELS[$base] ?? $base, 'size' => (int) $f->getSize(),
                'mtime' => date('Y-m-d H:i:s', (int) $f->getMTime()), 'archived' => $arc !== null, 'base' => $base,
            ];
        }
        // atuais: ordem fixa para os conhecidos e, depois, os outros pela data. Antigos: do mais novo para o mais velho.
        $rank = array_flip(array_keys(self::LABELS));
        usort($out, static function (array $a, array $b) use ($rank): int {
            if ($a['archived'] !== $b['archived']) return $a['archived'] <=> $b['archived'];
            if ($a['archived']) return strcmp($b['mtime'], $a['mtime']) ?: strcmp($b['name'], $a['name']);
            $ra = $rank[$a['name']] ?? 99; $rb = $rank[$b['name']] ?? 99;
            return $ra <=> $rb ?: strcmp($b['mtime'], $a['mtime']);
        });
        return $out;
    }

    /** Resumo do que a pasta ocupa e dos limites em vigor (a tela mostra "x de y"). */
    public static function usage(?array $files = null): array
    {
        $files = $files ?? self::files();
        $cur = 0; $old = 0; $nCur = 0; $nOld = 0;
        foreach ($files as $f) {
            if ($f['archived']) { $old += $f['size']; $nOld++; } else { $cur += $f['size']; $nCur++; }
        }
        $l = self::limits();
        return [
            'total' => $cur + $old, 'current' => $cur, 'archived' => $old, 'currentFiles' => $nCur, 'archivedFiles' => $nOld,
            'limits' => ['maxFile' => $l['maxBytes'], 'keepFiles' => $l['keepFiles'], 'keepDays' => $l['keepDays'], 'maxTotal' => $l['maxTotalBytes']],
        ];
    }

    // ------------------------------------------------------------------ tamanho: rotação e limpeza

    /**
     * Se o log atual passou do limite de tamanho, guarda-o como arquivo antigo e deixa o caminho livre para um novo.
     * Barato (um stat) e seguro para chamar a cada gravação; nunca lança erro. @return string|null nome do arquivo antigo criado
     */
    public static function rotateIfNeeded(string $path, ?int $maxBytes = null): ?string
    {
        try {
            $max = $maxBytes ?? self::limits()['maxBytes'];
            clearstatcache(true, $path);
            $size = @filesize($path);
            if ($size === false || $size <= $max) return null;
            $dir = dirname($path);
            $lock = @fopen($dir . '/.rotate.lock', 'c');
            if (!$lock) return null;
            try {
                if (!flock($lock, LOCK_EX | LOCK_NB)) return null;      // outro processo já está rotacionando
                clearstatcache(true, $path);
                if ((int) @filesize($path) <= $max) return null;        // outro processo acabou de fazer
                $base = preg_replace('/\.log$/', '', basename($path));
                $stamp = date('Ymd-His');
                $dst = "$dir/$base.$stamp.log"; $i = 1;
                while (file_exists($dst)) $dst = "$dir/$base.$stamp-" . (++$i) . '.log';
                return @rename($path, $dst) ? basename($dst) : null;
            } finally { flock($lock, LOCK_UN); fclose($lock); }
        } catch (\Throwable $e) {
            return null;
        }
    }

    /**
     * Aplica todos os limites: arquiva os logs grandes demais e apaga arquivos antigos por quantidade, idade e teto da pasta.
     * @return array{rotated:int,deleted:int,freed:int}
     */
    public static function enforce(): array
    {
        $l = self::limits();
        $rotated = 0; $deleted = 0; $freed = 0;
        foreach (self::files() as $f) {
            if (!$f['archived'] && self::rotateIfNeeded(self::dir() . '/' . $f['name'], $l['maxBytes']) !== null) $rotated++;
        }
        $files = self::files();
        $drop = [];                                                      // nome => true
        $byBase = [];
        foreach ($files as $f) if ($f['archived']) $byBase[$f['base']][] = $f;       // já vêm do mais novo para o mais velho
        $cut = $l['keepDays'] > 0 ? time() - $l['keepDays'] * 86400 : 0;
        foreach ($byBase as $list) {
            foreach ($list as $i => $f) {
                if ($i >= $l['keepFiles'] || ($cut > 0 && strtotime($f['mtime']) < $cut)) $drop[$f['name']] = true;
            }
        }
        // teto da pasta: se ainda passar, apaga os antigos mais velhos primeiro
        $total = 0;
        foreach ($files as $f) if (!isset($drop[$f['name']])) $total += $f['size'];
        foreach (array_reverse(array_filter($files, static fn($f) => $f['archived'])) as $f) {
            if ($total <= $l['maxTotalBytes']) break;
            if (isset($drop[$f['name']])) continue;
            $drop[$f['name']] = true; $total -= $f['size'];
        }
        $size = array_column($files, 'size', 'name');
        foreach (array_keys($drop) as $n) {
            if (@unlink(self::dir() . '/' . $n)) { $deleted++; $freed += (int) ($size[$n] ?? 0); }
        }
        return ['rotated' => $rotated, 'deleted' => $deleted, 'freed' => $freed];
    }

    /** Esvazia um log ATUAL (o conteúdo some; o arquivo continua e volta a receber registros). */
    public static function clear(string $name): array
    {
        $path = self::path($name);
        if (self::parseArchive($name)) throw new HttpError(400, 'Esse é um arquivo antigo: use Apagar. Limpar serve para o log atual.', 'VALIDATION');
        $size = (int) @filesize($path);
        $fh = @fopen($path, 'cb');
        if (!$fh) throw new HttpError(500, 'Não consegui abrir o log (permissão negada em storage/logs).');
        $ok = flock($fh, LOCK_EX) && ftruncate($fh, 0);
        flock($fh, LOCK_UN); fclose($fh);
        if (!$ok) throw new HttpError(500, 'Não consegui limpar o log (permissão negada em storage/logs).');
        return ['cleared' => 1, 'freed' => $size];
    }

    /** Apaga UM arquivo antigo. O log atual não pode ser apagado (use clear). */
    public static function delete(string $name): array
    {
        $path = self::path($name);
        if (!self::parseArchive($name)) throw new HttpError(400, 'Esse é o log atual: use Limpar para esvaziá-lo. Só arquivos antigos podem ser apagados.', 'VALIDATION');
        $size = (int) @filesize($path);
        if (!@unlink($path)) throw new HttpError(500, 'Não consegui apagar o arquivo (permissão negada em storage/logs).');
        return ['deleted' => 1, 'freed' => $size];
    }

    /**
     * Apaga vários arquivos antigos de uma vez. $days = 0 apaga todos; $days > 0 apaga só os que não foram alterados há mais de N dias.
     * $base (opcional, ex.: 'app.log') limita aos antigos daquele log. Nunca mexe nos logs atuais.
     */
    public static function purge(int $days = 0, string $base = ''): array
    {
        if ($days < 0 || $days > 3650) throw new HttpError(400, 'Número de dias inválido (0 a 3650).', 'VALIDATION');
        $cut = $days > 0 ? time() - $days * 86400 : null;
        $n = 0; $freed = 0;
        foreach (self::files() as $f) {
            if (!$f['archived']) continue;
            if ($base !== '' && $f['base'] !== $base) continue;
            if ($cut !== null && strtotime($f['mtime']) >= $cut) continue;
            $p = self::dir() . '/' . $f['name'];
            if (@unlink($p)) { $n++; $freed += $f['size']; }
        }
        return ['deleted' => $n, 'freed' => $freed];
    }

    /** Caminho de um log da lista (qualquer outro nome é recusado). */
    public static function path(string $name): string
    {
        foreach (self::files() as $f) if ($f['name'] === $name) return self::dir() . '/' . $name;
        throw new HttpError(404, 'Esse arquivo de log não existe.');
    }

    /** Oculta o que não deve aparecer na tela (senha, token, cookie, autorização). */
    public static function redact(string $s): string
    {
        // chave (com ou sem aspas) + : ou = + valor (com ou sem aspas): "senha: \"x\"", password=x, "token":"x", Authorization: Bearer x
        $s = preg_replace('/\b(senha|password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie|set-cookie)(["\']?\s*[=:]\s*)(["\']?)(?:Bearer\s+)?[^\s,;&"\']+/iu', '$1$2$3***', $s) ?? $s;
        return $s;
    }

    private static function utf8(string $s): string
    {
        if (function_exists('mb_scrub')) return mb_scrub($s, 'UTF-8');
        $r = @iconv('UTF-8', 'UTF-8//IGNORE', $s);
        return $r === false ? '' : $r;
    }

    /** erro | aviso | info (pela palavra que aparece na linha) */
    public static function level(string $line): string
    {
        if (preg_match('/\b(fatal|exception|erro|error|falha|falhou|failed|não foi possível|nao foi possivel|rollback)\b/iu', $line)) return 'error';
        if (preg_match('/\b(aviso|warning|warn|atenção|atencao|deprecated|notice|timeout|tentativas)\b/iu', $line)) return 'warn';
        return 'info';
    }

    /**
     * Últimas linhas de um log, já filtradas.
     * @param string $level all | warn (avisos e erros) | error (só erros)
     */
    public static function read(string $name, int $lines = 300, string $level = 'all', string $q = ''): array
    {
        $path = self::path($name);
        $lines = max(20, min(self::MAX_LINES, $lines));
        $size = (int) @filesize($path);
        $fh = @fopen($path, 'rb');
        if (!$fh) throw new HttpError(500, 'Não consegui abrir o log (permissão negada em storage/logs).');
        $partial = $size > self::MAX_BYTES;
        if ($partial) fseek($fh, $size - self::MAX_BYTES);
        $raw = (string) stream_get_contents($fh);
        fclose($fh);
        $raw = self::utf8($raw);
        $all = preg_split('/\r\n|\n|\r/', $raw) ?: [];
        if ($partial) array_shift($all);                         // a 1ª linha da janela pode estar cortada ao meio
        if ($all && end($all) === '') array_pop($all);

        $needle = Util::lower(trim($q));   // sem mbstring o projeto cai para strtolower (Util::lower): não exigimos a extensão
        $rows = []; $counts = ['info' => 0, 'warn' => 0, 'error' => 0];
        foreach ($all as $ln) {
            if ($ln === '') continue;
            $ln = self::redact($ln);
            if (preg_match('/^\[(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\] (?:\[([A-Za-z0-9_.:-]{1,40})\] )?(.*)$/su', $ln, $m)) {
                $row = ['t' => $m[1], 'g' => $m[2], 'm' => $m[3]];
            } elseif (preg_match('/^\[(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})(?: [A-Za-z0-9_\/+-]+)?\] (?:PHP )?(.*)$/su', $ln, $m) && isset(self::MONTHS[strtolower($m[2])])) {
                // formato do log de erros do PHP: [06-Dec-2026 07:22:26 America/Campo_Grande] PHP Warning:  ...
                $row = ['t' => $m[3] . '-' . self::MONTHS[strtolower($m[2])] . '-' . $m[1] . ' ' . $m[4], 'g' => 'PHP', 'm' => $m[5]];
            } else {
                // linha solta (ex.: continuação de um erro): fica como texto, sem horário
                $row = ['t' => '', 'g' => '', 'm' => $ln];
            }
            $row['l'] = self::level(($row['g'] !== '' ? $row['g'] . ' ' : '') . $row['m']);
            $counts[$row['l']]++;
            if ($level === 'error' && $row['l'] !== 'error') continue;
            if ($level === 'warn' && $row['l'] === 'info') continue;
            if ($needle !== '' && strpos(Util::lower($ln), $needle) === false) continue;
            $rows[] = $row;
        }
        $matched = count($rows);
        if ($matched > $lines) $rows = array_slice($rows, -$lines);
        return [
            'file' => $name, 'size' => $size, 'mtime' => date('Y-m-d H:i:s', (int) @filemtime($path)),
            'partial' => $partial,                // o arquivo é maior do que a janela lida: o começo não está aqui
            'scanned' => count($all), 'matched' => $matched, 'shown' => count($rows),
            'counts' => $counts, 'rows' => $rows,
        ];
    }

    /** Baixa o arquivo inteiro (com os mesmos dados sensíveis ocultados). */
    public static function download(string $name): void
    {
        $path = self::path($name);
        $fh = @fopen($path, 'rb');
        if (!$fh) throw new HttpError(500, 'Não consegui abrir o log.');
        header('Content-Type: text/plain; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $name . '"');
        header('Cache-Control: no-store');
        while (($ln = fgets($fh)) !== false) echo self::redact(self::utf8($ln));
        fclose($fh);
    }
}
