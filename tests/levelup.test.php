<?php
declare(strict_types=1);
// Teste das regras PURAS da celebração de nível (sem banco, sem servidor):   php tests/levelup.test.php
date_default_timezone_set('America/Campo_Grande');
require __DIR__ . '/../app/Http.php';   // declara também a HttpError
require __DIR__ . '/../app/Util.php';
require __DIR__ . '/../app/LevelUp.php';
use Rotina\LevelUp as L;
use Rotina\HttpError;

$fail = 0; $n = 0;
$eq = static function ($got, $want, string $msg) use (&$fail, &$n): void {
    $n++;
    if ($got !== $want) { $fail++; echo "FALHOU: $msg\n  obtido:   " . json_encode($got) . "\n  esperado: " . json_encode($want) . "\n"; }
};
$throws = static function (callable $fn): bool { try { $fn(); } catch (HttpError $e) { return true; } return false; };

// ---- configurações gerais
$eq(L::defaultSettings(), ['enabled' => true, 'adm' => true, 'sound' => true, 'volume' => 100, 'suspense' => true, 'catchup' => true, 'late' => 'celebrate'], 'padrão geral');
$eq(L::normalizeSettings([])['volume'], 100, 'sem nada: volume padrão');
$eq(L::normalizeSettings(['volume' => '120'])['volume'], 120, 'volume em texto numérico');
$eq(L::normalizeSettings(['volume' => 999])['volume'], 100, 'leitura: volume fora da faixa volta ao padrão');
$eq(L::normalizeSettings(['enabled' => false, 'sound' => false])['enabled'], false, 'desligar a celebração');
$eq($throws(fn() => L::normalizeSettings(['volume' => 151], true)), true, 'gravação: volume acima de 150 é recusado');
$eq($throws(fn() => L::normalizeSettings(['volume' => -1], true)), true, 'gravação: volume negativo é recusado');
$eq($throws(fn() => L::normalizeSettings(['enabled' => 'sim'], true)), true, 'gravação: opção que não é booleana é recusada');
$eq(L::normalizeSettings(['volume' => 0], true)['volume'], 0, 'volume 0 (mudo) é válido');

// ---- tema
$eq(L::themeFor('cyberpunk', 1), 'cyberpunk', 'tema fixo vale');
$eq([L::themeFor('auto', 1), L::themeFor('auto', 2), L::themeFor('auto', 3), L::themeFor('auto', 4)], ['gold', 'emerald', 'cyberpunk', 'gold'], 'automático alterna por posição');
$eq(L::themeFor('xyz', 2), 'emerald', 'tema desconhecido cai no automático');

// ---- celebração de um nível
$ok = L::validateCelebration([]);
$eq($ok, ['on' => true, 'theme' => 'auto', 'msg' => null, 'rewards' => []], 'vazio = padrão');
$c = L::validateCelebration(['on' => false, 'theme' => 'gold', 'msg' => "  Oi\n  <b>você</b>  ", 'rewards' => [['title' => ' Folga ', 'desc' => 'x', 'icon' => '🎁'], ['title' => 'B']]]);
$eq($c['on'], false, 'liga/desliga');
$eq($c['msg'], 'Oi b você /b', 'mensagem sem < > e com espaços normalizados');
$eq($c['rewards'][0], ['icon' => '🎁', 'title' => 'Folga', 'desc' => 'x'], 'recompensa limpa');
$eq($c['rewards'][1]['icon'], '✨', 'ícone vazio vira ✨');
$eq($throws(fn() => L::validateCelebration(['theme' => 'rosa'])), true, 'tema inválido');
$eq($throws(fn() => L::validateCelebration(['on' => 'sim'])), true, 'on não booleano');
$eq($throws(fn() => L::validateCelebration(['msg' => str_repeat('a', 241)])), true, 'mensagem longa demais');
$eq($throws(fn() => L::validateCelebration(['msg' => str_repeat('a', 240)])), false, 'mensagem no limite');
$eq($throws(fn() => L::validateCelebration(['rewards' => array_fill(0, 4, ['title' => 'x'])])), true, 'mais de 3 recompensas');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => '']]])), true, 'recompensa sem título');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => str_repeat('t', 61)]]])), true, 'título longo demais');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => 'x', 'desc' => str_repeat('d', 121)]]])), true, 'descrição longa demais');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => 'x', 'icon' => 'abcdefghi']]])), true, 'ícone longo demais');
$eq($throws(fn() => L::validateCelebration(['rewards' => ['texto']])), true, 'recompensa que não é objeto');
$eq(L::validateCelebration(['msg' => '   '])['msg'], null, 'mensagem só com espaços = padrão');

