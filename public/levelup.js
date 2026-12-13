/* levelup.js — celebração de subida de nível.
 * Baseada no "Template de Ascensão de Nível": tremor, relâmpagos em canvas, fanfarra sintetizada (Web Audio), emblema com raios,
 * troca animada do número do nível e recompensas em cascata. O motor de áudio e o canvas vêm do template; o que muda aqui é a integração:
 *   - o overlay é criado só na primeira exibição (não pesa no carregamento do sistema);
 *   - tema, textos, recompensas, volume, suspense e os 2 sons vêm do servidor (configurados pelo ADM em Ranking & Habilidades → Celebração);
 *   - tudo que vem do servidor entra como TEXTO (textContent), nunca como HTML;
 *   - sem alterar o resto da tela (o template borrava o app inteiro; aqui o próprio overlay desfoca o fundo).
 *
 * API (window.RotinaLevelUp):
 *   show({ from, to, name, message, theme, rewards:[{icon,title,desc,deco}], artHtml, cfg:{sound,volume,suspense,audio:{prep,reveal}},
 *          preview, onOpen, onClose, onEquip(reward)->Promise<boolean>, levels })  -> Promise<boolean>   (true = abriu)
 *   close()   isOpen()   preload(cfg)   (baixa os sons do ADM antes da hora, sem tocar nada)
 */
