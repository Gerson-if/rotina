<?php
declare(strict_types=1);
namespace Rotina;

/**
 * Celebração de ascensão de nível (tela cheia com tremor, relâmpagos, fanfarra e recompensas).
 *
 * Como o XP é CALCULADO (nunca gravado), o sistema não "vê" o instante em que alguém sobe de nível. Por isso guardamos, em
 * users.levelup_lvl, o MAIOR NÍVEL JÁ CELEBRADO de cada pessoa. A tela pergunta "tem celebração pendente?" (GET levelup):
 *
 *   - levelup_lvl NULL            primeira conferência: só anota o nível atual (ninguém é celebrado retroativamente);
 *   - nível atual > levelup_lvl   há celebração: mostra UMA vez, do nível antigo para o atual (mesmo que tenha pulado vários);
 *   - celebração desligada        (geral, do nível, ou ADM desligado) anota o nível em silêncio: não acumula "atraso";
 *   - nível atual <= levelup_lvl  nada (quem perdeu XP não é celebrado de novo ao recuperar o mesmo nível).
 *
 * O que o ADM controla:
 *   - geral (app_state 'levelup_cfg'): ligar/desligar, valer também para administradores, som, volume (0–150%) e suspense;
 *   - por nível (colunas cel_* de rank_levels / adm_rank_levels, então acompanham o nível se ele for reordenado): liga/desliga,
 *     tema (dourado, ciberpunk, esmeralda ou automático), mensagem (aceita {nome}, {nivel}, {elo}, {xp}) e até 3 recompensas;
 *   - os 2 sons opcionais (levelup_audio): "prep" (suspense, em loop) e "reveal" (revelação);
 *   - por pessoa: mostrar a celebração de novo ou marcá-la como vista; ou marcar todos como vistos.
 *
 * As funções "puras" (normalizeSettings, validateCelebration, themeFor, fillMessage, sniffAudio...) não tocam no banco:
 * são testadas em tests/levelup.test.php.
 */
final class LevelUp
{
    public const KEY = 'levelup_cfg';
    public const THEMES = ['gold', 'cyberpunk', 'emerald'];          // os temas do template; 'auto' escolhe um por posição do nível
    public const KINDS = ['prep', 'reveal'];
    public const LATE_MODES = ['celebrate', 'notice', 'off'];       // quem só acessa depois: celebração completa, aviso discreto (até abrir) ou nada
    public const AUDIO_MAX_BYTES = 8388608;                          // 8 MB por arquivo
    public const CHUNK = 1048576;                                    // o envio vai em pedaços de 1 MB
    public const MAX_REWARDS = 3;
    public const MAX_TILES = 6;                                      // recompensas na tela (as do nível + as dos níveis intermediários)
    public const BG_MAX_BYTES = 3145728;                             // arte de plano de fundo: até 3 MB (a tela reduz antes de enviar)
    public const BG_MAX_COUNT = 40;
    public const BG_TOTAL_MAX = 104857600;                           // todas as artes juntas: até 100 MB em disco
    // GIF animado: limites para NÃO pesar no servidor nem no navegador de quem vê (o servidor só confere o cabeçalho e conta os quadros, sem decodificar)
    public const GIF_MAX_BYTES = 4194304;                            // 4 MB
    public const GIF_MAX_W = 1000;
    public const GIF_MAX_H = 500;
    public const GIF_MAX_FRAMES = 150;
    public const GIF_MAX_PIXELS = 24000000;                          // largura x altura x quadros (custo de decodificar no navegador)
    public const GIF_MAX_MS = 30000;                                 // um ciclo de até 30 s
    public const POSTER_MAX_BYTES = 409600;                          // primeiro quadro (JPEG) de até 400 KB
    public const MSG_MAX = 240;
    public const VOL_MAX = 150;
    public const DEFAULT_MSG = 'Parabéns, {nome}! Você alcançou o Nível {nivel} e conquistou o elo {elo}. Sua dedicação constante abriu um novo patamar. Aproveite este momento para celebrar sua evolução!';
    /** Planos de fundo prontos do perfil (a tela desenha em CSS: public/levelup.css, classes lu-bg-<chave>). chave => [nome, ícone, descrição] */
    public const BGS = [
        'aurora'   => ['Aurora Boreal',   '🌌', 'Verdes e violetas em movimento suave.'],
        'porsol'   => ['Pôr do Sol',      '🌇', 'Degradê quente de fim de tarde.'],
        'oceano'   => ['Oceano Profundo', '🌊', 'Azuis escuros com brilho de superfície.'],
        'floresta' => ['Floresta',        '🌲', 'Verdes densos com luz entre as árvores.'],
        'brasas'   => ['Brasas',          '🔥', 'Vermelho e laranja como brasa viva.'],
        'galaxia'  => ['Galáxia',         '✨', 'Céu noturno com estrelas e nebulosa.'],
        'cidade'   => ['Cidade Neon',     '🏙️', 'Grade luminosa no estilo ciberpunk.'],
        'ouro'     => ['Ouro Real',       '👑', 'Dourado nobre com brilho metálico.'],
    ];
    /** Decorações de perfil (molduras no avatar). A tela desenha cada uma em CSS (public/levelup.css, classes lu-deco-<chave>). chave => [nome, ícone, descrição] */
    public const DECOS = [
        'ouro'      => ['Moldura Dourada',   '🥇', 'Brilho dourado clássico ao redor da foto.'],
        'prata'     => ['Moldura Prata',     '🥈', 'Acabamento prateado, sóbrio e elegante.'],
        'neon'      => ['Moldura Neon',      '💠', 'Ciano e magenta, no estilo ciberpunk.'],
        'esmeralda' => ['Moldura Esmeralda', '💚', 'Verde vivo com brilho suave.'],
        'chama'     => ['Moldura em Chamas', '🔥', 'Laranja e vermelho pulsando como brasa.'],
        'gelo'      => ['Moldura Glacial',   '🧊', 'Azul cristalino, frio e brilhante.'],
        'aurora'    => ['Moldura Aurora',    '🌌', 'Cores que mudam devagar, como uma aurora.'],
        'coroa'     => ['Moldura Real',      '👑', 'Moldura dourada com uma coroa no topo.'],
    ];

    private static function tbl(string $track): string { return $track === 'adm' ? 'adm_rank_levels' : 'rank_levels'; }
    private static function trackOf(array $user): string { return ($user['role'] ?? '') === 'ADM' ? 'adm' : 'tec'; }

    // ------------------------------------------------------------------ regras puras

    public static function defaultSettings(): array
    {
        return ['enabled' => true, 'adm' => true, 'sound' => true, 'volume' => 100, 'suspense' => true, 'catchup' => true, 'late' => 'celebrate'];
    }

