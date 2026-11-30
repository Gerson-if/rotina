<?php
declare(strict_types=1);
// Teste das regras PURAS das habilidades automáticas e do ranking dos administradores (sem banco, sem servidor):   php tests/skills.test.php
date_default_timezone_set('America/Campo_Grande');
require __DIR__ . '/../app/Http.php';   // declara também a HttpError
require __DIR__ . '/../app/Util.php';
require __DIR__ . '/../app/Rank.php';
require __DIR__ . '/../app/AdmRank.php';
require __DIR__ . '/../app/Skills.php';
use Rotina\Skills as S;
use Rotina\AdmRank as A;
use Rotina\HttpError;

$fail = 0; $n = 0;
$eq = static function ($got, $want, string $msg) use (&$fail, &$n): void {
    $n++;
    if ($got !== $want) { $fail++; echo "FALHOU: $msg\n  obtido:   " . json_encode($got) . "\n  esperado: " . json_encode($want) . "\n"; }
};
$throws = static function (callable $fn): bool { try { $fn(); } catch (HttpError $e) { return true; } return false; };

// graus padrão da migration 021: multiplicadores 1, 4, 10, 25
$G = [['lvl' => 1, 'mult' => 1], ['lvl' => 2, 'mult' => 4], ['lvl' => 3, 'mult' => 10], ['lvl' => 4, 'mult' => 25]];

// ---- grau automático (base 5: 5 / 20 / 50 / 125 atividades)
$eq(S::gradeFor(0, 100, $G, 5, 50), 0, 'sem atividade: nenhum grau');
$eq(S::gradeFor(4, 100, $G, 5, 50), 0, 'abaixo da base: nenhum grau');
$eq(S::gradeFor(5, 100, $G, 5, 50), 1, 'na base: grau 1');
$eq(S::gradeFor(19, 100, $G, 5, 50), 1, 'quase no 2º');
$eq(S::gradeFor(20, 100, $G, 5, 50), 2, 'grau 2');
$eq(S::gradeFor(50, 80, $G, 5, 50), 3, 'grau 3 com taxa boa');
$eq(S::gradeFor(500, 80, $G, 5, 50), 4, 'volume enorme: grau máximo');
$eq(S::gradeFor(500, 30, $G, 5, 50), 2, 'taxa de resolvidas baixa limita à metade dos graus');
$eq(S::gradeFor(50, 49.9, $G, 5, 50), 2, 'a taxa mínima é exata (49,9 < 50)');
$eq(S::gradeFor(50, 50.0, $G, 5, 50), 3, '50 % atende o mínimo');
$eq(S::gradeFor(500, 0, $G, 5, 0), 4, 'taxa mínima 0 desliga a trava');
$eq(S::gradeFor(7, 100, [['lvl' => 1, 'mult' => 1]], 5, 90), 1, 'um único grau: nunca é travado');

// ---- o que falta para o próximo
$eq(S::nextFor(12, 1, $G, 5), ['lvl' => 2, 'need' => 20, 'left' => 8], 'faltam 8 para o grau 2');
$eq(S::nextFor(0, 0, $G, 5), ['lvl' => 1, 'need' => 5, 'left' => 5], 'sem grau: o alvo é o 1º');
$eq(S::nextFor(999, 4, $G, 5), null, 'último grau: sem próximo');
$eq(S::nextFor(30, 2, $G, 5)['left'], 20, 'faltam 20 para o grau 3');

// ---- contagem por regra
$rows = [
    ['action_id' => 'WIFI_DNS',  'n' => 10, 'res' => 8, 'os' => 1, 'os_res' => 1, 'contact' => 9,  'contact_res' => 8, 'docs' => 6, 'docs_res' => 5],
    ['action_id' => 'REBOOT_ONU', 'n' => 5, 'res' => 5, 'os' => 0, 'os_res' => 0, 'contact' => 4,  'contact_res' => 4, 'docs' => 2, 'docs_res' => 2],
    ['action_id' => 'NONE',      'n' => 5,  'res' => 0, 'os' => 2, 'os_res' => 0, 'contact' => 1,  'contact_res' => 0, 'docs' => 0, 'docs_res' => 0],
];
$eq(S::tally('action', ['WIFI_DNS', 'REBOOT_ONU'], $rows), [15, 86.7], 'procedimentos escolhidos: 15 atividades, 13/15 resolvidas');
$eq(S::tally('action', ['FIBER_ATTN'], $rows), [0, 0.0], 'procedimento que ele nunca fez');
$eq(S::tally('resolved', [], $rows), [13, 65.0], 'resolvidas: 13 de 20 = 65 %');
$eq(S::tally('os', [], $rows), [3, 33.3], 'O.S. criadas: 3, 1 resolvida');
$eq(S::tally('contact', [], $rows), [14, 85.7], 'ligou: 14, 12 resolvidas');
$eq(S::tally('docs', [], $rows), [8, 87.5], 'observação completa: 8');
$eq(S::tally('manual', [], $rows), [0, 0.0], 'manual: nada é calculado');
$eq(S::tally('resolved', [], []), [0, 0.0], 'sem histórico');

