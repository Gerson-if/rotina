/* missions-admin.js — painel do ADM: Ranking & Habilidades → Missões.
 * Carregado depois do index.html (usa rotinaApi, askConfirm, showToast, rkaCard, rankTrackTabs, RKA...).
 *
 * O que o ADM gerencia aqui:
 *   - o catálogo de MISSÕES: cada uma mede uma meta nos dados reais do sistema e, ao ser cumprida, concede uma conquista e um título de perfil;
 *   - criar, editar, ligar/desligar, ordenar e apagar (com quantas pessoas já conquistaram cada uma);
 *   - "Recalcular para todos": mede todo mundo agora (também acontece quando a pessoa abre o sistema e na manutenção diária).
 * Tudo grava na hora (sem rascunho).
 */
(function () {
  'use strict';

  const MIS = { data: null, loading: false, busy: false, form: null, pg: 1, q: '' };
  const PER = 4;   // missões por página: a lista cabe na tela sem rolar muito
  const RAR = {
    comum:    { n: 'Comum',    c: '#A09B8C' },
    raro:     { n: 'Raro',     c: '#38bdf8' },
    epico:    { n: 'Épico',    c: '#c084fc' },
    lendario: { n: 'Lendário', c: '#fbbf24' },
  };
  const TRACK = { tec: 'Técnicos', adm: 'Administradores', all: 'Todos' };
  const ICONS = ['🏆', '🚀', '⚡', '🔥', '🎯', '🛡️', '👑', '⭐', '🎖️', '💪', '🧭', '🛠️', '📈', '✅', '🤝', '⚙️'];
  const $ = (id) => document.getElementById(id);
  const err = (r, fb) => (r && r.data && r.data.error) || fb;
  const track = () => (typeof RKA !== 'undefined' && RKA.track === 'adm') ? 'adm' : 'tec';

  // ------------------------------------------------------------------ textos
  function goalText(m) {
    const mt = MIS.data.metrics[m.metric]; if (!mt) return '';
    const n = (v) => Number(v).toLocaleString('pt-BR');
    const v = m.metric === 'success_rate' ? n(m.target) + '%' : m.metric === 'tma_minutes' ? n(m.target) + ' min' : (m.metric === 'level' || m.metric === 'adm_level') ? 'nível ' + n(m.target) : n(m.target) + ' ' + mt.unit;
    return `${mt.label} ${mt.cmp === '<=' ? '≤' : '≥'} ${v}${m.min > 0 ? ` · mín. ${n(m.min)} ${m.metric === 'tma_minutes' ? 'atendimentos medidos' : 'concluídas'}` : ''}`;
  }

  // ------------------------------------------------------------------ carregamento
  async function load(force) {
    if (MIS.loading || (MIS.data && !force)) return;
    MIS.loading = true;
    try {
      const r = await rotinaApi('GET', '/api/admin/missions');
      if (r.ok) MIS.data = r.data; else showToast(err(r, 'Não foi possível carregar as missões.'), 'error');
    } finally { MIS.loading = false; }
  }

  window.misaRender = async function (box, fresh) {
    if (!box) return;
    if (fresh || !MIS.data) { box.innerHTML = '<div class="skeleton h-32"></div><div class="skeleton h-40"></div><div class="skeleton h-40"></div>'; await load(true); }
    if (!MIS.data) { box.innerHTML = '<div class="p-10 text-center text-slate-500 bg-slate-900/50 border border-slate-800 rounded-3xl">Não foi possível carregar. Abra a página de novo.</div>'; return; }
    paint(box);
  };
  const repaint = () => { const b = $('adm-rank-body'); if (b && typeof state !== 'undefined' && state.admSubTab === 'RANK' && state.rankView === 'MISSIONS') paint(b); };

  // ------------------------------------------------------------------ lista
  function card(m, i, list) {
    const D = MIS.data, r = RAR[m.rarity] || RAR.comum, people = m.track === 'adm' ? D.people.adm : m.track === 'tec' ? D.people.tec : D.people.tec + D.people.adm;
    const pct = people ? Math.round(m.holders * 100 / people) : 0;
    return `<div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 flex gap-3.5 ${m.active ? '' : 'opacity-60'}" style="border-left:3px solid ${r.c}">
      <span class="w-12 h-12 shrink-0 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-2xl">${esc(m.icon)}</span>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap"><h4 class="text-sm font-bold text-white">${esc(m.name)}</h4>
          <span class="px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border" style="color:${r.c};border-color:${r.c}66">${r.n}</span>
          ${m.track === 'all' ? '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-300">Todos</span>' : ''}
          ${m.active ? '' : '<span class="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-700 text-slate-300">Desligada</span>'}</div>
        <p class="text-xs text-slate-400 mt-0.5 leading-snug">${esc(m.descr) || '<i>Sem descrição.</i>'}</p>
        <p class="text-[11px] text-slate-500 mt-1.5"><i class="fa-solid fa-bullseye mr-1 text-slate-600"></i>${esc(goalText(m))}</p>
        <p class="text-[11px] text-slate-500 mt-0.5"><i class="fa-solid fa-signature mr-1 text-slate-600"></i>Título: <b class="italic" style="color:${r.c}">«${esc(m.title)}»</b> · <i class="fa-solid fa-users mr-0.5 text-slate-600"></i><b class="text-slate-300">${m.holders}</b> de ${people} ${m.track === 'adm' ? 'administrador(es)' : m.track === 'tec' ? 'técnico(s)' : 'pessoa(s)'} (${pct}%)</p>
      </div>
      <div class="flex flex-col items-end justify-between gap-2 shrink-0">
        <label class="relative inline-flex items-center cursor-pointer" title="${m.active ? 'Ligada: some de todos os perfis se você desligar' : 'Desligada'}"><input type="checkbox" class="peer sr-only" ${m.active ? 'checked' : ''} ${MIS.busy ? 'disabled' : ''} onchange="misaToggle(${m.id}, this.checked)" aria-label="Missão ligada">
          <span class="relative w-10 h-6 rounded-full bg-slate-700 peer-checked:bg-emerald-500 transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-4"></span></label>
        <div class="flex items-center gap-1">
          <button type="button" onclick="misaMove(${m.id}, 'up')" ${i === 0 || MIS.busy ? 'disabled' : ''} title="Subir" class="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 disabled:opacity-30 transition"><i class="fa-solid fa-arrow-up text-[11px]"></i></button>
          <button type="button" onclick="misaMove(${m.id}, 'down')" ${i === list.length - 1 || MIS.busy ? 'disabled' : ''} title="Descer" class="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 disabled:opacity-30 transition"><i class="fa-solid fa-arrow-down text-[11px]"></i></button>
          <button type="button" onclick="misaEdit(${m.id})" title="Editar" class="w-8 h-8 rounded-lg bg-slate-900 hover:bg-brand-500/20 text-slate-300 hover:text-brand-300 border border-slate-800 transition"><i class="fa-solid fa-pen text-[11px]"></i></button>
          <button type="button" onclick="misaDelete(${m.id})" title="Apagar" class="w-8 h-8 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 border border-slate-800 transition"><i class="fa-solid fa-trash text-[11px]"></i></button></div>
      </div></div>`;
  }

  // a lista (com busca e paginação) é desenhada à parte: a busca não perde o foco do campo
  function filtered(list) { const q = MIS.q.trim().toLowerCase(); return q ? list.filter((m) => (m.name + ' ' + m.title + ' ' + m.descr).toLowerCase().includes(q)) : list; }
  function listHtml(list) {
    const all = filtered(list), pages = Math.max(1, Math.ceil(all.length / PER)); if (MIS.pg > pages) MIS.pg = pages;
    const page = all.slice((MIS.pg - 1) * PER, MIS.pg * PER);
    return `<div class="space-y-2.5">${page.map((m) => card(m, list.indexOf(m), list)).join('') || '<div class="text-xs text-slate-500">Nenhuma missão encontrada.</div>'}</div>
      ${all.length > PER ? `<div class="flex items-center justify-between flex-wrap gap-2 pt-3">${vfPager(all.length, MIS.pg, PER, 'misaPage')}</div>` : ''}`;
  }
  const curList = () => MIS.data.missions.filter((m) => m.track === track() || m.track === 'all');
  window.misaPage = function (n) { MIS.pg = Math.max(1, n); const el = $('mis-list'); if (el && MIS.data) el.innerHTML = listHtml(curList()); };
  window.misaSearch = function (v) { MIS.q = v; MIS.pg = 1; const el = $('mis-list'); if (el && MIS.data) el.innerHTML = listHtml(curList()); };

  function paint(box) {
    const D = MIS.data, tr = track();
    const list = D.missions.filter((m) => m.track === tr || m.track === 'all');
    const intro = rkaCard('fa-trophy text-amber-400', 'Missões, conquistas e títulos',
      `Cada missão mede uma <b class="text-slate-200">meta nos dados reais</b>; quem cumpre ganha a <b class="text-slate-200">conquista</b> (permanente) e um <b class="text-slate-200">título</b> para o perfil. É medido sozinho (ao abrir o sistema, ao concluir verificações e na manutenção diária) e vale também para o histórico. <b class="text-slate-200">Desligar ou apagar</b> remove dos perfis.`,
      `<div class="flex flex-wrap items-center gap-2">
        <button type="button" onclick="misaNew()" class="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold transition"><i class="fa-solid fa-plus mr-1.5"></i>Nova missão</button>
        <button type="button" onclick="misaRecalc()" ${MIS.busy ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50"><i class="fa-solid fa-rotate mr-1.5 text-amber-300"></i>${MIS.busy ? 'Calculando...' : 'Recalcular para todos'}</button>
        <span class="text-[11px] text-slate-500">${D.missions.length} de ${D.limits.max} missões · ${D.missions.filter((m) => m.active).length} ligadas</span></div>`);
    const lst = rkaCard('fa-list-check text-brand-400', 'Missões', 'A ordem aqui é a ordem em que aparecem no perfil. Missões marcadas como "Todos" aparecem nas duas trilhas.',
      `${rankTrackTabs(tr)}<div class="flex flex-wrap items-center gap-2 my-3"><input type="search" placeholder="Buscar missão..." value="${esc(MIS.q)}" oninput="misaSearch(this.value)" class="flex-1 min-w-[10rem] ${rkaInput}"></div><div id="mis-list">${listHtml(list)}</div>`);
    box.innerHTML = intro + lst;
  }

  // ------------------------------------------------------------------ ações da lista
  async function post(path, body) { MIS.busy = true; repaint(); try { return await rotinaApi('POST', path, body); } finally { MIS.busy = false; } }
  window.misaToggle = async function (id, on) {
    const m = MIS.data.missions.find((x) => x.id === id); if (!m) return;
    const r = await post('/api/admin/missions/save', { ...m, min_n: m.min, active: on });
    if (r.ok) { MIS.data = r.data; showToast(on ? 'Missão ligada.' : 'Missão desligada: sumiu dos perfis.', 'success'); } else showToast(err(r, 'Não foi possível alterar.'), 'error');
    repaint();
  };
  window.misaMove = async function (id, dir) {
    const r = await post('/api/admin/missions/move', { id, dir });
    if (r.ok) MIS.data = r.data; else showToast(err(r, 'Não foi possível mover.'), 'error');
    repaint();
  };
  window.misaDelete = async function (id) {
    const m = MIS.data.missions.find((x) => x.id === id); if (!m) return;
    if (!(await askConfirm({ tone: 'danger', icon: 'fa-trophy', title: 'Apagar esta missão?', ok: 'Apagar missão', cancel: 'Manter',
      html: `<p>A missão <b class="text-slate-100">${esc(m.name)}</b> será apagada.${m.holders ? ` <b class="text-slate-100">${m.holders}</b> pessoa(s) já a conquistaram: a conquista e o título <b class="text-slate-100">«${esc(m.title)}»</b> serão removidos de todos os perfis.` : ''}</p><p class="mt-2 text-slate-400">Para só esconder, use o botão de liga/desliga: nada é perdido e dá para religar.</p>` }))) return;
    const r = await post('/api/admin/missions/delete', { id });
    if (r.ok) { MIS.data = r.data; showToast('Missão apagada.', 'success'); } else showToast(err(r, 'Não foi possível apagar.'), 'error');
    repaint();
  };
  window.misaRecalc = async function () {
    const r = await post('/api/admin/missions/recalc', {});
    if (r.ok) { MIS.data = r.data; showToast(r.data.unlocked ? `${r.data.unlocked} conquista(s) nova(s) para ${r.data.people} pessoa(s).` : `Tudo em dia: ${r.data.people} pessoa(s) conferida(s), nada novo.`, 'success'); } else showToast(err(r, 'Não foi possível recalcular.'), 'error');
    repaint();
  };

  // ------------------------------------------------------------------ editor
  const blank = () => ({ id: null, name: '', descr: '', icon: '🏆', metric: 'done', target: 10, min_n: 0, rarity: 'comum', title: '', track: track() === 'adm' ? 'adm' : 'tec', active: true });
  window.misaNew = function () { MIS.form = blank(); if (MIS.form.track === 'adm') MIS.form.metric = 'adm_ops'; openForm('Nova missão', 'Nova'); };
  window.misaEdit = function (id) {
    const m = MIS.data.missions.find((x) => x.id === id); if (!m) return;
    MIS.form = { id: m.id, name: m.name, descr: m.descr, icon: m.icon, metric: m.metric, target: m.target, min_n: m.min, rarity: m.rarity, title: m.title, track: m.track, active: m.active };
    openForm(m.name, 'Editar missão');
  };
  function openForm(title, eyebrow) { $('mis-m-eyebrow').textContent = eyebrow; $('mis-m-title').textContent = title; formRender(); openModal('modal-mis'); }
  window.misaClose = function () { MIS.form = null; closeModal('modal-mis'); };

  const metricsFor = (tr) => Object.entries(MIS.data.metrics).filter(([, m]) => tr === 'all' ? m.for === 'both' : (m.for === 'both' || m.for === tr));

  function previewHtml() {
    const f = MIS.form, r = RAR[f.rarity] || RAR.comum;
    return `<div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 flex gap-3.5" style="border-left:3px solid ${r.c}">
      <span class="w-12 h-12 shrink-0 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-2xl">${esc(f.icon || '🏆')}</span>
      <div class="min-w-0"><div class="flex items-center gap-2 flex-wrap"><h4 class="text-sm font-bold text-white">${esc(f.name || 'Nome da missão')}</h4><span class="px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border" style="color:${r.c};border-color:${r.c}66">${r.n}</span></div>
        <p class="text-xs text-slate-400 mt-0.5">${esc(f.descr || 'Descrição da missão')}</p>
        <p class="text-[11px] text-slate-500 mt-1">Título: <b class="italic" style="color:${r.c}">«${esc(f.title || (f.name || 'Título').slice(0, 30))}»</b> · Meta: ${esc(goalText({ metric: f.metric, target: Number(f.target) || 0, min: Number(f.min_n) || 0 }))}</p></div></div>`;
  }
  function formRender() {
    const f = MIS.form; if (!f) return;
    const D = MIS.data, mt = D.metrics[f.metric], top = $('mis-m-body').scrollTop;
    const opts = metricsFor(f.track).map(([k, m]) => `<option value="${k}" ${f.metric === k ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
    const btn = (on, onclick, inner, extra) => `<button type="button" onclick="${onclick}" aria-pressed="${on}" class="px-3 py-2 rounded-xl text-xs font-bold border transition ${on ? 'bg-slate-800 border-brand-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'} ${extra || ''}">${inner}</button>`;
    $('mis-m-body').innerHTML = `
      <div id="mis-preview">${previewHtml()}</div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Nome (${D.limits.name} caracteres)</span><input type="text" maxlength="${D.limits.name}" value="${esc(f.name)}" oninput="misaF('name', this.value)" placeholder="Ex.: Centurião" class="${rkaInput}"></label>
        <label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Título que concede (${D.limits.title})</span><input type="text" maxlength="${D.limits.title}" value="${esc(f.title)}" oninput="misaF('title', this.value)" placeholder="Vazio = usa o nome" class="${rkaInput}"></label></div>
      <label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Descrição (${D.limits.descr})</span><input type="text" maxlength="${D.limits.descr}" value="${esc(f.descr)}" oninput="misaF('descr', this.value)" placeholder="Ex.: Conclua 100 verificações." class="${rkaInput}"></label>
      <div><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Ícone</span>
        <div class="flex flex-wrap items-center gap-1.5">${ICONS.map((i) => `<button type="button" onclick="misaF('icon', '${i}', true)" aria-pressed="${f.icon === i}" class="w-9 h-9 rounded-lg border text-lg transition ${f.icon === i ? 'bg-slate-800 border-brand-500' : 'bg-slate-950 border-slate-800 hover:border-slate-600'}">${i}</button>`).join('')}
          <input type="text" maxlength="8" value="${esc(f.icon)}" oninput="misaF('icon', this.value)" aria-label="Ícone (emoji)" class="${rkaInput} !w-20 text-center text-lg"></div></div>
      <div><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Raridade (cor do cartão no perfil)</span>
        <div class="flex flex-wrap gap-2">${Object.entries(RAR).map(([k, r]) => btn(f.rarity === k, `misaF('rarity', '${k}', true)`, `<span class="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style="background:${r.c}"></span>${r.n}`)).join('')}</div></div>
      <div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-3">
        <div><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Vale para</span><div class="flex flex-wrap gap-2">${Object.entries(TRACK).map(([k, l]) => btn(f.track === k, `misaF('track', '${k}', true)`, l)).join('')}</div>
          ${f.track === 'all' ? '<p class="text-[11px] text-slate-500 mt-1.5">"Todos" só aceita métricas comuns às duas trilhas (ex.: dias na equipe).</p>' : ''}</div>
        <label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">O que a missão mede</span><select onchange="misaF('metric', this.value, true)" class="${rkaInput}">${opts}</select>
          <p class="text-[11px] text-slate-500 mt-1">${esc(mt ? mt.help : '')}</p></label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Meta ${mt && mt.cmp === '<=' ? '(no máximo)' : '(no mínimo)'}${mt && mt.unit ? ` · ${esc(mt.unit)}` : ''}</span><input type="number" min="1" step="1" value="${esc(String(f.target))}" oninput="misaF('target', this.value)" class="${rkaInput}"></label>
          ${mt && mt.min ? `<label class="block"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Amostra mínima ${f.metric === 'tma_minutes' ? '(atendimentos medidos)' : '(concluídas)'}</span><input type="number" min="0" step="1" value="${esc(String(f.min_n))}" oninput="misaF('min_n', this.value)" class="${rkaInput}"><span class="block text-[10px] text-slate-500 mt-1">Evita ganhar com poucos casos (ex.: 1 de 1 = 100%).</span></label>` : '<div></div>'}</div></div>
      <label class="flex items-center justify-between gap-4 cursor-pointer rounded-2xl bg-slate-950 border border-slate-800 p-3.5"><span><span class="block text-xs font-bold text-white">Missão ligada</span><span class="block text-[11px] text-slate-400 mt-0.5">Desligada, some dos perfis e o título que ela concede deixa de valer (nada é apagado).</span></span>
        <input type="checkbox" class="peer sr-only" ${f.active ? 'checked' : ''} onchange="misaF('active', this.checked)">
        <span class="relative w-11 h-6 rounded-full bg-slate-700 peer-checked:bg-emerald-500 transition shrink-0 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5"></span></label>`;
    $('mis-m-body').scrollTop = top;
  }
  // rerender = true quando a mudança altera o desenho do formulário (trilha, métrica, raridade, ícone); digitar só atualiza a prévia
  window.misaF = function (k, v, rerender) {
    const f = MIS.form; if (!f) return;
    f[k] = v;
    if (k === 'track') { if (!metricsFor(v).some(([key]) => key === f.metric)) f.metric = metricsFor(v)[0][0]; }
    if (k === 'metric' || k === 'track') { const m = MIS.data.metrics[f.metric]; if (!m.min) f.min_n = 0; if (f.metric === 'success_rate' && Number(f.target) > 100) f.target = 80; }
    if (rerender || k === 'track' || k === 'metric') { formRender(); return; }
    const p = $('mis-preview'); if (p) p.innerHTML = previewHtml();
  };
  window.misaSave = async function () {
    const f = MIS.form; if (!f || MIS.busy) return;
    const body = { ...f, target: Number(f.target), min_n: Number(f.min_n) || 0 };
    if (!body.id) delete body.id;
    const r = await post('/api/admin/missions/save', body);
    if (!r.ok) { showToast(err(r, 'Não foi possível salvar a missão.'), 'error'); repaint(); return; }
    MIS.data = r.data; MIS.form = null; closeModal('modal-mis');
    showToast(body.id ? 'Missão salva.' : 'Missão criada. Quem já a cumpriu ganha na próxima vez que abrir o sistema (ou use "Recalcular para todos").', 'success');
    repaint();
  };
})();