// ---- mensagem com variáveis
$eq(L::fillMessage('Parabéns, {nome}! Nível {nivel}: {elo} ({xp} XP)', 'Maria da Silva', 3, 'Cavaleiro', 12500), 'Parabéns, Maria! Nível 3: Cavaleiro (12.500 XP)', 'variáveis trocadas');
$eq(L::fillMessage('{patente} / {ELO}', 'A', 1, 'Mago', 0), 'Mago / Mago', '{patente} segue valendo como apelido antigo de {elo}');
$eq(L::fillMessage('{NOME} {Nível}', 'João', 2, 'X', 0), 'João 2', 'caixa e acento');
$eq(L::fillMessage('{nome}', '   ', 1, 'X', 0), 'campeão', 'sem nome');
$eq(L::fillMessage('{outra} coisa', 'A', 1, 'X', 0), '{outra} coisa', 'variável desconhecida fica como está');

// ---- recompensas automáticas (só fatos)
$cur = ['name' => 'Mago', 'desc' => ''];
$r = L::autoRewards($cur, ['xp' => 2000, 'toNext' => 1500], ['name' => 'Dragão'], 'tec');
$eq([count($r), $r[0]['title'], $r[1]['title'], $r[2]['title'], $r[2]['desc']], [3, 'Novo elo: Mago', '2.000 XP acumulados', 'Próxima meta: Dragão', 'Faltam 1.500 XP'], 'automáticas com próxima meta');
$eq(L::autoRewards($cur, ['xp' => 9, 'toNext' => 0], null, 'adm')[2]['title'], 'Você chegou ao topo!', 'no topo');

// ---- áudio: o tipo vem dos bytes, não do nome
$eq(L::sniffAudio("ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00"), 'audio/mpeg', 'mp3 com ID3');
$eq(L::sniffAudio("\xFF\xFB\x90\x00" . str_repeat("\0", 10)), 'audio/mpeg', 'mp3 sem ID3');
$eq(L::sniffAudio('RIFF1234WAVEfmt '), 'audio/wav', 'wav');
$eq(L::sniffAudio('OggS' . str_repeat("\0", 10)), 'audio/ogg', 'ogg');
$eq(L::sniffAudio("\0\0\0\x20ftypM4A " . "\0\0"), 'audio/mp4', 'm4a');
$eq(L::sniffAudio('fLaC' . str_repeat("\0", 10)), 'audio/flac', 'flac');
$eq(L::sniffAudio('<?php echo 1; ?> não é áudio'), null, 'script não é áudio');
$eq(L::sniffAudio('GIF89a' . str_repeat("\0", 10)), null, 'imagem não é áudio');
$eq(L::sniffAudio('curto'), null, 'arquivo minúsculo');

// ---- mensagem padrão: cita o nível e o elo
$eq(strpos(L::DEFAULT_MSG, '{nivel}') !== false && strpos(L::DEFAULT_MSG, '{elo}') !== false, true, 'mensagem padrão inclui nível e elo');
$eq(stripos(L::DEFAULT_MSG, 'patente'), false, 'mensagem padrão não usa o termo patente');
$eq(L::AUDIO_MAX_BYTES, 8 * 1024 * 1024, 'limite de áudio: 8 MB');
$eq(L::fillMessage(L::DEFAULT_MSG, 'Ana Lima', 4, 'Mestre do Suporte', 2000), 'Parabéns, Ana! Você alcançou o Nível 4 e conquistou o elo Mestre do Suporte. Sua dedicação constante abriu um novo patamar. Aproveite este momento para celebrar sua evolução!', 'mensagem padrão preenchida');
$eq(L::validateCelebration(['msg' => L::DEFAULT_MSG])['msg'] !== null, true, 'a mensagem padrão cabe no limite');

