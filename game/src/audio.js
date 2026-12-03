// audio.js — every sound is synthesized with WebAudio: no audio files,
// nothing to download. Engine hum, skid, countdown beeps and a finish
// fanfare, all from oscillators and filtered noise.

export function makeAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    skidGain: null,
    skidSrc: null,
    started: false,
  };

  // Must be called from a user gesture at least once (autoplay policy).
  audio.ensure = function () {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      audio.started = true;
    } catch {
      return false;
    }
    // Engine: two detuned saws through a low-pass, pitch follows speed.
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc2 = audio.ctx.createOscillator();
    audio.engineOsc2.type = 'square';
    audio.engineFilter = audio.ctx.createBiquadFilter();
    audio.engineFilter.type = 'lowpass';
    audio.engineFilter.frequency.value = 420;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(audio.engineFilter);
    audio.engineOsc2.connect(audio.engineFilter);
    audio.engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.ctx.destination);
    audio.engineOsc.start();
    audio.engineOsc2.start();
    // Skid: looped white noise through a band-pass, gain follows drift.
    const len = audio.ctx.sampleRate;
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.skidSrc = audio.ctx.createBufferSource();
    audio.skidSrc.buffer = buf;
    audio.skidSrc.loop = true;
    const skidFilter = audio.ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 0.8;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidSrc.connect(skidFilter);
    skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(audio.ctx.destination);
    audio.skidSrc.start();
    return true;
  };

  // Called every frame while racing: speed 0..1, drift -1..1.
  audio.engine = function (speedNorm, drift, racing) {
    if (!audio.ctx || audio.muted) {
      if (audio.engineGain) audio.engineGain.gain.value = 0;
      if (audio.skidGain) audio.skidGain.gain.value = 0;
      return;
    }
    const t = audio.ctx.currentTime;
    const freq = 52 + speedNorm * 165 + Math.sin(t * 31) * 2.5;
    audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    audio.engineOsc2.frequency.setTargetAtTime(freq * 1.494, t, 0.06);
    audio.engineFilter.frequency.setTargetAtTime(320 + speedNorm * 1500, t, 0.1);
    audio.engineGain.gain.setTargetAtTime(racing ? 0.045 + speedNorm * 0.05 : 0, t, 0.12);
    const skid = Math.min(1, Math.abs(drift)) * (speedNorm > 0.25 ? 1 : 0);
    audio.skidGain.gain.setTargetAtTime(skid * 0.055, t, 0.08);
  };

  audio.beep = function (freq, dur = 0.16, type = 'sine', vol = 0.16) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const o = audio.ctx.createOscillator();
    const g = audio.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(audio.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  };

  audio.countdown = function (isGo) {
    audio.beep(isGo ? 880 : 440, isGo ? 0.5 : 0.18, 'sine', isGo ? 0.2 : 0.15);
  };

  audio.fanfare = function () {
    if (!audio.ctx || audio.muted) return;
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => audio.beep(f, 0.28, 'triangle', 0.18), i * 130);
    });
  };

  audio.thud = function () {
    audio.beep(90, 0.12, 'sine', 0.2);
  };

  audio.toggleMute = function () {
    audio.muted = !audio.muted;
    if (audio.muted) audio.engine(0, 0, false);
    return audio.muted;
  };

  return audio;
}
