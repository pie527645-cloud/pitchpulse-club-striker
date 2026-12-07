export function createAudioEngine() {
  let ctx = null;
  let muted = false;
  let crowdGain = null;

  function ensureContext() {
    if (muted || ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    startCrowdBed();
  }

  function startCrowdBed() {
    if (!ctx || crowdGain) return;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      ch[i] = last * 2.4;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;

    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.035;

    src.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(ctx.destination);
    src.start();
  }

  function kick(power = 0.7) {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + power * 70, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.24 * Math.max(0.35, power), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  function whistle(doubleBlast = false) {
    if (muted || !ctx) return;
    const blast = (offset, dur) => {
      const t0 = ctx.currentTime + offset;
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2860, t0);
      mod.frequency.setValueAtTime(36, t0);
      modGain.gain.setValueAtTime(110, t0);
      mod.connect(modGain);
      modGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      mod.start(t0);
      osc.stop(t0 + dur + 0.02);
      mod.stop(t0 + dur + 0.02);
    };
    blast(0, 0.2);
    if (doubleBlast) blast(0.25, 0.42);
  }

  function postClang() {
    if (muted || !ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(790, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.28);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  function crowdRoar(intensity = 1.0, duration = 2.0) {
    if (muted || !ctx || !crowdGain) return;
    const now = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(now);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
    crowdGain.gain.linearRampToValueAtTime(0.22 * intensity, now + 0.14);
    crowdGain.gain.exponentialRampToValueAtTime(0.035, now + duration);
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (crowdGain && ctx) {
      crowdGain.gain.setValueAtTime(muted ? 0 : 0.035, ctx.currentTime);
    }
    return muted;
  }

  return {
    unlock: ensureContext,
    kick,
    whistle,
    postClang,
    crowdRoar,
    setMuted,
    isMuted: () => muted,
  };
}
