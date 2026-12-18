<?php
declare(strict_types=1);
// Teste das regras PURAS das missões e conquistas (sem banco, sem servidor):   php tests/missions.test.php
date_default_timezone_set('America/Campo_Grande');
require __DIR__ . '/../app/Http.php';   // declara também a HttpError
require __DIR__ . '/../app/Util.php';
require __DIR__ . '/../app/LevelUp.php';
require __DIR__ . '/../app/Missions.php';
use Rotina\Missions as M;
use Rotina\HttpError;

$fail = 0; $n = 0;
$eq = static function ($got, $want, string $msg) use (&$fail, &$n): void {
    $n++;
    if ($got !== $want) { $fail++; echo "FALHOU: $msg\n  obtido:   " . json_encode($got) . "\n  esperado: " . json_encode($want) . "\n"; }
};
$throws = static function (callable $fn): bool { try { $fn(); } catch (HttpError $e) { return true; } return false; };
$ok = ['name' => 'Centurião', 'descr' => 'Conclua 100.', 'icon' => '🛡️', 'metric' => 'done', 'target' => 100, 'rarity' => 'raro', 'title' => 'Centurião', 'track' => 'tec'];

// ---- validação
$v = M::validate($ok);
$eq([$v['name'], $v['metric'], $v['target'], $v['min_n'], $v['rarity'], $v['track'], $v['active']], ['Centurião', 'done', 100, 0, 'raro', 'tec', true], 'missão válida');
$eq(M::validate(['name' => 'X', 'metric' => 'done', 'target' => '25'] + $ok)['target'], 25, 'meta em texto numérico');
$eq(M::validate(['title' => ''] + $ok)['title'], 'Centurião', 'título vazio usa o nome');
$eq(M::validate(['title' => '', 'name' => str_repeat('n', 40)] + $ok)['title'], str_repeat('n', 30), 'título vazio com nome longo é cortado em 30');
$eq(M::validate(['icon' => ''] + $ok)['icon'], '🏆', 'ícone vazio vira 🏆');
$eq(M::validate(['name' => "  Duas   <b>palavras</b> "] + $ok)['name'], 'Duas b palavras /b', 'nome sem < > e espaços normalizados');
$eq(M::validate(['metric' => 'success_rate', 'target' => 80, 'min_n' => 30] + $ok)['min_n'], 30, 'taxa de sucesso guarda o mínimo');
$eq(M::validate(['metric' => 'done', 'min_n' => 99] + $ok)['min_n'], 0, 'métrica sem amostra ignora o mínimo');
$eq(M::validate(['metric' => 'tenure', 'track' => 'all'] + $ok)['track'], 'all', 'dias na equipe vale para todos');
$eq($throws(fn() => M::validate(['name' => ''] + $ok)), true, 'sem nome');
$eq($throws(fn() => M::validate(['name' => str_repeat('a', 41)] + $ok)), true, 'nome longo');
$eq($throws(fn() => M::validate(['descr' => str_repeat('a', 161)] + $ok)), true, 'descrição longa');
$eq($throws(fn() => M::validate(['icon' => 'abcdefghi'] + $ok)), true, 'ícone longo');
$eq($throws(fn() => M::validate(['title' => str_repeat('t', 31)] + $ok)), true, 'título longo');
$eq($throws(fn() => M::validate(['metric' => 'inventada'] + $ok)), true, 'métrica desconhecida');
$eq($throws(fn() => M::validate(['target' => 0] + $ok)), true, 'meta zero');
$eq($throws(fn() => M::validate(['target' => -5] + $ok)), true, 'meta negativa');
$eq($throws(fn() => M::validate(['target' => 1.5] + $ok)), true, 'meta decimal');
$eq($throws(fn() => M::validate(['metric' => 'success_rate', 'target' => 101] + $ok)), true, 'taxa acima de 100%');
$eq($throws(fn() => M::validate(['metric' => 'tma_minutes', 'target' => 601] + $ok)), true, 'TMA acima de 600 min');
$eq($throws(fn() => M::validate(['rarity' => 'mitico'] + $ok)), true, 'raridade inválida');
$eq($throws(fn() => M::validate(['track' => 'xyz'] + $ok)), true, 'trilha inválida');
$eq($throws(fn() => M::validate(['metric' => 'adm_ops', 'track' => 'tec'] + $ok)), true, 'métrica de ADM em trilha de técnico');
$eq($throws(fn() => M::validate(['metric' => 'done', 'track' => 'adm'] + $ok)), true, 'métrica de técnico em trilha de ADM');
$eq($throws(fn() => M::validate(['metric' => 'done', 'track' => 'all'] + $ok)), true, 'trilha "todos" só aceita métrica comum');
$eq($throws(fn() => M::validate(['active' => 'sim'] + $ok)), true, 'ligada precisa ser booleano');

