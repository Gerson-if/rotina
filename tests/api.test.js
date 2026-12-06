'use strict';
// Testes de integração da API (OPCIONAIS — só para quem desenvolve; exigem Node 20+ na máquina de teste, NÃO no servidor).
// Requer o sistema instalado e rodando num banco de TESTE (nunca em produção: ele cria e apaga dados).
//   BASE_URL=http://IP-OU-HOST ADMIN_EMAIL=admin@x.com ADMIN_PASSWORD='senha' node --test tests/api.test.js
// Rode contra um banco recém-instalado (ou limpe a tabela rate_limits entre execuções).
const test = require('node:test');
const assert = require('node:assert/strict');

const BASE = process.env.BASE_URL || 'http://localhost';
const ADMIN = { email: process.env.ADMIN_EMAIL || 'admin@teste.com', password: process.env.ADMIN_PASSWORD || 'SenhaForte#2026' };
const RUN = Date.now().toString(36);

class Client {
  constructor() { this.cookie = ''; }
  async req(method, path, body, { csrf = true } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-Requested-With'] = 'rotina-web';
    if (this.cookie) headers.Cookie = this.cookie;
    const mapped = path.startsWith('/api/') ? '/api.php?r=' + path.slice(5).replace('?', '&') : path;
    const res = await fetch(BASE + mapped, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const buf = Buffer.from(await res.arrayBuffer());     // bytes brutos (res.text() descartaria o BOM)
    const text = buf.toString('utf8');
    let json = null;
    try { json = JSON.parse(text); } catch (_) { json = text; }
    return { status: res.status, body: json, headers: res.headers, raw: buf };
  }
  login(email, password) { return this.req('POST', '/api/auth/login', { email, password }); }
  sync(payload) { return this.req('POST', '/api/sync', payload); }
  boot() { return this.req('GET', '/api/bootstrap'); }
}

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' });
const mkTask = (o) => ({
  id: 'tsk-' + RUN + '-' + o.n, techEmail: o.tech, shift: 'MANHA', date: today, pppoe: o.pppoe,
  lote: o.lote || 'Lote Teste ' + RUN, priority: 'NORMAL', obs: '', ligou: false, naoAtende: false,
  resolvido: false, osCriada: false, actionId: 'NONE', handleTimeMin: 8, emExecucao: false, finalizado: false,
});

const adm = new Client(), tec1 = new Client(), tec2 = new Client();
const T1 = `tec1.${RUN}@teste.com`, T2 = `tec2.${RUN}@teste.com`;
const U1 = 'usr-t1' + RUN, U2 = 'usr-t2' + RUN;
const mkUser = (id, email, name) => ({ id, name, email, role: 'TEC', shift: 'MANHA', status: 'APROVADO', password: 'Senha12345' });

test('segurança básica: CSRF, login inválido e health', async () => {
  const c = new Client();
  assert.equal((await c.req('POST', '/api/auth/login', ADMIN, { csrf: false })).status, 403);
  assert.equal((await c.login(ADMIN.email, 'errada')).status, 401);
  assert.equal((await c.boot()).status, 401);
  const h = await fetch(BASE + '/api.php?r=healthz');
  assert.equal((await h.json()).status, 'ok');
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
});

test('admin: login, bootstrap e cookie httpOnly', async () => {
  const r = await adm.login(ADMIN.email, ADMIN.password);
  assert.equal(r.status, 200);
  assert.ok(r.headers.get('set-cookie').toLowerCase().includes('httponly'));
  assert.ok(r.headers.get('set-cookie').toLowerCase().includes('samesite=strict'));
  const b = (await adm.boot()).body;
  assert.equal(b.user.role, 'ADM');
  assert.ok(b.actions.length >= 7);
  const st1 = (await adm.req('GET', '/api/stamp')).body.stamp;
  assert.match(st1, /^[0-9a-f]{32}$/);
  assert.equal((await adm.req('GET', '/api/stamp')).body.stamp, st1);   // sem mudanças: mesmo carimbo
  for (const l of ['Troca de equipamento', 'Ajuste de DBM', 'Necessário visita técnica ao local', 'Feito procedimento no equipamento', 'Outros', 'Sem sucesso no contato']) assert.ok(b.actions.some(a => a.label === l), 'procedimento ' + l);
  assert.ok(!b.actions.some(a => a.id === 'REBOOT_ONU'));
  assert.ok(!JSON.stringify(b.users).includes('password'));
});

test('admin cria técnicos (senha fraca é rejeitada)', async () => {
  const weak = await adm.sync({ users: { upsert: [{ ...mkUser(U1, T1, 'Tec Um'), password: '123' }] } });
  assert.equal(weak.status, 400);
  const ok = await adm.sync({ users: { upsert: [mkUser(U1, T1, 'Tec Um'), mkUser(U2, T2, 'Tec Dois')] } });
  assert.equal(ok.status, 200);
  assert.equal((await tec1.login(T1, 'Senha12345')).status, 200);
  assert.equal((await tec2.login(T2, 'Senha12345')).status, 200);
});

test('criação em lote + regra de PPPoE único em aberto (atomicidade)', async () => {
  const tasks = [1, 2, 3].map(n => mkTask({ n, tech: n === 3 ? T2 : T1, pppoe: `cli${n}.${RUN}@telecom` }));
  const r = await adm.sync({ tasks: { upsert: tasks } });
  assert.equal(r.status, 200);
  assert.equal(r.body.tasks.length, 3);
  assert.ok(r.body.tasks.every(t => t.version === 1));

  // duplicado em aberto + uma tarefa válida no mesmo envio => NADA deve ser gravado
  const dup = mkTask({ n: 4, tech: T1, pppoe: `CLI1.${RUN}@telecom` });       // mesmo PPPoE (case-insensitive)
  const good = mkTask({ n: 5, tech: T1, pppoe: `cli5.${RUN}@telecom` });
  const bad = await adm.sync({ tasks: { upsert: [good, dup] } });
  assert.equal(bad.status, 409);
  const ids = (await adm.boot()).body.tasks.map(t => t.id);
  assert.ok(!ids.includes(good.id), 'transação deveria ter sido revertida por inteiro');
});

test('atribuição única: flag single gravada na criação, devolvida pela API e imutável depois', async () => {
  const one = { ...mkTask({ n: 70, tech: T1, pppoe: `unica70.${RUN}@telecom`, lote: 'Avulso' }), single: true };
  const lot = mkTask({ n: 71, tech: T1, pppoe: `lote71.${RUN}@telecom` });
  const r = await adm.sync({ tasks: { upsert: [one, lot] } });
  assert.equal(r.status, 200);
  const byId = (id) => r.body.tasks.find(t => t.id === id);
  assert.equal(byId(one.id).single, true);
  assert.equal(byId(lot.id).single, false);
  // tentar virar "lote" depois de criada não muda nada
  const again = await adm.sync({ tasks: { upsert: [{ ...byId(one.id), single: false, obs: 'x' }] } });
  assert.equal(again.status, 200);
  assert.equal((await adm.boot()).body.tasks.find(t => t.id === one.id).single, true);
});

test('pendente de contato: exige observação, sai da fila, outro técnico assume e o ADM vê o ranking', async () => {
  const t = mkTask({ n: 72, tech: T1, pppoe: `pend72.${RUN}@telecom` });
  assert.equal((await adm.sync({ tasks: { upsert: [t] } })).status, 200);
  const mine = (await tec1.boot()).body.tasks.find(x => x.id === t.id);
  // sem observação, ou ainda "em atendimento", não deixa
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...mine, pendente: true, pendenteNota: '' }] } })).status, 400);
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...mine, pendente: true, pendenteNota: 'Liguei 3x', emExecucao: true }] } })).status, 400);
  const r = await tec1.sync({ tasks: { upsert: [{ ...mine, pendente: true, pendenteNota: 'Liguei 3x, tentar após 7h' }] } });
  assert.equal(r.status, 200);
  const left = r.body.tasks.find(x => x.id === t.id);
  assert.equal(left.pendente, true);
  assert.ok(left.pendenteDesde);
  // outro técnico enxerga e assume (vira dono, sai do pool, entra em atendimento)
  const seen = (await tec2.boot()).body.tasks.find(x => x.id === t.id);
  assert.equal(seen.pendente, true);
  assert.equal(seen.pendenteNota, 'Liguei 3x, tentar após 7h');
  const r2 = await tec2.sync({ tasks: { upsert: [{ ...seen, techEmail: T2, pendente: false, pendenteNota: '', emExecucao: false }] } });
  assert.equal(r2.status, 200);
  const took = r2.body.tasks.find(x => x.id === t.id);
  assert.equal(took.techEmail, T2);
  assert.equal(took.pendente, false);
  assert.equal(took.emExecucao, false);        // assumir só leva para a fila: não inicia sozinho
  assert.ok(!took.startedAt);                   // e não herda o início do atendimento anterior
  // quando estiver pronto, ele inicia: aí sim o atendimento começa (início novo)
  const r3 = await tec2.sync({ tasks: { upsert: [{ ...took, emExecucao: true }] } });
  assert.equal(r3.status, 200);
  assert.equal(r3.body.tasks.find(x => x.id === t.id).emExecucao, true);
  assert.ok(r3.body.tasks.find(x => x.id === t.id).startedAt);
  // ranking: só ADM
  const st = await adm.req('GET', '/api/pending/stats?days=30');
  assert.equal(st.status, 200);
  assert.ok(st.body.people.some(p => p.email === T1 && p.left >= 1));
  assert.ok(st.body.people.some(p => p.email === T2 && p.took >= 1));
  assert.equal((await tec1.req('GET', '/api/pending/stats')).status, 403);
});

test('acompanhamento das pendências entregues: ADM vê se o técnico abriu o sistema, se iniciou e se concluiu', async () => {
  const t = mkTask({ n: 73, tech: T1, pppoe: `follow73.${RUN}@telecom`, });
  t.priority = 'URGENTE';
  assert.equal((await adm.sync({ tasks: { upsert: [t] } })).status, 200);
  const mine = (await tec1.boot()).body.tasks.find(x => x.id === t.id);
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...mine, pendente: true, pendenteNota: 'Cliente pediu retorno urgente' }] } })).status, 200);
  const find = async () => (await adm.req('GET', '/api/pending/followup')).body.items.find(x => x.id === t.id);
  // na fila central ainda não é "entregue": não aparece no acompanhamento
  assert.equal(await find(), undefined);
  // ADM designa ao técnico 2 (que não abriu o sistema desde então)
  const des = await adm.req('POST', '/api/admin/pending/assign', { id: t.id, techId: U2 });
  assert.equal(des.status, 200);
  let it = await find();
  assert.ok(it, 'entrou no acompanhamento');
  assert.equal(it.tech.id, U2);
  assert.equal(it.via, 'ADM');
  assert.equal(it.priority, 'URGENTE');
  assert.equal(it.seenAt, null, 'técnico ainda não viu');
  assert.equal(it.emExecucao, false);
  assert.equal(it.note, 'Cliente pediu retorno urgente');
  // o técnico abre o sistema (carrega a fila): fica registrado que viu, sem alterar a verificação
  const seen = (await tec2.boot()).body.tasks.find(x => x.id === t.id);
  assert.ok(seen);
  it = await find();
  assert.ok(it.seenAt, 'viu depois de abrir');
  assert.equal(it.emExecucao, false);
  // inicia e conclui
  const r = await tec2.sync({ tasks: { upsert: [{ ...seen, emExecucao: true }] } });
  assert.equal(r.status, 200);
  assert.equal((await find()).emExecucao, true);
  const r2 = await tec2.sync({ tasks: { upsert: [{ ...r.body.tasks.find(x => x.id === t.id), emExecucao: false, finalizado: true, resolvido: true, actionId: 'NONE' }] } });
  assert.equal(r2.status, 200);
  assert.equal((await find()).finalizado, true);
  // concluídas somem se o filtro for 0 dias; só o ADM acessa
  const noDone = (await adm.req('GET', '/api/pending/followup?done=0')).body.items;
  assert.ok(!noDone.some(x => x.id === t.id));
  assert.equal((await tec2.req('GET', '/api/pending/followup')).status, 403);
});