// ---- validação dos graus
$g = static fn(string $name, $mult, string $color = '#38bdf8') => ['name' => $name, 'mult' => $mult, 'color' => $color, 'desc' => ''];
$ok = S::validateGrades([$g('Bronze', 1), $g('Prata', '5'), $g('Ouro', 20, 'invalida')]);
$eq(array_column($ok, 'lvl'), [1, 2, 3], 'graus são numerados de 1 a N');
$eq($ok[1]['mult'], 5, 'multiplicador em texto é aceito');
$eq($ok[2]['color'], '#94a3b8', 'cor inválida vira o cinza padrão');
$eq($throws(fn() => S::validateGrades([])), true, 'sem graus: recusado');
$eq($throws(fn() => S::validateGrades(array_fill(0, 7, $g('X', 1)))), true, 'mais de 6 graus: recusado');
$eq($throws(fn() => S::validateGrades([$g('A', 3), $g('B', 3)])), true, 'multiplicador igual ao anterior: recusado');
$eq($throws(fn() => S::validateGrades([$g('A', 3), $g('B', 2)])), true, 'multiplicador menor: recusado');
$eq($throws(fn() => S::validateGrades([$g('A', 1), $g('a', 2)])), true, 'nome repetido (sem diferenciar maiúscula): recusado');
$eq($throws(fn() => S::validateGrades([$g('', 1)])), true, 'nome vazio: recusado');
$eq($throws(fn() => S::validateGrades([$g(str_repeat('x', 31), 1)])), true, 'nome longo: recusado');
$eq($throws(fn() => S::validateGrades([$g('A', 0)])), true, 'multiplicador zero: recusado');
$eq($throws(fn() => S::validateGrades([$g('A', 1001)])), true, 'multiplicador acima de 1000: recusado');
$eq(S::validateGrades([$g('A<b>', 1)])[0]['name'], 'Ab', 'caracteres de HTML são removidos do nome');

// ---- graus: de onde veio cada um e para onde vão os ajustes
$gv = static fn(array $items, ?array $ex = null) => array_map(fn($g) => $g['old'], S::validateGrades($items, $ex));
$G4 = [1, 2, 3, 4];
$mk = static fn(string $n, int $m, $lvl = 'x') => ($lvl === 'x' ? [] : ['lvl' => $lvl]) + ['name' => $n, 'mult' => $m];
$eq($gv([$mk('A', 1), $mk('B', 2), $mk('C', 3)], $G4), [1, 2, 3], 'sem "lvl": vale a posição (clientes antigos)');
$eq($gv([$mk('A', 1, 1), $mk('C', 3, 3), $mk('D', 4, 4)], $G4), [1, 3, 4], 'com "lvl": identifica o grau que já existia');
$eq($gv([$mk('A', 1, 1), $mk('Novo', 2, null)], $G4), [1, null], 'lvl null = grau novo');
$eq($throws(fn() => S::validateGrades([$mk('A', 1, 9)], $G4)), true, 'grau de origem inexistente: recusado');
$eq($throws(fn() => S::validateGrades([$mk('A', 1, 2), $mk('B', 2, 2)], $G4)), true, 'mesmo grau de origem duas vezes: recusado');
$eq(S::levelMap($G4, [1 => 1, 2 => 2, 3 => 3, 4 => 4]), [1 => 1, 2 => 2, 3 => 3, 4 => 4], 'nada muda');
$eq(S::levelMap($G4, [1 => 1, 2 => 3, 3 => 4]), [1 => 1, 3 => 2, 4 => 3, 2 => 1], 'remove o 2: o 2 vira 1; 3 e 4 sobem para 2 e 3');
$eq(S::levelMap($G4, [1 => 2, 2 => 3, 3 => 4]), [2 => 1, 3 => 2, 4 => 3, 1 => 1], 'remove o 1: quem era 1 fica no novo 1');
$eq(S::levelMap($G4, [1 => 1, 2 => 2]), [1 => 1, 2 => 2, 3 => 2, 4 => 2], 'remove os últimos: vão para o último que sobrou');
$eq(S::levelMap([1, 2], [1 => 1, 2 => null, 3 => 2]), [1 => 1, 2 => 3], 'grau novo no meio empurra o seguinte');