// ---- recompensa = decoração de perfil
$d = L::validateCelebration(['rewards' => [['deco' => 'ouro', 'icon' => '🥇'], ['title' => 'Moldura da casa', 'deco' => 'coroa', 'desc' => 'x'], ['title' => 'Folga']]])['rewards'];
$eq([$d[0]['title'], $d[0]['deco']], ['Moldura Dourada', 'ouro'], 'decoração sem título usa o nome do catálogo');
$eq(L::validateCelebration(['rewards' => [['deco' => 'chama']]])['rewards'][0]['icon'], '🔥', 'decoração sem ícone usa o do catálogo');
$eq([$d[1]['title'], $d[1]['deco']], ['Moldura da casa', 'coroa'], 'título próprio é mantido');
$eq(array_key_exists('deco', $d[2]), false, 'texto livre não tem decoração');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => 'x', 'deco' => 'inexistente']]])), true, 'decoração desconhecida');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['title' => 'x', 'deco' => ['ouro']]]])), true, 'decoração com tipo errado');
$eq(count(L::decoCatalog()), count(L::DECOS), 'catálogo completo');
$eq(L::effectiveDeco('ouro', 3, ['ouro' => 3]), 'ouro', 'nível atingido: vale');
$eq(L::effectiveDeco('ouro', 2, ['ouro' => 3]), null, 'nível ainda não atingido: não vale');
$eq(L::effectiveDeco('ouro', 9, []), null, 'ADM removeu a recompensa: deixa de valer');
$eq(L::effectiveDeco(null, 9, ['ouro' => 1]), null, 'sem decoração escolhida');
$eq(L::effectiveDeco('xx', 9, ['ouro' => 1]), null, 'chave que não está no mapa');

// ---- quem só acessa depois (late) e níveis intermediários (catchup)
$eq(L::normalizeSettings(['late' => 'notice'])['late'], 'notice', 'late: aviso discreto');
$eq(L::normalizeSettings(['late' => 'off'])['late'], 'off', 'late: desligado');
$eq(L::normalizeSettings(['late' => 'xx'])['late'], 'celebrate', 'leitura: late inválido volta ao padrão');
$eq($throws(fn() => L::normalizeSettings(['late' => 'xx'], true)), true, 'gravação: late inválido é recusado');
$eq(L::normalizeSettings(['catchup' => false])['catchup'], false, 'catchup desligado');
$eq($throws(fn() => L::normalizeSettings(['catchup' => 1], true)), true, 'catchup precisa ser booleano');

// ---- recompensa = plano de fundo de perfil (os prontos não precisam de banco)
$b = L::validateCelebration(['rewards' => [['bg' => 'aurora'], ['bg' => 'ouro', 'title' => 'Fundo real', 'desc' => 'x']]])['rewards'];
$eq([$b[0]['title'], $b[0]['bg'], $b[0]['icon']], ['Aurora Boreal', 'aurora', '🌌'], 'plano de fundo sem título/ícone usa o do catálogo');
$eq([$b[1]['title'], $b[1]['bg']], ['Fundo real', 'ouro'], 'título próprio mantido');
$eq(array_key_exists('deco', $b[0]), false, 'plano de fundo não é decoração');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['bg' => 'inexistente', 'title' => 'x']]])), true, 'plano de fundo desconhecido');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['bg' => 'aurora', 'deco' => 'ouro']]])), true, 'não pode ser decoração e fundo ao mesmo tempo');
$eq($throws(fn() => L::validateCelebration(['rewards' => [['bg' => ['x'], 'title' => 'x']]])), true, 'plano de fundo com tipo errado');
$eq(count(L::bgPresets()), count(L::BGS), 'catálogo de fundos prontos completo');
$eq(L::bgInfo('galaxia')['name'], 'Galáxia', 'bgInfo de um pronto');
$eq(L::effectiveDeco('aurora', 4, ['aurora' => 4]), 'aurora', 'fundo desbloqueado no nível');
$eq(L::effectiveDeco('aurora', 3, ['aurora' => 4]), null, 'fundo ainda bloqueado');