// ---- compatibilidade métrica x trilha
$eq([M::metricFits('done', 'tec'), M::metricFits('done', 'adm'), M::metricFits('tenure', 'tec'), M::metricFits('tenure', 'adm'), M::metricFits('tenure', 'all'), M::metricFits('adm_xp', 'adm'), M::metricFits('x', 'tec')], [true, false, true, true, true, true, false], 'metricFits');

// ---- progresso
$eq(M::progress(37, 50, '>='), ['pct' => 74, 'done' => false], 'progresso parcial');
$eq(M::progress(50, 50, '>='), ['pct' => 100, 'done' => true], 'meta exata cumpre');
$eq(M::progress(80, 50, '>='), ['pct' => 100, 'done' => true], 'passou da meta');
$eq(M::progress(0, 50, '>='), ['pct' => 0, 'done' => false], 'zero');
$eq(M::progress(null, 50, '>='), ['pct' => 0, 'done' => false], 'sem dado');
$eq(M::progress(90.0, 80, '>=', 30, 10), ['pct' => 99, 'done' => false], 'taxa alta mas sem amostra mínima: nunca 100%');
$eq(M::progress(90.0, 80, '>=', 30, 30), ['pct' => 100, 'done' => true], 'taxa alta com amostra mínima');
$eq(M::progress(8.5, 10, '<=', 30, 40), ['pct' => 100, 'done' => true], 'TMA menor que a meta cumpre');
$eq(M::progress(10.0, 10, '<=', 30, 40), ['pct' => 100, 'done' => true], 'TMA igual à meta cumpre');
$eq(M::progress(20.0, 10, '<=', 30, 40), ['pct' => 50, 'done' => false], 'TMA maior: progresso inverso');
$eq(M::progress(5.0, 10, '<=', 30, 5), ['pct' => 99, 'done' => false], 'TMA bom mas poucos atendimentos medidos');
$eq(M::progress(0.0, 10, '<=', 0, 0), ['pct' => 100, 'done' => true], 'TMA zero não divide por zero');

// ---- sequência de dias
$eq(M::bestStreak([]), 0, 'sem dias');
$eq(M::bestStreak(['2026-12-01']), 1, 'um dia');
$eq(M::bestStreak(['2026-12-01', '2026-12-02', '2026-12-03']), 3, 'três seguidos');
$eq(M::bestStreak(['2026-12-05', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']), 5, 'fora de ordem');
$eq(M::bestStreak(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06']), 3, 'a maior de duas sequências');
$eq(M::bestStreak(['2026-12-01', '2026-12-01', '2026-12-02']), 2, 'dia repetido não conta duas vezes');
$eq(M::bestStreak(['2026-10-31', '2026-11-01']), 2, 'virada de mês');
$eq(M::bestStreak(['2026-12-31', '2027-01-01']), 2, 'virada de ano');
$eq(M::bestStreak(['2026-03-07', '2026-03-09']), 1, 'pular um dia quebra a sequência');

// ---- catálogo
$eq(count(M::metricCatalog()), count(M::METRICS), 'catálogo de métricas completo');
$eq(M::metricCatalog()['tma_minutes']['cmp'], '<=', 'TMA: menor é melhor');
$bad = array_filter(M::METRICS, static fn($m) => !in_array($m[4], ['tec', 'adm', 'both'], true) || !in_array($m[2], ['>=', '<='], true));
$eq(count($bad), 0, 'toda métrica declara trilha e comparação válidas');

echo $fail ? "\n$fail de $n verificações FALHARAM.\n" : "OK: $n verificações passaram.\n";
exit($fail ? 1 : 0);