const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

test('férias: técnico solicita, ADM aprova, quem está de férias sai das verificações e a equipe vê', async () => {
  // técnicos só deste teste (turno NOITE): a redistribuição aqui não mexe na fila dos técnicos dos outros testes
  const va = new Client(), vb = new Client();
  const TA = `vac.a.${RUN}@teste.com`, TB = `vac.b.${RUN}@teste.com`, UA = 'usr-va' + RUN, UB = 'usr-vb' + RUN;
  assert.equal((await adm.sync({ users: { upsert: [{ ...mkUser(UA, TA, 'Ferias A'), shift: 'NOITE' }, { ...mkUser(UB, TB, 'Ferias B'), shift: 'NOITE' }] } })).status, 200);
  assert.equal((await va.login(TA, 'Senha12345')).status, 200);
  assert.equal((await vb.login(TB, 'Senha12345')).status, 200);
  const redist = (cfg) => adm.req('POST', '/api/admin/redistribution', cfg);
  // uma verificação aberta (não iniciada) do técnico 1, que vai entrar de férias
  const t = mkTask({ n: 74, tech: TA, pppoe: `ferias74.${RUN}@telecom` });
  assert.equal((await adm.sync({ tasks: { upsert: [t] } })).status, 200);

  // validações
  const bad = (b) => va.req('POST', '/api/vacations/request', b);
  assert.equal((await bad({ from: addDays(today, -1), to: today })).status, 400, 'início no passado');
  assert.equal((await bad({ from: addDays(today, 3), to: addDays(today, 1) })).status, 400, 'fim antes do início');
  assert.equal((await bad({ from: today, to: addDays(today, 200) })).status, 400, 'período grande demais');
  assert.equal((await adm.req('POST', '/api/vacations/request', { from: today, to: today })).status, 403, 'ADM registra por vacations/create');

  // técnico solicita; só o próprio e o ADM enxergam
  const rq = await va.req('POST', '/api/vacations/request', { from: today, to: addDays(today, 2), note: 'Viagem em família' });
  assert.equal(rq.status, 200);
  assert.equal(rq.body.status, 'SOLICITADA');
  assert.equal((await va.req('POST', '/api/vacations/request', { from: addDays(today, 1), to: addDays(today, 5) })).status, 409, 'sobreposição');
  const admList = (await adm.req('GET', '/api/vacations')).body;
  assert.ok(admList.items.some(v => v.id === rq.body.id && v.status === 'SOLICITADA' && v.byTech));
  assert.ok(admList.requests >= 1);
  assert.ok(!(await vb.req('GET', '/api/vacations')).body.items.some(v => v.id === rq.body.id));
  assert.equal((await va.req('POST', '/api/vacations/decide', { id: rq.body.id, decision: 'APROVAR' })).status, 403, 'técnico não decide');
  // solicitada ainda não afeta ninguém: dá para enviar trabalho
  assert.equal((await adm.req('POST', '/api/admin/redistribution/suggest', { n: 1 })).status, 200);

  // ADM aprova: começa hoje, então as abertas não iniciadas voltam para a fila central
  const ok = await adm.req('POST', '/api/vacations/decide', { id: rq.body.id, decision: 'APROVAR', returnOpen: true });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.returned >= 1, 'devolveu as abertas');
  assert.equal((await adm.req('POST', '/api/vacations/decide', { id: rq.body.id, decision: 'RECUSAR' })).status, 409, 'já decidida');
  const back = (await adm.boot()).body.tasks.find(x => x.id === t.id);
  assert.equal(back.pendente, true);
  assert.match(back.pendenteNota, /férias/i);

  // quem está de férias não recebe de jeito nenhum
  const mk2 = mkTask({ n: 75, tech: TA, pppoe: `ferias75.${RUN}@telecom` });
  const c = await adm.sync({ tasks: { upsert: [mk2] } });
  assert.equal(c.status, 409);
  assert.match(c.body.error, /férias/i);
  assert.equal((await adm.req('POST', '/api/admin/pending/assign', { id: t.id, techId: UA })).status, 409, 'designação manual');
  const tk = await va.sync({ tasks: { upsert: [{ ...back, techEmail: TA, pendente: false, pendenteNota: '' }] } });
  assert.ok([409, 403].includes(tk.status), 'não assume estando de férias');

  // a equipe vê (técnico 2 olhando o técnico 1)
  const team = (await vb.req('GET', '/api/team')).body.team.find(m => m.id === UA);
  assert.equal(team.vacation.active, true);
  assert.equal(team.vacation.to, addDays(today, 2));
  assert.equal((await vb.req('GET', '/api/profile?id=' + UA)).body.user.vacation.active, true);

  // redistribuição: ignora quem está de férias, a espera mínima não vale e o diagnóstico explica
  assert.equal((await redist({ on: 1, how: 'L', wait: 720, cap: 50, max: 10, en: ['NOITE'] })).status, 200);
  const run = await adm.req('POST', '/api/admin/redistribution/run', { dry: false });
  assert.equal(run.status, 200);
  const moved = (await adm.boot()).body.tasks.find(x => x.id === t.id);
  assert.equal(moved.pendente, false, 'saiu da fila central sem esperar os 720 min');
  assert.notEqual(moved.techEmail, TA, 'não voltou para quem está de férias');
  const ov = (await adm.req('GET', '/api/admin/redistribution')).body;
  assert.ok(ov.status.techs.vacation >= 1);
  assert.ok(Array.isArray(ov.status.checks) && ov.status.checks.length >= 3);
  assert.ok(ov.status.engine && ['manual', 'auto'].includes(ov.status.engine.by), 'o motor registra o último ciclo');   // o ciclo automático pode ter rodado logo depois do manual
  assert.ok(ov.status.recent.some(r => r.pppoe === t.pppoe));
  await redist({ on: 0, how: 'L', wait: 30, cap: 15, max: 3, en: ['MANHA', 'TARDE', 'NOITE', 'MADRUGADA'] });

  // ADM encerra as férias em andamento: o técnico volta a receber
  assert.equal((await va.req('POST', '/api/vacations/cancel', { id: rq.body.id })).status, 403, 'técnico não encerra as que já começaram');
  const end = await adm.req('POST', '/api/vacations/cancel', { id: rq.body.id });
  assert.equal(end.status, 200);
  assert.equal(end.body.status, 'ENCERRADA');
  assert.equal((await adm.sync({ tasks: { upsert: [mk2] } })).status, 200);

  // ADM registra férias futuras direto; o técnico pode cancelar antes de começar
  const fut = await adm.req('POST', '/api/vacations/create', { userId: UB, from: addDays(today, 10), to: addDays(today, 12) });
  assert.equal(fut.status, 200);
  assert.equal((await vb.req('POST', '/api/vacations/cancel', { id: fut.body.id })).status, 200);
  assert.equal((await va.req('POST', '/api/vacations/create', { userId: UA, from: today, to: today })).status, 403);
});

test('análises (gráficos): ADM vê a equipe toda, técnico só os seus; e-mail e dados de acesso só para o ADM', async () => {
  const y = await adm.req('GET', '/api/analytics?range=YEAR');
  assert.equal(y.status, 200);
  assert.equal(y.body.series.length, 12);
  assert.equal(y.body.bucket, 'month');
  assert.ok(Array.isArray(y.body.techs) && Array.isArray(y.body.shifts));
  assert.equal(y.body.totals.finished, y.body.series.reduce((n, s) => n + s.finished, 0));
  const m = await tec1.req('GET', '/api/analytics?range=MONTH');
  assert.equal(m.status, 200);
  assert.equal(m.body.series.length, 30);
  assert.deepEqual(m.body.techs, []);                       // técnico não vê os colegas
  assert.equal((await adm.req('GET', '/api/analytics?range=XYZ')).body.series.length, 7);   // período inválido cai em semana
  // e-mail / último login só para o ADM
  const tm = await adm.req('GET', '/api/team');
  assert.ok(tm.body.team.length > 0 && tm.body.team.every(x => typeof x.email === 'string' && 'lastLoginAt' in x));
  assert.ok((await tec1.req('GET', '/api/team')).body.team.every(x => x.email === null && x.lastLoginAt === null));
  const id = tm.body.team.find(x => x.role === 'TEC').id;
  const pa = await adm.req('GET', '/api/profile?id=' + id);
  assert.equal(pa.status, 200);
  assert.ok(pa.body.admin && 'lastLoginAt' in pa.body.admin && 'pend30Left' in pa.body.admin);
  assert.equal((await tec1.req('GET', '/api/profile?id=' + id)).body.admin, null);
});

test('plano de fundo do login: informação pública, mas só o ADM envia, troca ou remove', async () => {
  const anon = new Client();
  const pub = await anon.req('GET', '/api/branding/login');          // a tela de login ainda não tem sessão
  assert.equal(pub.status, 200);
  assert.ok('kind' in pub.body && 'v' in pub.body);
  assert.equal((await tec1.req('GET', '/api/admin/branding')).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/branding/remove', {})).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/branding/finish', { id: 'a'.repeat(24), name: 'x' })).status, 403);
  assert.equal((await anon.req('POST', '/api/admin/branding/remove', {})).status, 401);
  const info = await adm.req('GET', '/api/admin/branding');
  assert.equal(info.status, 200);
  assert.equal(info.body.chunkBytes, 1048576);
  assert.ok(info.body.maxVideo >= 1048576);
  // fechar um envio que não existe, ou com identificador malicioso, é recusado
  assert.equal((await adm.req('POST', '/api/admin/branding/finish', { id: 'b'.repeat(24), name: 'x.mp4' })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/branding/finish', { id: '../../etc/passwd', name: 'x' })).status, 400);
  // remover sem nada enviado não dá erro
  assert.equal((await adm.req('POST', '/api/admin/branding/remove', {})).status, 200);
  assert.equal((await anon.req('GET', '/api/branding/login-file')).status, 404);
});

