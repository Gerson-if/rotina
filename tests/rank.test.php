<?php
declare(strict_types=1);
// Teste das regras PURAS do ranking (sem banco, sem servidor):   php tests/rank.test.php
date_default_timezone_set('America/Campo_Grande');
require __DIR__ . '/../app/Http.php';   // declara também a HttpError
require __DIR__ . '/../app/Util.php';
require __DIR__ . '/../app/Rank.php';
use Rotina\Rank as R;
use Rotina\HttpError;

$fail = 0; $n = 0;
$eq = static function ($got, $want, string $msg) use (&$fail, &$n): void {
    $n++;
    if ($got !== $want) { $fail++; echo "FALHOU: $msg\n  obtido:   " . json_encode($got) . "\n  esperado: " . json_encode($want) . "\n"; }
};
$throws = static function (callable $fn): bool { try { $fn(); } catch (HttpError $e) { return true; } return false; };

// níveis padrão (os da migration 018)
$L = [
    ['lvl' => 1, 'min' => 0], ['lvl' => 2, 'min' => 500], ['lvl' => 3, 'min' => 1000],
    ['lvl' => 4, 'min' => 2000], ['lvl' => 5, 'min' => 3500], ['lvl' => 6, 'min' => 5000],
];

// ---- regra de XP
$eq(R::defaultRules(), ['base' => 10, 'res' => 5, 'time' => 3, 'alta' => 2, 'urg' => 5, 'pend' => 2], 'padrão de XP');
$eq(R::xpOf(['n' => 0, 'res' => 0, 'ont' => 0, 'alta' => 0, 'urg' => 0, 'pend' => 3], R::defaultRules()), 6, 'pendências somam o valor da regra "pend"');
$eq(R::xpOf(['n' => 1, 'res' => 0, 'ont' => 0, 'alta' => 0, 'urg' => 0], ['base' => 10, 'res' => 5, 'time' => 3, 'alta' => 2, 'urg' => 5]), 10, 'regra antiga sem "pend" continua valendo');
$eq(R::normalizeRules([])['base'], 10, 'sem nada: usa o padrão');
$eq(R::normalizeRules(['base' => '20', 'res' => 0])['base'], 20, 'texto numérico é aceito');
$eq(R::normalizeRules(['base' => 'abc'])['base'], 10, 'leitura: valor inválido volta ao padrão');
$eq($throws(fn() => R::normalizeRules(['base' => -1], true)), true, 'gravação: negativo é recusado');
$eq($throws(fn() => R::normalizeRules(['base' => 1001], true)), true, 'gravação: acima de 1000 é recusado');
$eq($throws(fn() => R::normalizeRules(['base' => 1.5], true)), true, 'gravação: decimal é recusado');
$eq($throws(fn() => R::normalizeRules(['base' => 0, 'res' => 0, 'time' => 0, 'alta' => 0, 'urg' => 0], true)), true, 'tudo zero é recusado');
$eq(R::normalizeRules(['base' => 0, 'res' => 5], true)['base'], 0, 'base zero é válido se algo vale ponto');

$rules = R::defaultRules();
$eq(R::xpOf(['n' => 0, 'res' => 0, 'ont' => 0, 'alta' => 0, 'urg' => 0], $rules), 0, 'sem conclusões: 0 XP');
$eq(R::xpOf(['n' => 10, 'res' => 0, 'ont' => 0, 'alta' => 0, 'urg' => 0], $rules), 100, '10 concluídas = 100 XP');
$eq(R::xpOf(['n' => 10, 'res' => 4, 'ont' => 6, 'alta' => 2, 'urg' => 1], $rules), 100 + 20 + 18 + 4 + 5, 'bônus somam');
$eq(R::xpOf(['n' => '3', 'res' => '1', 'ont' => '3', 'alta' => '0', 'urg' => '0'], $rules), 30 + 5 + 9, 'aceita números do banco como texto');

// ---- nível pelo XP (limites exatos da imagem: 0–499, 500–999, 1000–1999, 2000–3499, 3500–4999, 5000+)
foreach ([[0, 1], [499, 1], [500, 2], [999, 2], [1000, 3], [1999, 3], [2000, 4], [3499, 4], [3500, 5], [4999, 5], [5000, 6], [99999, 6]] as [$xp, $lvl]) {
    $eq(R::levelFor($xp, $L)['lvl'], $lvl, "XP $xp é o nível $lvl");
}

