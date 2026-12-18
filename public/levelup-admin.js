/* levelup-admin.js — painel do ADM: Ranking & Habilidades → Celebração.
 * Carregado depois do index.html (usa as mesmas peças: rotinaApi, askConfirm, showToast, rankArtRaw, RK/RKA, rkaCard...).
 *
 * O que o ADM gerencia aqui:
 *   1) Geral: ligar/desligar, valer para administradores, som, volume (0–150%) e suspense (tremor + relâmpagos antes da revelação);
 *   2) Sons: o do suspense (em loop) e o da revelação (opcionais; sem arquivo, vale o som sintetizado do sistema);
 *   3) Cada nível: celebrar ou não, tema, mensagem (com {nome}, {nivel}, {elo}, {xp}) e até 3 recompensas — com botão Testar;
 *   4) Pessoas: quem já viu a celebração; mostrar de novo, marcar como vista, ou marcar todos como vistos.
 * Tudo grava na hora (sem rascunho): cada controle chama o servidor e mostra o resultado.
 */
(function () {
  'use strict';

  const LUA = { data: null, loading: false, busy: false, edit: null, playing: null, search: '', up: {}, bgBusy: false, bgMsg: '', sec: 'geral', pgB: 1, pgP: 1 };
  const PER_B = 4, PER_P = 6;   // artes e pessoas por página: cada seção cabe na tela sem rolar muito
  const SECS = [['geral', 'fa-sliders', 'Geral'], ['sons', 'fa-music', 'Sons'], ['fundos', 'fa-image', 'Planos de fundo'], ['niveis', 'fa-layer-group', 'Níveis'], ['pessoas', 'fa-users', 'Quem já viu']];
  const THEMES = [['auto', 'Automático', '#94a3b8'], ['gold', 'Dourado', '#fbbf24'], ['cyberpunk', 'Ciberpunk', '#22d3ee'], ['emerald', 'Esmeralda', '#34d399']];
  const KIND_INFO = {
    prep: ['Suspense', 'Toca em loop durante o tremor e os relâmpagos, e fica ao fundo depois.', 'fa-wave-square', 'text-fuchsia-300'],
    reveal: ['Revelação', 'Toca no instante em que o novo nível aparece (no lugar da fanfarra do sistema).', 'fa-bullhorn', 'text-amber-300'],
  };
  const SWATCH = { gold: '#fbbf24', cyberpunk: '#22d3ee', emerald: '#34d399' };
  const $ = (id) => document.getElementById(id);
  const err = (r, fb) => (r && r.data && r.data.error) || fb;
  const fmtSize = (n) => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const track = () => (typeof RKA !== 'undefined' && RKA.track === 'adm') ? 'adm' : 'tec';
  const levelsOf = (tr) => (tr === 'adm' ? RK.adm.levels : RK.levels) || [];
  const themeFor = (theme, lvl) => ['gold', 'cyberpunk', 'emerald'].includes(theme) ? theme : ['gold', 'emerald', 'cyberpunk'][(Math.max(1, lvl) - 1) % 3];

  // mesma regra do servidor (LevelUp::fillMessage): só para a pré-visualização
  function fillMsg(msg, name, lvl, rank, xp) {
    const first = String(name || '').trim().split(/\s+/)[0] || 'campeão';
    const map = { nome: first, nivel: String(lvl), 'nível': String(lvl), elo: rank, patente: rank, xp: Number(xp || 0).toLocaleString('pt-BR') };
    return String(msg).replace(/\{(nome|nivel|nível|elo|patente|xp)\}/gi, (m, k) => map[k.toLowerCase()] != null ? map[k.toLowerCase()] : m);
  }

  // ------------------------------------------------------------------ carregamento
  async function load(force) {
    if (LUA.loading) return;
    if (LUA.data && !force) return;
    LUA.loading = true;
    try {
      const [r] = await Promise.all([rotinaApi('GET', '/api/admin/levelup'), RK.loaded ? null : rankLoad(true)]);
      if (r.ok) LUA.data = r.data;
      else showToast(err(r, 'Não foi possível carregar a celebração.'), 'error');
    } finally { LUA.loading = false; }
  }

  window.luaRender = async function (box, fresh) {
    if (!box) return;
    if (fresh || !LUA.data) {
      box.innerHTML = '<div class="skeleton h-40"></div><div class="skeleton h-32"></div><div class="skeleton h-32"></div>';
      await load(true);
    }
    if (!LUA.data || !RK.loaded) { box.innerHTML = '<div class="p-10 text-center text-slate-500 bg-slate-900/50 border border-slate-800 rounded-3xl">Não foi possível carregar. Abra a página de novo.</div>'; LUA.data = null; return; }
    paint(box);
  };
  const repaint = () => { const b = $('adm-rank-body'); if (b && typeof state !== 'undefined' && state.admSubTab === 'RANK' && state.rankView === 'CELEBRATE') paint(b); };

  // ------------------------------------------------------------------ peças
  const sw = (key, on, label, help) => `<label class="flex items-start justify-between gap-4 cursor-pointer py-2.5">
      <span class="min-w-0"><span class="block text-xs font-bold text-white">${label}</span><span class="block text-[11px] text-slate-400 leading-snug mt-0.5">${help}</span></span>
      <input type="checkbox" class="peer sr-only" ${on ? 'checked' : ''} ${LUA.busy ? 'disabled' : ''} onchange="luaSetting('${key}', this.checked)">
      <span class="relative w-11 h-6 rounded-full bg-slate-700 peer-checked:bg-emerald-500 transition shrink-0 mt-0.5 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-400"></span></label>`;

  function generalCard(D) {
    const s = D.settings, off = !s.enabled;
    return rkaCard('fa-wand-magic-sparkles text-amber-400', 'Celebração de subida de nível',
      'Quando alguém sobe de nível, o sistema mostra uma tela de comemoração (tremor, relâmpagos, fanfarra e recompensas). Cada pessoa vê <b class="text-slate-200">uma vez</b> por nível conquistado; se pular vários níveis de uma vez, vê só a do nível final. Quem já estava num nível quando você ligou <b class="text-slate-200">não</b> é celebrado retroativamente.',
      `<div class="divide-y divide-slate-800">
        ${sw('enabled', s.enabled, 'Celebração ligada', 'Desligada, ninguém vê a tela (o nível continua subindo normalmente e nada fica acumulado para depois).')}
        <div class="${off ? 'opacity-50 pointer-events-none' : ''}">
          ${sw('adm', s.adm, 'Também para administradores', 'Os administradores têm níveis próprios (categoria superior) e podem ter a mesma comemoração.')}
          <div class="py-2.5">
            <div class="text-xs font-bold text-white">Quando a pessoa sobe de nível e só abre o sistema depois</div>
            <div class="text-[11px] text-slate-400 leading-snug mt-0.5">A celebração fica guardada até a pessoa abrir o sistema: ninguém perde. Escolha como mostrá-la a quem estava fora.</div>
            <div class="flex flex-wrap gap-2 mt-2">${[['celebrate', 'fa-wand-magic-sparkles', 'Celebração completa'], ['notice', 'fa-bell', 'Só um aviso (abre se quiser)'], ['off', 'fa-ban', 'Não mostrar']].map(([k, ic, l]) => `<button type="button" onclick="luaSetting('late', '${k}')" aria-pressed="${s.late === k}" class="px-3 py-2 rounded-xl text-xs font-bold border transition ${s.late === k ? 'bg-slate-800 border-brand-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'}"><i class="fa-solid ${ic} mr-1.5 ${s.late === k ? 'text-amber-300' : 'text-slate-500'}"></i>${l}</button>`).join('')}</div>
            <p class="text-[11px] text-slate-500 mt-1.5">${{ celebrate: 'A tela completa abre assim que a pessoa entra.', notice: 'Aparece um aviso no topo, que fica até a pessoa abrir a celebração ou dispensar (mesmo se fechar e voltar).', off: 'Nada é mostrado: o nível só é anotado como visto.' }[s.late]} Se a pessoa estiver com o sistema aberto quando subir, a celebração completa abre na hora.</p>
          </div>
          ${sw('catchup', s.catchup, 'Mostrar o que foi desbloqueado nos níveis intermediários', 'Quem pula vários níveis de uma vez vê, na celebração do último, também as recompensas dos níveis do caminho (até 6), para nada passar batido.')}
          ${sw('suspense', s.suspense, 'Suspense antes da revelação', 'Ligado: ~2,6 s de tremor e relâmpagos antes de mostrar o nível. Desligado: a revelação é quase imediata.')}
          ${sw('sound', s.sound, 'Som', 'Desligado, a celebração é totalmente silenciosa. Cada pessoa ainda pode silenciar pelo botão da própria tela.')}
          <div class="py-2.5 ${s.sound ? '' : 'opacity-50 pointer-events-none'}">
            <div class="flex items-center justify-between gap-3"><span class="text-xs font-bold text-white">Volume</span><span id="lua-vol-val" class="font-mono text-[11px] text-amber-300">${s.volume}%</span></div>
            <input type="range" min="0" max="150" step="5" value="${s.volume}" class="w-full mt-2 accent-amber-400 cursor-pointer" oninput="byId('lua-vol-val').textContent = this.value + '%'" onchange="luaSetting('volume', parseInt(this.value, 10))" aria-label="Volume da celebração">
            <p class="text-[11px] text-slate-500 mt-1">Acima de 100% o som é reforçado com um compressor, sem estourar. Vale também para os arquivos que você enviar.</p>
          </div>
        </div>
      </div>`);
  }

  function audioCard(D) {
    const row = (kind) => {
      const a = D.audio[kind], I = KIND_INFO[kind];
      return `<div class="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
        <span class="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 ${I[3]}"><i class="fa-solid ${I[2]}"></i></span>
        <div class="min-w-0 flex-1"><div class="text-xs font-bold text-white">${I[0]}</div><div class="text-[11px] text-slate-400 leading-snug">${I[1]}</div>
          ${LUA.up[kind] ? `<div class="mt-1.5"><div class="h-1.5 rounded-full bg-slate-800 overflow-hidden"><div class="h-full bg-brand-500 transition-all" style="width:${LUA.up[kind].pct}%"></div></div><div class="text-[11px] text-slate-400 mt-1">${esc(LUA.up[kind].msg)}</div></div>` : ''}
          <div class="text-[11px] mt-1 ${a ? 'text-emerald-300' : 'text-slate-500'} truncate ${LUA.up[kind] ? 'hidden' : ''}">${a ? `<i class="fa-solid fa-file-audio mr-1"></i>${esc(a.name)} · ${fmtSize(a.size)}` : '<i class="fa-solid fa-music mr-1"></i>Som padrão do sistema'}</div></div>
        <div class="flex items-center gap-1.5 shrink-0 text-xs font-bold">
          ${a ? `<button type="button" onclick="luaPlay('${kind}')" class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition" title="Ouvir"><i class="fa-solid ${LUA.playing === kind ? 'fa-stop' : 'fa-play'}"></i></button>` : ''}
          <button type="button" onclick="byId('lua-file-${kind}').click()" ${LUA.busy ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition disabled:opacity-50"><i class="fa-solid fa-upload mr-1.5 text-brand-400"></i>${a ? 'Trocar' : 'Enviar'}</button>
          ${a ? `<button type="button" onclick="luaAudioRemove('${kind}')" ${LUA.busy ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 border border-slate-700 transition disabled:opacity-50" title="Voltar ao som padrão"><i class="fa-solid fa-trash"></i></button>` : ''}
          <input type="file" id="lua-file-${kind}" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac" class="hidden" onchange="luaAudioPick('${kind}', this)">
        </div></div>`;
    };
    return rkaCard('fa-music text-fuchsia-400', 'Sons (opcional)',
      `Sem arquivo, o sistema usa o som sintetizado do template (trovão, ambiência e fanfarra). Aceita MP3, WAV, OGG, M4A/AAC, WebM e FLAC de até <b class="text-slate-200">${fmtSize(D.audioMax)}</b> cada.`,
      `<div class="space-y-2.5">${row('prep')}${row('reveal')}</div>`);
  }

  function bgCard(D) {
    const pages = Math.max(1, Math.ceil(D.bgs.length / PER_B)); if (LUA.pgB > pages) LUA.pgB = pages;
    const items = D.bgs.slice((LUA.pgB - 1) * PER_B, LUA.pgB * PER_B).map((b) => `<div class="rounded-2xl bg-slate-950 border border-slate-800 p-2.5 flex items-center gap-3">
        <span class="relative lu-bg-thumb" style="width:5.5rem;height:3.4rem;background-image:url(api.php?r=levelup/bg&id=${b.id}&p=1)">${b.animated ? '<span class="lu-gif-badge">GIF</span>' : ''}</span>
        <div class="min-w-0 flex-1"><div class="text-xs font-bold text-white truncate">${esc(b.name)}</div><div class="text-[11px] text-slate-400">${b.w}×${b.h} px${b.animated ? ` · ${b.frames} quadros · ${(b.ms / 1000).toFixed(1).replace('.', ',')} s` : ''} · ${fmtSize(b.size)} · ${b.uses ? `oferecida em ${b.uses} nível(is)` : 'ainda sem uso'}</div></div>
        <button type="button" onclick="luaBgDelete(${b.id})" ${LUA.busy ? 'disabled' : ''} class="w-9 h-9 shrink-0 rounded-xl bg-slate-900 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 border border-slate-800 transition disabled:opacity-40" title="Apagar arte"><i class="fa-solid fa-trash text-xs"></i></button></div>`).join('');
    return rkaCard('fa-image text-sky-400', 'Planos de fundo (artes)',
      `Opcional. Os <b class="text-slate-200">8 planos de fundo prontos</b> já aparecem ao criar uma recompensa. Aqui você envia <b class="text-slate-200">artes suas</b> (até ${D.bgCount}): imagem JPG, PNG ou WebP (uma faixa larga, de preferência <b class="text-slate-200">1600×500</b>, reduzida automaticamente) ou <b class="text-slate-200">GIF animado</b>. Depois, escolha a arte em <i>Recompensas → Plano de fundo</i> de cada nível.
       <span class="block mt-1.5 text-slate-400"><i class="fa-solid fa-film text-fuchsia-300 mr-1"></i><b class="text-slate-300">GIF:</b> até ${fmtSize(D.gif.maxBytes)}, ${D.gif.maxW}×${D.gif.maxH} px, ${D.gif.maxFrames} quadros e ${D.gif.maxMs / 1000} s por ciclo (sugestão: <b class="text-slate-300">800×300</b>, até 100 quadros). Para não pesar, <b class="text-slate-300">só anima no perfil e ao passar o mouse na Equipe</b>; nas listas e miniaturas aparece o primeiro quadro, e com "reduzir movimento" ativo fica sempre parado.</span>`,
      `<div class="space-y-2">${items || '<div class="text-xs text-slate-500">Nenhuma arte enviada ainda.</div>'}</div>
       ${D.bgs.length > PER_B ? `<div class="flex items-center justify-between flex-wrap gap-2 pt-3">${vfPager(D.bgs.length, LUA.pgB, PER_B, 'luaBgPage')}</div>` : ''}
       <div class="mt-3 flex items-center gap-2 flex-wrap"><button type="button" onclick="byId('lua-bg-file').click()" ${LUA.busy || LUA.bgBusy || D.bgs.length >= D.bgCount ? 'disabled' : ''} class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50"><i class="fa-solid fa-upload mr-1.5 text-brand-400"></i>${LUA.bgBusy ? esc(LUA.bgMsg || 'Enviando...') : 'Enviar arte'}</button>
         <span class="text-[11px] text-slate-500">O nome da arte é o do arquivo.</span>
         <input type="file" id="lua-bg-file" accept="image/jpeg,image/png,image/webp,image/gif,.gif" class="hidden" onchange="luaBgPick(this)"></div>`);
  }

  function levelsCard(D) {
    const tr = track(), L = levelsOf(tr), C = D.cel[tr] || {};
    const cards = L.map((l) => {
      const c = C[l.lvl] || { on: true, theme: 'auto', msg: null, rewards: [] };
      const th = themeFor(c.theme, l.lvl);
      const chips = [
        c.on ? `<span class="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">Ligada</span>` : `<span class="px-1.5 py-0.5 rounded-md bg-slate-700/60 text-slate-400 text-[10px] font-bold">Desligada</span>`,
        `<span class="inline-flex items-center gap-1 text-[10px] text-slate-400"><span class="w-2 h-2 rounded-full" style="background:${SWATCH[th]}"></span>${c.theme === 'auto' ? 'Auto' : THEMES.find((t) => t[0] === c.theme)[1]}</span>`,
        `<span class="text-[10px] text-slate-500">${c.rewards.length ? c.rewards.length + ' recompensa' + (c.rewards.length > 1 ? 's' : '') + (c.rewards.some((r) => r.deco) ? ' · ' + c.rewards.filter((r) => r.deco).length + ' moldura' : '') + (c.rewards.some((r) => r.bg) ? ' · ' + c.rewards.filter((r) => r.bg).length + ' fundo' : '') : 'recompensas automáticas'}</span>`,
        c.msg ? '<span class="text-[10px] text-slate-500">· mensagem própria</span>' : '',
      ].join('');
      return `<div class="group relative bg-slate-950 border border-slate-800 hover:border-brand-500/50 rounded-2xl p-3 flex items-center gap-3 transition ${c.on ? '' : 'opacity-70'}">
        <button type="button" onclick="luaEditOpen(${l.lvl})" class="flex items-center gap-3 min-w-0 flex-1 text-left" aria-label="Editar a celebração do nível ${l.lvl}">
          ${rkSlot(rankArtRaw(l.art, l.lvl, l.imgV, 44, tr, true, { seed: tr + ':' + l.lvl }), 44)}
          <span class="min-w-0"><span class="block text-[10px] font-black uppercase tracking-wider text-slate-500">Nível ${l.lvl}</span><span class="block text-sm font-bold text-white truncate">${esc(l.name)}</span>
            <span class="flex items-center gap-2 flex-wrap mt-1">${chips}</span></span>
        </button>
        <button type="button" onclick="luaPreviewLevel(${l.lvl})" title="Testar esta celebração" class="shrink-0 w-9 h-9 rounded-xl bg-slate-900 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-800 transition flex items-center justify-center"><i class="fa-solid fa-play text-xs"></i></button>
      </div>`;
    }).join('');
    return rkaCard('fa-layer-group text-brand-400', 'Celebração de cada nível',
      'Cada nível tem a sua: ligar ou desligar, tema, mensagem e recompensas. O botão <i class="fa-solid fa-play text-[10px]"></i> mostra a tela exatamente como a pessoa verá (sem registrar nada). A celebração acompanha o nível se você mudar a ordem dos níveis.',
      `${rankTrackTabs(tr)}<div class="${rkaGrid}">${cards || '<div class="text-xs text-slate-500">Nenhum nível.</div>'}</div>`);
  }

  const STATE_CHIP = {
    pending: ['bg-amber-500/15 text-amber-300', 'fa-hourglass-half', 'Aguardando ver'],
    seen: ['bg-emerald-500/15 text-emerald-300', 'fa-check', 'Já viu'],
    new: ['bg-slate-700/60 text-slate-300', 'fa-circle-dot', 'Ainda não conferido'],
  };
  // lista de pessoas (com busca e paginação); desenhada à parte para a busca não perder o foco do campo
  function peopleList(D) {
    const q = LUA.search.trim().toLowerCase(), order = { pending: 0, new: 1, seen: 2 };
    const rows = D.people.filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => order[a.state] - order[b.state] || b.lvl - a.lvl || a.name.localeCompare(b.name, 'pt-BR'));
    const pages = Math.max(1, Math.ceil(rows.length / PER_P)); if (LUA.pgP > pages) LUA.pgP = pages;
    const line = (p) => {
      const L = levelsOf(p.track).find((x) => x.lvl === p.lvl), S = STATE_CHIP[p.state];
      return `<div class="flex items-center gap-3 bg-slate-950 border border-slate-800 rounded-2xl px-3 py-2.5">
        ${L ? rkSlot(rankArtRaw(L.art, L.lvl, L.imgV, 28, p.track, true, { seed: p.id }), 28) : ''}
        <div class="min-w-0 flex-1"><div class="text-xs font-bold text-white truncate">${esc(p.name)} <span class="ml-1 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${p.role === 'ADM' ? 'bg-violet-500/20 text-violet-300' : 'bg-brand-500/20 text-brand-100'}">${p.role === 'ADM' ? 'ADM' : 'Técnico'}</span></div>
          <div class="text-[11px] text-slate-400 truncate">Nível ${p.lvl}${L ? ' · ' + esc(L.name) : ''}${p.ack != null ? ` · celebrado até o ${p.ack}` : ''}</div></div>
        <span class="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold ${S[0]}"><i class="fa-solid ${S[1]}"></i>${S[2]}</span>
        <div class="flex gap-1.5 shrink-0">
          <button type="button" onclick="luaManage('replay', '${esc(p.id)}')" ${p.lvl < 2 || LUA.busy ? 'disabled' : ''} title="${p.lvl < 2 ? 'No primeiro nível ainda não há ascensão' : 'Mostrar a celebração de novo na próxima vez que abrir o sistema'}" class="w-9 h-9 rounded-xl bg-slate-900 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-800 transition flex items-center justify-center disabled:opacity-30 disabled:hover:bg-slate-900 disabled:hover:text-slate-300"><i class="fa-solid fa-rotate-right text-xs"></i></button>
          <button type="button" onclick="luaManage('seen', '${esc(p.id)}')" ${p.state === 'seen' || LUA.busy ? 'disabled' : ''} title="Marcar como vista (não celebrar)" class="w-9 h-9 rounded-xl bg-slate-900 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-300 border border-slate-800 transition flex items-center justify-center disabled:opacity-30 disabled:hover:bg-slate-900 disabled:hover:text-slate-300"><i class="fa-solid fa-check text-xs"></i></button>
        </div></div>`;
    };
    return `<div class="space-y-1.5">${rows.slice((LUA.pgP - 1) * PER_P, LUA.pgP * PER_P).map(line).join('') || '<div class="text-xs text-slate-500 p-3">Ninguém encontrado.</div>'}</div>
      ${rows.length > PER_P ? `<div class="flex items-center justify-between flex-wrap gap-2 pt-3">${vfPager(rows.length, LUA.pgP, PER_P, 'luaPplPage')}</div>` : ''}`;
  }
  function peopleCard(D) {
    const nPend = D.people.filter((p) => p.state === 'pending').length;
    return rkaCard('fa-users text-emerald-400', 'Quem já viu',
      `A celebração aparece quando a pessoa abre o sistema (ou na hora, se estiver com ele aberto). <b class="text-slate-200">Mostrar de novo</b> repete a do nível atual; <b class="text-slate-200">Marcar como vista</b> cancela uma pendente. ${nPend ? `Agora: <b class="text-amber-300">${nPend}</b> aguardando ver.` : 'Agora: ninguém aguardando.'}`,
      `<div class="flex flex-wrap items-center gap-2 mb-3">
        <input type="search" placeholder="Buscar pessoa..." value="${esc(LUA.search)}" oninput="luaSearch(this.value)" class="flex-1 min-w-[10rem] ${rkaInput}">
        <button type="button" onclick="luaSeenAll()" ${LUA.busy ? 'disabled' : ''} class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50"><i class="fa-solid fa-check-double mr-1.5 text-emerald-400"></i>Marcar todos como vistos</button></div>
       <div id="lua-people">${peopleList(D)}</div>`);
  }

  // uma seção por vez (sub-abas): sem rolar por uma página enorme
  function paint(box) {
    const D = LUA.data; if (!D) return;
    const nav = `<div class="flex flex-wrap gap-2" role="tablist" aria-label="Seções da celebração">${SECS.map(([k, ico, l]) => `<button type="button" role="tab" aria-selected="${LUA.sec === k}" onclick="luaSec('${k}')" class="px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${LUA.sec === k ? 'bg-brand-500 text-white' : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600'}"><i class="fa-solid ${ico}"></i>${l}</button>`).join('')}</div>`;
    const cards = { geral: generalCard, sons: audioCard, fundos: bgCard, niveis: levelsCard, pessoas: peopleCard };
    box.innerHTML = nav + (cards[LUA.sec] || generalCard)(D);
  }
  window.luaSec = function (k) { LUA.sec = k; repaint(); };
  window.luaBgPage = function (n) { LUA.pgB = Math.max(1, n); repaint(); };
  window.luaPplPage = function (n) { LUA.pgP = Math.max(1, n); const el = $('lua-people'); if (el && LUA.data) el.innerHTML = peopleList(LUA.data); };

  // ------------------------------------------------------------------ ações: configurações gerais
  async function post(path, body) {
    LUA.busy = true;
    try { return await rotinaApi('POST', path, body); } finally { LUA.busy = false; }
  }
  window.luaSetting = async function (key, value) {
    const r = await post('/api/admin/levelup/save', { settings: { [key]: value } });
    if (r.ok) { LUA.data = r.data; showToast('Configuração salva.', 'success'); } else showToast(err(r, 'Não foi possível salvar.'), 'error');
    repaint();
  };
  window.luaSearch = function (v) {
    LUA.search = v; LUA.pgP = 1;
    const el = $('lua-people'); if (el && LUA.data) el.innerHTML = peopleList(LUA.data);
  };

  // ------------------------------------------------------------------ sons
  let audioEl = null;
  function stopPlay() { if (audioEl) { try { audioEl.pause(); } catch (_) { /* já parado */ } audioEl = null; } LUA.playing = null; }
  window.luaPlay = function (kind) {
    if (LUA.playing === kind) { stopPlay(); repaint(); return; }
    stopPlay();
    const a = LUA.data && LUA.data.audio[kind]; if (!a) return;
    audioEl = new Audio('api.php?r=levelup/audio&kind=' + kind + '&v=' + a.v);
    audioEl.onended = () => { stopPlay(); repaint(); };
    audioEl.play().catch(() => { showToast('O navegador não conseguiu tocar este arquivo.', 'error'); stopPlay(); repaint(); });
    LUA.playing = kind; repaint();
  };
  const syncPreload = () => (window.RotinaLevelUp && LUA.data) ? RotinaLevelUp.preload({ audio: { prep: LUA.data.audio.prep && LUA.data.audio.prep.v, reveal: LUA.data.audio.reveal && LUA.data.audio.reveal.v } }) : Promise.resolve();
  // envio em pedaços de 1 MB (como o plano de fundo do login): não esbarra nos limites de upload do PHP nem do Nginx
  window.luaAudioPick = async function (kind, input) {
    const f = input.files && input.files[0]; input.value = '';
    if (!f || LUA.up[kind]) return;
    if (f.size > LUA.data.audioMax) { showToast(`Arquivo grande demais (${fmtSize(f.size)}). O máximo é ${fmtSize(LUA.data.audioMax)}.`, 'warning'); return; }
    stopPlay();
    const step = LUA.data.chunkBytes || 1048576;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
    LUA.up[kind] = { pct: 0, msg: 'Enviando...' }; repaint();
    try {
      for (let off = 0; off < f.size; off += step) {
        const part = f.slice(off, off + step);
        let r = null;
        for (let t = 0; t < 3; t++) {   // falha de rede: tenta o mesmo pedaço de novo
          r = await sysApi('POST', `admin/levelup/audio/chunk&id=${id}&o=${off}`, part, true);
          if (r.status !== 0) break;
        }
        if (!r.ok) throw new Error((r.data && r.data.error) || 'O envio foi interrompido. Tente de novo.');
        const done = off + part.size;
        LUA.up[kind] = { pct: Math.round(done * 100 / f.size), msg: `Enviando... ${fmtSize(done)} de ${fmtSize(f.size)}` };
        repaint();
      }
      LUA.up[kind] = { pct: 100, msg: 'Finalizando...' }; repaint();
      const fin = await post('/api/admin/levelup/audio/finish', { id, kind, name: f.name });
      if (!fin.ok) throw new Error(err(fin, 'Não foi possível concluir o envio.'));
      LUA.data.audio = fin.data.audio; showToast('Som enviado.', 'success'); syncPreload();
    } catch (e) {
      showToast(e.message || 'Falha ao enviar o som.', 'error');
    } finally { delete LUA.up[kind]; repaint(); }
  };
  window.luaAudioRemove = async function (kind) {
    if (!(await askConfirm({ tone: 'warn', icon: 'fa-music', title: 'Voltar ao som padrão?', ok: 'Remover arquivo', cancel: 'Manter', html: `<p>O arquivo do <b class="text-slate-100">${KIND_INFO[kind][0].toLowerCase()}</b> será apagado do servidor e a celebração volta a usar o som sintetizado do sistema.</p>` }))) return;
    stopPlay();
    const r = await post('/api/admin/levelup/audio', { kind, file: null });
    if (r.ok) { LUA.data.audio = r.data.audio; showToast('Som padrão restaurado.', 'success'); syncPreload(); } else showToast(err(r, 'Não foi possível remover.'), 'error');
    repaint();
  };

  // ------------------------------------------------------------------ artes de plano de fundo
  // reduz no navegador (largura máx. 1600 px, JPEG) para o envio ser leve; o servidor confere o conteúdo de novo
  function shrinkImage(file) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Não foi possível abrir a imagem.')); };
      img.onload = () => {
        URL.revokeObjectURL(url);
        const sc = Math.min(1, 1600 / img.width), w = Math.max(1, Math.round(img.width * sc)), h = Math.max(1, Math.round(img.height * sc));
        if (w < 300 || h < 100) { no(new Error('A imagem é pequena demais (mínimo 300×100 px).')); return; }
        const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
        let q = 0.88, d = c.toDataURL('image/jpeg', q);
        while (d.length * 0.75 > LUA.data.bgMax && q > 0.4) { q -= 0.12; d = c.toDataURL('image/jpeg', q); }
        ok(d);
      };
      img.src = url;
    });
  }
  // confere o GIF no navegador (mesmas regras do servidor) para dar o erro claro ANTES de subir; o servidor confere de novo
  function gifProbe(buf, L) {
    const b = new Uint8Array(buf), n = b.length, bad = (m) => new Error(m);
    if (n > L.maxBytes) throw bad(`GIF grande demais (${fmtSize(n)}). O máximo é ${fmtSize(L.maxBytes)}.`);
    const sig = String.fromCharCode(...b.slice(0, 6));
    if (n < 14 || (sig !== 'GIF87a' && sig !== 'GIF89a')) throw bad('O arquivo não é um GIF válido.');
    const w = b[6] | (b[7] << 8), h = b[8] | (b[9] << 8), fl = b[10];
    if (w < 300 || h < 100) throw bad('O GIF é pequeno demais (mínimo 300×100 px).');
    if (w > L.maxW || h > L.maxH) throw bad(`O GIF tem ${w}×${h} px e o máximo é ${L.maxW}×${L.maxH}. Reduza as dimensões (sugestão: 800×300).`);
    const skip = (p) => { while (p < n) { const l = b[p++]; if (l === 0) return p; p += l; } return -1; };
    let pos = 13 + ((fl & 0x80) ? 3 * (1 << ((fl & 7) + 1)) : 0), frames = 0, ms = 0, delay = 0, closed = false;
    while (pos < n) {
      const t = b[pos++];
      if (t === 0x3b) { closed = true; break; }
      if (t === 0x21) { const lab = b[pos++]; if (lab === 0xf9 && b[pos] === 4) delay = b[pos + 2] | (b[pos + 3] << 8); pos = skip(pos); if (pos < 0) break; }
      else if (t === 0x2c) {
        const f = b[pos + 8]; pos += 9 + ((f & 0x80) ? 3 * (1 << ((f & 7) + 1)) : 0) + 1; pos = skip(pos); if (pos < 0) break;
        frames++; ms += (delay <= 1 ? 10 : delay) * 10; delay = 0;
        if (frames > L.maxFrames) throw bad(`O GIF tem quadros demais (máx. ${L.maxFrames}). Reduza a duração ou a taxa de quadros.`);
      } else break;
    }
    if (!closed || frames < 1) throw bad('O GIF está incompleto ou corrompido.');
    if (w * h * frames > L.maxPixels) throw bad('O GIF é pesado demais para exibir (dimensões × quadros). Reduza o tamanho ou os quadros (sugestão: 800×300 com até 100 quadros).');
    if (ms > L.maxMs) throw bad(`O GIF dura mais de ${L.maxMs / 1000} segundos por ciclo.`);
    return { w, h, frames, ms };
  }

  // o 1º quadro do GIF como JPEG leve (o navegador desenha só o primeiro quadro de um GIF no canvas)
  function gifPoster(file, L) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Não foi possível abrir o GIF.')); };
      img.onload = () => {
        URL.revokeObjectURL(url);
        const sc = Math.min(1, 800 / img.naturalWidth), w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        let q = 0.82, d = c.toDataURL('image/jpeg', q);
        while (d.length * 0.75 > L.posterMax && q > 0.35) { q -= 0.12; d = c.toDataURL('image/jpeg', q); }
        ok(d);
      };
      img.src = url;
    });
  }

  // envia o arquivo em pedaços de 1 MB (mesma rota dos sons: um envio fica numa área temporária até ser fechado)
  async function sendChunks(file, onProgress) {
    const step = LUA.data.chunkBytes || 1048576;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
    for (let off = 0; off < file.size; off += step) {
      const part = file.slice(off, off + step);
      let r = null;
      for (let t = 0; t < 3; t++) { r = await sysApi('POST', `admin/levelup/audio/chunk&id=${id}&o=${off}`, part, true); if (r.status !== 0) break; }
      if (!r.ok) throw new Error((r.data && r.data.error) || 'O envio foi interrompido. Tente de novo.');
      onProgress(Math.round((off + part.size) * 100 / file.size));
    }
    return id;
  }

  window.luaBgPick = async function (input) {
    const f = input.files && input.files[0]; input.value = '';
    if (!f || LUA.bgBusy) return;
    LUA.bgBusy = true; LUA.bgMsg = 'Preparando...'; repaint();
    try {
      const name = f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Arte';
      if (f.type === 'image/gif' || /\.gif$/i.test(f.name)) {   // GIF: confere, gera o 1º quadro e envia em pedaços
        const L = LUA.data.gif;
        const info = gifProbe(await f.arrayBuffer(), L);
        const poster = info.frames > 1 ? await gifPoster(f, L) : null;
        const id = await sendChunks(f, (pct) => { LUA.bgMsg = `Enviando ${pct}%`; repaint(); });
        LUA.bgMsg = 'Finalizando...'; repaint();
        const r = await post('/api/admin/levelup/bg/gif', { id, name, poster });
        if (!r.ok) throw new Error(err(r, 'Não foi possível concluir o envio do GIF.'));
        LUA.data = r.data; showToast(info.frames > 1 ? `GIF animado enviado (${info.frames} quadros).` : 'Imagem enviada.', 'success');
      } else {
        const data = await shrinkImage(f);
        LUA.bgMsg = 'Enviando...'; repaint();
        const r = await post('/api/admin/levelup/bg', { name, file: data });
        if (!r.ok) throw new Error(err(r, 'Não foi possível enviar a arte.'));
        LUA.data = r.data; showToast('Arte enviada.', 'success');
      }
    } catch (e) { showToast(e.message || 'Falha ao enviar a arte.', 'error'); }
    finally { LUA.bgBusy = false; LUA.bgMsg = ''; repaint(); }
  };
  window.luaBgDelete = async function (id) {
    const b = LUA.data.bgs.find((x) => x.id === id); if (!b) return;
    if (!(await askConfirm({ tone: 'warn', icon: 'fa-image', title: 'Apagar esta arte?', ok: 'Apagar arte', cancel: 'Manter',
      html: `<p>A arte <b class="text-slate-100">${esc(b.name)}</b> será apagada do servidor.${b.uses ? ` Ela é oferecida em <b class="text-slate-100">${b.uses}</b> nível(is): essa recompensa será <b class="text-slate-100">retirada</b>.` : ''} Quem a usa no perfil volta ao padrão.</p>` }))) return;
    const r = await post('/api/admin/levelup/bg/delete', { id });
    if (r.ok) { LUA.data = r.data; showToast('Arte apagada.', 'success'); } else showToast(err(r, 'Não foi possível apagar.'), 'error');
    repaint();
  };

  // ------------------------------------------------------------------ pessoas
  window.luaManage = async function (action, id) {
    const p = LUA.data.people.find((x) => x.id === id); if (!p) return;
    if (action === 'replay' && p.lvl >= 2) {
      const c = (LUA.data.cel[p.track] || {})[p.lvl];
      if (c && !c.on && !(await askConfirm({ tone: 'warn', title: 'Este nível está sem celebração', ok: 'Continuar', cancel: 'Voltar', html: `<p>A celebração do <b class="text-slate-100">nível ${p.lvl}</b> está desligada: <b class="text-slate-100">${esc(p.name)}</b> não verá nada. Ligue-a no cartão do nível primeiro.</p>` }))) return;
    }
    const r = await post('/api/admin/levelup/manage', { action, userId: id });
    if (r.ok) { LUA.data.people = r.data.people; showToast(action === 'replay' ? `A celebração de ${p.name} aparece na próxima vez que abrir o sistema.` : 'Marcada como vista.', 'success'); }
    else showToast(err(r, 'Não foi possível atualizar.'), 'error');
    repaint();
  };
  window.luaSeenAll = async function () {
    const n = LUA.data.people.filter((p) => p.state !== 'seen').length;
    if (!(await askConfirm({ tone: 'warn', icon: 'fa-check-double', title: 'Marcar todos como vistos?', ok: 'Marcar todos', cancel: 'Voltar',
      html: `<p>Todos passam a contar como tendo visto a celebração do <b class="text-slate-100">nível em que estão agora</b>. ${n ? `Isso cancela <b class="text-slate-100">${n}</b> celebração(ões) pendente(s) ou ainda não conferida(s).` : 'Hoje ninguém está pendente.'}</p><p class="mt-2 text-slate-400">Útil depois de reorganizar os níveis ou mudar a regra de XP, para ninguém ser celebrado por causa da mudança.</p>` }))) return;
    const r = await post('/api/admin/levelup/manage', { action: 'seen_all' });
    if (r.ok) { LUA.data.people = r.data.people; showToast('Todos marcados como vistos.', 'success'); } else showToast(err(r, 'Não foi possível atualizar.'), 'error');
    repaint();
  };

  // ------------------------------------------------------------------ pré-visualização (nada é registrado)
  function previewOf(tr, lvl, c) {
    const L = levelsOf(tr), cur = L.find((x) => x.lvl === lvl), nxt = L.find((x) => x.lvl === lvl + 1);
    if (!cur) return false;
    const me = (typeof state !== 'undefined' && state.currentUser) || {}, D = LUA.data, s = D.settings;
    const msg = fillMsg(c.msg || D.defaults.message, me.name, lvl, cur.name, cur.min);
    const perkName = (r) => (((r.bg ? D.defaults.bgs : D.defaults.decos) || []).find((x) => x.key === (r.bg || r.deco)) || {}).name || 'Recompensa';
    let rewards = (c.rewards || []).filter((r) => r.deco || r.bg || (r.title && r.title.trim())).map((r) => ({ icon: r.icon || '✨', title: fillMsg(r.title || perkName(r), me.name, lvl, cur.name, cur.min), desc: r.desc || ((r.deco || r.bg) ? 'Disponível para equipar no seu perfil' : ''), deco: r.deco || null, bg: r.bg || null }));
    if (!rewards.length) rewards = [
      { icon: '🏅', title: 'Novo elo: ' + cur.name, desc: cur.desc || 'Seu novo emblema já aparece no perfil e no ranking' },
      { icon: '⚡', title: Number(cur.min).toLocaleString('pt-BR') + ' XP acumulados', desc: tr === 'adm' ? 'Cada atividade administrativa conta para o próximo nível' : 'Cada verificação concluída conta para o próximo nível' },
      nxt ? { icon: '🎯', title: 'Próxima meta: ' + nxt.name, desc: 'Faltam ' + Number(nxt.min - cur.min).toLocaleString('pt-BR') + ' XP' } : { icon: '👑', title: 'Você chegou ao topo!', desc: 'Este é o nível mais alto da hierarquia' },
    ];
    RotinaLevelUp.show({
      from: Math.max(0, lvl - 1), to: lvl, name: cur.name, message: msg, theme: themeFor(c.theme, lvl), rewards, preview: true,
      artHtml: rankArtRaw(cur.art, cur.lvl, cur.imgV, 70, tr, true, { seed: 'pv' + lvl }),
      cfg: { sound: s.sound, volume: s.volume, suspense: s.suspense, audio: { prep: D.audio.prep && D.audio.prep.v, reveal: D.audio.reveal && D.audio.reveal.v } },
    });
    return true;
  }
  window.luaPreviewLevel = async function (lvl) {
    if (!window.RotinaLevelUp) { showToast('A celebração não carregou. Atualize a página (Ctrl+F5).', 'error'); return; }
    stopPlay();
    const tr = track(), c = (LUA.data.cel[tr] || {})[lvl] || { on: true, theme: 'auto', msg: null, rewards: [] };
    await syncPreload();
    previewOf(tr, lvl, c);
  };

  // ------------------------------------------------------------------ janela de edição de um nível
  window.luaEditOpen = function (lvl) {
    const tr = track(), c = (LUA.data.cel[tr] || {})[lvl];
    const l = levelsOf(tr).find((x) => x.lvl === lvl); if (!l || !c) return;
    LUA.edit = { tr, lvl, name: l.name, draft: { on: c.on, theme: c.theme, msg: c.msg || '', rewards: c.rewards.map((r) => ({ ...r })) } };
    $('lua-m-eyebrow').textContent = (tr === 'adm' ? 'Administradores · ' : '') + 'Nível ' + lvl;
    $('lua-m-title').textContent = l.name;
    modalRender();
    openModal('modal-lua');
  };
  window.luaEditClose = function () { LUA.edit = null; closeModal('modal-lua'); };

  function modalRender() {
    const E = LUA.edit; if (!E) return;
    const d = E.draft, body = $('lua-m-body'), top = body.scrollTop, max = LUA.data.defaults.maxRewards, msgMax = LUA.data.defaults.msgMax;
    const themeBtn = ([k, label, color]) => `<button type="button" onclick="luaM('theme', '${k}')" aria-pressed="${d.theme === k}" class="px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-2 ${d.theme === k ? 'bg-slate-800 border-brand-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'}"><span class="w-3 h-3 rounded-full" style="background:${color}"></span>${label}</button>`;
    const chip = (v) => `<button type="button" onclick="luaInsert('${v}')" class="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-amber-200 border border-slate-700 transition">${v}</button>`;
    const decos = LUA.data.defaults.decos || [];
    const bgs = LUA.data.defaults.bgs || [];
    const kindBtn = (i, k, label, on) => `<button type="button" onclick="luaRKind(${i}, '${k}')" aria-pressed="${on}" class="px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${on ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">${label}</button>`;
    const rw = d.rewards.map((r, i) => {
      const isDeco = !!r.deco, isBg = !!r.bg, cat = isBg ? bgs.find((x) => x.key === r.bg) : decos.find((x) => x.key === r.deco), isText = !isDeco && !isBg;
      const picker = isDeco ? `<div class="col-span-6"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Moldura (aparece ao redor da foto de quem chegar a este nível)</span>
          <div class="flex flex-wrap gap-2.5">${decos.map((x) => `<button type="button" onclick="luaRDeco(${i}, '${x.key}')" aria-pressed="${r.deco === x.key}" title="${esc(x.name)} — ${esc(x.desc)}" class="w-16 flex flex-col items-center gap-1 text-[10px] ${r.deco === x.key ? 'text-white' : 'text-slate-400 hover:text-slate-200'}">
            <span class="relative m-1 lu-deco lu-deco-${esc(x.key)} lu-deco-sm w-11 h-11 rounded-2xl ${r.deco === x.key ? 'bg-slate-700' : 'bg-slate-800'} flex items-center justify-center text-lg">${esc(x.icon)}</span><span class="leading-tight text-center w-full truncate">${esc(x.name.replace('Moldura ', ''))}</span></button>`).join('')}</div></div>` : '';
      const bgPicker = isBg ? `<div class="col-span-6"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Plano de fundo (aparece no perfil de quem chegar a este nível)</span>
          <div class="flex flex-wrap gap-2.5">${bgs.map((x) => `<button type="button" onclick="luaRBg(${i}, '${esc(x.key)}')" aria-pressed="${r.bg === x.key}" title="${esc(x.name)}${x.custom ? ' (arte enviada)' : ''}" class="w-[4.5rem] flex flex-col items-center gap-1 text-[10px] ${r.bg === x.key ? 'text-white' : 'text-slate-400 hover:text-slate-200'}">
            <span class="relative lu-bg-thumb ${x.custom ? '' : 'lu-bg-' + esc(x.key)} ${r.bg === x.key ? 'ring-2 ring-brand-400' : ''}" ${x.custom ? `style="background-image:url(api.php?r=levelup/bg&id=${x.id}&p=1)"` : ''}>${x.animated ? '<span class="lu-gif-badge">GIF</span>' : ''}</span><span class="leading-tight text-center w-full truncate">${esc(x.name)}</span></button>`).join('')}</div>
          <p class="text-[10px] text-slate-500 mt-1.5">Quer uma arte sua? Envie em <b class="text-slate-300">Planos de fundo (artes)</b>, mais abaixo na página; ela aparece aqui para escolher.</p></div>` : '';
      return `<div class="rounded-2xl bg-slate-950 border border-slate-800 p-3 grid grid-cols-6 gap-2 items-end">
        <div class="col-span-6 flex items-center justify-between gap-2"><div class="flex flex-wrap gap-1.5">${kindBtn(i, 'text', 'Texto livre', isText)}${kindBtn(i, 'deco', '<i class="fa-solid fa-id-badge mr-1"></i>Decoração', isDeco)}${kindBtn(i, 'bg', '<i class="fa-solid fa-image mr-1"></i>Plano de fundo', isBg)}</div>
          <button type="button" onclick="luaRDel(${i})" class="w-9 h-8 rounded-xl bg-slate-800 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 border border-slate-700 transition" title="Remover recompensa"><i class="fa-solid fa-trash text-xs"></i></button></div>
        ${picker}${bgPicker}
        ${(isDeco || isBg) ? '' : `<label class="col-span-2 sm:col-span-1"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Ícone</span><input type="text" maxlength="8" value="${esc(r.icon)}" oninput="luaR(${i}, 'icon', this.value)" class="${rkaInput} text-center text-base" aria-label="Ícone da recompensa ${i + 1}"></label>`}
        <label class="${(isDeco || isBg) ? 'col-span-6' : 'col-span-4 sm:col-span-5'}"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Título</span><input type="text" maxlength="60" value="${esc(r.title)}" oninput="luaR(${i}, 'title', this.value)" placeholder="${(isDeco || isBg) && cat ? esc(cat.name) + ' (nome padrão)' : 'Ex.: Folga de 1 hora'}" class="${rkaInput}"></label>
        <label class="col-span-6"><span class="block text-[10px] font-black uppercase text-slate-500 mb-1">Descrição</span><input type="text" maxlength="120" value="${esc(r.desc)}" oninput="luaR(${i}, 'desc', this.value)" placeholder="${(isDeco || isBg) ? 'Ex.: Equipe no seu perfil para todos verem' : 'Ex.: Válida no próximo mês'}" class="${rkaInput}"></label></div>`;
    }).join('');
    body.innerHTML = `
      <label class="flex items-start justify-between gap-4 cursor-pointer rounded-2xl bg-slate-950 border border-slate-800 p-3.5">
        <span><span class="block text-xs font-bold text-white">Celebrar este nível</span><span class="block text-[11px] text-slate-400 mt-0.5">Desligado, quem chegar aqui não vê tela nenhuma (o nível sobe normalmente).</span></span>
        <input type="checkbox" class="peer sr-only" ${d.on ? 'checked' : ''} onchange="luaM('on', this.checked)">
        <span class="relative w-11 h-6 rounded-full bg-slate-700 peer-checked:bg-emerald-500 transition shrink-0 mt-0.5 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5"></span></label>
      <div class="${d.on ? '' : 'opacity-50 pointer-events-none'} space-y-4">
        <div><span class="block text-[10px] font-black uppercase text-slate-500 mb-1.5">Tema</span><div class="flex flex-wrap gap-2">${THEMES.map(themeBtn).join('')}</div>
          <p class="text-[11px] text-slate-500 mt-1.5">Automático alterna dourado, esmeralda e ciberpunk conforme a posição do nível.</p></div>
        <label class="block"><span class="flex items-center justify-between text-[10px] font-black uppercase text-slate-500 mb-1"><span>Mensagem</span><span id="lua-msg-n" class="font-mono normal-case text-slate-500">${d.msg.length}/${msgMax}</span></span>
          <textarea id="lua-msg" rows="3" maxlength="${msgMax}" oninput="luaM('msg', this.value)" placeholder="${esc(LUA.data.defaults.message)}" class="${rkaInput} resize-none leading-relaxed">${esc(d.msg)}</textarea></label>
        <div class="flex flex-wrap items-center gap-1.5"><span class="text-[11px] text-slate-500 mr-1">Inserir:</span>${['{nome}', '{nivel}', '{elo}', '{xp}'].map(chip).join('')}<span class="text-[11px] text-slate-500 ml-1">Vazio = mensagem padrão.</span></div>
        <div><div class="flex items-center justify-between mb-1.5"><span class="text-[10px] font-black uppercase text-slate-500">Recompensas desbloqueadas (${d.rewards.length}/${max})</span>
            <button type="button" onclick="luaRAdd()" ${d.rewards.length >= max ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition disabled:opacity-40"><i class="fa-solid fa-plus mr-1"></i>Adicionar</button></div>
          <div class="space-y-2">${rw || '<div class="rounded-2xl border border-dashed border-slate-700 p-3 text-[11px] text-slate-400 leading-relaxed">Sem recompensas definidas, a tela mostra três informações reais: a <b class="text-slate-200">novo elo</b>, o <b class="text-slate-200">XP</b> da pessoa e a <b class="text-slate-200">próxima meta</b>. Use <b class="text-slate-200">decoração de perfil</b> (moldura na foto, que a pessoa passa a poder usar) ou texto livre para prometer algo concreto (folga, brinde, reconhecimento).</div>'}</div></div>
      </div>`;
    body.scrollTop = top;
  }
  window.luaM = function (f, v) {
    const E = LUA.edit; if (!E) return;
    E.draft[f] = v;
    if (f === 'msg') { const n = $('lua-msg-n'); if (n) n.textContent = v.length + '/' + LUA.data.defaults.msgMax; return; }
    modalRender();
  };
  window.luaInsert = function (token) {
    const E = LUA.edit, ta = $('lua-msg'); if (!E || !ta) return;
    const s = ta.selectionStart == null ? ta.value.length : ta.selectionStart, e = ta.selectionEnd == null ? s : ta.selectionEnd;
    const next = (ta.value.slice(0, s) + token + ta.value.slice(e)).slice(0, LUA.data.defaults.msgMax);
    ta.value = next; E.draft.msg = next; ta.focus(); ta.setSelectionRange(s + token.length, s + token.length);
    $('lua-msg-n').textContent = next.length + '/' + LUA.data.defaults.msgMax;
  };
  window.luaR = function (i, f, v) { const E = LUA.edit; if (E && E.draft.rewards[i]) E.draft.rewards[i][f] = v; };
  window.luaRKind = function (i, kind) {
    const E = LUA.edit; if (!E || !E.draft.rewards[i]) return;
    const r = E.draft.rewards[i], decos = LUA.data.defaults.decos || [];
    const bgs = LUA.data.defaults.bgs || [];
    if (kind === 'deco') { const d = decos.find((x) => x.key === r.deco) || decos[0]; if (!d) return; delete r.bg; r.deco = d.key; r.icon = d.icon; }
    else if (kind === 'bg') { const b = bgs.find((x) => x.key === r.bg) || bgs[0]; if (!b) return; delete r.deco; r.bg = b.key; r.icon = b.icon; }
    else { delete r.deco; delete r.bg; if (r.icon && (decos.some((x) => x.icon === r.icon) || bgs.some((x) => x.icon === r.icon))) r.icon = '🏆'; }
    modalRender();
  };
  window.luaRDeco = function (i, key) {
    const E = LUA.edit; if (!E || !E.draft.rewards[i]) return;
    const d = (LUA.data.defaults.decos || []).find((x) => x.key === key); if (!d) return;
    E.draft.rewards[i].deco = key; E.draft.rewards[i].icon = d.icon; modalRender();
  };
  window.luaRBg = function (i, key) {
    const E = LUA.edit; if (!E || !E.draft.rewards[i]) return;
    const b = (LUA.data.defaults.bgs || []).find((x) => x.key === key); if (!b) return;
    E.draft.rewards[i].bg = key; E.draft.rewards[i].icon = b.icon; modalRender();
  };
  window.luaRAdd = function () {
    const E = LUA.edit; if (!E || E.draft.rewards.length >= LUA.data.defaults.maxRewards) return;
    E.draft.rewards.push({ icon: ['🏆', '🎁', '⭐'][E.draft.rewards.length % 3], title: '', desc: '' }); modalRender();
  };
  window.luaRDel = function (i) { const E = LUA.edit; if (!E) return; E.draft.rewards.splice(i, 1); modalRender(); };

  // o que vai ao servidor: recompensas em branco são descartadas; as demais precisam de título (o servidor confere de novo)
  function cleanDraft(d) {
    return { on: !!d.on, theme: d.theme, msg: d.msg.trim(), rewards: d.rewards.filter((r) => r.deco || r.bg || r.title.trim() || r.desc.trim()).map((r) => ({ icon: (r.icon || '').trim(), title: r.title.trim(), desc: r.desc.trim(), ...(r.deco ? { deco: r.deco } : {}), ...(r.bg ? { bg: r.bg } : {}) })) };
  }
  window.luaEditTest = async function () {
    const E = LUA.edit; if (!E) return;
    if (!window.RotinaLevelUp) { showToast('A celebração não carregou. Atualize a página (Ctrl+F5).', 'error'); return; }
    const c = cleanDraft(E.draft);
    if (c.rewards.some((r) => !r.title && !r.deco && !r.bg)) { showToast('Dê um título a cada recompensa (ou remova a que está vazia).', 'warning'); return; }
    await syncPreload();
    previewOf(E.tr, E.lvl, c);
  };
  window.luaEditSave = async function () {
    const E = LUA.edit; if (!E || LUA.busy) return;
    const c = cleanDraft(E.draft);
    if (c.rewards.some((r) => !r.title && !r.deco && !r.bg)) { showToast('Dê um título a cada recompensa (ou remova a que está vazia).', 'warning'); return; }
    const r = await post('/api/admin/levelup/save', { track: E.tr, lvl: E.lvl, cel: c });
    if (!r.ok) { showToast(err(r, 'Não foi possível salvar a celebração.'), 'error'); return; }
    LUA.data = r.data; LUA.edit = null; closeModal('modal-lua');
    showToast(`Celebração do nível ${E.lvl} salva.`, 'success');
    repaint();
  };
})();