    /** Valida e completa as configurações gerais. $strict = true recusa valores inválidos (gravação); false apenas corrige (leitura). */
    public static function normalizeSettings(array $in, bool $strict = false): array
    {
        $out = self::defaultSettings();
        foreach (['enabled', 'adm', 'sound', 'suspense', 'catchup'] as $k) {
            if (!array_key_exists($k, $in)) continue;
            if (is_bool($in[$k])) { $out[$k] = $in[$k]; continue; }
            if ($strict) throw new HttpError(400, 'Opção inválida na configuração da celebração.', 'VALIDATION');
        }
        if (array_key_exists('volume', $in)) {
            $v = $in['volume'];
            if (is_string($v) && preg_match('/^\d{1,3}$/', $v)) $v = (int) $v;
            if (is_int($v) && $v >= 0 && $v <= self::VOL_MAX) $out['volume'] = $v;
            elseif ($strict) throw new HttpError(400, 'O volume deve ser um número inteiro de 0 a ' . self::VOL_MAX . '.', 'VALIDATION');
        }
        if (array_key_exists('late', $in)) {   // o que fazer quando a pessoa sobe de nível e só acessa o sistema depois
            if (is_string($in['late']) && in_array($in['late'], self::LATE_MODES, true)) $out['late'] = $in['late'];
            elseif ($strict) throw new HttpError(400, 'Opção inválida para quem só acessa depois.', 'VALIDATION');
        }
        return $out;
    }

    /** Texto curto: sem caracteres de controle nem < > (a tela mostra tudo como texto, nunca como HTML), espaços normalizados. */
    public static function cleanText($s): string
    {
        if (!is_string($s)) return '';
        $s = preg_replace('/[\x00-\x1F\x7F<>]/u', ' ', $s) ?? '';
        return trim((string) preg_replace('/\s+/u', ' ', $s));
    }

    /** Tema de fato usado: 'auto' alterna dourado, esmeralda e ciberpunk conforme a posição do nível. */
    public static function themeFor(string $theme, int $lvl): string
    {
        if (in_array($theme, self::THEMES, true)) return $theme;
        $auto = ['gold', 'emerald', 'cyberpunk'];
        return $auto[(max(1, $lvl) - 1) % 3];
    }

    /**
     * Valida a celebração de UM nível. Aceita: on (bool), theme ('auto' ou um dos temas), msg (até MSG_MAX; vazio = mensagem padrão)
     * e rewards (até MAX_REWARDS itens {icon, title, desc}).
     * @return array{on:bool, theme:string, msg:?string, rewards:array}
     */
    public static function validateCelebration(array $in): array
    {
        $on = $in['on'] ?? true;
        if (!is_bool($on)) throw new HttpError(400, 'Opção "celebrar este nível" inválida.', 'VALIDATION');
        $theme = $in['theme'] ?? 'auto';
        if (!is_string($theme) || ($theme !== 'auto' && !in_array($theme, self::THEMES, true))) throw new HttpError(400, 'Tema da celebração inválido.', 'VALIDATION');
        $msg = self::cleanText($in['msg'] ?? '');
        if (Util::len($msg) > self::MSG_MAX) throw new HttpError(400, 'A mensagem pode ter até ' . self::MSG_MAX . ' caracteres.', 'VALIDATION');
        $rw = $in['rewards'] ?? [];
        if (!is_array($rw) || count($rw) > self::MAX_REWARDS) throw new HttpError(400, 'Use até ' . self::MAX_REWARDS . ' recompensas.', 'VALIDATION');
        $rewards = [];
        foreach (array_values($rw) as $i => $r) {
            $n = $i + 1;
            if (!is_array($r)) throw new HttpError(400, "Recompensa $n inválida.", 'VALIDATION');
            $title = self::cleanText($r['title'] ?? '');
            $decoKey = $r['deco'] ?? null;
            $bgKey = $r['bg'] ?? null;
            if (($decoKey !== null && $decoKey !== '') && ($bgKey !== null && $bgKey !== '')) throw new HttpError(400, "Recompensa $n: escolha decoração OU plano de fundo, não os dois.", 'VALIDATION');
            $bgInfo = (is_string($bgKey) && $bgKey !== '') ? self::bgInfo($bgKey) : null;
            if ($bgKey !== null && $bgKey !== '' && !$bgInfo) throw new HttpError(400, "Recompensa $n: plano de fundo desconhecido.", 'VALIDATION');
            if ($title === '' && is_string($decoKey) && isset(self::DECOS[$decoKey])) $title = self::DECOS[$decoKey][0];   // decoração sem título: usa o nome dela
            if ($title === '' && $bgInfo) $title = $bgInfo['name'];
            if ($title === '' || Util::len($title) > 60) throw new HttpError(400, "Recompensa $n: o título precisa ter de 1 a 60 caracteres.", 'VALIDATION');
            $desc = self::cleanText($r['desc'] ?? '');
            if (Util::len($desc) > 120) throw new HttpError(400, "Recompensa $n: a descrição pode ter até 120 caracteres.", 'VALIDATION');
            $icon = self::cleanText($r['icon'] ?? '');
            if ($icon === '') $icon = (is_string($decoKey) && isset(self::DECOS[$decoKey])) ? self::DECOS[$decoKey][1] : ($bgInfo ? $bgInfo['icon'] : '✨');   // sem ícone: usa o do catálogo
            if (Util::len($icon) > 8) throw new HttpError(400, "Recompensa $n: o ícone deve ser um emoji (até 8 caracteres).", 'VALIDATION');
            $item = ['icon' => $icon, 'title' => $title, 'desc' => $desc];
            $deco = $r['deco'] ?? null;
            if ($deco !== null && $deco !== '') {   // recompensa que é uma decoração de perfil
                if (!is_string($deco) || !isset(self::DECOS[$deco])) throw new HttpError(400, "Recompensa $n: decoração de perfil desconhecida.", 'VALIDATION');
                $item['deco'] = $deco;
            }
            if ($bgKey !== null && $bgKey !== '') {   // recompensa que é um plano de fundo de perfil (pronto ou arte enviada pelo ADM)
                if (!is_string($bgKey) || !$bgInfo) throw new HttpError(400, "Recompensa $n: plano de fundo desconhecido.", 'VALIDATION');
                $item['bg'] = $bgKey;
            }
            $rewards[] = $item;
        }
        return ['on' => $on, 'theme' => $theme, 'msg' => $msg === '' ? null : $msg, 'rewards' => $rewards];
    }

    /** Troca {nome}, {nivel}, {elo} e {xp} (qualquer caixa) pelos dados da pessoa. {patente} segue valendo como apelido antigo de {elo}. O resultado é só texto. */
    public static function fillMessage(string $msg, string $name, int $lvl, string $rank, int $xp): string
    {
        $first = trim((string) (preg_split('/\s+/u', trim($name))[0] ?? ''));
        $map = ['nome' => $first !== '' ? $first : 'campeão', 'nivel' => (string) $lvl, 'nível' => (string) $lvl, 'elo' => $rank, 'patente' => $rank, 'xp' => number_format($xp, 0, ',', '.')];
        return (string) preg_replace_callback('/\{(nome|nivel|nível|elo|patente|xp)\}/iu', static fn($m) => $map[Util::lower($m[1])] ?? $m[0], $msg);
    }