// ---- progresso até o próximo nível
$eq(R::progress(0, $L), ['xp' => 0, 'lvl' => 1, 'next' => 2, 'toNext' => 500, 'pct' => 0], 'começo do nível 1');
$eq(R::progress(250, $L), ['xp' => 250, 'lvl' => 1, 'next' => 2, 'toNext' => 250, 'pct' => 50], 'metade do nível 1');
$eq(R::progress(499, $L)['pct'], 99, '499 não arredonda para 100%');
$eq(R::progress(500, $L), ['xp' => 500, 'lvl' => 2, 'next' => 3, 'toNext' => 500, 'pct' => 0], 'subiu: barra recomeça');
$eq(R::progress(1500, $L)['pct'], 50, 'nível 3 usa a faixa 1000–1999 (não o XP total)');
$eq(R::progress(5000, $L), ['xp' => 5000, 'lvl' => 6, 'next' => null, 'toNext' => 0, 'pct' => 100], 'último nível: sem próximo');
$eq(R::progress(70000, $L)['next'], null, 'muito acima do topo continua no topo');

// ---- validação dos níveis enviados pelo ADM
$ex = [1 => ['has_img' => 0], 2 => ['has_img' => 1], 3 => ['has_img' => 0]];
$row = static fn(int $lvl, string $name, $min, string $art = 'preset:escudo', string $desc = '') => ['lvl' => $lvl, 'name' => $name, 'min' => $min, 'desc' => $desc, 'art' => $art];
$ok = [$row(1, 'Novato', 0), $row(2, 'Veterano', 100, 'upload'), $row(3, 'Mestre', 300, 'preset:coroa')];
$v = R::validateLevels($ok, $ex);
$eq(array_column($v, 'name'), ['Novato', 'Veterano', 'Mestre'], 'níveis válidos passam, na ordem');
$eq($v[1]['art'], 'upload', 'upload é aceito quando já existe imagem');
$eq(array_column(R::validateLevels($ok, $ex), 'old'), [1, 2, 3], 'sem mudar a lista, cada nível mantém o seu número');
// adicionar, remover e reordenar: a posição na lista é o novo número; 'lvl' = número de antes (null = nível novo)
$eq(array_column(R::validateLevels([$row(1, 'A', 0), $row(2, 'B', 100, 'upload'), $row(3, 'C', 300), ['lvl' => null, 'name' => 'Novo', 'min' => 900, 'desc' => '', 'art' => 'preset:estrela']], $ex), 'lvl'), [1, 2, 3, 4], 'adicionar um nível ao final');
$nv = R::validateLevels([$row(1, 'A', 0), ['lvl' => null, 'name' => 'Meio', 'min' => 50, 'desc' => '', 'art' => 'preset:raio'], $row(2, 'B', 100, 'upload'), $row(3, 'C', 300)], $ex);
$eq([array_column($nv, 'lvl'), array_column($nv, 'old')], [[1, 2, 3, 4], [1, null, 2, 3]], 'adicionar no meio renumera e guarda quem era quem');
$rm = R::validateLevels([$row(1, 'A', 0), $row(3, 'C', 300)], $ex);
$eq([array_column($rm, 'lvl'), array_column($rm, 'old')], [[1, 2], [1, 3]], 'remover o nível 2: o 3 vira 2 (e leva a imagem)');
$eq(R::validateLevels([$row(2, 'B', 0, 'upload'), $row(3, 'C', 300)], $ex)[0]['old'], 2, 'remover o primeiro: o seguinte passa a ser o primeiro (começa em 0)');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0)], $ex)), true, 'um nível só: recusado (mínimo 2)');
$eq($throws(fn() => R::validateLevels(array_map(fn($i) => ['lvl' => null, 'name' => "N$i", 'min' => $i * 10, 'desc' => '', 'art' => 'preset:escudo'], range(0, 10)), $ex)), true, 'mais de 10 níveis: recusado');
$eq(count(R::validateLevels(array_map(fn($i) => ['lvl' => null, 'name' => "N$i", 'min' => $i * 10, 'desc' => '', 'art' => 'preset:escudo'], range(0, 9)), $ex)), 10, '10 níveis: aceito');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), ['lvl' => null, 'name' => 'Novo', 'min' => 100, 'desc' => '', 'art' => 'upload']], $ex)), true, 'nível novo não pode usar imagem enviada');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0, 'upload'), $row(2, 'B', 10), $row(3, 'C', 20)], $ex)), true, 'upload sem imagem enviada é recusado');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 5), $row(2, 'B', 10), $row(3, 'C', 20)], $ex)), true, 'o primeiro nível precisa começar em 0');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), $row(2, 'B', 100), $row(3, 'C', 100)], $ex)), true, 'XP igual ao do nível anterior é recusado');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), $row(2, 'B', 100), $row(3, 'C', 50)], $ex)), true, 'XP que diminui é recusado');
$eq(count(R::validateLevels([$row(1, 'A', 0), $row(2, 'B', 100)], $ex)), 2, 'ficar com menos níveis é permitido (remover)');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), $row(2, 'B', 100), $row(9, 'C', 200)], $ex)), true, 'nível que não existe');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), $row(1, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'nível repetido');
$eq($throws(fn() => R::validateLevels([$row(1, '', 0), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'nome vazio');
$eq($throws(fn() => R::validateLevels([$row(1, str_repeat('x', 61), 0), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'nome com mais de 60 caracteres');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0, 'preset:inexistente'), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'arte pronta desconhecida');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0, 'http://x/y.png'), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'arte não pode ser um endereço');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0, 'preset:escudo', str_repeat('d', 161)), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'descrição com mais de 160 caracteres');
$eq(R::validateLevels([$row(1, 'A', 0), $row(2, 'B', '100'), $row(3, 'C', 200)], $ex)[1]['min'], 100, 'XP mínimo em texto numérico é aceito');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0), $row(2, 'B', '1e3'), $row(3, 'C', 5000)], $ex)), true, 'notação científica é recusada');
$eq(R::validateLevels([$row(1, 'A<b>"x"', 0), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)[0]['name'], 'Abx', 'tags e aspas são removidas do nome');
$eq(R::validateLevels([$row(1, "  A   B \n", 0), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)[0]['name'], 'A B', 'espaços e quebras são normalizados');

// todas as artes prontas conhecidas passam
foreach (R::PRESETS as $key) {
    $eq(R::validateLevels([$row(1, 'A', 0, "preset:$key"), $row(2, 'B', 100), $row(3, 'C', 200)], $ex)[0]['art'], "preset:$key", "arte pronta $key");
}

// ---- animação do elo (v1.14.0): 'auto' / 100 quando a tela antiga não envia; estilos e velocidade validados
$eq(array_column($v, 'fx'), ['auto', 'auto', 'auto'], 'sem fx: fica em auto');
$eq(array_column($v, 'speed'), [100, 100, 100], 'sem velocidade: 100%');
foreach (R::FX as $fx) {
    $eq(R::validateLevels([$row(1, 'A', 0) + ['fx' => $fx, 'speed' => 150], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)[0]['fx'], $fx, "animação $fx é aceita");
}
$eq(in_array('raios', R::FX, true), true, 'o estilo Raios existe');
$eq(R::validateLevels([$row(1, 'A', 0) + ['fx' => 'raios', 'speed' => '80'], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)[0]['speed'], 80, 'velocidade em texto numérico é aceita');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0) + ['fx' => 'inexistente'], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'animação desconhecida é recusada');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0) + ['fx' => 'url(x)'], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'animação não aceita texto livre');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0) + ['speed' => 49], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'velocidade abaixo de 50% é recusada');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0) + ['speed' => 201], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'velocidade acima de 200% é recusada');
$eq($throws(fn() => R::validateLevels([$row(1, 'A', 0) + ['speed' => 'rápido'], $row(2, 'B', 100), $row(3, 'C', 200)], $ex)), true, 'velocidade em texto é recusada');
$eq(R::validateLevels([$row(1, 'A', 0) + ['speed' => 50], $row(2, 'B', 100) + ['speed' => 200], $row(3, 'C', 200)], $ex)[1]['speed'], 200, 'velocidade nos limites (50 e 200) é aceita');

echo $fail ? "\n$fail de $n verificações FALHARAM.\n" : "OK: $n verificações passaram.\n";
exit($fail ? 1 : 0);