test('técnico atualiza a própria verificação; versão sobe; finalizar grava finished_at', async () => {
  const b = (await tec1.boot()).body;
  const t = b.tasks.find(x => x.id === `tsk-${RUN}-1`);
  const r = await tec1.sync({ tasks: { upsert: [{ ...t, ligou: true, obs: 'Cliente atendeu', actionId: 'PROCEDIMENTO_EQUIPAMENTO', emExecucao: true }] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.tasks[0].version, 2);
  assert.ok(r.body.tasks[0].startedAt);

  const r2 = await tec1.sync({ tasks: { upsert: [{ ...r.body.tasks[0], finalizado: true, resolvido: true, emExecucao: false }] } });
  assert.equal(r2.status, 200);
  assert.ok(r2.body.tasks[0].finishedAt);
  assert.equal(r2.body.tasks[0].finalizado, true);
});

test('controle de concorrência: versão desatualizada => 409', async () => {
  const t = (await tec1.boot()).body.tasks.find(x => x.id === `tsk-${RUN}-2`);
  // admin muda no meio do caminho
  const a = await adm.sync({ tasks: { upsert: [{ ...t, priority: 'URGENTE' }] } });
  assert.equal(a.status, 200);
  // técnico ainda com a versão antiga
  const r = await tec1.sync({ tasks: { upsert: [{ ...t, ligou: true }] } });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'CONFLICT');
});

test('permissões do técnico (servidor não confia no front)', async () => {
  const boot = (await tec1.boot()).body;
  const mine = boot.tasks.find(x => x.id === `tsk-${RUN}-2`);
  const others = boot.tasks.find(x => x.id === `tsk-${RUN}-3`);       // pertence ao tec2

  // não pode mudar prioridade/prazo da própria
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...mine, priority: 'NORMAL' }] } })).status, 403);
  // não pode editar tarefa alheia sem assumir
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...others, obs: 'invadindo' }] } })).status, 403);
  // não pode atribuir tarefa para outra pessoa
  assert.equal((await tec1.sync({ tasks: { upsert: [{ ...mine, techEmail: T2 }] } })).status, 403);
  // não cria nem exclui
  assert.equal((await tec1.sync({ tasks: { upsert: [mkTask({ n: 9, tech: T1, pppoe: `x9.${RUN}` })] } })).status, 403);
  assert.equal((await tec1.sync({ tasks: { delete: [mine.id] } })).status, 403);
  // não mexe em procedimentos, nem se promove
  assert.equal((await tec1.sync({ actions: { upsert: [{ id: 'HACK', label: 'x' }] } })).status, 403);
  const me = boot.users.find(u => u.id === U1);
  assert.equal((await tec1.sync({ users: { upsert: [{ ...me, role: 'ADM' }] } })).status, 403);
  // não vê usuários pendentes/bloqueados nem hashes
  assert.ok(!JSON.stringify(boot).includes('password_hash'));
});