    /** Recompensas "de verdade" quando o ADM não definiu nenhuma: só fatos (novo elo, XP e próxima meta), nada prometido. */
    public static function autoRewards(array $cur, array $progress, ?array $next, string $track): array
    {
        $r = [['icon' => '🏅', 'title' => 'Novo elo: ' . $cur['name'], 'desc' => $cur['desc'] !== '' ? $cur['desc'] : 'Seu novo emblema já aparece no perfil e no ranking']];
        $r[] = ['icon' => '⚡', 'title' => number_format((int) $progress['xp'], 0, ',', '.') . ' XP acumulados', 'desc' => $track === 'adm' ? 'Cada atividade administrativa conta para o próximo nível' : 'Cada verificação concluída conta para o próximo nível'];
        $r[] = $next
            ? ['icon' => '🎯', 'title' => 'Próxima meta: ' . $next['name'], 'desc' => 'Faltam ' . number_format((int) $progress['toNext'], 0, ',', '.') . ' XP']
            : ['icon' => '👑', 'title' => 'Você chegou ao topo!', 'desc' => 'Este é o nível mais alto da hierarquia'];
        return $r;
    }

    /** Descobre o tipo de áudio pelos primeiros bytes (não confia no tipo informado pelo navegador). null = não é um áudio aceito. */
    public static function sniffAudio(string $bin): ?string
    {
        if (strlen($bin) < 12) return null;
        if (substr($bin, 0, 3) === 'ID3') return 'audio/mpeg';
        if ((ord($bin[0]) === 0xFF) && ((ord($bin[1]) & 0xE0) === 0xE0)) return 'audio/mpeg';
        if (substr($bin, 0, 4) === 'OggS') return 'audio/ogg';
        if (substr($bin, 0, 4) === 'RIFF' && substr($bin, 8, 4) === 'WAVE') return 'audio/wav';
        if (substr($bin, 4, 4) === 'ftyp') return 'audio/mp4';
        if (substr($bin, 0, 4) === "\x1A\x45\xDF\xA3") return 'audio/webm';
        if (substr($bin, 0, 4) === 'fLaC') return 'audio/flac';
        return null;
    }

    // ------------------------------------------------------------------ configurações gerais e sons

    public static function settings(): array
    {
        $raw = Db::val('SELECT v FROM app_state WHERE k = ?', [self::KEY]);
        $a = $raw ? json_decode((string) $raw, true) : null;
        return self::normalizeSettings(is_array($a) ? $a : []);
    }

