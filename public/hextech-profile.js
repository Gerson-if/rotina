/* hextech-profile.js — a janela de perfil no estilo do cliente do LoL (Hextech).
 *
 * É o novo visual do perfil (o clique no cabeçalho "Meu perfil e configurações" abre direto aqui, sem passar por "Ver meu perfil").
 * Usa os MESMOS dados e funções do perfil que já existia (profileState, /api/profile, ranking, habilidades, férias, lista de
 * verificações, bio, foto, decorações e planos de fundo): só muda a apresentação e junta tudo numa janela com 4 abas:
 *   Visão Geral · Verificações · Personalização (só o próprio) · Conta & Segurança (só o próprio).
 * Para quem olha o perfil de outra pessoa, ficam só as abas de leitura.
 *
 * Carregado depois do script principal do index.html (usa o que ele define: profileState, RK, SK, DP, state, esc, byId...).
 * renderProfile() do index.html chama hxRenderProfile(); se este arquivo não carregar, o perfil antigo continua funcionando.
 */
(function () {
  'use strict';

  const HX = { acct: null, prev: null, show: false, dpAsked: false, ach: 'all', seenSent: false, ov: 'resumo', achPage: 1, cust: 'photo', bgPage: 1 };
  const ACH_PER = 6, BG_PER = 8;   // itens por página (Conquistas e planos de fundo): tudo cabe na janela sem rolar muito
  // paginação: usa o paginador do sistema (vfPager), no visual da janela
  const pager = (total, page, per, fn) => total > per ? `<div class="hx-legacy flex items-center justify-between flex-wrap gap-2 pt-1">${vfPager(total, page, per, fn)}</div>` : '';
  const RAR = {   // raridade das conquistas: nome e cores (no estilo do cliente do LoL)
    comum:    { n: 'Comum',    c: '#A09B8C', l: '#E7E1D0', m: '#8C7A55', d: '#3B3320' },
    raro:     { n: 'Raro',     c: '#38bdf8', l: '#E0F2FE', m: '#38bdf8', d: '#0C4A6E' },
    epico:    { n: 'Épico',    c: '#c084fc', l: '#F3E8FF', m: '#A855F7', d: '#3B0764' },
    lendario: { n: 'Lendário', c: '#fbbf24', l: '#FEF3C7', m: '#F59E0B', d: '#78350F' },
  };
  const $ = (id) => document.getElementById(id);
  const TABS = [['overview', 'Visão Geral', 'fa-id-badge'], ['achieve', 'Conquistas', 'fa-trophy'], ['verifs', 'Verificações', 'fa-list-check'], ['custom', 'Personalização', 'fa-wand-magic-sparkles'], ['account', 'Conta & Segurança', 'fa-shield-halved']];

  // ------------------------------------------------------------------ pequenas peças
  const panel = (inner, extra) => `<section class="bg-hex-black/75 backdrop-blur-md border border-hex-bronze/70 rounded-sm p-4 sm:p-5 ${extra || ''}">${inner}</section>`;
  const title = (eyebrow, text) => `<div>${eyebrow ? `<span class="text-[10px] font-epic tracking-[0.2em] uppercase text-hex-cyan">${eyebrow}</span>` : ''}<h3 class="font-epic text-lg sm:text-xl font-bold text-hex-goldBright tracking-[0.14em] uppercase">${text}</h3></div>`;
  const h4 = (ico, text, cls) => `<div class="flex items-center gap-2"><i class="fa-solid ${ico} text-sm ${cls || 'text-hex-cyan'}"></i><h4 class="font-epic text-xs font-bold tracking-[0.14em] uppercase text-hex-goldBright">${text}</h4></div>`;
  const stat = (ico, icoCls, label, val, sub) => `<div class="bg-hex-black/70 backdrop-blur-md border border-hex-bronze/60 rounded-sm p-4 flex items-center justify-between gap-3">
      <div class="min-w-0"><div class="flex items-center gap-2"><i class="fa-solid ${ico} text-sm ${icoCls}"></i><span class="font-epic text-xs font-bold tracking-[0.14em] uppercase text-hex-gold">${label}</span></div>
        <p class="font-epic text-2xl font-extrabold text-hex-goldBright mt-1">${val}</p><p class="text-xs text-hex-muted mt-0.5">${sub}</p></div></div>`;

  // plano de fundo da janela: pronto (CSS), arte enviada (imagem) ou GIF (anima aqui, é uma janela só; com "reduzir movimento" fica o 1º quadro)
  function splashOf(key) {
    if (!key) return { cls: 'hx-splash-none', style: '' };
    if (isAnim(key)) return { cls: 'lu-pbg-img lu-pbg-anim lu-pbg-live', style: `--lu-poster:url(${bgUrl(key, true)});--lu-anim:url(${bgUrl(key)})` };
    if (isArt(key)) return { cls: 'lu-pbg-img', style: `background-image:url(${bgUrl(key)})` };
    return { cls: 'lu-bg-' + key, style: '' };
  }
  const thumbOf = (key) => isArt(key) ? { cls: '', style: `background-image:url(${bgUrl(key, true)})` } : { cls: 'lu-bg-' + key, style: '' };

  // ------------------------------------------------------------------ contexto de renderização
  function ctxOf() {
    const P = profileState, d = P.data, u = d.user, isA = u.role === 'ADM', own = !!u.me, tr = isA ? 'adm' : 'tec';
    const rk = d.rank || null, L = rk && RK.loaded ? rankLevel(rk.lvl, tr) : null, N = rk && rk.next && RK.loaded ? rankLevel(rk.next, tr) : null;
    const board = RK.loaded ? (tr === 'adm' ? RK.adm.board : RK.board) : [];
    const pos = board.findIndex((x) => x.id === u.id) + 1;
    let view = P.view;
    const allowed = ['overview', 'achieve'];
    if (!isA) allowed.push('verifs');
    if (own) allowed.push('custom', 'account');
    if (!allowed.includes(view)) view = 'overview';
    return { P, d, u, isA, own, tr, rk, L, N, pos, view, allowed, pi: presenceInfo(u), ad: d.admin || null, a: d.achievements || null };
  }

  // ------------------------------------------------------------------ cabeçalho com as abas
  function headerHtml(c) {
    const tab = ([k, label, ico]) => {
      if (!c.allowed.includes(k)) return '';
      const on = c.view === k;
      const badge = k === 'verifs' ? '<span id="tp-tab-badge" class="inline-flex items-center gap-1"></span>'
        : (k === 'achieve' && c.own && c.a && c.a.unseen > 0 ? `<span class="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 text-hex-black text-[10px] font-extrabold inline-flex items-center justify-center shadow-[0_0_8px_rgba(251,191,36,.7)]">${c.a.unseen}</span>` : '');
      return `<button type="button" role="tab" aria-selected="${on}" onclick="profileSet('view','${k}')" class="relative py-1.5 font-epic text-[11px] sm:text-xs font-bold tracking-[0.13em] uppercase transition-colors inline-flex items-center gap-1.5 ${on ? 'text-hex-goldBright' : 'text-hex-muted hover:text-hex-goldBright'}">
        <i class="fa-solid ${ico} text-[11px] ${on ? 'text-hex-gold' : ''}"></i><span>${label}</span>${badge}
        ${on ? '<span class="absolute left-0 right-0 -bottom-[14px] h-[2px] bg-gradient-to-r from-transparent via-hex-gold to-transparent shadow-[0_0_8px_#C8AA6E]"></span>' : ''}</button>`;
    };
    const sub = c.own ? (c.isA ? 'Administrador' : 'Técnico') : (c.isA ? 'Perfil do administrador' : 'Perfil do técnico');
    return `<header class="relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-7 py-3.5 border-b border-hex-bronze/60 bg-hex-black/85 backdrop-blur-md shrink-0">
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-full border border-hex-gold bg-hex-deep flex items-center justify-center text-hex-cyan shadow-[0_0_10px_rgba(56,189,248,0.28)]"><i class="fa-solid fa-shield-halved text-sm"></i></div>
        <div><h1 id="hx-title" class="font-epic text-sm sm:text-base font-bold tracking-[0.16em] text-hex-goldBright uppercase leading-none">${c.own ? 'Meu Perfil' : 'Perfil'}</h1>
          <span class="text-[10px] tracking-[0.2em] uppercase text-hex-muted">Rotina · ${sub}</span></div>
      </div>
      <nav class="flex flex-wrap items-center gap-4 sm:gap-6 order-3 lg:order-2 w-full lg:w-auto justify-center border-t lg:border-t-0 border-hex-bronze/30 pt-2.5 lg:pt-0" role="tablist">${TABS.map(tab).join('')}</nav>
      <div class="flex items-center gap-2 order-2 lg:order-3">
        <button type="button" onclick="closeModal('modal-tech-profile')" aria-label="Fechar" title="Fechar (Esc)" class="w-8 h-8 rounded-full border border-hex-bronze/80 hover:border-rose-400 bg-hex-deep/90 text-hex-muted hover:text-white flex items-center justify-center transition-colors"><i class="fa-solid fa-xmark text-sm"></i></button>
      </div></header>`;
  }

  // ------------------------------------------------------------------ estandarte (coluna esquerda)
  function bannerHtml(c) {
    const { P, d, u, own, isA, tr, rk, L, N, pos, pi } = c;
    const decoKey = own && HX.prev && 'deco' in HX.prev ? HX.prev.deco : DECO_BY[u.id];
    const lvlTxt = L ? 'NV ' + L.lvl : '';
    const photoBtns = own ? `<div class="flex items-center justify-center gap-2 mt-4">
        <button type="button" onclick="pickPhoto()" class="px-2.5 py-1 rounded-sm bg-hex-cyan/15 hover:bg-hex-cyan/25 border border-hex-cyan/50 text-[10px] font-semibold text-hex-goldBright inline-flex items-center gap-1 transition-colors"><i class="fa-solid fa-camera text-[10px] text-hex-cyan"></i>${u.avatarV > 0 ? 'Trocar foto' : 'Adicionar foto'}</button>
        ${u.avatarV > 0 ? '<button type="button" onclick="profPhotoRemove()" class="px-2.5 py-1 rounded-sm bg-hex-deep/90 hover:bg-hex-bronzeDark/60 border border-hex-bronze/60 text-[10px] font-semibold text-hex-muted hover:text-hex-goldBright inline-flex items-center gap-1 transition-colors"><i class="fa-solid fa-trash text-[10px]"></i>Remover foto</button>' : ''}</div>` : '';
    const xp = rk && L ? `<div class="w-full mt-4 p-2.5 rounded-sm bg-hex-black/70 border border-hex-bronze/50 text-left">
        <div class="flex items-baseline justify-between gap-2"><span class="text-xs font-bold text-hex-goldBright">${fmtNum(rk.xp)} XP</span>${rk.xp30 != null ? `<span class="text-[10px] text-hex-muted">${fmtNum(rk.xp30)} nos últimos 30 dias</span>` : ''}</div>
        <div class="w-full h-2 mt-1.5 rounded-full bg-hex-deep border border-hex-bronze/50 overflow-hidden"><div class="h-full bg-gradient-to-r from-hex-cyanDark via-hex-cyan to-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.7)]" style="width:${Math.max(2, rk.pct || 0)}%;transition:width .8s ease"></div></div>
        <div class="mt-1.5 text-[10px] text-hex-muted leading-tight">${N ? `faltam <strong class="text-hex-goldBright">${fmtNum(rk.toNext)} XP</strong> para <strong class="text-hex-gold">${esc(N.name)}</strong>` : 'Nível máximo alcançado!'}</div>
        <button type="button" onclick="rankGo('${isA ? 'BOARD' : 'LEVELS'}', '${tr}')" class="mt-2 w-full text-center text-[10px] font-epic font-bold tracking-[0.14em] uppercase text-hex-cyan hover:text-hex-goldBright transition-colors flex items-center justify-center gap-1"><i class="fa-solid fa-layer-group text-[10px]"></i>${isA ? 'Ver ranking dos ADM' : 'Ver todos os níveis'}</button></div>` : '<div class="w-full mt-4 h-20 skeleton"></div>';
    const isAdmViewer = state.currentUser && state.currentUser.role === 'ADM';
    const skills = isA ? '' : `<div class="w-full mt-4">
        <div class="flex items-center justify-between mb-2"><p class="font-epic text-[10px] font-bold tracking-[0.18em] uppercase text-hex-gold">Habilidades</p>
          ${isAdmViewer ? `<button type="button" onclick="skeOpen('${esc(u.id)}', '${esc(u.name)}')" class="text-[10px] font-semibold text-hex-cyan hover:text-hex-goldBright"><i class="fa-solid fa-sliders mr-1"></i>Ajustar</button>` : ''}</div>
        <div class="hx-legacy flex flex-wrap items-center justify-center gap-3">${!SK.loaded ? '<div class="skeleton h-10 w-28"></div>' : ((d.skills || []).map((s) => skBadge(s, { who: u.name })).join('') || `<span class="text-[11px] text-hex-muted italic">${own ? 'Ainda sem emblemas. Eles surgem conforme você conclui verificações.' : 'Nenhuma habilidade ainda.'}</span>`)}</div></div>`;
    const bio = `<div class="w-full text-left px-1">
        <div class="flex items-center justify-between mb-1"><span class="font-epic text-[10px] font-bold tracking-[0.16em] uppercase text-hex-gold">Sobre</span>
          ${own && !P.editing ? '<button type="button" onclick="profileSet(\'editing\', true)" class="text-[10px] font-semibold text-hex-cyan hover:text-hex-goldBright inline-flex items-center gap-1 transition-colors"><i class="fa-solid fa-pen text-[10px]"></i>Editar bio</button>' : ''}</div>
        ${P.editing ? `<textarea id="tp-bio-input" maxlength="500" rows="4" oninput="byId('tp-bio-count').textContent = this.value.length" placeholder="Conte um pouco sobre você: experiência, especialidades, o que gosta de fazer..." class="w-full px-2.5 py-1.5 rounded-sm bg-hex-black border border-hex-cyan text-xs text-hex-goldBright outline-none resize-none">${esc(u.bio)}</textarea>
          <div class="flex items-center justify-between gap-1.5 mt-1"><span class="text-[10px] text-hex-muted"><span id="tp-bio-count">${u.bio.length}</span>/500</span>
            <div class="flex gap-1.5"><button type="button" onclick="profileSet('editing', false)" class="px-2.5 py-1 rounded-sm border border-hex-bronze text-[10px] text-hex-muted hover:text-hex-goldBright">Cancelar</button>
              <button type="button" onclick="saveBio()" class="px-2.5 py-1 rounded-sm bg-hex-cyan/25 border border-hex-cyan text-[10px] font-semibold text-hex-goldBright hover:bg-hex-cyan/40">Salvar</button></div></div>`
        : `<p class="text-xs leading-relaxed whitespace-pre-wrap break-words ${u.bio ? 'text-hex-goldBright/90 italic' : 'text-hex-muted italic'}">${u.bio ? esc(u.bio) : (own ? 'Você ainda não escreveu sua bio. Clique em "Editar bio".' : (isA ? 'Este administrador ainda não escreveu uma bio.' : 'Esta pessoa ainda não escreveu uma bio.'))}</p>`}</div>`;
    return `<div class="hx-banner-outer w-full max-w-[330px]"><div class="hx-banner-inner px-5 pt-5 pb-12 flex flex-col items-center text-center">
        <div class="w-full flex items-center justify-between gap-2 mb-5 px-1">
          <span class="px-2 py-0.5 rounded-sm ${own ? 'bg-hex-cyan/15 border-hex-cyan/50 text-hex-cyan' : 'bg-hex-bronzeDark/40 border-hex-bronze/70 text-hex-gold'} border text-[10px] font-epic font-bold tracking-[0.14em] uppercase">${own ? 'Você' : (isA ? 'Administrador' : 'Técnico')}</span>
          ${pos ? `<span class="px-2 py-0.5 rounded-sm bg-hex-gold/15 border border-hex-gold/50 text-[10px] font-epic font-bold tracking-[0.12em] text-hex-goldBright uppercase">${pos}º no ranking</span>` : '<span></span>'}</div>
        ${HX.prev && own ? `<button type="button" onclick="hxPreviewOff()" class="mb-3 px-2.5 py-1 rounded-sm bg-amber-500/15 border border-amber-400/60 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"><i class="fa-solid fa-eye mr-1"></i>Prévia (não salva) · Sair da prévia</button>` : ''}
        <div class="relative group hx-avatar${decoKey ? ` lu-deco lu-deco-${esc(decoKey)}` : ''}">
          <div class="hx-avatar-core w-24 h-24 rounded-full overflow-hidden bg-gradient-to-br ${avatarCls(u.name)} flex items-center justify-center font-black text-white text-2xl relative">${avatarInner(u.name, u.id, u.avatarV)}
            ${own ? `<button type="button" onclick="pickPhoto()" title="Trocar foto" aria-label="Trocar foto" class="absolute inset-0 bg-hex-black/75 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center gap-0.5 cursor-pointer"><i class="fa-solid fa-camera text-sm text-hex-cyan"></i><span class="text-[9px] font-semibold uppercase tracking-wider text-hex-goldBright">Trocar</span></button>` : ''}</div>
          <span title="${esc(pi.key === 'ON' ? 'Online' : pi.key === 'IDLE' ? 'Online · ocioso' : pi.key === 'RUN' ? 'Em atendimento' : pi.key === 'OFF' ? 'Offline' : 'Afastado')}" class="absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-hex-black ${pi.dot} shadow-[0_0_10px_currentColor] z-[6]" style="background-color:currentColor"></span>
          ${lvlTxt ? `<div class="hx-level-hex absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-0.5 bg-hex-black border border-hex-gold text-[10px] font-epic font-bold tracking-widest text-hex-goldBright shadow-[0_0_12px_rgba(0,0,0,0.9)] z-[6] whitespace-nowrap">${lvlTxt}</div>` : ''}
        </div>
        ${photoBtns}
        <div class="mt-3.5 w-full">
          <h2 class="font-epic text-base font-bold text-hex-goldBright tracking-wide leading-snug break-words">${esc(u.name)}</h2>
          ${c.a && c.a.title ? `<p class="ach-t ach-t-${esc(c.a.title.r)} text-xs font-semibold italic mt-0.5" title="Título de conquista">«${esc(c.a.title.t)}»</p>` : ''}
          ${L ? `<p class="font-epic text-xs font-semibold text-hex-cyan tracking-[0.12em] uppercase mt-0.5">${esc(L.name)}</p>` : ''}
          ${isA && RK.loaded ? `<p class="text-[10px] text-hex-muted mt-0.5 uppercase tracking-wider">${esc(RK.adm.category || 'Administrador')}</p>` : ''}
          <div id="tp-presence" class="inline-flex items-center gap-1.5 mt-2 px-2.5 py-0.5 rounded-full bg-black/30 border border-hex-bronze/50 text-[11px] font-medium ${pi.txt}">${pi.label}</div>
          <div class="mt-1.5">${isA ? '' : vacTag(u)}</div>
          <p class="text-[11px] text-hex-muted mt-1.5">Turno <strong class="text-hex-goldBright font-semibold">${esc(u.shift)}</strong> · na equipe desde ${esc(vfDate(u.memberSince))}</p>
          ${u.email ? `<p class="text-[10px] text-hex-muted mt-0.5 break-all">${esc(u.email)}</p>` : ''}
        </div>
        ${xp}${skills}
        <div class="w-28 h-px bg-gradient-to-r from-transparent via-hex-bronze to-transparent my-3.5"></div>
        ${bio}
      </div></div>`;
  }

  // ------------------------------------------------------------------ aba: Visão Geral
  function overviewHtml(c) {
    const { P, d, u, isA, own, ad, tr, rk, L, pos } = c;
    const crestArt = (inner) => `<div class="hx-crest-outer w-24 h-24"><div class="hx-crest-inner w-full h-full flex flex-col items-center justify-center p-2">${inner}</div></div>`;
    const rankCrest = L ? `<div class="flex flex-col items-center text-center bg-hex-black/60 backdrop-blur-sm border border-hex-bronze/50 rounded-sm p-4">
        ${crestArt(`<span class="flex items-center justify-center" style="width:56px;height:56px">${rankArtRaw(L.art, L.lvl, L.imgV, 44, tr, true, { seed: 'hx' + u.id })}</span>`)}
        <span class="text-[10px] font-epic tracking-[0.14em] uppercase text-hex-muted mt-3">Nível ${L.lvl}${pos ? ` · ${pos}º no ranking` : ''}</span>
        <h4 class="font-epic text-sm font-bold text-hex-goldBright tracking-wider uppercase mt-0.5">${esc(L.name)}</h4>
        <button type="button" onclick="rankGo('${isA ? 'BOARD' : 'LEVELS'}', '${tr}')" class="mt-2 text-[11px] font-semibold text-hex-cyan hover:text-hex-goldBright transition-colors underline decoration-hex-cyan/50 underline-offset-4">${isA ? 'Ver ranking dos ADM' : 'Ver todos os níveis'}</button></div>`
      : '<div class="h-40 skeleton"></div>';

    if (isA) {   // administrador: ranking próprio e atividade (sem fila nem indicadores de atendimento)
      const cn = rk && rk.counts, chip = (n, l) => `<span class="px-2 py-0.5 rounded-sm bg-hex-black/70 border border-hex-bronze/50 text-[11px] text-hex-goldBright"><b>${fmtNum(n)}</b> <span class="text-hex-muted">${l}</span></span>`;
      return `<section class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">${title('Painel do Administrador', 'Ranking')}</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">${rankCrest}
          <div class="bg-hex-black/70 backdrop-blur-md border border-hex-gold/60 rounded-sm p-4 flex flex-col justify-center gap-2 shadow-[0_0_24px_rgba(200,170,110,0.14)]">
            <span class="font-epic text-xs font-bold tracking-[0.16em] uppercase text-hex-gold">Atividade</span>
            ${cn ? `<div class="flex flex-wrap gap-1.5">${chip(cn.day, 'dias de acesso')}${chip(cn.people, 'em pessoas')}${chip(cn.ops, 'em operação')}${chip(cn.sys, 'no sistema')}</div>` : '<span class="text-xs text-hex-muted">Sem atividade registrada ainda.</span>'}
            ${ad ? `<p class="text-[11px] text-hex-muted">Último login: <b class="text-hex-goldBright">${ad.lastLoginAt ? esc(fmtDT(ad.lastLoginAt)) : 'nunca'}</b></p>` : ''}</div></div>
      </section>`;
    }

    const st = d.stats ? d.stats[P.period] : null;
    if (!st) return '<div class="h-60 skeleton"></div>';
    const rate = st.successRate, rateCls = rate == null ? 'text-hex-muted' : rate >= 70 ? 'text-emerald-400' : rate >= 40 ? 'text-amber-400' : 'text-rose-400';
    const C = 2 * Math.PI * 40, off = rate == null ? C : C * (1 - rate / 100);
    const max = Math.max(1, ...d.daily.map((x) => x.n));
    const period = (k, label) => `<button type="button" onclick="profileSet('period','${k}')" class="px-3 py-1.5 rounded-sm text-xs font-semibold transition-all border ${P.period === k ? 'bg-hex-cyan/25 text-hex-goldBright border-hex-cyan/70 shadow-[0_0_10px_rgba(56,189,248,0.2)]' : 'text-hex-muted hover:text-hex-goldBright border-transparent'}">${label}</button>`;
    const adCell = (label, val, cls) => `<div class="bg-hex-black/70 border border-hex-bronze/50 rounded-sm py-2 px-2 text-center"><div class="font-epic text-lg font-extrabold ${cls}">${val}</div><div class="text-[9px] uppercase font-bold text-hex-muted leading-tight">${label}</div></div>`;
    const seenAbs = !u.online && u.seenAgo != null ? new Date(Date.now() - u.seenAgo * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const adminBlock = ad ? panel(`${h4('fa-user-shield', 'Visão do administrador', 'text-hex-cyan')}
        <div class="text-[11px] text-hex-muted mt-2 mb-2 flex flex-wrap gap-x-4 gap-y-1"><span>Último login: <b class="text-hex-goldBright">${ad.lastLoginAt ? esc(fmtDT(ad.lastLoginAt)) : 'nunca'}</b></span><span>Visto por último: <b class="text-hex-goldBright">${u.online ? 'agora' : (seenAbs || 'nunca')}</b></span></div>
        <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">${adCell('Em aberto', ad.open, 'text-hex-goldBright')}${adCell('Atendendo', ad.running, 'text-sky-300')}${adCell('Atrasadas', ad.late, ad.late ? 'text-rose-300' : 'text-hex-goldBright')}${adCell('Pend. contato', ad.pendingLeft, ad.pendingLeft ? 'text-orange-300' : 'text-hex-goldBright')}${adCell('Deixou pend. (30d)', ad.pend30Left, 'text-orange-300')}${adCell('Retomou (30d)', ad.pend30Took, 'text-teal-300')}</div>`, '') : '';
    const sub = HX.ov === 'atividade' ? 'atividade' : (HX.ov === 'ferias' && own ? 'ferias' : 'resumo');
    const subs = [['resumo', 'Resumo', 'fa-gauge-high'], ['atividade', 'Atividade', 'fa-chart-column']].concat(own ? [['ferias', 'Férias', 'fa-umbrella-beach']] : []);
    const subNav = subs.map(([k, l, ico]) => `<button type="button" onclick="hxOv('${k}')" aria-pressed="${sub === k}" class="px-3 py-1.5 rounded-sm text-xs font-semibold transition-all border inline-flex items-center gap-1.5 ${sub === k ? 'bg-hex-gold/15 text-hex-goldBright border-hex-gold/70' : 'text-hex-muted hover:text-hex-goldBright border-hex-bronze/50'}"><i class="fa-solid ${ico} text-[11px] ${sub === k ? 'text-hex-gold' : ''}"></i>${l}</button>`).join('');
    const resumoHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center py-1">
        ${rankCrest}
        <div class="flex flex-col items-center text-center bg-hex-black/75 backdrop-blur-md border border-hex-gold/70 rounded-sm p-5 shadow-[0_0_24px_rgba(200,170,110,0.16)] sm:-my-2">
          <div class="relative w-28 h-28 flex items-center justify-center">
            <svg class="w-full h-full -rotate-90" viewBox="0 0 100 100"><defs><linearGradient id="hxDonut" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#F0E6D2"/></linearGradient></defs>
              <circle cx="50" cy="50" r="40" fill="none" stroke="#162338" stroke-width="9"/>
              <circle cx="50" cy="50" r="40" fill="none" stroke="url(#hxDonut)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" style="transition: stroke-dashoffset .8s ease"/></svg>
            <div class="absolute inset-0 flex items-center justify-center"><span class="font-epic text-2xl font-extrabold ${rateCls} drop-shadow-[0_0_8px_rgba(251,191,36,0.35)]">${rate == null ? '—' : Math.round(rate) + '%'}</span></div></div>
          <h4 class="font-epic text-xs font-bold tracking-[0.16em] uppercase text-hex-goldBright mt-2">Taxa de Sucesso</h4>
          <p class="text-[11px] text-hex-muted mt-0.5">${st.resolved} resolvidas de ${st.total} concluídas</p></div>
        <div class="flex flex-col items-center text-center bg-hex-black/60 backdrop-blur-sm border border-hex-bronze/50 rounded-sm p-4">
          ${crestArt(`<i class="fa-solid fa-stopwatch text-lg text-hex-cyan mb-1"></i><span class="font-epic text-sm font-bold text-hex-goldBright">${st.tmaSeconds == null ? '—' : esc(fmtDur(st.tmaSeconds * 1000))}</span>`)}
          <h4 class="font-epic text-xs font-bold tracking-[0.12em] uppercase text-hex-gold mt-3">TMA</h4>
          <p class="text-[10px] text-hex-muted uppercase tracking-wider">Tempo Médio de Atendimento</p>
          <p class="text-[11px] text-hex-muted mt-1">${st.tmaSamples ? `média de ${st.tmaSamples} atendimento(s) medido(s)` : 'sem atendimentos medidos'}</p></div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        ${stat('fa-circle-check', 'text-emerald-400', 'Concluídas', st.total, st.total ? `${st.resolved} resolvidas · ${st.total - st.resolved} não resolvidas` : 'nenhuma ainda')}
        ${stat('fa-wrench', 'text-amber-400', 'O.S. Criadas', st.os, st.total ? `${Math.round(st.os * 100 / st.total)}% das concluídas` : '—')}
      </div>
      ${adminBlock}
`;
    const feriasHtml = `
      ${own ? `<div class="hx-legacy bg-hex-black/70 backdrop-blur-md border border-hex-bronze/60 rounded-sm px-4">${vacMineHtml()}</div>` : ''}
`;
    const atividadeHtml = `
      ${panel(`<div class="flex items-center justify-between mb-3">${h4('fa-chart-column', 'Concluídas nos últimos 14 dias')}<span class="text-xs font-semibold text-hex-cyan">${d.daily.reduce((s, x) => s + x.n, 0)} concluídas</span></div>
        <div class="h-28 flex items-end justify-between gap-1.5 sm:gap-2 pt-3 px-1 border-t border-hex-bronze/30">
          ${d.daily.map((x, i) => `<div class="flex-1 flex flex-col items-center justify-end h-full gap-1" title="${esc(vfDate(x.date))}: ${x.n}"><span class="text-[9px] text-hex-muted">${x.n || ''}</span><div class="hx-bar w-full rounded-t-sm ${x.n ? 'bg-gradient-to-t from-hex-cyanDark to-hex-cyan' : 'bg-hex-bronzeDark/60'}" style="height:${x.n ? Math.max(8, x.n / max * 80) : 4}%;animation-delay:${i * 30}ms"></div></div>`).join('')}</div>
        <div class="flex items-center justify-between text-[10px] text-hex-muted mt-2 px-1"><span>${esc(vfDate(d.daily[0].date).slice(0, 5))}</span><span>hoje</span></div>
        <p class="text-[10px] text-hex-muted/80 mt-3 pt-2.5 border-t border-hex-bronze/30 leading-relaxed">Taxa de sucesso = verificações marcadas como <strong class="text-hex-goldBright">Resolvido</strong> ÷ concluídas. TMA = tempo entre iniciar e concluir; atendimentos acima de ${d.tmaMaxHours} h (esquecidos abertos) não entram na média.</p>`, 'bg-hex-black/75')}
`;
    const periodToggle = `<div class="inline-flex p-0.5 rounded-sm bg-hex-black/90 border border-hex-bronze/70">${period('d30', 'Últimos 30 dias')}${period('all', 'Todo o período')}</div>`;
    return `<section class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">${title(sub === 'resumo' ? 'Painel de Performance' : sub === 'atividade' ? 'Últimos 14 dias' : 'Afastamentos', sub === 'resumo' ? 'Indicadores' : sub === 'atividade' ? 'Atividade' : 'Férias')}${sub === 'resumo' ? periodToggle : ''}</div>
      <nav class="flex flex-wrap gap-2" aria-label="Páginas da visão geral">${subNav}</nav>
      ${sub === 'resumo' ? resumoHtml : sub === 'atividade' ? atividadeHtml : feriasHtml}
    </section>`;
  }

  // ------------------------------------------------------------------ aba: Conquistas (missões cumpridas e seus títulos)
  const fmtDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  function achVal(c, x, v) {   // valor formatado com a unidade da métrica
    const n = (t) => fmtNum(Math.round(t * 10) / 10);
    if (v == null) return '—';
    return x.metric === 'success_rate' ? n(v) + '%' : x.metric === 'tma_minutes' ? n(v) + ' min' : n(v);
  }
  function achCard(c, x) {
    const r = RAR[x.rarity] || RAR.comum, mt = c.a.metrics && c.a.metrics[x.metric], eq = c.a.title && c.a.title.id === x.id;
    const crest = `<div class="hx-crest-outer w-16 h-16 shrink-0" style="background:linear-gradient(145deg,${r.l} 0%,${r.m} 45%,${r.d} 100%)"><div class="hx-crest-inner w-full h-full flex items-center justify-center text-2xl ${x.unlocked ? '' : 'grayscale opacity-40'}">${esc(x.icon)}</div></div>`;
    let tail;
    if (x.unlocked) {
      tail = `<p class="text-[11px] mt-1.5" style="color:${r.c}"><i class="fa-solid fa-trophy mr-1"></i>Conquistada em ${esc(fmtDay(x.unlockedAt))}</p>
        <div class="flex flex-wrap items-center gap-2 mt-2"><span class="text-[11px] text-hex-muted">Título: <b class="ach-t ach-t-${esc(x.rarity)} italic">«${esc(x.title)}»</b></span>
          ${c.own ? (eq ? '<span class="px-2 py-0.5 rounded-sm bg-emerald-500/15 border border-emerald-400/50 text-[10px] font-bold text-emerald-300"><i class="fa-solid fa-check mr-1"></i>Em uso</span>' : `<button type="button" onclick="hxUseTitle(${x.id})" class="hx-btn hx-btn-gold px-2.5 py-1 rounded-sm font-epic text-[10px] font-bold tracking-widest uppercase text-hex-goldBright">Usar título</button>`) : ''}</div>`;
    } else {
      const cmp = mt && mt.cmp === '<=', need = x.min > 0 && x.sample < x.min;
      tail = `<div class="mt-2"><div class="h-2 rounded-full bg-hex-deep border border-hex-bronze/50 overflow-hidden"><div class="h-full" style="width:${Math.max(2, x.pct)}%;background:linear-gradient(90deg,${r.d},${r.c});transition:width .8s ease"></div></div>
        <div class="flex items-center justify-between gap-2 mt-1 text-[11px] text-hex-muted"><span>${achVal(c, x, x.value)} <span class="text-hex-muted/70">/ ${cmp ? '≤ ' : ''}${achVal(c, x, x.target)}</span></span><span>${x.pct}%</span></div>
        ${need ? `<p class="text-[10px] text-amber-300/90 mt-0.5">Precisa de ${fmtNum(x.min)} ${x.metric === 'tma_minutes' ? 'atendimentos medidos' : 'concluídas'} para valer (você tem ${fmtNum(x.sample)}).</p>` : ''}</div>
        <p class="text-[10px] text-hex-muted/80 mt-1">Título que libera: <b class="ach-t ach-t-${esc(x.rarity)} italic">«${esc(x.title)}»</b></p>`;
    }
    return `<div class="hx-ach ${x.isNew ? 'hx-ach-new' : ''} relative rounded-sm border p-3.5 flex gap-3.5 ${x.unlocked ? 'bg-hex-black/80' : 'bg-hex-black/55'}" style="border-color:${x.unlocked ? r.c : 'rgba(120,90,40,.55)'}">
      ${crest}<div class="min-w-0 flex-1">
        <div class="flex items-center gap-2 flex-wrap"><h4 class="font-epic text-sm font-bold ${x.unlocked ? 'text-hex-goldBright' : 'text-hex-muted'} tracking-wide">${esc(x.name)}</h4>
          <span class="px-1.5 py-0.5 rounded-sm border text-[9px] font-epic font-bold tracking-widest uppercase" style="color:${r.c};border-color:${r.c}80">${r.n}</span>
          ${x.isNew ? '<span class="px-1.5 py-0.5 rounded-sm bg-amber-400 text-hex-black text-[9px] font-extrabold tracking-widest uppercase">Nova</span>' : ''}</div>
        <p class="text-xs text-hex-muted mt-0.5 leading-snug">${esc(x.descr)}</p>${tail}</div></div>`;
  }
  function achievementsHtml(c) {
    const a = c.a;
    if (!a) return '<div class="h-60 skeleton"></div>';
    const list = a.list.slice();
    const f = c.own ? HX.ach : 'done';
    let shown = list.filter((x) => f === 'all' ? true : f === 'done' ? x.unlocked : !x.unlocked);
    shown.sort((p, q) => (q.isNew - p.isNew) || (q.unlocked - p.unlocked) || (p.unlocked ? String(q.unlockedAt).localeCompare(String(p.unlockedAt)) : q.pct - p.pct));
    const pct = a.total ? Math.round(a.unlocked * 100 / a.total) : 0;
    const byR = Object.keys(RAR).map((k) => [k, list.filter((x) => x.unlocked && x.rarity === k).length]).filter(([, n]) => n);
    const chip = (k, label, n) => `<button type="button" onclick="hxAchFilter('${k}')" class="px-3 py-1.5 rounded-sm text-xs font-semibold transition-all border ${HX.ach === k ? 'bg-hex-cyan/25 text-hex-goldBright border-hex-cyan/70' : 'text-hex-muted hover:text-hex-goldBright border-transparent'}">${label} <span class="opacity-70">${n}</span></button>`;
    const nDone = list.filter((x) => x.unlocked).length;
    const eqm = a.title;
    const pages = Math.max(1, Math.ceil(shown.length / ACH_PER)); if (HX.achPage > pages) HX.achPage = pages; if (HX.achPage < 1) HX.achPage = 1;
    const pageItems = shown.slice((HX.achPage - 1) * ACH_PER, HX.achPage * ACH_PER);
    return `<section class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">${title('Missões cumpridas', 'Conquistas')}
        ${c.own ? `<div class="inline-flex p-0.5 rounded-sm bg-hex-black/90 border border-hex-bronze/70">${chip('all', 'Todas', list.length)}${chip('done', 'Conquistadas', nDone)}${chip('doing', 'Em andamento', list.length - nDone)}</div>` : ''}</div>
      ${panel(`<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><div class="min-w-[220px] flex-1">
          <div class="flex items-baseline justify-between gap-2"><span class="font-epic text-2xl font-extrabold text-hex-goldBright">${a.unlocked}<span class="text-hex-muted text-base"> / ${a.total}</span></span><span class="text-xs text-hex-cyan font-semibold">${pct}% conquistado</span></div>
          <div class="h-2.5 mt-2 rounded-full bg-hex-deep border border-hex-bronze/50 overflow-hidden"><div class="h-full bg-gradient-to-r from-hex-cyanDark via-hex-cyan to-sky-200" style="width:${Math.max(a.unlocked ? 3 : 0, pct)}%;transition:width .8s ease"></div></div>
          ${byR.length ? `<div class="flex flex-wrap gap-1.5 mt-2.5">${byR.map(([k, n]) => `<span class="px-1.5 py-0.5 rounded-sm border text-[10px] font-bold" style="color:${RAR[k].c};border-color:${RAR[k].c}70">${RAR[k].n}: ${n}</span>`).join('')}</div>` : ''}</div>
        <div class="text-right"><div class="font-epic text-[10px] tracking-[0.16em] uppercase text-hex-gold">Título em uso</div>
          ${eqm ? `<div class="ach-t ach-t-${esc(eqm.r)} text-sm font-semibold italic mt-0.5">«${esc(eqm.t)}»</div>${c.own ? '<button type="button" onclick="hxUseTitle(null)" class="mt-1 text-[11px] font-semibold text-hex-cyan hover:text-hex-goldBright underline underline-offset-4 decoration-hex-cyan/50">Remover título</button>' : ''}`
            : `<div class="text-xs text-hex-muted mt-0.5">${c.own ? 'Nenhum. Escolha um título nas conquistas abaixo.' : 'Nenhum.'}</div>`}</div></div>`)}
      ${shown.length ? `<div class="grid grid-cols-1 xl:grid-cols-2 gap-3.5">${pageItems.map((x) => achCard(c, x)).join('')}</div>${pager(shown.length, HX.achPage, ACH_PER, 'hxAchPage')}`
        : `<div class="text-center py-10 text-sm text-hex-muted bg-hex-black/60 border border-dashed border-hex-bronze/60 rounded-sm">${c.own ? (f === 'done' ? 'Nenhuma conquista ainda. Cumpra missões para ganhar títulos!' : 'Nada por aqui.') : (c.isA ? 'Este administrador' : 'Esta pessoa') + ' ainda não tem conquistas.'}</div>`}
      <p class="text-[10px] text-hex-muted/80 leading-relaxed">As conquistas são permanentes. O progresso é medido nos dados reais do sistema (concluídas, taxa de sucesso, TMA, nível...) e atualiza sozinho. O título em uso aparece sob o seu nome no perfil e na Equipe.</p>
    </section>`;
  }

  // ------------------------------------------------------------------ aba: Verificações (a lista do sistema, com todos os filtros)
  function verifsHtml() {
    return panel(`<div class="border-b border-hex-bronze/40 pb-3 mb-3"><h3 class="font-epic text-sm font-bold tracking-[0.15em] uppercase text-hex-goldBright">Histórico de Verificações</h3>
        <p class="text-xs text-hex-muted mt-0.5">Atendimentos concluídos e em aberto, com busca, filtros por resultado e por período.</p></div>
      <div id="tp-vf" class="hx-legacy"></div>`);
  }

  // ------------------------------------------------------------------ aba: Personalização (foto, decoração e plano de fundo reais)
  function customHtml(c) {
    const { u } = c;
    if (!DP.loaded && !HX.dpAsked) { HX.dpAsked = true; decoPickerRefresh().then(() => hxRefresh()); }
    const decoCur = HX.prev && 'deco' in HX.prev ? HX.prev.deco : DP.equipped;
    const bgCur = HX.prev && 'bg' in HX.prev ? HX.prev.bg : DP.bgEq;
    const lock = '<i class="fa-solid fa-lock absolute -bottom-1 -right-1 text-[9px] bg-hex-black border border-hex-bronze rounded-full p-1 text-hex-muted"></i>';
    const decoTile = (d) => {
      const on = decoCur === d.key;
      return `<button type="button" onclick="${d.unlocked ? `hxEquip('deco','${esc(d.key)}')` : `hxPreview('deco','${esc(d.key)}',${d.lvl})`}" aria-pressed="${on}" title="${esc(d.name)}${d.unlocked ? '' : ' · desbloqueia no nível ' + d.lvl + ' (' + esc(d.lvlName) + '): toque para ver uma prévia'}" class="hx-tile flex flex-col items-center gap-1.5 p-2 rounded-sm border border-hex-bronze/60 bg-hex-black/60 hover:border-hex-gold text-center">
        <span class="relative m-1 lu-deco lu-deco-${esc(d.key)} lu-deco-sm w-11 h-11 rounded-2xl bg-hex-deep flex items-center justify-center text-lg ${d.unlocked ? '' : 'opacity-45 grayscale'}">${esc(d.icon)}${d.unlocked ? '' : lock}</span>
        <span class="text-[10px] leading-tight ${d.unlocked ? 'text-hex-goldBright' : 'text-hex-muted'} truncate w-full">${d.unlocked ? esc(d.name.replace('Moldura ', '')) : 'Nv ' + d.lvl}</span></button>`;
    };
    const none = (kind, cur) => `<button type="button" onclick="hxEquip('${kind}', null)" aria-pressed="${!cur}" class="hx-tile flex flex-col items-center gap-1.5 p-2 rounded-sm border border-hex-bronze/60 bg-hex-black/60 hover:border-hex-gold text-center"><span class="${kind === 'deco' ? 'w-11 h-11 rounded-2xl' : 'w-full aspect-[16/9] rounded-sm'} border border-hex-bronze/70 bg-hex-deep flex items-center justify-center"><i class="fa-solid fa-ban text-hex-muted"></i></span><span class="text-[10px] text-hex-muted">Nenhum${kind === 'deco' ? 'a' : ''}</span></button>`;
    const bgTile = (d) => {
      const on = bgCur === d.key, t = thumbOf(d.key);
      return `<button type="button" onclick="${d.unlocked ? `hxEquip('bg','${esc(d.key)}')` : `hxPreview('bg','${esc(d.key)}',${d.lvl})`}" aria-pressed="${on}" title="${esc(d.name)}${d.unlocked ? '' : ' · desbloqueia no nível ' + d.lvl + ' (' + esc(d.lvlName) + '): toque para ver uma prévia'}" class="hx-tile flex flex-col items-center gap-1.5 p-2 rounded-sm border border-hex-bronze/60 bg-hex-black/60 hover:border-hex-gold text-center">
        <span class="relative hx-bg-thumb ${t.cls} w-full aspect-[16/9] rounded-sm border border-hex-bronze/50 ${d.unlocked ? '' : 'opacity-45 grayscale'}" ${t.style ? `style="${t.style}"` : ''}>${isAnim(d.key) ? '<span class="lu-gif-badge">GIF</span>' : ''}${d.unlocked ? '' : lock}</span>
        <span class="text-[10px] leading-tight ${d.unlocked ? 'text-hex-goldBright' : 'text-hex-muted'} truncate w-full">${d.unlocked ? esc(d.name) : 'Nv ' + d.lvl}</span></button>`;
    };
    const gotD = DP.items.filter((d) => d.unlocked).length, gotB = DP.bgs.filter((d) => d.unlocked).length;
    const sec = ['photo', 'deco', 'bg'].includes(HX.cust) ? HX.cust : 'photo';
    const nav = [['photo', 'Foto', 'fa-camera'], ['deco', 'Decoração', 'fa-id-badge'], ['bg', 'Plano de fundo', 'fa-image']].map(([k, l, ico]) => `<button type="button" onclick="hxCust('${k}')" aria-pressed="${sec === k}" class="px-3 py-1.5 rounded-sm text-xs font-semibold transition-all border inline-flex items-center gap-1.5 ${sec === k ? 'bg-hex-gold/15 text-hex-goldBright border-hex-gold/70' : 'text-hex-muted hover:text-hex-goldBright border-hex-bronze/50'}"><i class="fa-solid ${ico} text-[11px] ${sec === k ? 'text-hex-gold' : ''}"></i>${l}</button>`).join('');
    const photoHtml = `
        <div class="space-y-2"><h4 class="font-epic text-xs font-bold tracking-[0.14em] uppercase text-hex-gold">Foto de Perfil</h4>
          <div class="flex flex-wrap items-center gap-3">
            <button type="button" onclick="pickPhoto()" class="hx-btn hx-btn-acc px-4 py-2 rounded-sm font-epic text-[11px] font-bold tracking-widest uppercase text-hex-goldBright inline-flex items-center gap-2"><i class="fa-solid fa-camera text-hex-cyan"></i>${u.avatarV > 0 ? 'Trocar foto' : 'Escolher foto'}</button>
            ${u.avatarV > 0 ? '<button type="button" onclick="profPhotoRemove()" class="hx-btn hx-btn-primary px-4 py-2 rounded-sm font-epic text-[11px] font-bold tracking-widest uppercase text-hex-muted hover:text-hex-goldBright inline-flex items-center gap-2"><i class="fa-solid fa-trash"></i>Remover</button>' : ''}</div>
          <p class="text-[11px] text-hex-muted">A foto é salva na hora e ajustada automaticamente (quadrada).</p></div>
`;
    const decoHtml = `
        <div class="space-y-2.5"><div class="flex items-center justify-between"><h4 class="font-epic text-xs font-bold tracking-[0.14em] uppercase text-hex-gold">Decoração do Perfil</h4><span class="text-[11px] text-hex-cyan font-medium">${DP.loaded ? `${gotD} de ${DP.items.length} desbloqueada${DP.items.length === 1 ? '' : 's'}` : ''}</span></div>
          ${!DP.loaded ? '<div class="skeleton h-20"></div>' : DP.items.length ? `<div class="grid grid-cols-3 sm:grid-cols-5 gap-2.5">${none('deco', decoCur)}${DP.items.map(decoTile).join('')}</div><p class="text-[11px] text-hex-muted">Aparece ao redor da sua foto para toda a equipe. As bloqueadas abrem ao chegar ao nível indicado.</p>` : '<p class="text-[11px] text-hex-muted">Ainda não há decorações. O administrador pode oferecê-las como recompensa ao subir de nível.</p>'}</div>
`;
    // planos de fundo: paginados (o "Nenhum" é o primeiro item da primeira página)
    const bgItems = [null].concat(DP.bgs), bgPages = Math.max(1, Math.ceil(bgItems.length / BG_PER));
    if (HX.bgPage > bgPages) HX.bgPage = bgPages;
    const bgHtml = `<div class="space-y-2.5"><div class="flex items-center justify-between"><h4 class="font-epic text-xs font-bold tracking-[0.14em] uppercase text-hex-gold">Plano de Fundo do Perfil</h4><span class="text-[11px] text-hex-cyan font-medium">${DP.loaded ? `${gotB} de ${DP.bgs.length} desbloqueado${DP.bgs.length === 1 ? '' : 's'}` : ''}</span></div>
      ${!DP.loaded ? '<div class="skeleton h-24"></div>' : DP.bgs.length ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">${bgItems.slice((HX.bgPage - 1) * BG_PER, HX.bgPage * BG_PER).map((d) => d === null ? none('bg', bgCur) : bgTile(d)).join('')}</div>${pager(bgItems.length, HX.bgPage, BG_PER, 'hxBgPage')}<p class="text-[11px] text-hex-muted">Aparece como fundo do seu perfil (esta janela) e nos seus cartões da Equipe. Os animados (GIF) só se movem aqui e ao passar o mouse na Equipe.</p>` : '<p class="text-[11px] text-hex-muted">Ainda não há planos de fundo. O administrador pode oferecê-los como recompensa ao subir de nível.</p>'}</div>`;
    return panel(`<div class="border-b border-hex-bronze/40 pb-3 mb-4"><h3 class="font-epic text-sm font-bold tracking-[0.15em] uppercase text-hex-goldBright">Aparência do Perfil</h3>
        <p class="text-xs text-hex-muted mt-0.5">Decorações e planos de fundo são recompensas de nível: toque para equipar. As bloqueadas mostram uma prévia (não salva) ao tocar.</p></div>
      <nav class="flex flex-wrap gap-2 mb-4" aria-label="Seções da personalização">${nav}</nav>
      ${sec === 'photo' ? photoHtml : sec === 'deco' ? decoHtml : bgHtml}`);
  }

  // ------------------------------------------------------------------ aba: Conta & Segurança
  const acctDirty = () => {
    const a = HX.acct, me = state.currentUser; if (!a || !me) return false;
    return a.name !== me.name || a.email !== me.email || a.password.length > 0 || (me.role === 'ADM' && (a.role !== me.role || a.shift !== me.shift));
  };
  function strength(pw) {
    if (!pw) return { n: 0, txt: '', cls: '' };
    let s = 0;
    if (pw.length >= 4) s++; if (pw.length >= 8) s++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
    if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
    s = Math.max(1, Math.min(4, s));
    return [null, { n: 1, txt: 'Fraca', cls: 'text-rose-400', bar: 'bg-rose-500' }, { n: 2, txt: 'Razoável', cls: 'text-amber-400', bar: 'bg-amber-400' }, { n: 3, txt: 'Boa', cls: 'text-sky-300', bar: 'bg-sky-400' }, { n: 4, txt: 'Forte', cls: 'text-emerald-400', bar: 'bg-emerald-400' }][s];
  }
  function accountHtml(c) {
    const me = state.currentUser;
    if (!HX.acct) HX.acct = { name: me.name, email: me.email, role: me.role, shift: me.shift, password: '', show: false };
    const a = HX.acct, st = strength(a.password), isAdm = me.role === 'ADM', dirty = acctDirty();
    return `<form onsubmit="hxAcctSave(event)" autocomplete="off">${panel(`<div class="border-b border-hex-bronze/40 pb-3 mb-4"><h3 class="font-epic text-sm font-bold tracking-[0.15em] uppercase text-hex-goldBright">Conta &amp; Segurança</h3></div>
      <div class="space-y-4">
        <div><label for="hx-name" class="hx-label">Nome Completo</label><input id="hx-name" type="text" required maxlength="120" value="${esc(a.name)}" oninput="hxAcctSet('name', this.value)" class="hx-input"></div>
        <div><label for="hx-email" class="hx-label">E-mail Corporativo</label><input id="hx-email" type="email" required maxlength="190" value="${esc(a.email)}" oninput="hxAcctSet('email', this.value)" class="hx-input"></div>
        ${isAdm ? `<div class="grid grid-cols-2 gap-3"><div><label for="hx-role" class="hx-label">Cargo</label><select id="hx-role" onchange="hxAcctSet('role', this.value)" class="hx-input"><option value="TEC" ${a.role === 'TEC' ? 'selected' : ''}>Técnico</option><option value="ADM" ${a.role === 'ADM' ? 'selected' : ''}>Administrador</option></select></div>
          <div><label for="hx-shift" class="hx-label">Turno</label><select id="hx-shift" onchange="hxAcctSet('shift', this.value)" class="hx-input">${[['MANHA', 'Manhã'], ['TARDE', 'Tarde'], ['NOITE', 'Noite'], ['MADRUGADA', 'Madrugada'], ['GERAL', 'Geral (ADM)']].map(([v, l]) => `<option value="${v}" ${a.shift === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>` : ''}
        <div class="h-px bg-hex-bronze/40"></div>
        <div><label for="hx-pass" class="hx-label">Alterar Senha de Acesso</label>
          <div class="relative"><input id="hx-pass" type="${a.show ? 'text' : 'password'}" autocomplete="new-password" maxlength="200" placeholder="Preencha para alterar a senha..." value="${esc(a.password)}" oninput="hxAcctSet('password', this.value)" class="hx-input !pr-11">
            <button type="button" onclick="hxPwToggle()" aria-label="Mostrar ou ocultar a senha" class="absolute right-3 top-1/2 -translate-y-1/2 text-hex-muted hover:text-hex-goldBright"><i class="fa-solid ${a.show ? 'fa-eye-slash' : 'fa-eye'}"></i></button></div>
          <div id="hx-strength" class="${a.password ? '' : 'hidden'} pt-2 space-y-1.5"><div class="flex gap-1.5 h-1.5">${[1, 2, 3, 4].map((i) => `<div class="flex-1 border border-hex-bronze/40 ${st.n >= i ? st.bar : 'bg-hex-deep'}"></div>`).join('')}</div><p class="text-[11px] font-medium ${st.cls}">${st.txt ? 'Senha ' + st.txt.toLowerCase() : ''}${a.password && a.password.length < 4 ? ' · mínimo de 4 caracteres' : ''}</p></div>
          <p class="text-[11px] text-hex-muted mt-1.5">Deixe em branco caso não queira modificar a senha atual.</p></div>
      </div>
      <div class="mt-5 pt-4 border-t border-hex-bronze/50 flex flex-wrap items-center justify-between gap-3">
        <div id="hx-unsaved" class="${dirty ? '' : 'opacity-0 pointer-events-none'} transition-opacity flex items-center gap-2 text-xs text-amber-400"><span class="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span><span>Alterações não salvas</span></div>
        <div class="flex items-center gap-3 ml-auto"><button type="button" onclick="hxAcctCancel()" class="hx-btn hx-btn-primary px-5 py-2 rounded-sm font-epic text-xs font-bold tracking-widest uppercase text-hex-muted hover:text-hex-goldBright">Cancelar</button>
          <button type="submit" class="hx-btn hx-btn-acc min-w-[160px] px-5 py-2 rounded-sm font-epic text-xs font-bold tracking-widest uppercase text-hex-goldBright inline-flex items-center justify-center gap-2"><i class="fa-solid fa-floppy-disk"></i>Salvar Alterações</button></div></div>`)}</form>`;
  }

  // ------------------------------------------------------------------ montagem
  // A janela é montada UMA vez por abertura (com a animação de entrada). Depois, trocar de aba ou atualizar (presença, XP...) só troca o que
  // mudou: o cabeçalho, o estandarte e o conteúdo da aba, como numa navegação por páginas. Nada de "reabrir a janela".
  function shell() {
    let win = $('hx-win');
    if (win) return win;
    $('tp-body').innerHTML = `<div id="hx-win" class="hx hx-window relative w-full max-w-6xl mx-auto h-[min(94vh,880px)] rounded-sm border border-hex-gold/70 shadow-[0_28px_90px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col bg-hex-black" role="dialog" aria-modal="true" aria-labelledby="hx-title">
      <div id="hx-splash" class="hx-splash hx-splash-none"></div>
      <div aria-hidden="true" class="absolute inset-0 z-0 bg-gradient-to-r from-[#010A13]/92 via-[#091428]/58 to-[#010A13]/88 pointer-events-none"></div>
      <div aria-hidden="true" class="absolute inset-0 z-0 bg-gradient-to-t from-[#010A13] via-transparent to-[#010A13]/82 pointer-events-none"></div>
      <div id="hx-head" class="relative z-20 shrink-0"></div>
      <div id="hx-scroll" class="hx-scroll relative z-10 flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 content-start">
        <aside id="hx-aside" class="hx-scroll lg:col-span-4 px-4 sm:px-6 pb-6 pt-0 flex justify-center lg:justify-start items-start lg:sticky lg:top-0 lg:self-start lg:max-h-[calc(min(94vh,880px)-76px)] lg:overflow-y-auto"></aside>
        <main id="hx-main" class="lg:col-span-8 p-4 sm:p-6"></main>
      </div></div>`;
    return $('hx-win');
  }
  // troca o conteúdo de um pedaço só se mudou (evita piscar e reiniciar imagens/animações)
  function put(id, html) { const el = $(id); if (!el || el.__sig === html) return false; el.innerHTML = html; el.__sig = html; return true; }

  window.hxRenderProfile = function (keepEdit) {
    if (!$('tp-body')) return;
    const P = profileState;
    shell();
    if (!P.data) {   // carregando: a mesma janela, com esqueletos (quando os dados chegam, só o conteúdo é trocado)
      put('hx-head', `<header class="flex items-center justify-between px-7 py-3.5 border-b border-hex-bronze/60 bg-hex-black/85 backdrop-blur-md"><span id="hx-title" class="font-epic text-sm font-bold tracking-[0.16em] text-hex-goldBright uppercase">Perfil</span>
        <button type="button" onclick="closeModal('modal-tech-profile')" aria-label="Fechar" class="w-8 h-8 rounded-full border border-hex-bronze/80 text-hex-muted hover:text-white"><i class="fa-solid fa-xmark text-sm"></i></button></header>`);
      put('hx-aside', '<div class="w-full max-w-[330px] h-[28rem] skeleton"></div>');
      put('hx-main', '<div class="hx-legacy space-y-4"><div class="skeleton h-28"></div><div class="skeleton h-40"></div><div class="skeleton h-40"></div></div>');
      HX.view = null;
      return;
    }
    const c = ctxOf();
    // quem está digitando (bio, conta, busca na lista de verificações) não pode perder o texto: só atualiza a presença
    const act = document.activeElement, typing = !!(act && $('hx-win').contains(act) && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName));
    if (keepEdit && HX.view === c.view && (P.editing || typing || (c.view === 'account' && acctDirty()))) {
      const el = $('tp-presence'); if (el) { el.className = 'inline-flex items-center gap-1.5 mt-2 px-2.5 py-0.5 rounded-full bg-black/30 border border-hex-bronze/50 text-[11px] font-medium ' + c.pi.txt; el.innerHTML = c.pi.label; }
      return;
    }
    if (P.view !== c.view) P.view = c.view;

    // plano de fundo da janela (só mexe se mudou: um GIF não reinicia à toa)
    const sp = splashOf(c.own && HX.prev && 'bg' in HX.prev ? HX.prev.bg : BG_BY[c.u.id]), spEl = $('hx-splash'), spSig = sp.cls + '|' + sp.style;
    if (spEl && spEl.__sig !== spSig) { spEl.className = 'hx-splash ' + sp.cls; if (sp.style) spEl.setAttribute('style', sp.style); else spEl.removeAttribute('style'); spEl.__sig = spSig; }

    put('hx-head', headerHtml(c));
    put('hx-aside', bannerHtml(c));

    // conteúdo da aba: trocar de aba = página nova (rola ao topo, entra com um leve fade); atualizar a mesma aba mantém a rolagem
    const changed = HX.view !== c.view || HX.uid !== c.u.id, main = $('hx-main'), sc = $('hx-scroll');
    const body = c.view === 'achieve' ? achievementsHtml(c) : c.view === 'verifs' ? verifsHtml() : c.view === 'custom' ? customHtml(c) : c.view === 'account' ? accountHtml(c) : overviewHtml(c);
    const replaced = put('hx-main', body);
    if (changed) {
      if (sc) sc.scrollTop = 0;
      main.classList.remove('hx-pane'); void main.offsetWidth; main.classList.add('hx-pane');
      HX.view = c.view; HX.uid = c.u.id;
    }
    if (c.view === 'achieve' && c.own && c.a && c.a.unseen > 0 && !HX.seenSent) {   // viu as conquistas novas: some o ponto do cabeçalho (os selos "Nova" ficam enquanto a aba está aberta)
      HX.seenSent = true;
      setTimeout(() => { rotinaApi('POST', '/api/missions/seen', {}); if (typeof ACH !== 'undefined') { ACH.unseen = 0; achDot(); } if (profileState.data && profileState.data.achievements) { profileState.data.achievements.unseen = 0; put('hx-head', headerHtml(ctxOf())); } }, 1500);
    }
    if (replaced || changed) {
      if (c.view === 'verifs') pvRender();   // a lista (com filtros e páginas) é a do sistema
    }
    if (c.view !== 'verifs') { const b = $('tp-tab-badge'); if (b && pv.counts) pvRender(); }
  };
  const hxRefresh = () => { if (typeof profileState !== 'undefined' && profileState.data && $('hx-win')) window.hxRenderProfile(false); };

  // ------------------------------------------------------------------ ações
  window.hxReset = function () { HX.acct = null; HX.prev = null; HX.dpAsked = false; HX.seenSent = false; HX.ach = 'all'; HX.ov = 'resumo'; HX.achPage = 1; HX.cust = 'photo'; HX.bgPage = 1; HX.view = null; HX.uid = null; const b = $('tp-body'); if (b) b.innerHTML = ''; };   // nova abertura: janela nova (com a animação de entrada)
  window.hxEquip = async function (kind, key) {
    HX.prev = null;
    if (kind === 'deco') await decoEquip(key); else await bgEquip(key);
    hxRefresh();
  };
  window.hxPreview = function (kind, key, lvl) {
    HX.prev = Object.assign({}, HX.prev || {}, { [kind]: key });
    showToast(`Prévia: desbloqueia no nível ${lvl}. Ainda não está salva.`, 'warning');
    hxRefresh();
  };
  window.hxPreviewOff = function () { HX.prev = null; hxRefresh(); };
  window.hxAchFilter = function (f) { HX.ach = f; HX.achPage = 1; hxRefresh(); };
  window.hxAchPage = function (n) { HX.achPage = Math.max(1, n); hxRefresh(); const sc = $('hx-scroll'); if (sc) sc.scrollTop = 0; };
  window.hxOv = function (k) { HX.ov = k; hxRefresh(); };
  window.hxCust = function (k) { HX.cust = k; HX.bgPage = 1; hxRefresh(); };
  window.hxBgPage = function (n) { HX.bgPage = Math.max(1, n); hxRefresh(); };
  // usar (ou tirar) o título de uma conquista: vale no perfil e nos cartões da Equipe
  window.hxUseTitle = async function (id) {
    const r = await rotinaApi('POST', '/api/missions/title', { id });
    if (!r.ok) { showToast((r.data && r.data.error) || 'Não foi possível trocar o título.', 'error'); return; }
    const a = profileState.data && profileState.data.achievements;
    if (a) { const m = a.list.find((x) => x.id === r.data.id); a.title = m ? { id: m.id, t: m.title, r: m.rarity } : null; }
    const me = state.currentUser; if (me) { if (a && a.title) TITLE_BY[me.id] = { t: a.title.t, r: a.title.r }; else delete TITLE_BY[me.id]; }
    showToast(id == null ? 'Título removido.' : 'Título equipado.', 'success');
    hxRefresh(); rankLoad(true);
  };

  window.hxAcctSet = function (k, v) {
    if (!HX.acct) return;
    HX.acct[k] = v;
    const u = $('hx-unsaved'); if (u) u.className = (acctDirty() ? '' : 'opacity-0 pointer-events-none ') + 'transition-opacity flex items-center gap-2 text-xs text-amber-400';
    if (k === 'password') {
      const s = strength(v), box = $('hx-strength'); if (!box) return;
      box.classList.toggle('hidden', !v);
      box.innerHTML = `<div class="flex gap-1.5 h-1.5">${[1, 2, 3, 4].map((i) => `<div class="flex-1 border border-hex-bronze/40 ${s.n >= i ? s.bar : 'bg-hex-deep'}"></div>`).join('')}</div><p class="text-[11px] font-medium ${s.cls}">${s.txt ? 'Senha ' + s.txt.toLowerCase() : ''}${v && v.length < 4 ? ' · mínimo de 4 caracteres' : ''}</p>`;
    }
  };
  window.hxPwToggle = function () {
    if (!HX.acct) return;
    HX.acct.show = !HX.acct.show;
    const i = $('hx-pass'); if (i) { i.type = HX.acct.show ? 'text' : 'password'; const ic = i.parentElement.querySelector('button i'); if (ic) ic.className = 'fa-solid ' + (HX.acct.show ? 'fa-eye-slash' : 'fa-eye'); }
  };
  window.hxAcctCancel = function () { HX.acct = null; const m = $('hx-main'); if (m) m.__sig = null; window.hxRenderProfile(false); };
  // salva como o formulário antigo: altera o próprio usuário no estado e o saveStorage() envia a diferença ao servidor (que valida)
  window.hxAcctSave = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    const a = HX.acct, me = state.currentUser; if (!a || !me) return;
    const name = a.name.trim(), email = a.email.trim().toLowerCase(), pw = a.password.trim();
    if (!name) { showToast('Informe o nome completo.', 'warning'); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showToast('Informe um e-mail válido.', 'warning'); return; }
    if (pw && pw.length < 4) { showToast('A senha precisa ter ao menos 4 caracteres.', 'warning'); return; }
    if (state.users.some((x) => x.id !== me.id && String(x.email).toLowerCase() === email)) { showToast('Este e-mail já está em uso por outra pessoa.', 'warning'); return; }
    const u = state.users.find((x) => x.id === me.id); if (!u) return;
    u.name = name; u.email = email;
    if (me.role === 'ADM') { u.role = a.role; u.shift = a.shift; }
    if (pw) u.password = pw;
    state.currentUser = u;
    const du = profileState.data && profileState.data.user; if (du && du.me) { du.name = name; du.email = email; if (me.role === 'ADM') du.shift = a.shift; }
    saveStorage();
    HX.acct = null;
    showToast(pw ? 'Perfil e senha atualizados com sucesso!' : 'Perfil atualizado com sucesso!', 'success');
    renderAppScreen();
    window.hxRenderProfile(false);
  };

  window.hx = { render: window.hxRenderProfile, reset: window.hxReset };
})();