// ---- GIF animado: o parser confere sem decodificar (gifInfo)
$gif = static function (int $w, int $h, int $frames, int $delayCs = 10, bool $close = true, bool $gct = true): string {
    $b = 'GIF89a' . pack('v', $w) . pack('v', $h) . chr($gct ? 0x80 : 0) . "\0\0";   // tela lógica
    if ($gct) $b .= str_repeat("\x10\x20\x30", 2);                                  // tabela de cores global (2 cores)
    $b .= "\x21\xFF\x0BNETSCAPE2.0\x03\x01\x00\x00\x00";                            // laço infinito
    for ($i = 0; $i < $frames; $i++) {
        $b .= "\x21\xF9\x04\x00" . pack('v', $delayCs) . "\x00\x00";                // controle do quadro (atraso)
        $b .= "\x2C" . pack('v4', 0, 0, $w, $h) . "\x00" . "\x02" . "\x02\x44\x01" . "\x00"; // quadro com 1 sub-bloco de dados
    }
    return $b . ($close ? "\x3B" : '');
};
$i = L::gifInfo($gif(800, 300, 20, 8));
$eq([$i['w'], $i['h'], $i['frames'], $i['ms']], [800, 300, 20, 1600], 'GIF válido: dimensões, quadros e duração do ciclo');
$eq(L::gifInfo($gif(800, 300, 1))['frames'], 1, 'GIF de 1 quadro (estático) é aceito pelo parser');
$eq(L::gifInfo($gif(800, 300, 3, 0))['ms'], 300, 'atraso 0 vale 100 ms (como os navegadores)');
$eq(L::gifInfo($gif(600, 200, 150, 2))['frames'], 150, 'no limite de quadros');
$eq(L::gifInfo($gif(800, 300, 100, 2))['frames'], 100, 'a sugestão (800×300, 100 quadros) é aceita');
$eq($throws(fn() => L::gifInfo($gif(800, 300, 101, 2))), true, '800×300 com 101 quadros passa do custo máximo');
$eq($throws(fn() => L::gifInfo($gif(600, 200, 151, 2))), true, 'quadros demais');
$eq($throws(fn() => L::gifInfo($gif(1001, 300, 2))), true, 'largura acima do limite');
$eq($throws(fn() => L::gifInfo($gif(800, 501, 2))), true, 'altura acima do limite');
$eq($throws(fn() => L::gifInfo($gif(200, 90, 2))), true, 'pequeno demais');
$eq($throws(fn() => L::gifInfo($gif(1000, 500, 60, 5))), true, 'pesado demais (largura x altura x quadros)');
$eq($throws(fn() => L::gifInfo($gif(800, 300, 31, 100))), true, 'ciclo de mais de 30 s');
$eq($throws(fn() => L::gifInfo($gif(800, 300, 5, 10, false))), true, 'sem o fim do arquivo (cortado)');
$eq($throws(fn() => L::gifInfo(substr($gif(800, 300, 5), 0, 120))), true, 'arquivo truncado no meio de um quadro');
$eq($throws(fn() => L::gifInfo("\x89PNG\r\n\x1a\n" . str_repeat("\0", 40))), true, 'PNG não é GIF');
$eq($throws(fn() => L::gifInfo('GIF89a')), true, 'só o cabeçalho');
$eq($throws(fn() => L::gifInfo($gif(800, 300, 2) . str_repeat("\0", 0) . str_repeat('x', 4194304))), true, 'acima de 4 MB');
$eq($throws(fn() => L::gifInfo("GIF89a" . pack('v2', 800, 300) . "\x80\x00\x00" . str_repeat("\0", 6) . "\x99\x99\x99")), true, 'byte de bloco inesperado');
$eq(L::gifInfo($gif(800, 300, 4, 10, true, false))['frames'], 4, 'sem tabela de cores global');

echo $fail ? "\n$fail de $n verificações FALHARAM.\n" : "OK: $n verificações passaram.\n";
exit($fail ? 1 : 0);