// ---- validação do catálogo
$acts = ['WIFI_DNS', 'REBOOT_ONU'];
$sk = static fn(array $o = []) => $o + ['label' => 'Wi-Fi', 'icon' => 'fa-wifi', 'metric' => 'action', 'actions' => ['WIFI_DNS'], 'base' => 5, 'minRate' => 50, 'color' => '#a78bfa', 'desc' => ''];
$c = S::validateCatalog([$sk()], $acts, ['sk-a']);
$eq($c[0]['actions'], ['WIFI_DNS'], 'regra por procedimento');
$eq($c[0]['id'], null, 'sem id conhecido: é nova');
$eq(S::validateCatalog([$sk(['id' => 'sk-a'])], $acts, ['sk-a'])[0]['id'], 'sk-a', 'id conhecido é mantido');
$eq(S::validateCatalog([$sk(['id' => 'sk-zzz'])], $acts, ['sk-a'])[0]['id'], null, 'id desconhecido não é aceito');
$eq(S::validateCatalog([$sk(['actions' => ['WIFI_DNS', 'FANTASMA', 'WIFI_DNS']])], $acts, [])[0]['actions'], ['WIFI_DNS'], 'procedimento inexistente e repetido saem');
$eq($throws(fn() => S::validateCatalog([$sk(['actions' => ['FANTASMA']])], $acts, [])), true, 'regra por procedimento sem procedimento válido: recusada');
$eq(S::validateCatalog([$sk(['metric' => 'manual', 'actions' => []])], $acts, [])[0]['metric'], 'manual', 'manual dispensa procedimentos');
$eq(S::validateCatalog([$sk(['metric' => 'xyz', 'actions' => []])], $acts, [])[0]['metric'], 'manual', 'regra desconhecida vira manual');
$eq(S::validateCatalog([$sk(['icon' => '<x>'])], $acts, [])[0]['icon'], 'fa-star', 'ícone inválido vira estrela');
$eq(S::validateCatalog([$sk(['color' => 'red'])], $acts, [])[0]['color'], '#38bdf8', 'cor inválida vira a padrão');
$eq($throws(fn() => S::validateCatalog([$sk(), $sk(['label' => 'WI-FI'])], $acts, [])), true, 'nome repetido: recusado');
$eq($throws(fn() => S::validateCatalog([$sk(['base' => 0])], $acts, [])), true, 'base zero: recusada');
$eq($throws(fn() => S::validateCatalog([$sk(['minRate' => 101])], $acts, [])), true, 'taxa acima de 100: recusada');
$eq($throws(fn() => S::validateCatalog(array_fill(0, 41, $sk()), $acts, [])), true, 'mais de 40 habilidades: recusado');
$eq($throws(fn() => S::validateCatalog('x', $acts, [])), true, 'lista inválida');

// ---- ranking dos administradores
$eq(A::defaultRules(), ['day' => 5, 'people' => 8, 'ops' => 3, 'sys' => 6], 'padrão de XP do ADM');
$eq(A::xpOf(['day' => 10, 'people' => 3, 'ops' => 20, 'sys' => 2], A::defaultRules()), 50 + 24 + 60 + 12, 'XP do ADM soma os grupos');
$eq(A::xpOf([], A::defaultRules()), 0, 'sem atividade: 0 XP');
$eq(A::normalizeRules(['day' => '7'])['day'], 7, 'texto numérico é aceito');
$eq(A::normalizeRules(['day' => -3])['day'], 5, 'leitura: inválido volta ao padrão');
$eq($throws(fn() => A::normalizeRules(['day' => -3], true)), true, 'gravação: negativo é recusado');
$eq($throws(fn() => A::normalizeRules(['day' => 0, 'people' => 0, 'ops' => 0, 'sys' => 0], true)), true, 'tudo zero é recusado');
$eq(A::cleanCategory('  Comando   Geral '), 'Comando Geral', 'categoria: espaços normalizados');
$eq($throws(fn() => A::cleanCategory('')), true, 'categoria vazia: recusada');
$eq($throws(fn() => A::cleanCategory(str_repeat('x', 41))), true, 'categoria longa: recusada');
// todos os eventos contados existem uma única vez (nenhum evento soma em dois grupos)
$all = array_merge(...array_values(A::GROUPS));
$eq(count($all), count(array_unique($all)), 'nenhum evento repetido entre os grupos');

echo $fail ? "\n$fail de $n verificações FALHARAM.\n" : "OK: $n verificações passaram.\n";
exit($fail ? 1 : 0);
