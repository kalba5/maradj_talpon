const SoundFX = (() => {
  let ctx = null;

  function getContext() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return ctx;
  }

  function playTone(freq, type, duration, volume = 0.2) {
    const audioCtx = getContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);

    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  return {
    tick(urgent = false) {
      playTone(urgent ? 880 : 480, 'sine', 0.07, urgent ? 0.22 : 0.1);
    },
    correct() {
      playTone(523.25, 'triangle', 0.14, 0.25);
      setTimeout(() => playTone(659.25, 'triangle', 0.14, 0.25), 90);
      setTimeout(() => playTone(783.99, 'triangle', 0.32, 0.3), 180);
    },
    wrong() {
      playTone(155, 'sawtooth', 0.4, 0.25);
      setTimeout(() => playTone(125, 'sawtooth', 0.45, 0.25), 140);
    }
  };
})();