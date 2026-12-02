// Synthesised sound: no audio files, everything is WebAudio oscillators and
// filtered noise. The engine hum follows the player's speed, the boost adds a
// filtered rush, and the countdown, lap and crash stingers are short blips.
// Audio starts only after the first user gesture, so it never blocks loading.
export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let noiseGain = null;
  let started = false;

  function ensure() {
    if (started) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      engineOsc2.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      engineOsc2.start();
      // Wind / road noise: a looping noise buffer through a bandpass.
      const length = context.sampleRate * 1;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 500;
      band.Q.value = 0.6;
      noiseGain = context.createGain();
      noiseGain.gain.value = 0;
      noise.connect(band);
      band.connect(noiseGain);
      noiseGain.connect(context.destination);
      noise.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function blip(frequency, seconds, type = 'sine', volume = 0.16) {
    if (!ensure() || !context) return;
    try {
      const osc = context.createOscillator();
      osc.type = type;
      osc.frequency.value = frequency;
      const gain = context.createGain();
      gain.gain.setValueAtTime(volume, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + seconds + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call from any user gesture; also safe to call every frame. */
    unlock() {
      if (ensure() && context && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Engine hum and wind, called every frame with speed 0..1 and boost on/off. */
    engine(speedRatio, boosting) {
      if (!started || !context) return;
      try {
        const t = context.currentTime;
        engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.06);
        engineOsc2.frequency.setTargetAtTime(28 + speedRatio * 82, t, 0.06);
        engineGain.gain.setTargetAtTime(0.02 + speedRatio * 0.05 + (boosting ? 0.02 : 0), t, 0.08);
        noiseGain.gain.setTargetAtTime(speedRatio * speedRatio * 0.05 + (boosting ? 0.03 : 0), t, 0.1);
      } catch {
        // Ignore.
      }
    },
    countdown(final) {
      blip(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12);
    },
    lap() {
      blip(660, 0.12, 'sine', 0.14);
      setTimeout(() => blip(990, 0.2, 'sine', 0.14), 110);
    },
    crash() {
      blip(90, 0.25, 'sawtooth', 0.2);
    },
    finish() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.25, 'triangle', 0.15), i * 130));
    },
  };
}