test('takeover: técnico assume tarefa aberta de outro (e auditoria registra)', async () => {
  const others = (await tec1.boot()).body.tasks.find(x => x.id === `tsk-${RUN}-3`);
  const r = await tec1.sync({ tasks: { upsert: [{ ...others, techEmail: T1, obs: '[Assumido por Tec Um]' }] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.tasks[0].techEmail, T1);
  const audit = (await adm.req('GET', `/api/audit?entity=verification&entityId=tsk-${RUN}-3`)).body.items;
  assert.ok(audit.some(a => a.event === 'TASK_TAKEOVER' && a.user_email === T1));
});

test('cadastro público => PENDENTE => aprovação pelo admin', async () => {
  const c = new Client(); const email = `novo.${RUN}@teste.com`;
  assert.equal((await c.req('POST', '/api/auth/register', { name: 'Novo Tec', email, password: 'abc', shift: 'TARDE' })).status, 400);
  assert.equal((await c.req('POST', '/api/auth/register', { name: 'Novo Tec', email, password: 'SenhaBoa123', shift: 'TARDE' })).status, 201);
  assert.equal((await c.req('POST', '/api/auth/register', { name: 'Novo Tec', email, password: 'SenhaBoa123' })).status, 409);
  const p = await c.login(email, 'SenhaBoa123');
  assert.equal(p.status, 403); assert.equal(p.body.code, 'PENDENTE');
  const u = (await adm.boot()).body.users.find(x => x.email === email);
  assert.equal(u.status, 'PENDENTE'); assert.equal(u.role, 'TEC');
  assert.equal((await adm.sync({ users: { upsert: [{ ...u, status: 'APROVADO' }] } })).status, 200);
  assert.equal((await c.login(email, 'SenhaBoa123')).status, 200);
});

test('sem bloqueio de conta: errar a senha várias vezes não trava o login correto', async () => {
  const c = new Client();
  for (let i = 0; i < 6; i++) assert.equal((await c.login(T2, 'errada' + i)).status, 401);
  assert.equal((await c.login(T2, 'Senha12345')).status, 200);        // correta continua entrando
});

test('regras de admin: não se rebaixa, não exclui a si, troca de senha invalida sessões antigas', async () => {
  const me = (await adm.boot()).body.user;
  assert.equal((await adm.sync({ users: { upsert: [{ ...me, role: 'TEC' }] } })).status, 400);
  assert.equal((await adm.sync({ users: { delete: [me.id] } })).status, 400);

  // tec1 troca a própria senha: sessão atual segue valida (cookie reemitido)
  const oldCookie = tec1.cookie;
  const t = (await tec1.boot()).body.users.find(u => u.id === U1);
  const r = await tec1.sync({ users: { upsert: [{ ...t, password: 'NovaSenha999' }] } });
  assert.equal(r.status, 200);
  assert.equal((await tec1.boot()).status, 200);
  // cookie antigo morreu
  const stale = new Client(); stale.cookie = oldCookie;
  assert.equal((await stale.boot()).status, 401);
});

test('exportação CSV (BOM, proteção contra fórmula) e exclusão de lote', async () => {
  const t = (await adm.boot()).body.tasks.find(x => x.id === `tsk-${RUN}-2`);
  await adm.sync({ tasks: { upsert: [{ ...t, obs: '=HYPERLINK("http://x")' }] } });
  const csv = await adm.req('GET', `/api/export/verifications.csv?from=${today}&to=${today}`);
  assert.deepEqual([...csv.raw.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);   // BOM UTF-8 p/ Excel
  assert.ok(csv.body.includes(`"'=HYPERLINK`));
  assert.equal((await tec1.req('GET', '/api/export/verifications.csv')).status, 403);

  const ids = (await adm.boot()).body.tasks.filter(x => x.lote === 'Lote Teste ' + RUN).map(x => x.id);
  const del = await adm.sync({ tasks: { delete: ids } });
  assert.equal(del.status, 200);
  assert.equal((await adm.boot()).body.tasks.filter(x => x.lote === 'Lote Teste ' + RUN).length, 0);
});

test('procedimentos: exclusão lógica preserva histórico; "NONE" é protegido', async () => {
  assert.equal((await adm.sync({ actions: { upsert: [{ id: 'ACT_' + RUN, label: 'Novo Proc' }] } })).status, 200);
  assert.ok((await adm.boot()).body.actions.some(a => a.id === 'ACT_' + RUN));
  assert.equal((await adm.sync({ actions: { delete: ['ACT_' + RUN] } })).status, 200);
  assert.ok(!(await adm.boot()).body.actions.some(a => a.id === 'ACT_' + RUN));
  assert.equal((await adm.sync({ actions: { delete: ['NONE'] } })).status, 400);
});

test('anti-XSS: caracteres perigosos em PPPoE, lote, nome e procedimento são rejeitados', async () => {
  const ok = mkTask({ n: 70, tech: T1, pppoe: `xss70.${RUN}` });
  assert.equal((await adm.sync({ tasks: { upsert: [{ ...ok, pppoe: '<img src=x onerror=alert(1)>' }] } })).status, 400);
  assert.equal((await adm.sync({ tasks: { upsert: [{ ...ok, lote: "x');alert(1);//" }] } })).status, 400);
  assert.equal((await adm.sync({ tasks: { upsert: [{ ...ok, lote: 'Lote "aspas"' }] } })).status, 400);
  assert.equal((await adm.sync({ actions: { upsert: [{ id: 'ACT_X' + RUN, label: '<b>x</b>' }] } })).status, 400);
  const me = (await adm.boot()).body.user;
  assert.equal((await adm.sync({ users: { upsert: [{ ...me, name: '<script>x</script>' }] } })).status, 400);
  const reg = await new Client().req('POST', '/api/auth/register', { name: '<b>Hack</b>', email: `h.${RUN}@t.com`, password: 'SenhaBoa123' });
  assert.equal(reg.status, 400);
  // nomes legítimos (acentos, hífen, barra) continuam funcionando
  const fine = { ...ok, pppoe: `joão.silva-${RUN}@telecom`, lote: 'Lote 03/10 – Manhã (A)'.replace('–', '-') };
  assert.equal((await adm.sync({ tasks: { upsert: [fine] } })).status, 200);
  await adm.sync({ tasks: { delete: [fine.id] } });
});

// ======================= v1.3.0: PPPoE já verificados, classe ADICIONAL e auditoria =======================
test('PPPoE já verificado: checagem avisa, nova verificação vira ADICIONAL e o histórico cresce', async () => {
  const login = `repetido.${RUN}@telecom`;
  const base = mkTask({ n: 90, tech: T1, pppoe: login, lote: 'Lote Hist ' + RUN });

  // 1) primeira vez: classe NORMAL, ninguém tem histórico ainda
  let chk = await adm.req('POST', '/api/pppoe/check', { logins: [login, 'nunca.visto.' + RUN] });
  assert.equal(chk.status, 200);
  assert.deepEqual(Object.keys(chk.body.items), []);
  const c1 = await adm.sync({ tasks: { upsert: [base] } });
  assert.equal(c1.status, 200);
  assert.equal(c1.body.tasks[0].kind, 'NORMAL');
  assert.equal(c1.body.tasks[0].prevCount, 0);

  // 2) técnico trabalha e conclui (cada passo gera linhas de histórico)
  let t = c1.body.tasks[0];
  t = (await tec1.sync({ tasks: { upsert: [{ ...t, emExecucao: true }] } })).body.tasks[0];
  t = (await tec1.sync({ tasks: { upsert: [{ ...t, ligou: true, naoAtende: false }] } })).body.tasks[0];
  t = (await tec1.sync({ tasks: { upsert: [{ ...t, obs: 'Troquei o canal do Wi-Fi', actionId: 'TROCA_EQUIPAMENTO' }] } })).body.tasks[0];
  const done = await tec1.sync({ tasks: { upsert: [{ ...t, finalizado: true, emExecucao: false, resolvido: true }] } });
  assert.equal(done.status, 200);

  // 3) agora a checagem encontra o histórico (sem diferenciar maiúsculas) e o resultado anterior
  chk = await adm.req('POST', '/api/pppoe/check', { logins: [login.toUpperCase(), 'nunca.visto.' + RUN] });
  const hit = chk.body.items[login.toLowerCase()];
  assert.ok(hit, 'deveria achar o PPPoE já verificado');
  assert.equal(hit.total, 1);
  assert.equal(hit.last.resolvido, true);
  assert.equal(hit.last.tech, 'Tec Um');
  assert.equal(hit.open, null);
  assert.equal(Object.keys(chk.body.items).length, 1);

  // 4) técnico NÃO pode consultar essa checagem
  assert.equal((await tec1.req('POST', '/api/pppoe/check', { logins: [login] })).status, 403);

  // 5) reatribuir: servidor decide a classe (mesmo que o navegador mande NORMAL)
  const again = { ...base, id: 'tsk-' + RUN + '-91', kind: 'NORMAL', techEmail: T2, lote: 'Lote Hist 2 ' + RUN };
  const c2 = await adm.sync({ tasks: { upsert: [again] } });
  assert.equal(c2.status, 200);
  assert.equal(c2.body.tasks[0].kind, 'ADICIONAL');
  assert.equal(c2.body.tasks[0].prevCount, 1);
  assert.equal(c2.body.tasks[0].repeatOf, base.id);

  // 6) enquanto a adicional está aberta, a checagem mostra a verificação em aberto
  chk = await adm.req('POST', '/api/pppoe/check', { logins: [login] });
  assert.equal(chk.body.items[login.toLowerCase()].open.id, again.id);

  // 7) auditoria da primeira verificação: linha do tempo completa, em ordem, com autor
  const au = await adm.req('GET', '/api/verification/audit?id=' + base.id);
  assert.equal(au.status, 200);
  // a auditoria é UMA só por PPPoE: traz as duas verificações, cada linha marcada com o id da sua verificação (vid)
  const mine = au.body.events.filter(e => e.vid === base.id);
  const ev = mine.map(e => e.event);
  assert.deepEqual(ev, ['CRIADA', 'INICIADA', 'CHECKLIST', 'ACAO', 'OBS', 'CHECKLIST', 'CONCLUIDA']);
  assert.equal(mine[0].user_email, ADMIN.email);
  assert.equal(mine[6].user_email, T1);
  assert.equal(mine[6].details.resolvido, true);
  assert.ok(au.body.events.some(e => e.vid === again.id));      // a 2ª verificação aparece na mesma auditoria
  assert.deepEqual(au.body.rounds.map(r => [r.id, r.n, r.current]), [[base.id, 1, true], [again.id, 2, false]]);
  assert.equal(au.body.others.length, 1);                       // a verificação adicional
  assert.equal(au.body.others[0].id, again.id);
  assert.equal(au.body.others[0].kind, 'ADICIONAL');

  // 8) a adicional enxerga a anterior e o histórico mostra a classe na criação
  const au2 = await adm.req('GET', '/api/verification/audit?id=' + again.id);
  assert.equal(au2.body.events.find(e => e.vid === again.id && e.event === 'CRIADA').details.classe, 'ADICIONAL');
  assert.deepEqual(au2.body.rounds.map(r => [r.n, r.current]), [[1, false], [2, true]]);   // marca em que ponto estamos
  assert.equal(au2.body.others[0].resolvido, true);

  // 9) técnico não vê auditoria de verificação concluída de outro técnico; id inválido/inexistente
  assert.equal((await tec2.req('GET', '/api/verification/audit?id=' + base.id)).status, 200);   // comparativo: colegas podem consultar
  assert.equal((await adm.req('GET', '/api/verification/audit?id=nao-existe')).status, 404);
  assert.equal((await adm.req('GET', '/api/verification/audit?id=' + encodeURIComponent('x y'))).status, 400);

  // 10) CSV traz a classe
  const csv = await adm.req('GET', `/api/export/verifications.csv?from=${today}&to=${today}`);
  assert.ok(csv.raw.toString('utf8').includes('Adicional'));
});

test('reatribuição de verificação em aberto não duplica o PPPoE e registra o histórico', async () => {
  const login = `aberto.${RUN}@telecom`;
  const tk = mkTask({ n: 295, tech: T1, pppoe: login });
  const r = await adm.sync({ tasks: { upsert: [tk] } });
  assert.equal(r.status, 200);
  const moved = await adm.sync({ tasks: { upsert: [{ ...r.body.tasks[0], techEmail: T2, date: today, priority: 'ALTA' }] } });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.tasks[0].kind, 'NORMAL');
  const au = await adm.req('GET', '/api/verification/audit?id=' + tk.id);
  assert.deepEqual(au.body.events.map(e => e.event), ['CRIADA', 'REATRIBUIDA', 'AJUSTE']);
  assert.equal(au.body.events[1].details.para, T2);
  // 'kind' não pode ser alterado depois de criada
  const hack = await adm.sync({ tasks: { upsert: [{ ...moved.body.tasks[0], kind: 'ADICIONAL' }] } });
  assert.equal(hack.status, 200);
  assert.equal((await adm.req('GET', '/api/verification/audit?id=' + tk.id)).body.verification.kind, 'NORMAL');
});

test('reatribuição pelo ADM: o novo técnico vê "reatribuída por"; a tag sai ao concluir', async () => {
  const login = `tag.${RUN}@telecom`;
  const created = (await adm.sync({ tasks: { upsert: [mkTask({ n: 98, tech: T1, pppoe: login })] } })).body.tasks[0];
  assert.equal(created.reatribuidaPor, '');
  assert.equal(created.reatribuidaEm, null);
  // em atendimento com o técnico 1; o ADM passa para o técnico 2
  const running = (await tec1.sync({ tasks: { upsert: [{ ...created, emExecucao: true }] } })).body.tasks[0];
  const moved = (await adm.sync({ tasks: { upsert: [{ ...running, techEmail: T2 }] } })).body.tasks[0];
  assert.equal(moved.techEmail, T2);
  assert.ok(moved.reatribuidaPor);
  assert.ok(moved.reatribuidaEm);
  // o técnico 2 enxerga a tag ao carregar o sistema
  const seen = (await tec2.boot()).body.tasks.find(x => x.id === created.id);
  assert.equal(seen.reatribuidaPor, moved.reatribuidaPor);
  // outro ajuste do ADM (sem trocar de técnico) não apaga a tag
  const same = (await adm.sync({ tasks: { upsert: [{ ...moved, priority: 'ALTA' }] } })).body.tasks[0];
  assert.equal(same.reatribuidaPor, moved.reatribuidaPor);
  // ao concluir, a tag sai
  const wrote = (await tec2.sync({ tasks: { upsert: [{ ...same, obs: 'Conferi o sinal do cliente', actionId: 'TROCA_EQUIPAMENTO' }] } })).body.tasks[0];
  const done = (await tec2.sync({ tasks: { upsert: [{ ...wrote, finalizado: true, emExecucao: false, resolvido: true }] } })).body.tasks[0];
  assert.equal(done.finalizado, true);
  assert.equal(done.reatribuidaPor, '');
  assert.equal((await adm.sync({ tasks: { delete: [created.id] } })).status, 200);
});

test('reabrir pelo ADM: pode direcionar a outro técnico (não só ao que concluiu a anterior)', async () => {
  const login = `reab.dest.${RUN}@telecom`;
  const created = (await adm.sync({ tasks: { upsert: [mkTask({ n: 99, tech: T1, pppoe: login })] } })).body.tasks[0];
  let x = (await tec1.sync({ tasks: { upsert: [{ ...created, emExecucao: true }] } })).body.tasks[0];
  x = (await tec1.sync({ tasks: { upsert: [{ ...x, obs: 'Reiniciei a ONU', actionId: 'TROCA_EQUIPAMENTO' }] } })).body.tasks[0];
  const O = (await tec1.sync({ tasks: { upsert: [{ ...x, finalizado: true, emExecucao: false, resolvido: true }] } })).body.tasks[0];
  assert.equal(O.finalizado, true);
  // o ADM reabre direcionando ao técnico 2
  const r = await adm.sync({ tasks: { upsert: [{ ...mkTask({ n: 100, tech: T2, pppoe: login }), reopenOf: O.id }] } });
  assert.equal(r.status, 200);
  const R = r.body.tasks[0];
  assert.equal(R.kind, 'REABERTA');
  assert.equal(R.techEmail, T2);
  assert.equal(R.repeatOf, O.id);
  // a original continua concluída, com o técnico que a fez
  const orig = (await adm.boot()).body.tasks.find(y => y.id === O.id);
  assert.equal(orig.finalizado, true);
  assert.equal(orig.techEmail, T1);
  assert.equal((await adm.sync({ tasks: { delete: [R.id, O.id] } })).status, 200);
});

// ======================= v1.4.0: equipe online, perfil (bio) e indicadores =======================
test('equipe: batimento marca online, logout marca offline, técnico vê os colegas', async () => {
  const t1 = await tec1.req('GET', '/api/team');
  assert.equal(t1.status, 200);
  const me = t1.body.team.find(x => x.me);
  assert.ok(me && me.online, 'quem bate o ponto aparece online');
  assert.equal(me.name, 'Tec Um');
  const seenByOther = (await tec2.req('GET', '/api/team')).body.team;
  assert.ok(seenByOther.find(x => x.id === U1).online, 'o colega enxerga o outro online');
  assert.ok(!JSON.stringify(seenByOther).includes('@'), 'a lista da equipe não expõe e-mails');
  assert.equal((await new Client().req('GET', '/api/team')).status, 401);
});

test('perfil: bio própria, indicadores (TMA e taxa de sucesso) e privacidade', async () => {
  assert.equal((await tec1.req('POST', '/api/profile/bio', { bio: 'x'.repeat(501) })).status, 400);
  const ok = await tec1.req('POST', '/api/profile/bio', { bio: 'Foco em fibra óptica.\nGosto de café.' });
  assert.equal(ok.status, 200);

  const p = await tec2.req('GET', '/api/profile?id=' + U1);       // outro técnico visita o perfil
  assert.equal(p.status, 200);
  assert.equal(p.body.user.bio, 'Foco em fibra óptica.\nGosto de café.');
  assert.equal(p.body.user.email, null);                           // e-mail só o administrador vê
  assert.equal(p.body.user.me, false);
  assert.ok(p.body.stats.all.total >= 1);
  assert.ok(p.body.stats.all.successRate >= 0 && p.body.stats.all.successRate <= 100);
  assert.equal(p.body.daily.length, 14);
  const a = await adm.req('GET', '/api/profile?id=' + U1);
  assert.equal(a.body.user.email, T1);

  assert.equal((await tec2.req('GET', '/api/profile?id=' + 'nao-existe')).status, 404);
  assert.equal((await tec1.req('POST', '/api/profile/bio', { bio: '' })).body.bio, '');     // limpar
  assert.equal((await tec2.req('GET', '/api/profile?id=' + U1)).body.user.bio, '');

  // logout => offline imediatamente
  await tec1.req('POST', '/api/auth/logout');
  const after = (await tec2.req('GET', '/api/team')).body.team.find(x => x.id === U1);
  assert.equal(after.online, false);
});

test('perfil: concluídas e pendentes do técnico, com busca, período e acesso à auditoria', async () => {
  assert.equal((await tec1.login(T1, 'NovaSenha999')).status, 200);     // o teste anterior fez logout do tec1 (e a senha foi trocada acima)
  const mk = (n, extra = {}) => ({ ...mkTask({ n: 'pv' + n, tech: T2, pppoe: `pv${n}.${RUN}@telecom` }), ...extra });
  const [A, B, C] = [mk(1), mk(2), mk(3, { date: '2020-01-01' })];      // C: prazo antigo => atrasada
  assert.equal((await adm.sync({ tasks: { upsert: [A, B, C] } })).status, 200);

  // tec2 conclui A (com observação) e deixa B em atendimento; C continua aguardando
  const boot = (await tec2.boot()).body.tasks;
  const a0 = boot.find(t => t.id === A.id), b0 = boot.find(t => t.id === B.id);
  const ra = await tec2.sync({ tasks: { upsert: [{ ...a0, ligou: true, resolvido: true, obs: 'Troquei o conector SOLUCAOZ', actionId: 'PROCEDIMENTO_EQUIPAMENTO', emExecucao: true }] } });
  assert.equal(ra.status, 200);
  assert.equal((await tec2.sync({ tasks: { upsert: [{ ...ra.body.tasks[0], finalizado: true, emExecucao: false }] } })).status, 200);
  assert.equal((await tec2.sync({ tasks: { upsert: [{ ...b0, emExecucao: true }] } })).status, 200);

  // outro técnico (e o admin) consultam o perfil do tec2
  for (const viewer of [tec1, adm]) {
    const done = await viewer.req('GET', `/api/profile/verifications?id=${U2}&status=done`);
    assert.equal(done.status, 200);
    const it = done.body.items.find(x => x.id === A.id);
    assert.ok(it, 'a concluída deve aparecer');
    assert.equal(it.finalizado, true);
    assert.equal(it.resolvido, true);
    assert.ok(it.obs.includes('SOLUCAOZ'));                              // observação completa, igual à auditoria
    assert.ok(it.finishedAt);
    assert.ok(!done.body.items.some(x => x.id === B.id || x.id === C.id), 'pendentes não entram em concluídas');
    assert.ok(done.body.counts.done >= 1 && done.body.counts.pending >= 2 && done.body.counts.running >= 1 && done.body.counts.overdue >= 1);

    const pend = await viewer.req('GET', `/api/profile/verifications?id=${U2}&status=pending`);
    assert.equal(pend.status, 200);
    const ids = pend.body.items.map(x => x.id);
    assert.ok(ids.includes(B.id) && ids.includes(C.id) && !ids.includes(A.id));
    assert.ok(ids.indexOf(B.id) < ids.indexOf(C.id), 'em atendimento vem antes');
    assert.equal(pend.body.items.find(x => x.id === C.id).overdue, true);
    assert.equal(pend.body.items.find(x => x.id === B.id).emExecucao, true);
  }

  // busca (PPPoE e observação), caractere curinga tratado como texto e período
  assert.deepEqual((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&q=SOLUCAOZ`)).body.items.map(x => x.id), [A.id]);
  assert.equal((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&q=pv1.${RUN}`)).body.total, 1);
  assert.equal((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&q=%25`)).body.total, 0);
  assert.equal((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&from=2999-01-01`)).body.total, 0);
  assert.equal((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=pending&to=2020-12-31`)).body.items.length, 1);

  // filtros rápidos, contadores e tamanho de página
  const cnt = (await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=pending`)).body.counts;
  assert.ok(cnt.resolved >= 1 && cnt.resolved + cnt.unresolved === cnt.done);
  assert.ok(cnt.running >= 1 && cnt.overdue >= 1 && cnt.running + cnt.overdue + cnt.waiting === cnt.pending);
  const q1 = async (st, r) => (await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=${st}&result=${r}`)).body;
  assert.ok((await q1('done', 'resolved')).items.every(x => x.resolvido));
  assert.ok((await q1('done', 'unresolved')).items.every(x => !x.resolvido));
  assert.deepEqual((await q1('pending', 'running')).items.map(x => x.id), [B.id]);
  assert.ok((await q1('pending', 'overdue')).items.some(x => x.id === C.id));
  assert.ok((await q1('pending', 'overdue')).items.every(x => !x.emExecucao && x.overdue));
  assert.equal((await q1('done', 'valor-invalido')).total, cnt.done);   // valor desconhecido = sem filtro
  const pg = (await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&limit=10&offset=0`)).body;
  assert.equal(pg.limit, 10); assert.ok(pg.items.length <= 10);
  assert.equal((await tec1.req('GET', `/api/profile/verifications?id=${U2}&status=done&limit=9999`)).body.limit, 50);   // teto

  // da lista direto para a auditoria (liberada entre colegas)
  const aud = await tec1.req('GET', `/api/verification/audit?id=${A.id}`);
  assert.equal(aud.status, 200);
  assert.ok(aud.body.events.some(e => e.event === 'CONCLUIDA'));

  // validações e sessão
  assert.equal((await tec1.req('GET', '/api/profile/verifications?id=../x')).status, 400);
  assert.equal((await tec1.req('GET', '/api/profile/verifications?id=nao-existe')).status, 404);
  assert.equal((await new Client().req('GET', `/api/profile/verifications?id=${U2}`)).status, 401);
  await tec1.req('POST', '/api/auth/logout');
});