    public static function saveSettings(array $in): array
    {
        $r = self::normalizeSettings($in + self::settings(), true);
        Db::q('INSERT INTO app_state (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [self::KEY, Util::json($r)]);
        return $r;
    }

    private const EXT = ['audio/mpeg' => 'mp3', 'audio/ogg' => 'ogg', 'audio/wav' => 'wav', 'audio/mp4' => 'm4a', 'audio/webm' => 'webm', 'audio/flac' => 'flac'];

    private static function audioDir(): string
    {
        $d = ROOT . '/storage/levelup';
        if (!is_dir($d)) @mkdir($d, 0775, true);
        return $d;
    }

    private static function audioPart(string $id): string
    {
        if (!preg_match('/^[a-f0-9]{24}$/', $id)) throw new HttpError(400, 'Identificador de envio inválido.');
        return ROOT . "/storage/tmp/luaudio-$id.part";
    }

    /** @return array{prep:?array, reveal:?array} nome, tamanho e versão de cada som enviado (null = usa o som padrão do sistema) */
    public static function audioInfo(): array
    {
        $out = ['prep' => null, 'reveal' => null];
        foreach (Db::all('SELECT kind, mime, fname, file, fsize, LENGTH(data) AS dsize, v FROM levelup_audio') as $r) {
            if (!array_key_exists($r['kind'], $out)) continue;
            if ($r['file'] !== null && $r['file'] !== '') {
                if (!is_file(self::audioDir() . '/' . basename((string) $r['file']))) continue;   // arquivo sumiu (ex.: restauração): volta ao som padrão
                $size = (int) $r['fsize'];
            } elseif ($r['dsize'] !== null) {
                $size = (int) $r['dsize'];   // som enviado em versão anterior (guardado no banco)
            } else continue;
            $out[$r['kind']] = ['name' => $r['fname'], 'mime' => $r['mime'], 'size' => $size, 'v' => (int) $r['v']];
        }
        return $out;
    }

    /** Recebe UM pedaço (corpo cru). offset = quantos bytes já chegaram; fora de ordem é recusado. */
    public static function audioChunk(string $id, int $offset): array
    {
        $part = self::audioPart($id);
        $len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($len <= 0) throw new HttpError(400, 'Pedaço vazio.');
        if ($len > self::CHUNK + 1024) throw new HttpError(413, 'Pedaço grande demais.');
        clearstatcache(true, $part);
        $have = is_file($part) ? (int) filesize($part) : 0;
        if ($offset === 0 && $have > 0) { @unlink($part); $have = 0; }   // recomeço do envio
        if ($offset !== $have) throw new HttpError(409, 'Pedaço fora de ordem. Recomece o envio.', 'CHUNK_ORDER');
        $data = file_get_contents('php://input', false, null, 0, self::CHUNK + 1025);
        if ($data === false || $data === '' || strlen($data) > self::CHUNK + 1024) throw new HttpError(400, 'Pedaço inválido.');
        if ($have + strlen($data) > self::AUDIO_MAX_BYTES) { @unlink($part); throw new HttpError(413, 'O áudio passa do limite de ' . Util::human(self::AUDIO_MAX_BYTES) . '.'); }
        if (@file_put_contents($part, $data, FILE_APPEND | LOCK_EX) === false) throw new HttpError(500, 'Não foi possível gravar o arquivo (permissão em storage/tmp).');
        return ['received' => $have + strlen($data)];
    }

    /** Fecha o envio: confere o formato pelos bytes, guarda em storage/levelup e troca o som anterior. */
    public static function audioFinish(string $id, string $kind, $fileName): array
    {
        if (!in_array($kind, self::KINDS, true)) throw new HttpError(400, 'Tipo de som inválido.', 'VALIDATION');
        $part = self::audioPart($id);
        clearstatcache(true, $part);
        if (!is_file($part)) throw new HttpError(400, 'Envio não encontrado. Tente de novo.');
        $size = (int) filesize($part);
        $fh = fopen($part, 'rb'); $head = (string) fread($fh, 16); fclose($fh);
        $mime = self::sniffAudio($head);
        if ($mime === null) { @unlink($part); throw new HttpError(400, 'Formato não reconhecido. Use MP3, WAV, OGG, M4A/AAC, WebM ou FLAC.', 'VALIDATION'); }
        if ($size > self::AUDIO_MAX_BYTES) { @unlink($part); throw new HttpError(413, 'Áudio grande demais (máx. ' . Util::human(self::AUDIO_MAX_BYTES) . ').'); }

        $old = Db::one('SELECT file, v FROM levelup_audio WHERE kind = ?', [$kind]);
        $v = $old ? ((int) $old['v'] + 1) : 1;
        $file = "$kind-$v-" . bin2hex(random_bytes(3)) . '.' . self::EXT[$mime];
        $dest = self::audioDir() . '/' . $file;
        if (!@rename($part, $dest)) {
            if (!@copy($part, $dest)) { @unlink($part); throw new HttpError(500, 'Não foi possível gravar em storage/levelup (permissão da pasta).'); }
            @unlink($part);
        }
        @chmod($dest, 0644);
        $name = Util::cut(self::cleanText(is_string($fileName) ? basename(str_replace('\\', '/', $fileName)) : ''), 120);
        if ($name === '') $name = $kind . '.' . self::EXT[$mime];
        Db::q('INSERT INTO levelup_audio (kind, mime, fname, data, file, fsize, v) VALUES (?, ?, ?, NULL, ?, ?, ?)
               ON DUPLICATE KEY UPDATE mime = VALUES(mime), fname = VALUES(fname), data = NULL, file = VALUES(file), fsize = VALUES(fsize), v = VALUES(v)',
            [$kind, $mime, $name, $file, $size, $v]);
        if ($old && ($old['file'] ?? '') !== '') @unlink(self::audioDir() . '/' . basename((string) $old['file']));
        return self::audioInfo();
    }

    /** Volta ao som padrão: apaga o arquivo e o registro. */
    public static function audioRemove(string $kind): array
    {
        if (!in_array($kind, self::KINDS, true)) throw new HttpError(400, 'Tipo de som inválido.', 'VALIDATION');
        $old = Db::one('SELECT file FROM levelup_audio WHERE kind = ?', [$kind]);
        if ($old && ($old['file'] ?? '') !== '') @unlink(self::audioDir() . '/' . basename((string) $old['file']));
        Db::q('DELETE FROM levelup_audio WHERE kind = ?', [$kind]);
        return self::audioInfo();
    }

    /** Pedaços de envios abandonados (mais de 1 dia): rotina de manutenção. */
    public static function cleanStale(): int
    {
        $n = 0;
        foreach (glob(ROOT . '/storage/tmp/luaudio-*.part') ?: [] as $f) {
            if (@filemtime($f) < time() - 86400 && @unlink($f)) $n++;
        }
        return $n;
    }

    /** Entrega o som (qualquer usuário logado), com suporte a Range. A versão (v) vai na URL: cache longo no navegador. */
    public static function serveAudio(string $kind): void
    {
        if (!in_array($kind, self::KINDS, true)) throw new HttpError(404, 'Sem áudio.');
        $row = Db::one('SELECT mime, data, file FROM levelup_audio WHERE kind = ?', [$kind]);
        if (!$row) throw new HttpError(404, 'Sem áudio.');
        header('Cache-Control: private, max-age=604800');
        header('Accept-Ranges: bytes');
        if (($row['file'] ?? '') === '') {   // som antigo, guardado no banco
            if (!is_string($row['data']) || $row['data'] === '') throw new HttpError(404, 'Sem áudio.');
            header('Content-Type: ' . $row['mime']);
            header('Content-Length: ' . strlen($row['data']));
            http_response_code(200);
            echo $row['data'];
            return;
        }
        $path = self::audioDir() . '/' . basename((string) $row['file']);
        $size = is_file($path) ? (int) filesize($path) : 0;
        if ($size <= 0) throw new HttpError(404, 'Sem áudio.');
        $start = 0; $end = $size - 1; $status = 200;
        $rng = trim((string) ($_SERVER['HTTP_RANGE'] ?? ''));
        if ($rng !== '' && preg_match('/^bytes=(\d*)-(\d*)$/', $rng, $r) && ($r[1] !== '' || $r[2] !== '')) {
            if ($r[1] === '') { $start = max(0, $size - min((int) $r[2], $size)); }
            else { $start = (int) $r[1]; if ($r[2] !== '') $end = min((int) $r[2], $size - 1); }
            if ($start > $end || $start >= $size) { header('Content-Range: bytes */' . $size); http_response_code(416); return; }
            $status = 206;
            header("Content-Range: bytes $start-$end/$size");
        }
        $len = $end - $start + 1;
        header('Content-Type: ' . $row['mime']);
        header('Content-Length: ' . $len);
        http_response_code($status);
        while (ob_get_level() > 0) @ob_end_clean();
        $fh = fopen($path, 'rb');
        if ($fh === false) return;
        fseek($fh, $start);
        $left = $len;
        while ($left > 0 && !feof($fh)) {
            $buf = fread($fh, min(65536, $left));
            if ($buf === false || $buf === '') break;
            echo $buf; $left -= strlen($buf);
            if (connection_aborted()) break;
        }
        fclose($fh);
    }

    // ------------------------------------------------------------------ celebração de cada nível

    /** @return array<int, array{on:bool, theme:string, msg:?string, rewards:array}> por número de nível */
    public static function celebrations(string $track): array
    {
        $out = [];
        foreach (Db::all('SELECT lvl, cel_on, cel_theme, cel_msg, cel_rewards FROM ' . self::tbl($track) . ' ORDER BY lvl') as $r) {
            $rw = $r['cel_rewards'] ? json_decode((string) $r['cel_rewards'], true) : [];
            $theme = (string) $r['cel_theme'];
            $out[(int) $r['lvl']] = [
                'on' => (int) $r['cel_on'] === 1,
                'theme' => ($theme === 'auto' || in_array($theme, self::THEMES, true)) ? $theme : 'auto',
                'msg' => ($r['cel_msg'] ?? '') === '' ? null : (string) $r['cel_msg'],
                'rewards' => is_array($rw) ? array_slice($rw, 0, self::MAX_REWARDS) : [],
            ];
        }
        return $out;
    }

    public static function saveCelebration(string $track, int $lvl, array $in): array
    {
        $t = self::tbl($track);
        if (!Db::one("SELECT lvl FROM $t WHERE lvl = ?", [$lvl])) throw new HttpError(404, 'Nível não encontrado.');
        $c = self::validateCelebration($in);
        Db::q("UPDATE $t SET cel_on = ?, cel_theme = ?, cel_msg = ?, cel_rewards = ? WHERE lvl = ?",
            [$c['on'] ? 1 : 0, $c['theme'], $c['msg'], $c['rewards'] ? Util::json($c['rewards']) : null, $lvl]);
        return self::celebrations($track)[$lvl];
    }

    // ------------------------------------------------------------------ o que a pessoa vê

    /** Nível atual + progresso da pessoa, no ranking certo (técnico ou administrador). */
    private static function progressOf(array $user, array $levels): array
    {
        return self::trackOf($user) === 'adm'
            ? AdmRank::forUser($user['id'], $levels, AdmRank::rules())
            : Rank::forUser($user['id'], $levels, Rank::rules());
    }

    private static function setAck(string $userId, int $lvl): void
    {
        Db::q('UPDATE users SET levelup_lvl = ? WHERE id = ?', [$lvl, $userId]);
    }

    /** Dados que a tela precisa o tempo todo (sem nada da pessoa): sons, volume e suspense. */
    public static function publicConfig(): array
    {
        $s = self::settings();
        $a = self::audioInfo();
        return ['sound' => $s['sound'], 'volume' => $s['volume'], 'suspense' => $s['suspense'],
                'audio' => ['prep' => $a['prep']['v'] ?? null, 'reveal' => $a['reveal']['v'] ?? null]];
    }

    /**
     * GET levelup: a celebração pendente da pessoa (ou null). Não muda nada se houver celebração: quem registra que ela foi
     * vista é o ack() (a tela chama quando a celebração abre). Só o "baseline" e os avisos desligados são gravados aqui.
     */
    public static function pending(array $user, string $when = 'live'): array
    {
        $track = self::trackOf($user);
        $levels = Rank::levels($track);
        $out = ['pending' => null, 'cfg' => self::publicConfig()];
        if (!$levels) return $out;
        $p = self::progressOf($user, $levels);
        $cur = (int) $p['lvl'];
        $ackRaw = Db::val('SELECT levelup_lvl FROM users WHERE id = ?', [$user['id']]);
        $maxLvl = (int) end($levels)['lvl'];
        if ($ackRaw === null) { self::setAck($user['id'], $cur); return $out; }   // primeira conferência: ninguém é celebrado retroativamente
        $ack = (int) $ackRaw;
        if ($ack > $maxLvl) { self::setAck($user['id'], $cur); return $out; }      // o ADM reduziu a hierarquia: recomeça daqui
        if ($cur <= $ack) return $out;

        $s = self::settings();
        $cels = self::celebrations($track);
        $cel = $cels[$cur] ?? null;
        if (!$s['enabled'] || ($track === 'adm' && !$s['adm']) || !$cel || !$cel['on']) {   // desligada: anota em silêncio (sem acumular atraso)
            self::setAck($user['id'], $cur);
            return $out;
        }
        $late = $when === 'late';   // a pessoa subiu de nível enquanto estava fora e só agora abriu o sistema
        if ($late && $s['late'] === 'off') { self::setAck($user['id'], $cur); return $out; }
        $curL = null; $nextL = null;
        foreach ($levels as $l) {
            if ((int) $l['lvl'] === $cur) $curL = $l;
            if ((int) $l['lvl'] === $cur + 1) $nextL = $l;
        }
        if (!$curL) return $out;

        // pulou níveis: além das recompensas do nível final, mostra o que foi desbloqueado nos intermediários (para nada passar batido)
        $extra = [];
        if ($s['catchup'] && $cur - $ack > 1) {
            for ($l = $ack + 1; $l < $cur; $l++) {
                $c = $cels[$l] ?? null;
                if (!$c) continue;
                foreach ($c['rewards'] as $r) {
                    if (isset($r['deco']) || isset($r['bg']) || $c['on']) $extra[] = $r + ['lvl' => $l];   // molduras e fundos liberam mesmo com a celebração do nível desligada
                }
            }
        }
        $rewards = $cel['rewards'] ?: ($extra ? [] : self::autoRewards($curL, $p, $nextL, $track));
        $seen = [];
        foreach ($rewards as $r) $seen[self::rewardKey($r)] = true;
        foreach ($extra as $r) {
            $k = self::rewardKey($r);
            if (isset($seen[$k]) || count($rewards) >= self::MAX_TILES) continue;
            $seen[$k] = true; $rewards[] = $r;
        }
        $fill = static fn($t) => self::fillMessage($t, (string) $user['name'], $cur, (string) $curL['name'], (int) $p['xp']);
        $out['pending'] = [
            'track' => $track, 'from' => $ack, 'to' => $cur, 'levels' => $cur - $ack, 'late' => $late, 'notice' => $late && $s['late'] === 'notice',
            'name' => $curL['name'], 'xp' => (int) $p['xp'],
            'theme' => self::themeFor($cel['theme'], $cur),
            'message' => $fill($cel['msg'] ?? self::DEFAULT_MSG),
            'rewards' => array_map(static fn($r) => [
                'icon' => $r['icon'], 'desc' => $r['desc'], 'deco' => $r['deco'] ?? null, 'bg' => $r['bg'] ?? null, 'lvl' => $r['lvl'] ?? null,
                'title' => $fill($r['title']),
            ], $rewards),
            'auto' => !$cel['rewards'] && !$extra,
        ];
        return $out;
    }

    private static function rewardKey(array $r): string
    {
        return isset($r['deco']) ? 'd:' . $r['deco'] : (isset($r['bg']) ? 'b:' . $r['bg'] : 't:' . ($r['title'] ?? ''));
    }

    /** POST levelup/ack: a celebração até o nível $lvl foi vista. Nunca passa do nível que a pessoa realmente tem. */
    public static function ack(array $user, $lvl): int
    {
        if (!is_int($lvl) || $lvl < 1) throw new HttpError(400, 'Nível inválido.', 'VALIDATION');
        $levels = Rank::levels(self::trackOf($user));
        $cur = (int) self::progressOf($user, $levels)['lvl'];
        $to = min($lvl, $cur);
        Db::q('UPDATE users SET levelup_lvl = GREATEST(COALESCE(levelup_lvl, 0), ?) WHERE id = ?', [$to, $user['id']]);
        return $to;
    }

    // ------------------------------------------------------------------ decorações de perfil (recompensa)

    public static function decoCatalog(): array
    {
        $out = [];
        foreach (self::DECOS as $k => [$name, $icon, $desc]) $out[] = ['key' => $k, 'name' => $name, 'icon' => $icon, 'desc' => $desc];
        return $out;
    }

    /** Para cada decoração (field 'deco') ou plano de fundo (field 'bg') oferecido como recompensa, o MENOR nível que o oferece. @return array<string,int> */
    public static function perkMap(string $track, string $field): array
    {
        $map = [];
        foreach (self::celebrations($track) as $lvl => $c) {
            foreach ($c['rewards'] as $r) {
                $k = $r[$field] ?? null;
                if (!is_string($k) || $k === '') continue;
                if ($field === 'deco' && !isset(self::DECOS[$k])) continue;
                if ($field === 'bg' && !isset(self::BGS[$k]) && !preg_match('/^[ua]\d{1,9}$/', $k)) continue;
                if (!isset($map[$k]) || $lvl < $map[$k]) $map[$k] = (int) $lvl;
            }
        }
        return $map;
    }

    public static function decoMap(string $track): array { return self::perkMap($track, 'deco'); }
    public static function bgMap(string $track): array { return self::perkMap($track, 'bg'); }

    /** A decoração/plano de fundo que vale de fato: o escolhido, se ainda existe como recompensa e a pessoa já chegou ao nível dele. */
    public static function effectiveDeco($deco, int $lvl, array $map): ?string
    {
        return (is_string($deco) && isset($map[$deco]) && $lvl >= $map[$deco]) ? $deco : null;
    }

    // ------------------------------------------------------------------ planos de fundo do perfil (prontos + artes enviadas pelo ADM)

    public static function bgPresets(): array
    {
        $out = [];
        foreach (self::BGS as $k => [$name, $icon, $desc]) $out[] = ['key' => $k, 'name' => $name, 'icon' => $icon, 'desc' => $desc, 'custom' => false];
        return $out;
    }

    /** Chave de uma arte enviada: "u<id>" (imagem estática) ou "a<id>" (GIF animado). */
    private static function bgKeyOf(array $r): string { return ((int) $r['animated'] === 1 ? 'a' : 'u') . $r['id']; }

    /** Dados de um plano de fundo pela chave (pronto, "u<id>" ou "a<id>"); null se não existir (ou se o prefixo não bate com a arte). */
    public static function bgInfo(string $key): ?array
    {
        if (isset(self::BGS[$key])) return ['name' => self::BGS[$key][0], 'icon' => self::BGS[$key][1], 'custom' => false];
        if (preg_match('/^([ua])(\d{1,9})$/', $key, $m)) {
            $r = Db::one('SELECT name, animated FROM levelup_bgs WHERE id = ?', [(int) $m[2]]);
            if (!$r || ((int) $r['animated'] === 1) !== ($m[1] === 'a')) return null;
            return ['name' => $r['name'], 'icon' => (int) $r['animated'] === 1 ? '🎞️' : '🖼️', 'custom' => true];
        }
        return null;
    }

    /** Todos: os prontos e as artes enviadas. */
    public static function bgCatalog(): array
    {
        $out = self::bgPresets();
        foreach (Db::all('SELECT id, name, width, height, animated, frames, dur_ms, fsize FROM levelup_bgs ORDER BY id') as $r) {
            $an = (int) $r['animated'] === 1;
            $out[] = ['key' => self::bgKeyOf($r), 'name' => $r['name'], 'icon' => $an ? '🎞️' : '🖼️', 'desc' => $an ? 'GIF animado enviado pelo administrador.' : 'Arte enviada pelo administrador.', 'custom' => true,
                      'id' => (int) $r['id'], 'w' => (int) $r['width'], 'h' => (int) $r['height'], 'animated' => $an, 'frames' => (int) $r['frames'], 'ms' => (int) $r['dur_ms'], 'size' => (int) $r['fsize']];
        }
        return $out;
    }

    /**
     * Confere um GIF SEM decodificar: lê o cabeçalho e percorre os blocos (com limites), contando quadros e a duração de um ciclo.
     * Recusa o que pesaria no servidor ou no navegador de quem vê. @return array{w:int,h:int,frames:int,ms:int}
     */
    public static function gifInfo(string $b): array
    {
        $bad = static fn(string $m) => new HttpError(400, $m, 'VALIDATION');
        $n = strlen($b);
        if ($n > self::GIF_MAX_BYTES) throw new HttpError(413, 'GIF grande demais (máx. ' . Util::human(self::GIF_MAX_BYTES) . ').');
        if ($n < 14 || !in_array(substr($b, 0, 6), ['GIF87a', 'GIF89a'], true)) throw $bad('O arquivo não é um GIF válido.');
        $w = ord($b[6]) | (ord($b[7]) << 8);
        $h = ord($b[8]) | (ord($b[9]) << 8);
        if ($w < 300 || $h < 100) throw $bad('O GIF é pequeno demais (mínimo 300×100 px).');
        if ($w > self::GIF_MAX_W || $h > self::GIF_MAX_H) throw $bad('O GIF passa de ' . self::GIF_MAX_W . '×' . self::GIF_MAX_H . ' px. Reduza as dimensões (sugestão: 800×300).');
        $flags = ord($b[10]);
        $pos = 13 + (($flags & 0x80) ? 3 * (1 << (($flags & 7) + 1)) : 0);
        $skip = static function (int $p) use ($b, $n): int {   // pula os sub-blocos de dados; -1 = arquivo cortado
            while ($p < $n) {
                $len = ord($b[$p++]);
                if ($len === 0) return $p;
                $p += $len;
            }
            return -1;
        };
        $frames = 0; $ms = 0; $delay = 0; $closed = false;
        while ($pos < $n) {
            $t = ord($b[$pos++]);
            if ($t === 0x3B) { $closed = true; break; }
            if ($t === 0x21) {                                   // extensão (comentário, controle de quadro...)
                if ($pos >= $n) break;
                $label = ord($b[$pos++]);
                if ($label === 0xF9 && $pos + 4 <= $n && ord($b[$pos]) === 4) $delay = ord($b[$pos + 2]) | (ord($b[$pos + 3]) << 8);
                $pos = $skip($pos);
                if ($pos < 0) break;
            } elseif ($t === 0x2C) {                             // um quadro
                if ($pos + 9 > $n) break;
                $f = ord($b[$pos + 8]);
                $pos += 9 + (($f & 0x80) ? 3 * (1 << (($f & 7) + 1)) : 0) + 1;
                $pos = $skip($pos);
                if ($pos < 0) break;
                $frames++;
                $ms += ($delay <= 1 ? 10 : $delay) * 10;         // os navegadores tratam 0/1 centésimo como 100 ms
                $delay = 0;
                if ($frames > self::GIF_MAX_FRAMES) throw $bad('O GIF tem quadros demais (máx. ' . self::GIF_MAX_FRAMES . '). Reduza a duração ou a taxa de quadros.');
            } else break;                                        // byte inesperado: arquivo corrompido
        }
        if (!$closed || $frames < 1) throw $bad('O GIF está incompleto ou corrompido.');
        if ($w * $h * $frames > self::GIF_MAX_PIXELS) throw $bad('O GIF é pesado demais para exibir (dimensões × quadros). Reduza o tamanho ou o número de quadros (sugestão: 800×300 com até 100 quadros).');
        if ($ms > self::GIF_MAX_MS) throw $bad('O GIF dura mais de ' . (self::GIF_MAX_MS / 1000) . ' segundos por ciclo.');
        return ['w' => $w, 'h' => $h, 'frames' => $frames, 'ms' => $ms];
    }

    /** ADM: envia uma arte (data URL JPEG/PNG/WebP). A tela já reduz para ~1600 px antes; aqui se confere o conteúdo de verdade. */
    public static function bgSave($name, $dataUrl): array
    {
        $name = Util::cut(self::cleanText($name), 60);
        if ($name === '') throw new HttpError(400, 'Dê um nome à arte.', 'VALIDATION');
        if (!is_string($dataUrl) || !preg_match('#^data:image/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$#i', $dataUrl, $m)) throw new HttpError(400, 'Imagem inválida. Use JPG, PNG ou WebP.', 'VALIDATION');
        $bin = base64_decode($m[1], true);
        if ($bin === false || $bin === '') throw new HttpError(400, 'Imagem inválida.', 'VALIDATION');
        if (strlen($bin) > self::BG_MAX_BYTES) throw new HttpError(413, 'Imagem grande demais (máx. ' . Util::human(self::BG_MAX_BYTES) . ').');
        $info = @getimagesizefromstring($bin);
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$info['mime'] ?? ''] ?? null;
        if (!$info || !$ext) throw new HttpError(400, 'O arquivo não é uma imagem JPG, PNG ou WebP.', 'VALIDATION');
        [$w, $h] = [(int) $info[0], (int) $info[1]];
        if ($w < 300 || $h < 100 || $w > 4096 || $h > 4096) throw new HttpError(400, 'Tamanho da imagem fora do aceito (de 300x100 a 4096x4096 pixels).', 'VALIDATION');
        self::bgQuota(strlen($bin));
        $dir = self::audioDir();
        $file = 'bg-' . bin2hex(random_bytes(6)) . '.' . $ext;
        if (@file_put_contents("$dir/$file", $bin) === false) throw new HttpError(500, 'Não foi possível gravar em storage/levelup (permissão da pasta).');
        @chmod("$dir/$file", 0644);
        Db::q('INSERT INTO levelup_bgs (name, file, mime, fsize, width, height) VALUES (?, ?, ?, ?, ?, ?)', [$name, $file, $info['mime'], strlen($bin), $w, $h]);
        return self::bgCatalog();
    }

