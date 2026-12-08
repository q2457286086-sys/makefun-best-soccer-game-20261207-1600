// audio.js — every sound is synthesized with WebAudio, no audio files.
// One job: kick thump, referee whistle, crowd cheer and the goal horn.
// The context starts on the first key press or click (browsers demand a
// gesture); until then every call is a silent no-op.

export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    muted: false,
    crowdLevel: 0, // 0..1 background murmur, rises after a goal
  };

  audio.ensure = () => {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audio.ctx = new Ctx();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.5;
      audio.master.connect(audio.ctx.destination);
      startCrowdBed(audio);
    } catch {
      audio.ctx = null; // no audio in this browser; the game plays on mute
    }
  };

  audio.setMuted = (m) => {
    audio.muted = m;
    if (audio.master) audio.master.gain.value = m ? 0 : 0.5;
  };

  // A low looped noise bed: the crowd murmur under the whole match.
  function startCrowdBed(a) {
    const len = a.ctx.sampleRate * 2;
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = a.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.6;
    const gain = a.ctx.createGain();
    gain.gain.value = 0.015;
    src.connect(filter).connect(gain).connect(a.master);
    src.start();
    a.crowdGain = gain;
  }

  audio.setCrowd = (level) => {
    audio.crowdLevel = level;
    if (audio.crowdGain) {
      audio.crowdGain.gain.setTargetAtTime(
        0.015 + level * 0.05, audio.ctx.currentTime, 0.4,
      );
    }
  };

  // Kick: a short sine drop, 160Hz down to 55Hz, with a click of noise.
  audio.kick = (power = 0.5) => {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    gain.gain.setValueAtTime(0.35 + power * 0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(audio.master);
    osc.start(t);
    osc.stop(t + 0.14);
  };

  // Whistle: two peeps of a bright square wave with a fast tremolo.
  audio.whistle = (peeps = 2) => {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime;
    for (let i = 0; i < peeps; i++) {
      const t = t0 + i * 0.28;
      const osc = audio.ctx.createOscillator();
      const trem = audio.ctx.createOscillator();
      const tremGain = audio.ctx.createGain();
      const gain = audio.ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      trem.frequency.value = 32;
      tremGain.gain.value = 500;
      trem.connect(tremGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.setValueAtTime(0.12, t + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain).connect(audio.master);
      osc.start(t);
      osc.stop(t + 0.26);
      trem.start(t);
      trem.stop(t + 0.26);
    }
  };

  // Cheer: a swell of filtered noise, louder and longer for a goal.
  audio.cheer = (big = false) => {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const dur = big ? 2.6 : 0.9;
    const len = Math.floor(audio.ctx.sampleRate * dur);
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audio.ctx.createBufferSource();
    src.buffer = buf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.4;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(big ? 0.5 : 0.22, t + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(audio.master);
    src.start(t);
    audio.setCrowd(big ? 1 : 0.4);
    setTimeout(() => audio.setCrowd(0.15), big ? 4000 : 1500);
  };

  // Goal horn: three rising sawtooth notes, stadium style.
  audio.horn = () => {
    if (!audio.ctx || audio.muted) return;
    const t0 = audio.ctx.currentTime;
    [220, 277, 330].forEach((freq, i) => {
      const t = t0 + i * 0.16;
      const osc = audio.ctx.createOscillator();
      const gain = audio.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(gain).connect(audio.master);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  };

  return audio;
}