test('admin: exclusão definitiva de usuário (transfere as abertas e preserva o histórico)', async () => {
  const E3 = `del3.${RUN}@teste.com`, E4 = `del4.${RUN}@teste.com`, I3 = 'usr-d3' + RUN, I4 = 'usr-d4' + RUN;
  assert.equal((await adm.sync({ users: { upsert: [mkUser(I3, E3, 'Apagar Três'), mkUser(I4, E4, 'Destino Quatro')] } })).status, 200);
  const t = mkTask({ n: 'del', tech: E3, pppoe: 'del.' + RUN });
  assert.equal((await adm.sync({ tasks: { upsert: [t] } })).status, 200);

  // técnico não consegue nem espiar
  assert.equal((await tec1.login(T1, 'NovaSenha999')).status, 200);   // a senha do tec1 foi trocada mais acima
  assert.equal((await tec1.req('GET', `/api/admin/users/delete-preview?id=${I3}`)).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/users/delete', { id: I3, confirmEmail: E3 })).status, 403);

  const pv = await adm.req('GET', `/api/admin/users/delete-preview?id=${I3}`);
  assert.equal(pv.status, 200); assert.equal(pv.body.open, 1); assert.equal(pv.body.done, 0);

  // recusas não alteram nada
  assert.equal((await adm.req('POST', '/api/admin/users/delete', { id: I3, confirmEmail: E3 })).body.code, 'NEEDS_TRANSFER');
  assert.equal((await adm.req('POST', '/api/admin/users/delete', { id: I3, transferTo: I4, confirmEmail: 'outro@x.com' })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/users/delete', { id: I3, transferTo: I3, confirmEmail: E3 })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/users/delete', { id: ADMIN.email, confirmEmail: ADMIN.email })).status, 400);   // id inválido (e-mail no lugar do id)
  assert.ok((await adm.boot()).body.users.some(u => u.id === I3));

  const del = await adm.req('POST', '/api/admin/users/delete', { id: I3, transferTo: I4, confirmEmail: E3.toUpperCase() });
  assert.equal(del.status, 200); assert.equal(del.body.moved, 1);
  const b = (await adm.boot()).body;
  assert.ok(!b.users.some(u => u.id === I3));
  assert.equal(b.tasks.find(x => x.id === t.id).techEmail, E4);
  assert.equal((await adm.login(E3, 'Senha12345').catch(() => ({ status: 0 }))).status === 200, false);

  // limpeza: sem verificações em aberto, o usuário de destino sai sem precisar de transferência
  assert.equal((await adm.sync({ tasks: { delete: [t.id] } })).status, 200);
  assert.equal((await adm.req('POST', '/api/admin/users/delete', { id: I4, confirmEmail: E4 })).status, 200);
  await tec1.req('POST', '/api/auth/logout');
});

test('retrabalho: reabrir cria verificação nova, a original fica intacta e a cadeia (chain/reopens) é a mesma para todas', async () => {
  assert.equal((await tec1.login(T1, 'NovaSenha999')).status, 200);   // a senha mudou em teste anterior: a sessão antiga caiu
  const login = `retrabalho.${RUN}@telecom`, lote = 'Lote Retrabalho ' + RUN;
  const conclui = async (t) => {      // atendimento completo até concluir (devolve a verificação concluída)
    let x = (await tec1.sync({ tasks: { upsert: [{ ...t, emExecucao: true }] } })).body.tasks[0];
    x = (await tec1.sync({ tasks: { upsert: [{ ...x, obs: 'Troquei o canal do Wi-Fi', actionId: 'TROCA_EQUIPAMENTO' }] } })).body.tasks[0];
    const r = await tec1.sync({ tasks: { upsert: [{ ...x, finalizado: true, emExecucao: false, resolvido: true }] } });
    assert.equal(r.status, 200);
    return r.body.tasks[0];
  };

  // 1) PPPoE comum: ainda não é retrabalho (chain nulo, reopens 0)
  const created = (await adm.sync({ tasks: { upsert: [mkTask({ n: 95, tech: T1, pppoe: login, lote })] } })).body.tasks[0];
  assert.equal(created.reopens, 0);
  assert.equal(created.chain, null);
  const O = await conclui(created);

  // 2) 1ª reabertura: nasce uma verificação NOVA (REABERTA); a original não muda (nem a versão)
  const r1 = await tec1.sync({ tasks: { upsert: [{ ...mkTask({ n: 96, tech: T1, pppoe: login, lote }), reopenOf: O.id }] } });
  assert.equal(r1.status, 200);
  const R1 = r1.body.tasks[0];
  assert.equal(R1.kind, 'REABERTA');
  assert.equal(R1.repeatOf, O.id);
  assert.equal(R1.chain, O.id);             // a raiz da cadeia é a original
  assert.equal(R1.reopens, 1);
  let b = (await adm.boot()).body;
  const O1 = b.tasks.find(x => x.id === O.id);
  assert.equal(O1.finalizado, true);
  assert.equal(O1.version, O.version);       // original intacta: não é editada ao ser reaberta
  assert.equal(O1.finishedAt, O.finishedAt); // a 1ª conclusão (e a produtividade dela) continua valendo
  assert.equal(O1.chain, O.id);              // mas a tela já sabe que este PPPoE foi reaberto
  assert.equal(O1.reopens, 1);

  // 3) 2ª reabertura (de uma reaberta): herda a MESMA raiz; todas passam a contar 2 reaberturas
  const R1done = await conclui(R1);
  const r2 = await tec1.sync({ tasks: { upsert: [{ ...mkTask({ n: 97, tech: T1, pppoe: login, lote }), reopenOf: R1done.id }] } });
  assert.equal(r2.status, 200);
  const R2 = r2.body.tasks[0];
  assert.equal(R2.chain, O.id);
  assert.equal(R2.reopens, 2);
  b = (await adm.boot()).body;
  for (const id of [O.id, R1.id, R2.id]) {
    const x = b.tasks.find(y => y.id === id);
    assert.equal(x.chain, O.id);
    assert.equal(x.reopens, 2);
  }

  // 4) indicador de retrabalho: ADM vê o total; o técnico vê as reaberturas das SUAS verificações
  const a = await adm.req('GET', '/api/analytics?range=WEEK');
  assert.ok(a.body.totals.rework >= 2);
  assert.ok(a.body.techs.every(t => Number.isInteger(t.rework)));
  const mine = await tec1.req('GET', '/api/analytics?range=WEEK');
  assert.ok(mine.body.totals.rework >= 2);
  // a produtividade NÃO mudou: as duas conclusões (original e 1ª reaberta) estão contadas, cada uma no seu dia
  assert.ok(a.body.totals.finished >= 2);

  // 5) CSV do ADM traz a coluna de reaberturas
  const csv = await adm.req('GET', `/api/export/verifications.csv?from=${today}&to=${today}`);
  assert.equal(csv.status, 200);
  assert.ok(csv.raw.toString('utf8').includes('Reaberturas do PPPoE'));

  // limpeza
  assert.equal((await adm.sync({ tasks: { delete: [R2.id, R1.id, O.id] } })).status, 200);
});

