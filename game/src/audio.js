// All sound is synthesised live with WebAudio — no audio files exist. The
// engine is a pair of detuned oscillators and filtered noise whose pitch and
// loudness follow the throttle; the wind rises with airspeed; and small
// chimes mark rings, mail drops, touchdowns and trouble.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();

    // Wind: a looped noise buffer through a bandpass.
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 640;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSource.start();
    return true;
  }

  /** Follow the plane: call every frame with throttle and airspeed. */
  function update(throttle, speed, onGround) {
    if (!ctx || muted) return;
    const rpm = 38 + throttle * 62 + speed * 0.14;
    engineOsc.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.08);
    engineOsc2.frequency.setTargetAtTime(rpm * 0.5 + 1.5, ctx.currentTime, 0.08);
    const engineLevel = onGround && throttle < 0.03 ? 0.012 : 0.02 + throttle * 0.075;
    engineGain.gain.setTargetAtTime(engineLevel, ctx.currentTime, 0.1);
    const windLevel = Math.min(0.16, (speed / 95) * 0.16);
    windGain.gain.setTargetAtTime(windLevel, ctx.currentTime, 0.15);
  }

  function tone(freq, when, dur, type = 'sine', level = 0.12) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    /** Browsers need a gesture before sound: call from the first key or click. */
    unlock() {
      ensure();
    },
    update,
    ring() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(880, t, 0.22, 'sine', 0.14);
      tone(1318, t + 0.07, 0.3, 'sine', 0.12);
    },
    beacon() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(659, t, 0.18, 'triangle', 0.14);
      tone(880, t + 0.09, 0.26, 'triangle', 0.12);
    },
    touchdown() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(96, t, 0.28, 'sine', 0.3);
      tone(58, t, 0.4, 'sine', 0.22);
    },
    crash() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      tone(140, t, 0.7, 'sawtooth', 0.2);
      tone(70, t + 0.05, 0.9, 'square', 0.16);
    },
    stall() {
      if (!ensure()) return;
      tone(1174, ctx.currentTime, 0.16, 'square', 0.05);
    },
    toggleMute() {
      muted = !muted;
      if (ctx && engineGain) engineGain.gain.value = 0;
      if (ctx && windGain) windGain.gain.value = 0;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