    /** Limites da biblioteca: quantidade e espaço total em disco. */
    private static function bgQuota(int $add): void
    {
        if ((int) Db::val('SELECT COUNT(*) FROM levelup_bgs') >= self::BG_MAX_COUNT) throw new HttpError(409, 'Limite de ' . self::BG_MAX_COUNT . ' artes atingido. Apague alguma antes.', 'CONFLICT');
        if ((int) Db::val('SELECT COALESCE(SUM(fsize + pfsize), 0) FROM levelup_bgs') + $add > self::BG_TOTAL_MAX) throw new HttpError(409, 'Espaço das artes esgotado (máx. ' . Util::human(self::BG_TOTAL_MAX) . '). Apague alguma antes.', 'CONFLICT');
    }

    /**
     * ADM: fecha o envio (em pedaços) de um GIF. O servidor confere o arquivo SEM decodificar (gifInfo) e guarda, ao lado, o primeiro quadro
     * como imagem estática (poster, JPEG gerado no navegador do ADM): é o que as listas mostram. GIF de 1 quadro vira uma arte estática comum.
     */
    public static function bgSaveGif(string $partId, $name, $posterUrl): array
    {
        $name = Util::cut(self::cleanText($name), 60);
        if ($name === '') throw new HttpError(400, 'Dê um nome à arte.', 'VALIDATION');
        $part = self::audioPart($partId);
        clearstatcache(true, $part);
        if (!is_file($part)) throw new HttpError(400, 'Envio não encontrado. Tente de novo.');
        $bin = (string) @file_get_contents($part);
        @unlink($part);
        $info = self::gifInfo($bin);
        $animated = $info['frames'] > 1;
        $poster = null;
        if ($animated) {
            if (!is_string($posterUrl) || !preg_match('#^data:image/jpeg;base64,([A-Za-z0-9+/=\r\n]+)$#i', $posterUrl, $m)) throw new HttpError(400, 'Falta a imagem de pré-visualização (primeiro quadro) do GIF.', 'VALIDATION');
            $poster = base64_decode($m[1], true);
            if ($poster === false || $poster === '' || strlen($poster) > self::POSTER_MAX_BYTES) throw new HttpError(413, 'A pré-visualização do GIF é grande demais.');
            $pi = @getimagesizefromstring($poster);
            if (!$pi || ($pi['mime'] ?? '') !== 'image/jpeg' || $pi[0] < 100 || $pi[1] < 40 || $pi[0] > 1200 || $pi[1] > 800) throw new HttpError(400, 'Pré-visualização do GIF inválida.', 'VALIDATION');
        }
        self::bgQuota(strlen($bin) + ($poster !== null ? strlen($poster) : 0));
        $dir = self::audioDir();
        $base = 'bg-' . bin2hex(random_bytes(6));
        if (@file_put_contents("$dir/$base.gif", $bin) === false) throw new HttpError(500, 'Não foi possível gravar em storage/levelup (permissão da pasta).');
        @chmod("$dir/$base.gif", 0644);
        $pfile = null;
        if ($poster !== null) {
            $pfile = "$base-p.jpg";
            if (@file_put_contents("$dir/$pfile", $poster) === false) { @unlink("$dir/$base.gif"); throw new HttpError(500, 'Não foi possível gravar em storage/levelup (permissão da pasta).'); }
            @chmod("$dir/$pfile", 0644);
        }
        Db::q('INSERT INTO levelup_bgs (name, file, mime, fsize, width, height, animated, poster, frames, dur_ms, pfsize) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$name, "$base.gif", 'image/gif', strlen($bin), $info['w'], $info['h'], $animated ? 1 : 0, $pfile, $info['frames'], $info['ms'], $poster !== null ? strlen($poster) : 0]);
        return self::bgCatalog();
    }

    /** ADM: apaga uma arte. As recompensas que a usavam são retiradas e quem a usava no perfil volta ao padrão. @return int quantos níveis foram alterados */
    public static function bgDelete($id): int
    {
        if (!is_int($id) || $id < 1) throw new HttpError(400, 'Arte inválida.', 'VALIDATION');
        $row = Db::one('SELECT id, file, poster, animated FROM levelup_bgs WHERE id = ?', [$id]);
        if (!$row) throw new HttpError(404, 'Arte não encontrada.');
        $key = self::bgKeyOf($row); $changed = 0;
        foreach (['tec', 'adm'] as $track) {
            $t = self::tbl($track);
            foreach (Db::all("SELECT lvl, cel_rewards FROM $t WHERE cel_rewards IS NOT NULL") as $r) {
                $list = json_decode((string) $r['cel_rewards'], true);
                if (!is_array($list)) continue;
                $keep = array_values(array_filter($list, static fn($x) => ($x['bg'] ?? null) !== $key));
                if (count($keep) !== count($list)) {
                    Db::q("UPDATE $t SET cel_rewards = ? WHERE lvl = ?", [$keep ? Util::json($keep) : null, (int) $r['lvl']]);
                    $changed++;
                }
            }
        }
        Db::q('UPDATE users SET pbg = NULL WHERE pbg = ?', [$key]);
        Db::q('DELETE FROM levelup_bgs WHERE id = ?', [$id]);
        @unlink(self::audioDir() . '/' . basename((string) $row['file']));
        if (($row['poster'] ?? '') !== '') @unlink(self::audioDir() . '/' . basename((string) $row['poster']));
        return $changed;
    }

    /** Entrega a imagem de uma arte (qualquer usuário logado). $poster = o primeiro quadro estático de um GIF (as listas usam este). Cache longo: cada arte tem id próprio e nunca muda. */
    public static function serveBg(int $id, bool $poster = false): void
    {
        $r = Db::one('SELECT file, mime, poster FROM levelup_bgs WHERE id = ?', [$id]);
        $usePoster = $poster && $r && ($r['poster'] ?? '') !== '';
        $path = $r ? self::audioDir() . '/' . basename((string) ($usePoster ? $r['poster'] : $r['file'])) : '';
        if (!$r || !is_file($path)) throw new HttpError(404, 'Sem imagem.');
        header('Content-Type: ' . ($usePoster ? 'image/jpeg' : $r['mime']));
        header('Cache-Control: private, max-age=31536000, immutable');
        header('Content-Length: ' . filesize($path));
        http_response_code(200);
        while (ob_get_level() > 0) @ob_end_clean();
        readfile($path);
    }

    /** O que a pessoa já desbloqueou/está usando, para um tipo de perk ('deco' ou 'bg'). */
    private static function perkState(array $user, string $field, array $catalog, int $cur, array $names, string $col): array
    {
        $map = self::perkMap(self::trackOf($user), $field);
        $items = [];
        foreach ($catalog as $d) {
            if (!isset($map[$d['key']])) continue;   // só os que algum nível oferece
            $items[] = $d + ['lvl' => $map[$d['key']], 'lvlName' => $names[$map[$d['key']]] ?? '', 'unlocked' => $cur >= $map[$d['key']]];
        }
        usort($items, static fn($a, $b) => $a['lvl'] <=> $b['lvl']);
        $eq = self::effectiveDeco(Db::val("SELECT $col FROM users WHERE id = ?", [$user['id']]), $cur, $map);
        return ['items' => $items, 'equipped' => $eq];
    }

    /** GET levelup/decos: decorações E planos de fundo: o que cada nível oferece, o que a pessoa já desbloqueou e o que está usando. */
    public static function decosFor(array $user): array
    {
        $track = self::trackOf($user);
        $levels = Rank::levels($track);
        $cur = (int) self::progressOf($user, $levels)['lvl'];
        $names = [];
        foreach ($levels as $l) $names[(int) $l['lvl']] = $l['name'];
        $d = self::perkState($user, 'deco', self::decoCatalog(), $cur, $names, 'deco');
        $b = self::perkState($user, 'bg', self::bgCatalog(), $cur, $names, 'pbg');
        return ['items' => $d['items'], 'equipped' => $d['equipped'], 'lvl' => $cur, 'bgs' => $b];
    }

    /** POST profile/deco: usar uma decoração desbloqueada (ou null para tirar). */
    public static function equip(array $user, $deco): ?string
    {
        return self::equipPerk($user, $deco, 'deco', 'deco', 'Decoração');
    }

    /** POST profile/bg: usar um plano de fundo desbloqueado (ou null para tirar). */
    public static function equipBg(array $user, $bg): ?string
    {
        return self::equipPerk($user, $bg, 'bg', 'pbg', 'Plano de fundo');
    }

    private static function equipPerk(array $user, $key, string $field, string $col, string $label): ?string
    {
        if ($key === null || $key === '') { Db::q("UPDATE users SET $col = NULL WHERE id = ?", [$user['id']]); return null; }
        $valid = is_string($key) && ($field === 'deco' ? isset(self::DECOS[$key]) : (isset(self::BGS[$key]) || preg_match('/^[ua]\d{1,9}$/', $key)));
        if (!$valid) throw new HttpError(400, "$label inválido.", 'VALIDATION');
        $st = self::decosFor($user);
        foreach (($field === 'deco' ? $st['items'] : $st['bgs']['items']) as $it) {
            if ($it['key'] === $key) {
                if (!$it['unlocked']) throw new HttpError(403, "Este item é desbloqueado ao chegar ao nível {$it['lvl']}.", 'FORBIDDEN');
                Db::q("UPDATE users SET $col = ? WHERE id = ?", [$key, $user['id']]);
                return $key;
            }
        }
        throw new HttpError(403, 'Este item não está disponível.', 'FORBIDDEN');
    }

    /** Artes enviadas, com em quantos níveis cada uma é oferecida (para o aviso ao apagar). */
    private static function bgCatalogWithUse(): array
    {
        $use = [];
        foreach (['tec', 'adm'] as $track) foreach (self::celebrations($track) as $c) foreach ($c['rewards'] as $r) if (isset($r['bg'])) $use[$r['bg']] = ($use[$r['bg']] ?? 0) + 1;
        return array_map(static fn($b) => $b + ['uses' => $use[$b['key']] ?? 0], array_values(array_filter(self::bgCatalog(), static fn($b) => $b['custom'])));
    }

    // ------------------------------------------------------------------ administração

    /** Quem está em cada nível e até onde a celebração já foi mostrada (para o painel do ADM). */
    public static function people(): array
    {
        $ack = [];
        foreach (Db::all('SELECT id, levelup_lvl FROM users') as $r) $ack[$r['id']] = $r['levelup_lvl'] === null ? null : (int) $r['levelup_lvl'];
        $rows = [];
        foreach ([['tec', Rank::board(Rank::levels(), Rank::rules()), 'TEC'], ['adm', AdmRank::board(Rank::levels('adm'), AdmRank::rules()), 'ADM']] as [$track, $board, $role]) {
            foreach ($board as $b) {
                $a = $ack[$b['id']] ?? null;
                $rows[] = ['id' => $b['id'], 'name' => $b['name'], 'role' => $role, 'track' => $track, 'lvl' => (int) $b['lvl'], 'ack' => $a,
                           'state' => $a === null ? 'new' : ((int) $b['lvl'] > $a ? 'pending' : 'seen')];
            }
        }
        return $rows;
    }

    public static function adminState(): array
    {
        return [
            'settings' => self::settings(), 'audio' => self::audioInfo(), 'audioMax' => self::AUDIO_MAX_BYTES, 'chunkBytes' => self::CHUNK,
            'cel' => ['tec' => self::celebrations('tec'), 'adm' => self::celebrations('adm')],
            'people' => self::people(),
            'bgs' => self::bgCatalogWithUse(), 'bgMax' => self::BG_MAX_BYTES, 'bgCount' => self::BG_MAX_COUNT,
            'gif' => ['maxBytes' => self::GIF_MAX_BYTES, 'maxW' => self::GIF_MAX_W, 'maxH' => self::GIF_MAX_H, 'maxFrames' => self::GIF_MAX_FRAMES, 'maxPixels' => self::GIF_MAX_PIXELS, 'maxMs' => self::GIF_MAX_MS, 'posterMax' => self::POSTER_MAX_BYTES],
            'defaults' => ['message' => self::DEFAULT_MSG, 'maxRewards' => self::MAX_REWARDS, 'msgMax' => self::MSG_MAX, 'decos' => self::decoCatalog(), 'bgs' => self::bgCatalog()],
        ];
    }

    /**
     * ADM: 'replay' (mostrar de novo a celebração do nível atual na próxima vez que a pessoa abrir o sistema),
     *      'seen' (marcar como vista) ou 'seen_all' (marcar TODOS como vistos, sem celebrar ninguém).
     * @return int quantas pessoas foram afetadas
     */
    public static function manage(string $action, ?string $userId): int
    {
        $people = self::people();
        if ($action === 'seen_all') {
            Db::tx(static function () use ($people): void { foreach ($people as $p) self::setAck($p['id'], $p['lvl']); });
            return count($people);
        }
        if (!in_array($action, ['replay', 'seen'], true)) throw new HttpError(400, 'Ação inválida.', 'VALIDATION');
        $one = null;
        foreach ($people as $p) if ($p['id'] === $userId) { $one = $p; break; }
        if (!$one) throw new HttpError(404, 'Pessoa não encontrada.');
        if ($action === 'seen') { self::setAck($one['id'], $one['lvl']); return 1; }
        if ($one['lvl'] < 2) throw new HttpError(409, 'Quem está no primeiro nível ainda não tem uma ascensão para celebrar.', 'CONFLICT');
        self::setAck($one['id'], $one['lvl'] - 1);
        return 1;
    }
}