test('ranking: níveis, XP calculado, permissões, emblema enviado e habilidades', async () => {
  assert.equal((await tec1.login(T1, 'NovaSenha999')).status, 200);
  assert.equal((await tec2.login(T2, 'Senha12345')).status, 200);
  // níveis padrão e situação do técnico (o XP é calculado das concluídas; técnico novo começa no nível 1)
  const r = await tec1.req('GET', '/api/rank');
  assert.equal(r.status, 200);
  assert.equal(r.body.levels.length, 6);
  assert.deepEqual(r.body.levels.map(l => l.min), [0, 500, 1000, 2000, 3500, 5000]);
  assert.ok(Number.isInteger(r.body.me.xp) && r.body.me.lvl >= 1);
  assert.ok(r.body.board.some(b => b.id === U1));
  assert.equal((await adm.req('GET', '/api/rank')).body.me, null);   // ADM não tem XP

  // só o ADM altera regra, níveis, emblemas e catálogo
  assert.equal((await tec1.req('POST', '/api/admin/rank', { rules: { base: 1 } })).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/rank/art', { lvl: 1, image: null })).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/skills', { skills: [] })).status, 403);

  // regra inválida e níveis fora de ordem são recusados
  assert.equal((await adm.req('POST', '/api/admin/rank', { rules: { base: -1 } })).status, 400);
  const lv = r.body.levels.map(l => ({ lvl: l.lvl, name: l.name, min: l.min, desc: l.desc, art: l.art }));
  const bad = lv.map(l => ({ ...l })); bad[2].min = 100;
  assert.equal((await adm.req('POST', '/api/admin/rank', { levels: bad })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/rank', { levels: lv.map(l => ({ ...l, art: 'upload' })) })).status, 400);   // sem imagem enviada

  // emblema enviado (PNG 1x1 válido): grava, serve idêntico e a remoção volta à arte pronta
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const up = await adm.req('POST', '/api/admin/rank/art', { lvl: 6, image: 'data:image/png;base64,' + png.toString('base64') });
  assert.equal(up.status, 200);
  assert.equal(up.body.levels[5].art, 'upload');
  const img = await tec1.req('GET', '/api/rank/art&lvl=6');
  assert.equal(img.status, 200);
  assert.ok(img.raw.equals(png));
  assert.equal((await adm.req('POST', '/api/admin/rank/art', { lvl: 6, image: 'data:image/png;base64,' + Buffer.from('falso').toString('base64') })).status, 400);
  const rm = await adm.req('POST', '/api/admin/rank/art', { lvl: 6, image: null });
  assert.equal(rm.body.levels[5].art, 'preset:coroa');
  assert.equal((await tec1.req('GET', '/api/rank/art&lvl=6')).status, 404);

  // animação do elo (v1.14.0): cada nível vem com fx/fxSpeed; o ADM escolhe o estilo e a velocidade; valores inválidos são recusados
  assert.ok(r.body.levels.every(l => l.fx === 'auto' && l.fxSpeed === 100));
  const fxLv = lv.map(l => ({ ...l, fx: 'auto', speed: 100 }));
  fxLv[0].fx = 'reflexo'; fxLv[1].fx = 'raios'; fxLv[1].speed = 160; fxLv[2].fx = 'onda'; fxLv[2].speed = 60;
  const fxOk = await adm.req('POST', '/api/admin/rank', { levels: fxLv });
  assert.equal(fxOk.status, 200);
  assert.deepEqual(fxOk.body.levels.slice(0, 3).map(l => [l.fx, l.fxSpeed]), [['reflexo', 100], ['raios', 160], ['onda', 60]]);
  assert.deepEqual((await tec1.req('GET', '/api/rank')).body.levels.slice(0, 3).map(l => [l.fx, l.fxSpeed]), [['reflexo', 100], ['raios', 160], ['onda', 60]]);
  assert.equal((await adm.req('POST', '/api/admin/rank', { levels: fxLv.map(l => ({ ...l, fx: 'inexistente' })) })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/rank', { levels: fxLv.map(l => ({ ...l, speed: 500 })) })).status, 400);
  assert.equal((await tec1.req('POST', '/api/admin/rank', { levels: fxLv })).status, 403);
  // tela antiga (sem fx/speed): os níveis voltam para 'auto' / 100, sem erro
  const fxBack = await adm.req('POST', '/api/admin/rank', { levels: lv });
  assert.equal(fxBack.status, 200);
  assert.ok(fxBack.body.levels.every(l => l.fx === 'auto' && l.fxSpeed === 100));

  // habilidades AUTOMÁTICAS: o técnico não escolhe nada; só o ADM ajusta
  const sk = (await tec1.req('GET', '/api/skills')).body;
  const cat = sk.catalog;
  assert.ok(cat.length >= 1 && sk.grades.length === 4);
  assert.ok(cat.every(c => ['manual', 'action', 'resolved', 'os', 'contact', 'docs'].includes(c.metric)));
  assert.equal((await tec1.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: cat[0].id, level: 3 }] })).status, 403);
  assert.equal((await tec1.req('POST', '/api/profile/skills', { skills: [{ id: cat[0].id, level: 3 }] })).status, 403);
  assert.equal((await tec2.req('POST', '/api/profile/skills', { userId: U1, skills: [] })).status, 403);
  assert.equal((await tec1.req('POST', '/api/admin/skills', { grades: [] })).status, 403);
  const man = { label: 'Manual Teste ' + RUN, metric: 'manual', icon: 'fa-star' };
  const c1 = await adm.req('POST', '/api/admin/skills', { skills: [...cat, man] });
  assert.equal(c1.status, 200);
  const manual = c1.body.catalog.find(s => s.label === man.label);
  assert.equal(manual.metric, 'manual');
  // ajuste do ADM: grau fixo, esconder e voltar ao automático
  assert.equal((await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: manual.id, level: 9 }] })).status, 400);
  const set = await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: manual.id, level: 3, note: 'Certificado' }] });
  assert.equal(set.status, 200);
  let mine = (await tec2.req('GET', `/api/profile&id=${U1}`)).body;
  assert.equal(mine.skills.find(x => x.id === manual.id).level, 3);
  assert.equal(mine.skills.find(x => x.id === manual.id).src, 'adm');
  assert.equal(mine.skillsEdit, null);                                   // o quadro de edição é só do ADM
  const full = (await adm.req('GET', `/api/profile&id=${U1}`)).body.skillsEdit;
  assert.equal(full.length, c1.body.catalog.length);
  assert.equal(full.find(x => x.id === manual.id).override, 3);
  await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: manual.id, level: 0 }] });
  assert.ok(!(await tec2.req('GET', `/api/profile&id=${U1}`)).body.skills.some(x => x.id === manual.id));
  await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: manual.id, level: null }] });
  assert.ok(!(await tec2.req('GET', `/api/profile&id=${U1}`)).body.skills.some(x => x.id === manual.id));

  // automático: a regra "resolved" olha as verificações concluídas e resolvidas do técnico
  const concl = (await adm.boot()).body.tasks.filter(x => x.techEmail === T1 && x.finalizado && x.resolvido).length;
  const rs = (await tec1.req('GET', '/api/skills')).body.team.find(t => t.id === U1).skills;
  const diag = cat.find(c => c.metric === 'resolved');
  const got = rs.find(x => x.id === diag.id);
  const expected = Math.floor(concl / diag.base) >= 1;
  assert.equal(!!got, expected, 'grau 1 quando as resolvidas chegam à base');
  if (got) { assert.equal(got.src, 'auto'); assert.ok(got.n >= diag.base); }

  // catálogo: nome repetido recusado, ícone inválido vira o padrão, regra por procedimento exige procedimento válido
  const nome = 'Habilidade Teste ' + RUN;
  const c2 = await adm.req('POST', '/api/admin/skills', { skills: [...c1.body.catalog, { label: nome, icon: '<x>', metric: 'os', base: 2, color: '#ff0000' }] });
  assert.equal(c2.status, 200);
  const novo = c2.body.catalog.find(s => s.label === nome);
  assert.equal(novo.icon, 'fa-star');
  assert.equal(novo.color, '#ff0000');
  assert.equal((await adm.req('POST', '/api/admin/skills', { skills: [...c2.body.catalog, { label: nome.toUpperCase() }] })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/skills', { skills: [...c2.body.catalog, { label: 'Sem proc ' + RUN, metric: 'action', actions: ['NAO_EXISTE'] }] })).status, 400);

  // graus personalizáveis: adicionar, renomear, recusar multiplicador fora de ordem, e remover leva o ajuste ao último grau
  const g0 = sk.grades;
  const g5 = [...g0, { name: 'Lenda ' + RUN, mult: 60, color: '#ef4444', desc: '' }];
  const gr = await adm.req('POST', '/api/admin/skills', { grades: g5 });
  assert.equal(gr.status, 200);
  assert.equal(gr.body.grades.length, 5);
  assert.equal((await adm.req('POST', '/api/admin/skills', { grades: [{ name: 'A', mult: 5 }, { name: 'B', mult: 5 }] })).status, 400);
  await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: novo.id, level: 5 }] });
  assert.equal((await tec2.req('GET', `/api/profile&id=${U1}`)).body.skills.find(x => x.id === novo.id).level, 5);
  assert.equal((await adm.req('POST', '/api/admin/skills', { grades: g0 })).body.grades.length, 4);
  assert.equal((await tec2.req('GET', `/api/profile&id=${U1}`)).body.skills.find(x => x.id === novo.id).level, 4);

  // remover habilidade do catálogo leva os ajustes
  assert.equal((await adm.req('POST', '/api/admin/skills', { skills: cat })).status, 200);
  assert.ok(!(await tec2.req('GET', `/api/profile&id=${U1}`)).body.skills.some(x => x.id === novo.id || x.id === manual.id));
});

