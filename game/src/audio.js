// Ridge Runner — all sound is synthesised with WebAudio: an engine hum that
// follows the throttle, wind that follows the speed, a chime for a ring, a
// warning beep, a touchdown thud and a crash. No audio files, no network.
// Audio starts on the first user gesture (browsers block it before that).
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 82;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineOsc2.start();
      // Wind: looped noise through a bandpass.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = ctx.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();
      started = true;
    } catch {
      started = false;
    }
  }

  function update(state) {
    if (!started || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    const throttle = state.onGround && state.speed < 5 ? 0 : state.throttle;
    const speedFrac = Math.min(1, state.speed / 420);
    engineOsc.frequency.setTargetAtTime(48 + throttle * 95 + (state.afterburner ? 40 : 0), t, 0.1);
    engineOsc2.frequency.setTargetAtTime(72 + throttle * 140 + (state.afterburner ? 60 : 0), t, 0.1);
    engineGain.gain.setTargetAtTime(muted ? 0 : 0.045 + throttle * 0.075, t, 0.15);
    windGain.gain.setTargetAtTime(muted ? 0 : speedFrac * speedFrac * 0.12, t, 0.2);
    windFilter.frequency.setTargetAtTime(500 + speedFrac * 1600, t, 0.2);
  }

  function blip(freq, dur, type, vol, when = 0) {
    if (!started || !ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, ctx.currentTime + when);
      gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + when + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(ctx.currentTime + when);
      osc.stop(ctx.currentTime + when + dur + 0.05);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  function chime(centre) {
    blip(880, 0.35, 'sine', 0.22);
    blip(1318, 0.5, 'sine', 0.18, 0.08);
    if (centre) blip(1760, 0.5, 'sine', 0.14, 0.16);
  }

  function warn() {
    blip(660, 0.16, 'square', 0.08);
    blip(660, 0.16, 'square', 0.08, 0.22);
  }

  function thud() {
    if (!started || !ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.25);
      gain.gain.setValueAtTime(0.5, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // See blip.
    }
  }

  function crash() {
    if (!started || !ctx || muted) return;
    try {
      const len = ctx.sampleRate * 0.6;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.value = 0.5;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch {
      // See blip.
    }
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  return { ensure, update, chime, warn, thud, crash, toggleMute, get muted() { return muted; } };
}