(function () {
  'use strict';
  if (window.RotinaLevelUp) return;

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MUTE_KEY = 'rotina_lu_mute';
  const state = {
    soundEnabled: true,
    volume: 100,          // 0 a 150 (%)
    currentTheme: 'gold',
    isModalOpen: false,
  };

    // Paletas de partículas e relâmpagos para cada tema
    const THEME_PARTICLES = {
      gold: ['#fef08a', '#fbbf24', '#f59e0b', '#ffffff', '#fde68a'],
      cyberpunk: ['#22d3ee', '#e879f9', '#a855f7', '#67e8f9', '#ffffff'],
      emerald: ['#34d399', '#10b981', '#a7f3d0', '#6ee7b7', '#ffffff'],
    };

    const THEME_LIGHTNING = {
      gold: { glow: 'rgba(251, 191, 36, 0.42)', core: '#fef9c3' },
      cyberpunk: { glow: 'rgba(34, 211, 238, 0.45)', core: '#e0f2fe' },
      emerald: { glow: 'rgba(52, 211, 153, 0.42)', core: '#d1fae5' },
    };

    /* ------------------------------------------------------------------------
       SINTETIZADOR DE FANFARRA + TROVÃO (WEB AUDIO API COM COMPRESSOR)
       Permite subir o volume até 150% com potência e sem distorção (clipping)
       ------------------------------------------------------------------------ */
    let audioCtx = null;
    let masterGain = null;
    let compressor = null;
    let noiseBuffer = null;

    // Barramento dedicado para o 1º áudio (Preparação + Loop de Fundo)
    let prepFilter = null;
    let prepBusGain = null;
    let customPrepAudioBuffer = null;
    let isPrepLooping = false;
    let prepLoopTimer = null;
    let activePrepNodes = [];
    let activeDroneNodes = [];

    // Barramento dedicado para o 2º áudio (Revelação da Ascensão)
    let customAudioBuffer = null;
    let activeCustomSource = null;
    let activeCustomGain = null;
    let unduckTimer = null;

    function initAudioChain() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      if (!audioCtx) {
        audioCtx = new AudioContextClass();

        // Master Gain controlado pelo slider (0% a 150%)
        masterGain = audioCtx.createGain();
        // DynamicsCompressorNode evita distorção/estalo em volumes altos
        compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, audioCtx.currentTime);
        compressor.knee.setValueAtTime(18, audioCtx.currentTime);
        compressor.ratio.setValueAtTime(6, audioCtx.currentTime);
        compressor.attack.setValueAtTime(0.003, audioCtx.currentTime);
        compressor.release.setValueAtTime(0.2, audioCtx.currentTime);

        // Barramento do 1º som: Filtro Passa-Baixa + Gain para ducking suave
        prepFilter = audioCtx.createBiquadFilter();
        prepFilter.type = 'lowpass';
        prepFilter.frequency.setValueAtTime(18000, audioCtx.currentTime);
        prepFilter.Q.setValueAtTime(0.7, audioCtx.currentTime);

        prepBusGain = audioCtx.createGain();
        prepBusGain.gain.setValueAtTime(0.95, audioCtx.currentTime);

        prepFilter.connect(prepBusGain);
        prepBusGain.connect(masterGain);

        masterGain.connect(compressor);
        compressor.connect(audioCtx.destination);

        // Pré-gera buffer leve de ruído branco para o efeito de trovão/descarga
        const bufferSize = Math.floor(audioCtx.sampleRate * 0.6);
        noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = Math.random() * 2 - 1;
        }
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      applyMasterVolume();
      return true;
    }

    function applyMasterVolume() {
      if (!masterGain || !audioCtx) return;
      const gainVal = state.soundEnabled ? (state.volume / 100) * 1.15 : 0;
      masterGain.gain.setTargetAtTime(gainVal, audioCtx.currentTime, 0.02);
    }

    function stopCustomAudio(fadeMs = 0) {
      clearTimeout(unduckTimer);
      if (!activeCustomSource) return;
      const src = activeCustomSource;
      const gain = activeCustomGain;
      activeCustomSource = null;
      activeCustomGain = null;

      try {
        if (fadeMs > 0 && gain && audioCtx) {
          const now = audioCtx.currentTime;
          const dur = fadeMs / 1000;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          src.stop(now + dur + 0.03);
        } else {
          src.stop();
          src.disconnect();
        }
      } catch (_) {
        // Fonte já finalizada
      }
    }

    function stopAmbientDrone(fadeSec = 0) {
      const nodes = activeDroneNodes.splice(0);
      if (!nodes.length || !audioCtx) return;
      const now = audioCtx.currentTime;
      nodes.forEach(({ osc, gain }) => {
        try {
          if (fadeSec > 0 && gain) {
            gain.gain.cancelScheduledValues(now);
            gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
            osc.stop(now + fadeSec + 0.04);
          } else {
            osc.stop();
            osc.disconnect();
          }
        } catch (_) {}
      });
    }

    function stopPrepAudio(fadeMs = 0) {
      isPrepLooping = false;
      clearTimeout(prepLoopTimer);
      prepLoopTimer = null;
      clearTimeout(unduckTimer);

      const fadeSec = fadeMs / 1000;
      stopAmbientDrone(fadeSec);

      const nodesToStop = activePrepNodes.splice(0);
      if (!nodesToStop.length) return;

      const now = audioCtx ? audioCtx.currentTime : 0;
      nodesToStop.forEach(({ source, envGain }) => {
        try {
          if (fadeMs > 0 && envGain && audioCtx) {
            envGain.gain.cancelScheduledValues(now);
            envGain.gain.setValueAtTime(Math.max(0.0001, envGain.gain.value), now);
            envGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
            source.stop(now + fadeSec + 0.04);
          } else {
            source.stop();
            source.disconnect();
          }
        } catch (_) {}
      });
    }

    /**
     * Reduz suavemente o 1º áudio para o fundo (volume + filtro quente)
     * no instante em que o 2º áudio da revelação entra.
     */
    function duckPrepAudioToBackground() {
      if (!audioCtx || !prepBusGain || !prepFilter) return;
      const now = audioCtx.currentTime;

      prepBusGain.gain.cancelScheduledValues(now);
      prepBusGain.gain.setValueAtTime(Math.max(0.0001, prepBusGain.gain.value), now);
      prepBusGain.gain.exponentialRampToValueAtTime(0.24, now + 0.65);

      prepFilter.frequency.cancelScheduledValues(now);
      prepFilter.frequency.setValueAtTime(Math.max(200, prepFilter.frequency.value), now);
      prepFilter.frequency.exponentialRampToValueAtTime(1150, now + 0.65);
    }

    /**
     * Após o impacto da fanfarra inicial, abre levemente a ambiência de fundo
     * mantendo-a agradável e discreta enquanto o usuário lê as recompensas.
     */
    function settlePrepAudioInBackground() {
      if (!state.isModalOpen || !audioCtx || !prepBusGain || !prepFilter) return;
      const now = audioCtx.currentTime;

      prepBusGain.gain.cancelScheduledValues(now);
      prepBusGain.gain.setValueAtTime(Math.max(0.0001, prepBusGain.gain.value), now);
      prepBusGain.gain.exponentialRampToValueAtTime(0.36, now + 1.2);

      prepFilter.frequency.cancelScheduledValues(now);
      prepFilter.frequency.setValueAtTime(Math.max(200, prepFilter.frequency.value), now);
      prepFilter.frequency.exponentialRampToValueAtTime(2400, now + 1.2);
    }

    /**
     * Loop contínuo com crossfade suave (overlap-add) para que o 1º áudio
     * nunca dê estalo nem corte seco ao reiniciar.
     */
    function playCustomPrepAudioBuffer({ loop = true } = {}) {
      if (!customPrepAudioBuffer || !state.soundEnabled || state.volume === 0 || !initAudioChain()) return false;
      try {
        stopPrepAudio(0);

        const now = audioCtx.currentTime;
        // Restaura presença total do barramento de preparação
        prepBusGain.gain.cancelScheduledValues(now);
        prepBusGain.gain.setValueAtTime(0.95, now);
        prepFilter.frequency.cancelScheduledValues(now);
        prepFilter.frequency.setValueAtTime(18000, now);

        const duration = customPrepAudioBuffer.duration;
        // Janela de crossfade adaptativa (até 2.2s, ou 25% do áudio)
        const crossfade = loop
          ? Math.min(2.2, Math.max(0.12, duration * 0.25))
          : Math.min(0.25, duration * 0.15);

        isPrepLooping = loop;

        const scheduleIteration = (startTime, isFirst) => {
          if (!audioCtx || (loop && !isPrepLooping)) return;

          const source = audioCtx.createBufferSource();
          const envGain = audioCtx.createGain();
          source.buffer = customPrepAudioBuffer;

          const fadeIn = isFirst ? Math.min(0.22, duration * 0.15) : crossfade;
          const fadeOutStart = Math.max(startTime + fadeIn, startTime + duration - crossfade);
          const endTime = startTime + duration;

          envGain.gain.setValueAtTime(0.0001, startTime);
          envGain.gain.linearRampToValueAtTime(1.0, startTime + fadeIn);

          if (loop) {
            envGain.gain.setValueAtTime(1.0, fadeOutStart);
            envGain.gain.linearRampToValueAtTime(0.0001, endTime);
          } else {
            envGain.gain.setValueAtTime(1.0, Math.max(startTime + fadeIn, endTime - 0.12));
            envGain.gain.linearRampToValueAtTime(0.0001, endTime);
          }

          source.connect(envGain);
          envGain.connect(prepFilter);

          const entry = { source, envGain };
          activePrepNodes.push(entry);

          source.onended = () => {
            const idx = activePrepNodes.indexOf(entry);
            if (idx !== -1) activePrepNodes.splice(idx, 1);
            try {
              source.disconnect();
              envGain.disconnect();
            } catch (_) {}
          };

          source.start(startTime);

          if (loop && isPrepLooping) {
            const nextStart = startTime + Math.max(0.15, duration - crossfade);
            const delayMs = Math.max(40, (nextStart - audioCtx.currentTime - 0.15) * 1000);
            prepLoopTimer = setTimeout(() => {
              if (!isPrepLooping || !audioCtx) return;
              scheduleIteration(Math.max(audioCtx.currentTime + 0.02, nextStart), false);
            }, delayMs);
          }
        };

        scheduleIteration(now + 0.02, true);
        return true;
      } catch (err) {
        console.warn('Erro ao reproduzir áudio de preparação:', err);
        return false;
      }
    }

    /**
     * Pad/ambiência sintetizada contínua para o modo padrão (quando não há arquivo personalizado).
     */
    function startAmbientDrone() {
      if (!audioCtx || !prepFilter) return;
      stopAmbientDrone(0);

      const now = audioCtx.currentTime;
      const droneFreqs = [
        { freq: 65.41, type: 'sine', vol: 0.16 },      // C2 profundo
        { freq: 130.81, type: 'triangle', vol: 0.08 }, // C3 quente
        { freq: 196.00, type: 'sine', vol: 0.05 },     // G3 quinta harmônica
      ];

      droneFreqs.forEach(({ freq, type, vol }) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.9);

        osc.connect(gain);
        gain.connect(prepFilter);
        osc.start(now);

        activeDroneNodes.push({ osc, gain });
      });
    }

    function playCustomAudioBuffer() {
      if (!customAudioBuffer || !state.soundEnabled || state.volume === 0 || !initAudioChain()) return false;
      try {
        stopCustomAudio(0);
        const now = audioCtx.currentTime;
        const source = audioCtx.createBufferSource();
        const gainNode = audioCtx.createGain();
        source.buffer = customAudioBuffer;

        // Fade-in ultracurto (20ms) para entrada limpa e sem estalo
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.linearRampToValueAtTime(1.0, now + 0.02);

        source.connect(gainNode);
        gainNode.connect(masterGain);

        source.onended = () => {
          if (activeCustomSource === source) {
            activeCustomSource = null;
            activeCustomGain = null;
            settlePrepAudioInBackground();
          }
        };

        activeCustomSource = source;
        activeCustomGain = gainNode;
        source.start(now);
        return true;
      } catch (err) {
        console.warn('Erro ao reproduzir áudio personalizado:', err);
        return false;
      }
    }

    function playThunderCrack(delay = 0, peak = 0.3) {
      if (!state.soundEnabled || state.volume === 0 || !noiseBuffer || !audioCtx) return;
      try {
        const now = audioCtx.currentTime + delay;
        const src = audioCtx.createBufferSource();
        src.buffer = noiseBuffer;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(900, now);
        filter.frequency.exponentialRampToValueAtTime(140, now + 0.45);
        filter.Q.setValueAtTime(1.2, now);

        const gainNode = audioCtx.createGain();
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.exponentialRampToValueAtTime(peak, now + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

        src.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(masterGain);

        src.start(now);
        src.stop(now + 0.55);
      } catch (err) {
        console.warn('Erro ao reproduzir trovão:', err);
      }
    }

    function playTremorRumble({ loopInBackground = true } = {}) {
      if (!state.soundEnabled || state.volume === 0) return;
      if (!initAudioChain()) return;

      // Se o usuário escolheu um arquivo para a preparação, toca em loop suave com crossfade
      if (customPrepAudioBuffer) {
        playCustomPrepAudioBuffer({ loop: loopInBackground });
        return;
      }

      try {
        const now = audioCtx.currentTime;
        prepBusGain.gain.cancelScheduledValues(now);
        prepBusGain.gain.setValueAtTime(0.95, now);
        prepFilter.frequency.cancelScheduledValues(now);
        prepFilter.frequency.setValueAtTime(18000, now);

        const osc = audioCtx.createOscillator();
        const subGain = audioCtx.createGain();
        const filter = audioCtx.createBiquadFilter();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(48, now);
        osc.frequency.exponentialRampToValueAtTime(106, now + 2.45);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(115, now);
        filter.frequency.exponentialRampToValueAtTime(380, now + 2.45);

        subGain.gain.setValueAtTime(0.0001, now);
        subGain.gain.exponentialRampToValueAtTime(0.3, now + 2.35);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.65);

        osc.connect(filter);
        filter.connect(subGain);
        subGain.connect(masterGain);

        osc.start(now);
        osc.stop(now + 2.7);
        playThunderCrack(0.22, 0.15);
        playThunderCrack(0.85, 0.19);
        playThunderCrack(1.55, 0.24);
        playThunderCrack(2.15, 0.28);

        // Inicia ambiência harmônica contínua para ficar ao fundo durante a exibição do nível
        if (loopInBackground) {
          startAmbientDrone();
        }
      } catch (err) {
        console.warn('Erro ao reproduzir tremor:', err);
      }
    }

    function playLevelUpFanfare() {
      if (!state.soundEnabled || state.volume === 0) return;
      if (!initAudioChain()) return;

      // Se o usuário escolheu um arquivo de áudio personalizado, reproduz ele
      if (customAudioBuffer) {
        playCustomAudioBuffer();
        return;
      }

      try {
        const now = audioCtx.currentTime;

        // Descarga elétrica sincronizada com o relâmpago inicial
        playThunderCrack(0.02, 0.32);

        // Fanfarra épica encorpada (sub-grave + notas principais + harmônicos)
        const notes = [
          { freq: 261.63, start: 0.00, dur: 0.35, gain: 0.16, type: 'sawtooth' }, // C4 (corpo)
          { freq: 523.25, start: 0.00, dur: 0.24, gain: 0.18, type: 'triangle' }, // C5
          { freq: 659.25, start: 0.11, dur: 0.24, gain: 0.18, type: 'triangle' }, // E5
          { freq: 783.99, start: 0.22, dur: 0.28, gain: 0.20, type: 'triangle' }, // G5
          { freq: 1046.50, start: 0.34, dur: 0.95, gain: 0.24, type: 'triangle' }, // C6 (brilho)
          { freq: 523.25, start: 0.34, dur: 0.90, gain: 0.14, type: 'sawtooth' }, // C5 (base)
          { freq: 659.25, start: 0.34, dur: 0.88, gain: 0.13, type: 'sine' },     // E5 (acorde)
          { freq: 783.99, start: 0.34, dur: 0.88, gain: 0.13, type: 'sine' },     // G5 (acorde)
        ];

        notes.forEach(({ freq, start, dur, gain, type }) => {
          const osc = audioCtx.createOscillator();
          const oscHarmonic = audioCtx.createOscillator();
          const gainNode = audioCtx.createGain();

          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + start);

          oscHarmonic.type = 'sine';
          oscHarmonic.frequency.setValueAtTime(freq * 2, now + start);

          gainNode.gain.setValueAtTime(0.0001, now + start);
          gainNode.gain.exponentialRampToValueAtTime(gain, now + start + 0.025);
          gainNode.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

          osc.connect(gainNode);
          oscHarmonic.connect(gainNode);
          gainNode.connect(masterGain);

          osc.start(now + start);
          oscHarmonic.start(now + start);
          osc.stop(now + start + dur + 0.05);
          oscHarmonic.stop(now + start + dur + 0.05);
        });

        // Após a fanfarra principal assentando (~1.3s), suaviza a ambiência de fundo
        clearTimeout(unduckTimer);
        unduckTimer = setTimeout(settlePrepAudioInBackground, 1300);
      } catch (err) {
        console.warn('Web Audio API indisponível:', err);
      }
    }

    /* ------------------------------------------------------------------------
       CANVAS ÚNICO DE ALTA PERFORMANCE: RELÂMPAGOS + PARTÍCULAS (ZERO shadowBlur)
       ------------------------------------------------------------------------ */
    let canvas = null;
    let ctx = null;
    let flashEl = null;

    let particles = [];
    let lightningBolts = [];
    let animationFrameId = null;
    let lightningTimers = [];
    let revealTimers = [];
    let canvasWidth = window.innerWidth;
    let canvasHeight = window.innerHeight;

    function resizeCanvas() {
      if (!canvas || !ctx) return;
      // Limita DPR a 1.5 para manter 60fps mesmo em telas 4K/Retina
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvasWidth = window.innerWidth;
      canvasHeight = window.innerHeight;
      canvas.width = Math.floor(canvasWidth * dpr);
      canvas.height = Math.floor(canvasHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function triggerScreenFlash(peakOpacity = 0.22) {
      if (prefersReducedMotion || !state.isModalOpen) return;
      flashEl.style.opacity = String(peakOpacity);
      setTimeout(() => {
        flashEl.style.opacity = '0';
      }, 90);
    }

    // Gera segmentos quebrados de um relâmpago com ramificações leves
    function buildBoltPath(x1, y1, x2, y2, displace, depth = 0) {
      const segments = [];
      const points = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
      let currDisplace = displace;

      for (let i = 0; i < 4; i++) {
        const nextPoints = [points[0]];
        for (let j = 0; j < points.length - 1; j++) {
          const p1 = points[j];
          const p2 = points[j + 1];
          const midX = (p1.x + p2.x) * 0.5 + (Math.random() - 0.5) * currDisplace;
          const midY = (p1.y + p2.y) * 0.5 + (Math.random() - 0.5) * currDisplace;
          nextPoints.push({ x: midX, y: midY }, p2);
        }
        points.length = 0;
        points.push(...nextPoints);
        currDisplace *= 0.55;
      }

      segments.push({ points, widthScale: depth === 0 ? 1 : 0.5 });

      // Adiciona 1 ou 2 ramificações curtas apenas no raio principal
      if (depth === 0) {
        const branchCount = Math.random() > 0.4 ? 2 : 1;
        for (let b = 0; b < branchCount; b++) {
          const idx = Math.floor(points.length * (0.28 + Math.random() * 0.42));
          const origin = points[idx];
          if (origin) {
            const angle = Math.atan2(y2 - y1, x2 - x1) + (Math.random() > 0.5 ? 0.55 : -0.55);
            const len = 55 + Math.random() * 85;
            const bx = origin.x + Math.cos(angle) * len;
            const by = origin.y + Math.sin(angle) * len;
            segments.push(...buildBoltPath(origin.x, origin.y, bx, by, displace * 0.45, 1));
          }
        }
      }
      return segments;
    }

    function spawnLightning({ fromCenter = false, intense = false } = {}) {
      if (prefersReducedMotion || !state.isModalOpen) return;
      const cx = canvasWidth * 0.5;
      const cy = canvasHeight * 0.44;
      let x1, y1, x2, y2;

      if (fromCenter) {
        // Raio dramático cruzando por trás do emblema
        x1 = cx + (Math.random() - 0.5) * 260;
        y1 = 0;
        x2 = cx + (Math.random() - 0.5) * 180;
        y2 = cy + 60 + Math.random() * 140;
      } else {
        // Raios suaves nas bordas ou atrás do card
        const side = Math.random() > 0.5 ? 0.15 : 0.85;
        x1 = canvasWidth * side + (Math.random() - 0.5) * 140;
        y1 = 0;
        x2 = x1 + (Math.random() - 0.5) * 180;
        y2 = canvasHeight * (0.45 + Math.random() * 0.35);
      }

      lightningBolts.push({
        segments: buildBoltPath(x1, y1, x2, y2, intense ? 85 : 55, 0),
        alpha: intense ? 1 : 0.72,
        decay: intense ? 0.055 : 0.048,
      });

      if (intense) {
        triggerScreenFlash(0.18);
      }
    }

    function scheduleLightningSequence() {
      clearLightningTimers();
      if (prefersReducedMotion) return;

      // Sequência inicial dramática: 3 raios rápidos na ascensão
      spawnLightning({ fromCenter: true, intense: true });
      lightningTimers.push(setTimeout(() => spawnLightning({ fromCenter: false, intense: true }), 140));
      lightningTimers.push(setTimeout(() => spawnLightning({ fromCenter: true, intense: false }), 320));

      // Relâmpagos periódicos mais suaves enquanto o modal estiver aberto
      const scheduleNextAmbient = () => {
        if (!state.isModalOpen) return;
        const delay = 1400 + Math.random() * 1800;
        const t = setTimeout(() => {
          if (!state.isModalOpen) return;
          spawnLightning({ fromCenter: Math.random() > 0.65, intense: false });
          scheduleNextAmbient();
        }, delay);
        lightningTimers.push(t);
      };
      scheduleNextAmbient();
    }

    function clearLightningTimers() {
      lightningTimers.forEach((t) => clearTimeout(t));
      lightningTimers = [];
    }

    function clearRevealTimers() {
      revealTimers.forEach((t) => clearTimeout(t));
      revealTimers = [];
    }

    function spawnCelebrationParticles() {
      particles = [];
      if (prefersReducedMotion) return;

      const colors = THEME_PARTICLES[state.currentTheme] || THEME_PARTICLES.gold;
      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2;

      // Máximo ~55 partículas simultâneas (35 confetes + 20 faíscas) para alta performance
      for (let i = 0; i < 35; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 3.2 + Math.random() * 9.5;
        particles.push({
          type: 'confetti',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3.5,
          size: 5 + Math.random() * 5,
          color: colors[Math.floor(Math.random() * colors.length)],
          rotation: Math.random() * 360,
          vRot: (Math.random() - 0.5) * 10,
          alpha: 1,
          gravity: 0.16,
          drag: 0.985,
        });
      }

      for (let i = 0; i < 20; i++) {
        particles.push({
          type: 'spark',
          x: Math.random() * canvasWidth,
          y: canvasHeight + Math.random() * 100,
          vx: (Math.random() - 0.5) * 0.7,
          vy: -(0.8 + Math.random() * 1.7),
          size: 1.6 + Math.random() * 2.4,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 0.35 + Math.random() * 0.6,
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }

    function drawLightningBolts() {
      if (lightningBolts.length === 0) return;
      const themeBolt = THEME_LIGHTNING[state.currentTheme] || THEME_LIGHTNING.gold;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (let i = lightningBolts.length - 1; i >= 0; i--) {
        const bolt = lightningBolts[i];
        bolt.alpha -= bolt.decay;
        if (bolt.alpha <= 0) {
          lightningBolts.splice(i, 1);
          continue;
        }

        bolt.segments.forEach(({ points, widthScale }) => {
          if (points.length < 2) return;

          // Traçado único reutilizado em 2 passadas (SEM shadowBlur para 60fps constantes)
          ctx.beginPath();
          ctx.moveTo(points[0].x, points[0].y);
          for (let p = 1; p < points.length; p++) {
            ctx.lineTo(points[p].x, points[p].y);
          }

          // Passada 1: Glow externo largo na cor do tema
          ctx.globalAlpha = bolt.alpha * 0.65;
          ctx.strokeStyle = themeBolt.glow;
          ctx.lineWidth = 9 * widthScale;
          ctx.stroke();

          // Passada 2: Núcleo fino e brilhante
          ctx.globalAlpha = bolt.alpha;
          ctx.strokeStyle = themeBolt.core;
          ctx.lineWidth = 2.2 * widthScale;
          ctx.stroke();
        });
      }
      ctx.globalAlpha = 1;
    }

    function animateCanvas() {
      if (!state.isModalOpen) return;
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);

      // 1. Relâmpagos otimizados
      drawLightningBolts();

      // 2. Partículas leves (sem shadowBlur)
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.type === 'confetti') {
          if (p.alpha <= 0.01) continue;
          p.vx *= p.drag;
          p.vy = p.vy * p.drag + p.gravity;
          p.x += p.vx;
          p.y += p.vy;
          p.rotation += p.vRot;
          p.alpha = Math.max(0, p.alpha - 0.007);

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
          ctx.restore();
        } else {
          p.x += p.vx;
          p.y += p.vy;
          p.twinkle += 0.08;
          const currentAlpha = Math.max(0.15, p.alpha * (0.65 + 0.35 * Math.sin(p.twinkle)));

          if (p.y < -15) {
            p.y = canvasHeight + 15;
            p.x = Math.random() * canvasWidth;
          }

          ctx.globalAlpha = currentAlpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      animationFrameId = requestAnimationFrame(animateCanvas);
    }

    /* ------------------------------------------------------------------------
       OVERLAY (criado na primeira exibição) — marcação do template, com ids próprios do modal
       ------------------------------------------------------------------------ */
    const OVERLAY_HTML = `
    <div id="lightningFlash" class="lightning-flash fixed inset-0 pointer-events-none z-0 bg-white"></div>
    <canvas id="celebrationCanvas" class="fixed inset-0 w-full h-full pointer-events-none z-0"></canvas>
    <div id="levelUpStage" class="levelup-stage relative z-10 w-full max-w-4xl rounded-[2.5rem] px-5 sm:px-10 py-6 sm:py-8 my-auto">
      <button id="luMuteBtn" type="button" class="lu-mute" aria-label="Silenciar sons da celebração" title="Silenciar sons"><i class="fa-solid fa-volume-high"></i></button>
      <div class="flex items-center justify-center md:justify-start gap-2 mb-6 flex-wrap">
        <div class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/[0.06] text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] lu-accent">
          <span>✦</span><span>Ascensão</span><span>✦</span>
        </div>
        <span id="luPreviewTag" class="hidden lu-preview-tag px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest text-slate-300">Pré-visualização</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-12 items-center gap-6 md:gap-10">
        <div class="md:col-span-5 flex items-center justify-center">
          <div class="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
            <div class="sunburst-rays"></div>
            <div class="aura-glow"></div>
            <div class="level-emblem relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full flex flex-col items-center justify-center">
              <span class="text-[11px] font-bold uppercase tracking-widest text-slate-950/80">Nível</span>
              <div class="relative h-14 flex items-center justify-center">
                <span id="modalLevelNumber" class="font-display font-black text-5xl sm:text-6xl text-slate-950 leading-none drop-shadow-sm">1</span>
              </div>
            </div>
            <div id="modalArtBadge" class="lu-art-badge" aria-hidden="true"></div>
          </div>
        </div>
        <div class="md:col-span-7 text-center md:text-left">
          <h2 id="levelUpHeading" class="font-epic font-bold text-3xl sm:text-4xl lg:text-5xl text-white tracking-wide leading-tight drop-shadow">Você Subiu de Nível!</h2>
          <div class="mt-3 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/[0.07] max-w-full">
            <span class="text-xs text-slate-300 shrink-0">Novo Elo:</span>
            <span id="modalRankTitle" class="text-sm sm:text-base font-bold lu-accent truncate"></span>
          </div>
          <p id="modalMessage" class="mt-4 text-sm sm:text-base text-slate-200/90 leading-relaxed max-w-xl mx-auto md:mx-0"></p>
        </div>
      </div>
      <div id="modalRewardsWrap" class="mt-8">
        <div class="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300/80 mb-3 text-center md:text-left">Recompensas Desbloqueadas</div>
        <ul id="modalRewardsList" class="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4"></ul>
      </div>
      <div class="mt-8 flex flex-col items-center">
        <button id="btnContinueJourney" type="button" class="btn-continue w-full sm:w-auto sm:min-w-[280px] py-3.5 px-10 rounded-full font-display font-bold text-base tracking-wide cursor-pointer">Continuar Jornada</button>
        <p class="mt-3 text-[11px] text-slate-300/75">Pressione <kbd class="px-1.5 py-0.5 rounded bg-white/10 text-slate-200 font-mono text-[10px]">ESC</kbd> para voltar de onde parou</p>
        <p id="luAudioHint" class="lu-hint hidden mt-2 text-[11px] text-amber-200/90"><i class="fa-solid fa-volume-xmark mr-1"></i>O navegador bloqueou o som: toque em qualquer lugar para ativar.</p>
      </div>
    </div>`;

    let overlayEl = null;
    const $ = (id) => document.getElementById(id);

    function isMuted() { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch (_) { return false; } }
    function setMuted(m) { try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch (_) { /* sem armazenamento: vale só agora */ } }
    function paintMute() {
      const b = $('luMuteBtn'); if (!b) return;
      const off = isMuted();
      b.innerHTML = `<i class="fa-solid ${off ? 'fa-volume-xmark' : 'fa-volume-high'}"></i>`;
      b.title = off ? 'Ativar sons' : 'Silenciar sons';
      b.setAttribute('aria-label', off ? 'Ativar sons da celebração' : 'Silenciar sons da celebração');
    }

    function ensureDom() {
      if (overlayEl) return;
      overlayEl = document.createElement('div');
      overlayEl.id = 'levelUpOverlay';
      overlayEl.setAttribute('data-modal-theme', 'gold');
      overlayEl.setAttribute('role', 'dialog');
      overlayEl.setAttribute('aria-modal', 'true');
      overlayEl.setAttribute('aria-labelledby', 'levelUpHeading');
      overlayEl.className = 'levelup-overlay is-hidden fixed inset-0 bg-slate-950/90 flex items-center justify-center p-4 sm:p-6 overflow-y-auto';
      overlayEl.innerHTML = OVERLAY_HTML;
      document.body.appendChild(overlayEl);
      canvas = $('celebrationCanvas'); ctx = canvas.getContext('2d'); flashEl = $('lightningFlash');
      window.addEventListener('resize', resizeCanvas);
      resizeCanvas();
      $('btnContinueJourney').addEventListener('click', () => api.close());
      $('luMuteBtn').addEventListener('click', () => { setMuted(!isMuted()); state.soundEnabled = !isMuted() && !serverSoundOff; paintMute(); applyMasterVolume(); });
      // em "capture" na window: roda antes do tratador de Esc do sistema, que fecharia a janela que está POR BAIXO da celebração
      window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.isModalOpen) { e.preventDefault(); e.stopImmediatePropagation(); api.close(); } }, true);
      paintMute();
    }

    /* ------------------------------------------------------------------------
       SONS DO ADM (opcionais): baixados antes (preload) e decodificados só quando a celebração abre
       ------------------------------------------------------------------------ */
    const raw = { prep: null, reveal: null };      // { v, buf: ArrayBuffer }
    const decoded = { prep: null, reveal: null };  // versão já decodificada
    let serverSoundOff = false;

    function audioUrl(kind, v) { return 'api.php?r=levelup/audio&kind=' + kind + '&v=' + encodeURIComponent(v); }

    async function preload(cfg) {
      const a = (cfg && cfg.audio) || {};
      await Promise.all(['prep', 'reveal'].map(async (kind) => {
        const v = a[kind];
        if (!v) { raw[kind] = null; decoded[kind] = null; if (kind === 'prep') customPrepAudioBuffer = null; else customAudioBuffer = null; return; }
        if (raw[kind] && raw[kind].v === v) return;
        try {
          const res = await fetch(audioUrl(kind, v), { credentials: 'same-origin', headers: { 'X-Requested-With': 'rotina-web' } });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          raw[kind] = { v, buf: await res.arrayBuffer() };
          decoded[kind] = null;
        } catch (_) { raw[kind] = null; }   // sem o arquivo: toca o som sintetizado padrão
      }));
    }

    async function decodeAll() {
      if (!audioCtx) return;
      for (const kind of ['prep', 'reveal']) {
        const r = raw[kind];
        if (!r || decoded[kind] === r.v) continue;
        try {
          const buf = await new Promise((ok, no) => { const p = audioCtx.decodeAudioData(r.buf.slice(0), ok, no); if (p && p.catch) p.catch(no); });
          if (kind === 'prep') customPrepAudioBuffer = buf; else customAudioBuffer = buf;
          decoded[kind] = r.v;
        } catch (_) {
          if (kind === 'prep') customPrepAudioBuffer = null; else customAudioBuffer = null;   // arquivo ilegível: usa o padrão
        }
      }
    }

    /* ------------------------------------------------------------------------
       EXIBIÇÃO
       ------------------------------------------------------------------------ */
    let onCloseCb = null;
    let hintHandler = null;
    // a tela inteira treme (sistema + celebração), não só a camada da celebração: ver html.lu-shaking em levelup.css
    function shake(on) { document.documentElement.classList.toggle('lu-shaking', !!on && !prefersReducedMotion); }

    function hideAudioHint() {
      const h = $('luAudioHint'); if (h) h.classList.add('hidden');
      if (hintHandler) { document.removeEventListener('pointerdown', hintHandler, true); document.removeEventListener('keydown', hintHandler, true); hintHandler = null; }
    }
    // Navegadores só liberam o som depois de um toque/tecla na página. Se ainda estiver bloqueado, avisa e libera no primeiro toque.
    function watchAudioUnlock() {
      if (!audioCtx || !state.soundEnabled || audioCtx.state === 'running') return;
      const h = $('luAudioHint');
      setTimeout(() => { if (state.isModalOpen && audioCtx && audioCtx.state !== 'running' && h) h.classList.remove('hidden'); }, 200);
      hintHandler = () => { try { audioCtx.resume().then(hideAudioHint, hideAudioHint); } catch (_) { hideAudioHint(); } };
      document.addEventListener('pointerdown', hintHandler, true);
      document.addEventListener('keydown', hintHandler, true);
    }

    function fillRewards(list, onEquip) {
      const ul = $('modalRewardsList'); ul.innerHTML = '';
      const items = Array.isArray(list) ? list.slice(0, 3) : [];
      $('modalRewardsWrap').classList.toggle('hidden', !items.length);
      ul.className = 'grid grid-cols-1 gap-3 sm:gap-4 ' + (items.length === 1 ? 'sm:grid-cols-1 max-w-md mx-auto md:mx-0' : items.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3');
      items.forEach((reward, idx) => {
        const li = document.createElement('li');
        li.className = 'reward-item flex items-center gap-3.5 px-4 py-3.5 rounded-2xl bg-white/[0.05] text-left';
        li.style.animationDelay = `${0.55 + idx * 0.18}s`;
        const isDeco = typeof reward.deco === 'string' && /^[a-z]{2,16}$/.test(reward.deco);
        const isBg = typeof reward.bg === 'string' && /^(?:[ua]\d{1,9}|[a-z]{2,16})$/.test(reward.bg);
        const ic = document.createElement('div');
        if (isDeco) {   // decoração de perfil: mostra a moldura de verdade ao redor do ícone
          ic.className = 'lu-deco-tile lu-deco lu-deco-' + reward.deco;
          ic.textContent = reward.icon || '✨';
        } else if (isBg) {   // plano de fundo: miniatura do fundo (pronto em CSS ou arte enviada pelo ADM)
          const art = /^[ua]\d/.test(reward.bg);   // arte enviada: miniatura = imagem estática (nos GIFs, o primeiro quadro: leve)
          ic.className = 'lu-bg-tile lu-bg-thumb' + (art ? '' : ' lu-bg-' + reward.bg);
          if (art) { ic.style.backgroundImage = `url(api.php?r=levelup/bg&id=${reward.bg.slice(1)}&p=1)`; }
        } else {
          ic.className = 'w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-xl shrink-0';
          ic.textContent = reward.icon || '✨';
        }
        const tx = document.createElement('div'); tx.className = 'min-w-0';
        if (isDeco || isBg) { const k = document.createElement('div'); k.className = 'lu-kind'; k.textContent = isBg ? (reward.bg[0] === 'a' ? 'Plano de fundo animado' : 'Plano de fundo do perfil') : 'Decoração de perfil'; tx.appendChild(k); }
        const t = document.createElement('div'); t.className = 'text-sm font-semibold text-white leading-snug'; t.textContent = reward.title || '';
        tx.appendChild(t);
        if (reward.desc) { const d = document.createElement('div'); d.className = 'text-xs text-slate-300/80 leading-snug mt-0.5'; d.textContent = reward.desc; tx.appendChild(d); }
        if (reward.lvl) { const f = document.createElement('div'); f.className = 'lu-from-lvl mt-0.5'; f.textContent = 'Desbloqueado no nível ' + reward.lvl; tx.appendChild(f); }
        if ((isDeco || isBg) && typeof onEquip === 'function') {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'lu-equip'; b.textContent = 'Equipar agora';
          b.addEventListener('click', async () => {
            b.disabled = true; b.textContent = 'Equipando...';
            let ok = false; try { ok = await onEquip(reward); } catch (_) { ok = false; }
            b.textContent = ok ? '✓ Equipado no seu perfil' : 'Não foi possível equipar'; b.disabled = !!ok;
            if (!ok) setTimeout(() => { b.disabled = false; b.textContent = 'Equipar agora'; }, 2500);
          });
          tx.appendChild(b);
        }
        li.appendChild(ic); li.appendChild(tx); ul.appendChild(li);
      });
    }

    async function show(opts) {
      opts = opts || {};
      if (state.isModalOpen) return false;
      ensureDom();
      const cfg = opts.cfg || {};
      const overlay = overlayEl, stage = $('levelUpStage');
      const levelNumberEl = $('modalLevelNumber'), badge = $('modalArtBadge');
      const toLvl = Math.max(1, parseInt(opts.to, 10) || 1);
      const fromLvl = Math.max(0, Math.min(toLvl - 1, parseInt(opts.from, 10) || toLvl - 1));

      clearRevealTimers();
      clearLightningTimers();
      hideAudioHint();

      // tema, som e volume deste momento
      state.currentTheme = ['gold', 'cyberpunk', 'emerald'].includes(opts.theme) ? opts.theme : 'gold';
      serverSoundOff = cfg.sound === false;
      state.soundEnabled = !serverSoundOff && !isMuted();
      const vol = parseInt(cfg.volume, 10);
      state.volume = Number.isFinite(vol) ? Math.max(0, Math.min(150, vol)) : 100;
      overlay.setAttribute('data-modal-theme', state.currentTheme);
      paintMute();
      $('luPreviewTag').classList.toggle('hidden', !opts.preview);

      // textos (sempre como texto, nunca como HTML)
      $('modalRankTitle').textContent = String(opts.name || '');
      const nLv = Math.max(1, parseInt(opts.levels, 10) || 1);
      $('levelUpHeading').textContent = nLv > 1 ? `Você Subiu ${nLv} Níveis!` : 'Você Subiu de Nível!';
      $('modalMessage').textContent = String(opts.message || '');
      fillRewards(opts.rewards, opts.preview ? null : opts.onEquip);
      badge.classList.remove('is-in');
      badge.innerHTML = typeof opts.artHtml === 'string' ? opts.artHtml : '';   // HTML do emblema, montado pelo próprio sistema (rankArtRaw escapa o que vem do servidor)

      levelNumberEl.classList.remove('level-number-pop', 'level-number-exit');
      levelNumberEl.textContent = fromLvl;
      stage.classList.remove('is-revealed');
      shake(false);

      // sons: prepara o contexto de áudio e os arquivos do ADM antes de começar o suspense
      if (state.soundEnabled && state.volume > 0 && initAudioChain()) {
        try { await decodeAll(); } catch (_) { /* usa o som padrão */ }
      }

      state.isModalOpen = true;
      onCloseCb = typeof opts.onClose === 'function' ? opts.onClose : null;
      document.body.style.overflow = 'hidden';
      overlay.classList.remove('is-hidden');
      overlay.classList.add('is-visible');
      resizeCanvas();
      lightningBolts = [];
      particles = [];
      cancelAnimationFrame(animationFrameId);
      animateCanvas();
      watchAudioUnlock();
      if (typeof opts.onOpen === 'function') { try { opts.onOpen(); } catch (_) { /* a celebração não depende disso */ } }

      const startReveal = () => {
        if (!state.isModalOpen) return;
        shake(false);
        void stage.offsetWidth; // força reflow
        stage.classList.add('is-revealed');
        const btn = $('btnContinueJourney'); if (btn) { try { btn.focus({ preventScroll: true }); } catch (_) { /* foco é só conforto */ } }

        // reduz o 1º áudio para o fundo e solta a fanfarra, as partículas e os relâmpagos principais
        duckPrepAudioToBackground();
        playLevelUpFanfare();
        spawnCelebrationParticles();
        scheduleLightningSequence();

        // troca animada do número do nível após um breve suspense
        const tExit = setTimeout(() => {
          if (!state.isModalOpen) return;
          levelNumberEl.classList.add('level-number-exit');
          const tPop = setTimeout(() => {
            if (!state.isModalOpen) return;
            levelNumberEl.textContent = toLvl;
            levelNumberEl.classList.remove('level-number-exit');
            void levelNumberEl.offsetWidth;
            levelNumberEl.classList.add('level-number-pop');
            badge.classList.add('is-in');
          }, 320);
          revealTimers.push(tPop);
        }, 550);
        revealTimers.push(tExit);
      };

      const suspense = cfg.suspense !== false;
      if (prefersReducedMotion) {
        playTremorRumble({ loopInBackground: true });
        startReveal();
      } else if (!suspense) {
        // modo direto (ADM desligou o suspense): sem tremor nem relâmpagos antes; revela quase de imediato
        revealTimers.push(setTimeout(startReveal, 250));
      } else {
        // Fase 1: tremores crescentes + estrondo + relâmpagos (~2.6s)
        void overlay.offsetWidth;
        shake(true);
        playTremorRumble({ loopInBackground: true });
        const boltSchedule = [
          { delay: 220,  fromCenter: false, intense: false, flash: 0.10 },
          { delay: 680,  fromCenter: false, intense: false, flash: 0.13 },
          { delay: 1150, fromCenter: true,  intense: false, flash: 0.15 },
          { delay: 1620, fromCenter: false, intense: true,  flash: 0.17 },
          { delay: 2020, fromCenter: true,  intense: true,  flash: 0.20 },
          { delay: 2320, fromCenter: false, intense: true,  flash: 0.18 },
          { delay: 2380, fromCenter: true,  intense: true,  flash: 0.22 },
        ];
        boltSchedule.forEach(({ delay, fromCenter, intense, flash }) => {
          revealTimers.push(setTimeout(() => {
            if (!state.isModalOpen) return;
            spawnLightning({ fromCenter, intense });
            triggerScreenFlash(flash);
          }, delay));
        });
        // Fase 2: impacto e revelação completa
        revealTimers.push(setTimeout(startReveal, 2600));
      }
      return true;
    }

    function close() {
      if (!overlayEl || !state.isModalOpen) return;
      const stage = $('levelUpStage');
      state.isModalOpen = false;
      stopPrepAudio(450);
      stopCustomAudio(250);
      clearRevealTimers();
      clearLightningTimers();
      hideAudioHint();
      cancelAnimationFrame(animationFrameId);
      if (ctx) ctx.clearRect(0, 0, canvasWidth, canvasHeight);
      particles = [];
      lightningBolts = [];
      if (flashEl) flashEl.style.opacity = '0';
      shake(false);
      overlayEl.classList.remove('is-visible');
      overlayEl.classList.add('is-hidden');
      stage.classList.remove('is-revealed');
      document.body.style.overflow = '';
      const cb = onCloseCb; onCloseCb = null;
      if (cb) { try { cb(); } catch (_) { /* nada a fazer */ } }
    }

    const api = { show, close, preload, isOpen: () => state.isModalOpen };
    window.RotinaLevelUp = api;
})();