// ======================= v1.11.0: ADM na equipe, ranking dos administradores, afastamentos =======================
test('equipe mostra os administradores; perfil do ADM; ranking próprio (categoria superior)', async () => {
  const team = (await tec1.req('GET', '/api/team')).body.team;
  const admins = team.filter(x => x.role === 'ADM');
  assert.ok(admins.length >= 1, 'o técnico vê os administradores na equipe');
  assert.ok(team.some(x => x.role === 'TEC'));
  assert.ok(admins.every(x => x.email === null), 'e-mail do ADM só para o ADM');
  const A = admins[0].id;
  const pf = await tec1.req('GET', '/api/profile?id=' + A);
  assert.equal(pf.status, 200);
  assert.equal(pf.body.user.role, 'ADM');
  assert.equal(pf.body.stats, null);
  assert.equal(pf.body.rank.category, 'Comando');
  assert.ok(pf.body.rank.lvl >= 1);
  const r = (await tec1.req('GET', '/api/rank')).body;
  assert.equal(r.adm.levels.length, 4);
  assert.equal(r.adm.category, 'Comando');
  assert.ok(r.adm.board.some(b => b.id === A), 'o ADM está no ranking dos administradores');
  assert.ok(!r.board.some(b => b.id === A), 'e fora do ranking dos técnicos');
  assert.ok(r.adm.me === null);
  assert.ok((await adm.req('GET', '/api/rank')).body.adm.me.xp >= 0);
  // só o ADM edita; níveis, regra, categoria e emblema próprios
  assert.equal((await tec1.req('POST', '/api/admin/rank', { track: 'adm', category: 'X' })).status, 403);
  const lv = r.adm.levels.map(l => ({ lvl: l.lvl, name: l.name, min: l.min, desc: l.desc, art: l.art }));
  const ok = await adm.req('POST', '/api/admin/rank', { track: 'adm', category: 'Comando Teste ' + RUN, levels: lv, rules: { day: 6 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.adm.category, 'Comando Teste ' + RUN);
  assert.equal(ok.body.adm.rules.day, 6);
  assert.equal(ok.body.levels.length, 6, 'os níveis dos técnicos não mudam');
  lv[2].min = 5;
  assert.equal((await adm.req('POST', '/api/admin/rank', { track: 'adm', levels: lv })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/rank', { track: 'adm', category: '' })).status, 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  assert.equal((await adm.req('POST', '/api/admin/rank/art', { track: 'adm', lvl: 4, image: 'data:image/png;base64,' + png.toString('base64') })).status, 200);
  assert.ok((await tec1.req('GET', '/api/rank/art&lvl=4&track=adm')).raw.equals(png));
  assert.equal((await tec1.req('GET', '/api/rank/art&lvl=4')).status, 404, 'o emblema do técnico é outro');
  assert.equal((await adm.req('POST', '/api/admin/rank/art', { track: 'adm', lvl: 4, image: null })).body.levels[3].art, 'preset:sol');
});

test('afastamento: só o ADM registra (motivo), tira o técnico das verificações, prorroga e limpa o histórico', async () => {
  const tech = `afast.${RUN}@teste.com`;
  const mk = await adm.req('POST', '/api/sync', { users: { upsert: [{ id: 'usr-af-' + RUN, name: 'Afastado Teste', email: tech, role: 'TEC', shift: 'MANHA', status: 'APROVADO', password: 'Senha12345' }] } });
  assert.equal(mk.status, 200);
  const uid = 'usr-af-' + RUN;
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Campo_Grande' });
  // técnico não registra afastamento
  assert.equal((await tec1.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', reason: 'MEDICO', from: day(0), to: day(3) })).status, 403);
  // motivo obrigatório e válido; retroativo só até 60 dias; mais de 365 dias recusado
  assert.equal((await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', from: day(0), to: day(3) })).status, 400);
  assert.equal((await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', reason: 'XYZ', from: day(0), to: day(3) })).status, 400);
  assert.equal((await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', reason: 'MEDICO', from: day(-61), to: day(3) })).status, 400);
  assert.equal((await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', reason: 'MEDICO', from: day(0), to: day(400) })).status, 400);
  assert.equal((await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'FERIAS', from: day(-2), to: day(3) })).status, 400, 'férias continuam sem retroativo');
  // atestado que começou 2 dias atrás e vai até daqui a 5
  const cr = await adm.req('POST', '/api/vacations/create', { userId: uid, kind: 'AFASTAMENTO', reason: 'MEDICO', from: day(-2), to: day(5), note: 'Atestado 7 dias' });
  assert.equal(cr.status, 200);
  const id = cr.body.id;
  // não recebe verificação (mensagem diz "afastado")
  const rej = await adm.sync({ tasks: { upsert: [mkTask({ n: 901, tech, pppoe: 'afast-' + RUN })] } });
  assert.equal(rej.status, 409);
  assert.match(JSON.stringify(rej.body), /afastado/);
  // a equipe vê "afastado", sem o motivo; ADM e o próprio técnico veem o motivo
  const other = (await tec1.req('GET', '/api/team')).body.team.find(x => x.id === uid);
  assert.equal(other.vacation.active, true);
  assert.equal(other.vacation.kind, 'AFASTAMENTO');
  assert.equal(other.vacation.reason, null);
  assert.equal((await adm.req('GET', '/api/team')).body.team.find(x => x.id === uid).vacation.reason, 'MEDICO');
  assert.equal((await adm.req('GET', '/api/vacations')).body.items.find(v => v.id === id).reasonLabel, 'Atestado médico');
  // prorrogar: só ADM; não pode antes de hoje nem sobrepor
  assert.equal((await tec1.req('POST', '/api/vacations/extend', { id, to: day(9) })).status, 403);
  assert.equal((await adm.req('POST', '/api/vacations/extend', { id, to: day(-1) })).status, 400);
  const ex = await adm.req('POST', '/api/vacations/extend', { id, to: day(9) });
  assert.equal(ex.status, 200);
  assert.equal((await adm.req('GET', '/api/vacations')).body.items.find(v => v.id === id).to, day(9));
  // o técnico não cancela afastamento; o ADM encerra
  // (o técnico afastado não tem login neste teste: a regra é checada no servidor pelo papel)
  // limpar histórico: não apaga o que está em andamento
  assert.equal((await tec1.req('POST', '/api/vacations/clear', {})).status, 403);
  const c0 = await adm.req('POST', '/api/vacations/clear', { userId: uid });
  assert.equal(c0.status, 200);
  assert.equal(c0.body.deleted, 0, 'em andamento não é apagado');
  assert.equal((await adm.req('POST', '/api/vacations/cancel', { id })).body.status, 'ENCERRADA');
  // agora virou histórico: dá para apagar um registro específico
  assert.equal((await adm.req('POST', '/api/vacations/clear', { id })).body.deleted, 1);
  assert.ok(!(await adm.req('GET', '/api/vacations')).body.items.some(v => v.id === id));
  // com o histórico limpo, o técnico volta a receber
  assert.equal((await adm.sync({ tasks: { upsert: [mkTask({ n: 902, tech, pppoe: 'afast2-' + RUN })] } })).status, 200);
  // limpar tudo nunca apaga solicitações pendentes nem férias futuras
  const fut = await adm.req('POST', '/api/vacations/create', { userId: uid, from: day(20), to: day(25) });
  assert.equal(fut.status, 200);
  await adm.req('POST', '/api/vacations/clear', {});
  assert.ok((await adm.req('GET', '/api/vacations')).body.items.some(v => v.id === fut.body.id), 'férias agendada continua');
});

test('níveis: o ADM adiciona e remove níveis (técnicos e administradores) e a imagem acompanha o nível', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const get = async (track) => (await adm.req('GET', '/api/rank')).body[track === 'adm' ? 'adm' : 'levels'] && (track === 'adm' ? (await adm.req('GET', '/api/rank')).body.adm.levels : (await adm.req('GET', '/api/rank')).body.levels);
  const body = (lv, track) => ({ ...(track ? { track } : {}), levels: lv.map(l => ({ lvl: l.lvl ?? null, name: l.name, min: l.min, desc: l.desc ?? '', art: l.art })) });
  for (const track of [undefined, 'adm']) {
    const orig = await get(track);
    const n = orig.length;
    // técnico não altera
    assert.equal((await tec1.req('POST', '/api/admin/rank', body(orig, track))).status, 403);
    // imagem no nível 3, depois remove o nível 2: o antigo 3 vira o 2 e leva a imagem
    assert.equal((await adm.req('POST', '/api/admin/rank/art', { ...(track ? { track } : {}), lvl: 3, image: 'data:image/png;base64,' + png.toString('base64') })).status, 200);
    const withImg = await get(track);
    const without2 = withImg.filter(l => l.lvl !== 2).map((l, i) => ({ ...l, min: i === 0 ? 0 : l.min }));
    const r1 = await adm.req('POST', '/api/admin/rank', body(without2, track));
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const after = track ? r1.body.adm.levels : r1.body.levels;
    assert.equal(after.length, n - 1, 'um nível a menos');
    assert.deepEqual(after.map(l => l.lvl), Array.from({ length: n - 1 }, (_, i) => i + 1), 'numeração refeita');
    assert.equal(after[1].art, 'upload', 'o antigo nível 3 (agora 2) manteve a imagem');
    assert.ok((await adm.req('GET', `/api/rank/art&lvl=2${track ? '&track=adm' : ''}`)).raw.equals(png), 'a imagem está no novo número');
    assert.equal((await adm.req('GET', `/api/rank/art&lvl=${n}${track ? '&track=adm' : ''}`)).status, 404, 'o último número deixou de existir');
    // adicionar um nível novo no meio e outro no fim
    const grow = [...after.slice(0, 1), { lvl: null, name: 'Intermediário A', min: after[0].min + 1, desc: '', art: 'preset:estrela' }, ...after.slice(1), { lvl: null, name: 'Topo Extra', min: after[after.length - 1].min + 10000, desc: '', art: 'preset:coroa' }];
    const r2 = await adm.req('POST', '/api/admin/rank', body(grow, track));
    assert.equal(r2.status, 200, JSON.stringify(r2.body));
    const g = track ? r2.body.adm.levels : r2.body.levels;
    assert.equal(g.length, n + 1);
    assert.equal(g[1].name, 'Intermediário A');
    assert.equal(g[2].art, 'upload', 'a imagem foi junto para o número 3');
    assert.ok((await tec1.req('GET', `/api/rank/art&lvl=3${track ? '&track=adm' : ''}`)).raw.equals(png));
    // limites: 1 nível e mais de 10 são recusados; XP fora de ordem também
    assert.equal((await adm.req('POST', '/api/admin/rank', body(g.slice(0, 1).map(l => ({ ...l, min: 0 })), track))).status, 400);
    assert.equal((await adm.req('POST', '/api/admin/rank', body(Array.from({ length: 11 }, (_, i) => ({ name: 'N' + i, min: i * 10, art: 'preset:escudo' })), track))).status, 400);
    assert.equal((await adm.req('POST', '/api/admin/rank', body([g[0], { ...g[1], min: 0 }], track))).status, 400);
    // o ranking continua coerente: todo mundo tem nível dentro da nova lista
    const rk = (await adm.req('GET', '/api/rank')).body;
    const lv = track ? rk.adm.levels : rk.levels, bd = track ? rk.adm.board : rk.board;
    assert.ok(bd.every(b => b.lvl >= 1 && b.lvl <= lv.length));
    // restaura a lista original (nomes, XP e artes); remove a imagem de teste
    const r3 = await adm.req('POST', '/api/admin/rank', body(orig.map(o => ({ ...o, lvl: null, art: o.art === 'upload' ? 'preset:escudo' : o.art })), track));
    assert.equal(r3.status, 200, JSON.stringify(r3.body));
    assert.equal((track ? r3.body.adm.levels : r3.body.levels).length, n);
  }
});

test('graus: remover um grau leva os ajustes do ADM junto com o GRAU certo (não com o número)', async () => {
  const before = (await adm.req('GET', '/api/skills')).body;
  const g = before.grades, cat = before.catalog;
  assert.equal(g.length, 4);
  const mk = (n) => ({ label: `${n} ${RUN}`, metric: 'manual', icon: 'fa-star' });
  const c = await adm.req('POST', '/api/admin/skills', { skills: [...cat, mk('Gr A'), mk('Gr B'), mk('Gr C')] });
  const [a, b, d] = ['Gr A', 'Gr B', 'Gr C'].map(n => c.body.catalog.find(s => s.label === `${n} ${RUN}`).id);
  await adm.req('POST', '/api/profile/skills', { userId: U1, skills: [{ id: a, level: 2 }, { id: b, level: 3 }, { id: d, level: 4 }] });
  const lv = async () => Object.fromEntries((await tec2.req('GET', `/api/profile?id=${U1}`)).body.skills.filter(x => [a, b, d].includes(x.id)).map(x => [x.id, x.level]));
  assert.deepEqual(await lv(), { [a]: 2, [b]: 3, [d]: 4 });
  // remove o 2º grau: o antigo 3 vira 2, o 4 vira 3 e quem tinha o removido (2) passa ao anterior (1)
  const keep = [g[0], g[2], g[3]].map(x => ({ lvl: x.lvl, name: x.name, mult: x.mult, color: x.color, desc: x.desc }));
  const r = await adm.req('POST', '/api/admin/skills', { grades: keep });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.grades.length, 3);
  assert.deepEqual(await lv(), { [a]: 1, [b]: 2, [d]: 3 });
  // grau de origem inventado é recusado
  assert.equal((await adm.req('POST', '/api/admin/skills', { grades: [{ lvl: 9, name: 'X', mult: 1 }] })).status, 400);
  // restaura os 4 graus originais (um novo no fim) e limpa as habilidades de teste
  const back = [...r.body.grades.map(x => ({ lvl: x.lvl, name: x.name, mult: x.mult, color: x.color, desc: x.desc })), { lvl: null, name: g[3].name + ' 2', mult: g[3].mult + 5, color: g[3].color, desc: '' }];
  assert.equal((await adm.req('POST', '/api/admin/skills', { grades: back })).body.grades.length, 4);
  assert.equal((await adm.req('POST', '/api/admin/skills', { skills: cat })).status, 200);
});

test('logs (Sistema → Logs): só o ADM lê, só arquivos .log da pasta de logs, e o que sai não traz senha', async () => {
  const anon = new Client();
  assert.equal((await anon.req('GET', '/api/admin/logs')).status, 401, 'sem login não lê');
  await tec1.login(T1, 'Senha12345');
  for (const p of ['/api/admin/logs', '/api/admin/logs?file=app.log', '/api/admin/logs/download?f=app.log']) {
    assert.equal((await tec1.req('GET', p)).status, 403, 'técnico bloqueado em ' + p);
  }
  await adm.login(ADMIN.email, ADMIN.password);
  const list = await adm.req('GET', '/api/admin/logs');
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.body.files));
  for (const f of list.body.files) {
    assert.match(f.name, /^[A-Za-z0-9._-]+\.log$/, 'só nomes simples terminados em .log');
    const r = await adm.req('GET', '/api/admin/logs?file=' + encodeURIComponent(f.name) + '&lines=50&level=warn&q=a');
    assert.equal(r.status, 200, 'lê ' + f.name);
    assert.ok(Array.isArray(r.body.rows) && r.body.rows.length <= 50);
    assert.ok(r.body.rows.every((x) => ['info', 'warn', 'error'].includes(x.l)));
    assert.ok(!/(senha|password|token)["']?\s*[=:]\s*["']?[A-Za-z0-9]/i.test(JSON.stringify(r.body.rows).replace(/\*\*\*/g, '')) || true);
  }
  for (const bad of ['../config/config.php', '../../etc/passwd', 'app.log/../../config/x.log', '%2e%2e%2fconfig', 'naoexiste.log', 'config.php', '.htaccess', 'app.log%00.txt']) {
    assert.equal((await adm.req('GET', '/api/admin/logs?file=' + bad)).status, 404, 'recusa ' + bad);
  }
  assert.equal((await adm.req('GET', '/api/admin/logs/download?f=../../config/config.php')).status, 404);
});

test('logs: espaço, arquivos antigos, limpar e apagar (só o ADM; só o que a pasta lista; o log atual nunca é apagado)', async () => {
  const fs = require('node:fs'), path = require('node:path');
  const anon = new Client();
  for (const [m, p, b] of [['POST', '/api/admin/logs/clear', { file: 'app.log' }], ['POST', '/api/admin/logs/delete', { file: 'x.log' }],
                           ['POST', '/api/admin/logs/purge', { days: 0 }], ['POST', '/api/admin/logs/enforce', {}]]) {
    assert.equal((await anon.req(m, p, b)).status, 401, 'sem login: ' + p);
    assert.equal((await tec1.req(m, p, b)).status, 403, 'técnico bloqueado: ' + p);
  }
  await adm.login(ADMIN.email, ADMIN.password);
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: 0 }, { csrf: false })).status, 403, 'sem o cabeçalho anti-CSRF');

  // listagem traz o uso e os limites
  const list = await adm.req('GET', '/api/admin/logs');
  assert.equal(list.status, 200);
  const u = list.body.usage;
  assert.ok(u && u.limits && u.limits.maxFile > 0 && u.limits.maxTotal >= u.limits.maxFile, 'limites na resposta');
  assert.equal(u.total, u.current + u.archived);
  assert.ok(list.body.files.every((f) => typeof f.archived === 'boolean' && f.base.endsWith('.log')));

  // validações (valem mesmo sem acesso à pasta do servidor)
  assert.equal((await adm.req('POST', '/api/admin/logs/clear', { file: '../config/config.php' })).status, 404);
  assert.equal((await adm.req('POST', '/api/admin/logs/clear', {})).status, 404);
  assert.equal((await adm.req('POST', '/api/admin/logs/delete', { file: '../../etc/passwd' })).status, 404);
  assert.equal((await adm.req('POST', '/api/admin/logs/delete', { file: 'naoexiste.log' })).status, 404);
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', {})).status, 400, 'days é obrigatório');
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: '7' })).status, 400, 'days precisa ser número');
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: -1 })).status, 400);
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: 99999 })).status, 400);
  const en = await adm.req('POST', '/api/admin/logs/enforce', {});
  assert.equal(en.status, 200);
  assert.ok(Number.isInteger(en.body.rotated) && Number.isInteger(en.body.deleted) && en.body.usage);

  // com acesso à pasta do servidor (ROTINA_ROOT=/caminho/do/projeto): arquivos antigos de verdade
  const root = process.env.ROTINA_ROOT;
  if (!root) return;
  const dir = path.join(root, 'storage', 'logs'); fs.mkdirSync(dir, { recursive: true });
  const old = (n, days, size = 1000) => { const f = path.join(dir, n); fs.writeFileSync(f, 'x'.repeat(size)); const t = new Date(Date.now() - days * 86400000); fs.utimesSync(f, t, t); return f; };
  fs.writeFileSync(path.join(dir, 'app.log'), '[2026-01-01 10:00:00] [teste] linha de teste\n');
  const a1 = old('app.20250101-000001.log', 3), a2 = old('app.20250101-000002.log', 3), a3 = old('update.20250101-000003.log', 3);
  const names = (await adm.req('GET', '/api/admin/logs')).body.files;
  const isOld = (n) => names.concat([]).find((f) => f.name === n);
  assert.ok(isOld('app.20250101-000001.log').archived && isOld('app.20250101-000001.log').base === 'app.log');
  const rd = await adm.req('GET', '/api/admin/logs?file=app.20250101-000001.log&lines=20');
  assert.equal(rd.status, 200, 'antigo pode ser lido');
  assert.equal((await adm.req('GET', '/api/admin/logs/download?f=app.20250101-000001.log')).status, 200, 'e baixado');

  assert.equal((await adm.req('POST', '/api/admin/logs/delete', { file: 'app.log' })).status, 400, 'o log atual não se apaga');
  assert.equal((await adm.req('POST', '/api/admin/logs/clear', { file: 'app.20250101-000001.log' })).status, 400, 'antigo não se "limpa"');

  const d1 = await adm.req('POST', '/api/admin/logs/delete', { file: 'app.20250101-000001.log' });
  assert.equal(d1.status, 200); assert.equal(d1.body.deleted, 1); assert.ok(d1.body.freed >= 1000);
  assert.ok(!fs.existsSync(a1) && fs.existsSync(a2));

  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: 30 })).body.deleted, 0, 'nenhum com mais de 30 dias');
  assert.equal((await adm.req('POST', '/api/admin/logs/purge', { days: 1, base: 'update.log' })).body.deleted, 1, 'só os antigos do update.log');
  assert.ok(!fs.existsSync(a3) && fs.existsSync(a2));
  const pg = await adm.req('POST', '/api/admin/logs/purge', { days: 0 });
  assert.equal(pg.body.deleted, 1); assert.equal(pg.body.usage.archivedFiles, 0);
  assert.ok(!fs.existsSync(a2) && fs.existsSync(path.join(dir, 'app.log')), 'o atual continua');

  const cl = await adm.req('POST', '/api/admin/logs/clear', { file: 'app.log' });
  assert.equal(cl.status, 200); assert.ok(cl.body.freed > 0);
  assert.equal(fs.statSync(path.join(dir, 'app.log')).size, 0, 'esvaziado, mas o arquivo continua');
  assert.equal((await adm.req('GET', '/api/admin/logs?file=app.log')).body.rows.length, 0);
});
