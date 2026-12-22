// Arithmajig sound effects, synthesised with Web Audio (no audio files needed).
window.Sound = (() => {
  let ac = null, master = null, muted = false, noiseBuf = null;
  try { muted = localStorage.getItem('arithmajig-muted') === '1'; } catch (e) {}

  // Browsers only allow audio after a user gesture, so the game calls this on input.
  // Phones (iOS Safari especially) can leave a context "interrupted", or running but
  // silent, after the tab goes to the background. So the context is closed when the page
  // is hidden and a fresh one is made on the next tap.
  function drop() {
    if (!ac) return;
    try { ac.close(); } catch (e) {}
    ac = null; master = null;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
  addEventListener('pagehide', drop);
  function init() {
    if (ac && ac.state === 'closed') drop();
    if (ac) {
      if (ac.state !== 'running') ac.resume().catch(() => {});
      return;
    }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.5;
      const comp = ac.createDynamicsCompressor();
      master.connect(comp).connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; }
  }

  function tone({ f = 440, f2 = null, type = 'sine', dur = 0.15, vol = 0.3, delay = 0, attack = 0.005 }) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise({ dur = 0.1, vol = 0.2, delay = 0, freq = 2000, q = 1 }) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }

  const notes = (list, opts) => list.forEach((f, i) => tone({ ...opts, f, delay: (opts.delay || 0) + i * (opts.gap || 0.1) }));

  return {
    init,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('arithmajig-muted', muted ? '1' : '0'); } catch (e) {}
      return muted;
    },
    shoot() { tone({ f: 260, f2: 820, type: 'triangle', dur: 0.13, vol: 0.18 }); noise({ dur: 0.08, vol: 0.06, freq: 3500 }); },
    bounce() { tone({ f: 1100, f2: 800, type: 'square', dur: 0.035, vol: 0.04 }); },
    hit() { tone({ f: 620, f2: 930, type: 'sine', dur: 0.1, vol: 0.22 }); tone({ f: 1240, type: 'sine', dur: 0.06, vol: 0.06 }); },
    miss() { tone({ f: 240, f2: 160, type: 'triangle', dur: 0.2, vol: 0.14 }); },
    swap() { tone({ f: 900, f2: 1400, type: 'sine', dur: 0.06, vol: 0.1 }); },
    pop(n, combo) {
      const base = 420 * Math.pow(1.12, Math.min(combo, 8) - 1);
      for (let i = 0; i < Math.min(n, 8); i++) {
        const f = base * (1 + i * 0.13);
        tone({ f, f2: f * 1.9, type: 'sine', dur: 0.09, vol: 0.2, delay: i * 0.045 });
        noise({ dur: 0.05, vol: 0.05, freq: 5000, q: 2, delay: i * 0.045 });
      }
    },
    drop(n) {
      for (let i = 0; i < Math.min(n, 6); i++) tone({ f: 760 - i * 50, f2: 180, type: 'triangle', dur: 0.3, vol: 0.09, delay: 0.18 + i * 0.05 });
    },
    combo(c) { notes([523, 659, 784, 1047].slice(0, Math.min(4, c)), { type: 'square', dur: 0.09, vol: 0.06, gap: 0.06, delay: 0.25 }); },
    row() { tone({ f: 120, f2: 55, type: 'sawtooth', dur: 0.3, vol: 0.12 }); noise({ dur: 0.25, vol: 0.18, freq: 180 }); },
    clear() { notes([660, 880, 1320], { type: 'triangle', dur: 0.15, vol: 0.14, gap: 0.08 }); },
    victory() {
      notes([523, 659, 784, 1047, 784, 1047], { type: 'triangle', dur: 0.18, vol: 0.18, gap: 0.11 });
      [523, 659, 784].forEach(f => tone({ f, type: 'sine', dur: 0.9, vol: 0.1, delay: 0.7 }));
    },
    explode() {
      noise({ dur: 0.5, vol: 0.35, freq: 400, q: 0.7 });
      tone({ f: 160, f2: 40, type: 'sawtooth', dur: 0.45, vol: 0.18 });
      tone({ f: 900, f2: 200, type: 'square', dur: 0.2, vol: 0.05 });
    },
    lose() { notes([392, 330, 262, 196], { type: 'triangle', dur: 0.3, vol: 0.16, gap: 0.22 }); },
  };
})();
