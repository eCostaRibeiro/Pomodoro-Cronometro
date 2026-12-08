/**
 * Procedural Web Audio synthesizer for soft, warm, organic woody chimes.
 * Zero external audio files required.
 */
class WoodyAudioEngine {
  constructor() {
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  createSoftNoiseBurst(ctx, startTime, duration, filterFreq, gainAmount) {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.pow(1 - i / sampleCount, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(2.4, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainAmount, startTime + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  playMarimbaNote(ctx, freq, startTime, volume, duration = 0.85) {
    const master = ctx.createGain();
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1900, startTime);
    lpf.Q.setValueAtTime(0.6, startTime);

    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(volume * 0.42, startTime + 0.008);
    master.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    // Warm wooden fundamental
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);

    // Soft marimba 4x bar overtone (decays rapidly for felt-mallet warmth)
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 3.98, startTime);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.16, startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.09);

    osc1.connect(lpf);
    osc2.connect(overtoneGain);
    overtoneGain.connect(lpf);
    lpf.connect(master);
    master.connect(ctx.destination);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.04);
    osc2.stop(startTime + 0.12);

    this.createSoftNoiseBurst(ctx, startTime, 0.018, freq * 1.4, volume * 0.07);
  }

  playWoodblockNote(ctx, freq, startTime, volume, duration = 0.24) {
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 1.05, startTime);
    filter.Q.setValueAtTime(4.5, startTime);

    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(volume * 0.5, startTime + 0.004);
    master.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.06, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.028);

    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(freq * 0.5, startTime);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.35, startTime);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.8);

    osc.connect(filter);
    filter.connect(master);
    body.connect(bodyGain);
    bodyGain.connect(master);
    master.connect(ctx.destination);

    osc.start(startTime);
    body.start(startTime);
    osc.stop(startTime + duration + 0.02);
    body.stop(startTime + duration + 0.02);

    this.createSoftNoiseBurst(ctx, startTime, 0.014, freq * 1.3, volume * 0.12);
  }

  playBambooNote(ctx, freq, startTime, volume, duration = 0.65) {
    const master = ctx.createGain();
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1600, startTime);

    master.gain.setValueAtTime(0.0001, startTime);
    master.gain.linearRampToValueAtTime(volume * 0.38, startTime + 0.007);
    master.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.03, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq, startTime + 0.04);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2.75, startTime);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(0.12, startTime);
    hGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.07);

    osc.connect(lpf);
    harmonic.connect(hGain);
    hGain.connect(lpf);
    lpf.connect(master);
    master.connect(ctx.destination);

    osc.start(startTime);
    harmonic.start(startTime);
    osc.stop(startTime + duration + 0.03);
    harmonic.stop(startTime + 0.1);

    this.createSoftNoiseBurst(ctx, startTime, 0.02, freq * 1.1, volume * 0.06);
  }

  triggerNote(profile, freq, startTime, volume, duration) {
    if (profile === 'woodblock') {
      this.playWoodblockNote(this.ctx, freq, startTime, volume, duration || 0.24);
    } else if (profile === 'bamboo') {
      this.playBambooNote(this.ctx, freq, startTime, volume, duration || 0.65);
    } else {
      this.playMarimbaNote(this.ctx, freq, startTime, volume, duration || 0.85);
    }
  }

  playCue(cueType, { profile = 'marimba', volume = 0.55, enabled = true } = {}) {
    if (!enabled || volume <= 0) return;
    const ctx = this.ensureContext();
    const now = ctx.currentTime + 0.02;
    const v = Math.max(0.05, Math.min(1, volume));

    if (cueType === 'minWindow') {
      // Single soft tap to gently mark that minimum focus window was reached
      this.triggerNote(profile, 440, now, v * 0.72, profile === 'woodblock' ? 0.2 : 0.5);
      return;
    }

    if (cueType === 'breakEnd') {
      // Gentle ascending 2-note chime played twice when break ends
      this.triggerNote(profile, 392.0, now, v * 0.85);
      this.triggerNote(profile, 523.25, now + 0.22, v * 0.95);
      this.triggerNote(profile, 392.0, now + 1.05, v * 0.85);
      this.triggerNote(profile, 523.25, now + 1.27, v * 0.95);
      return;
    }

    const playWoodCadence = (offset) => {
      if (profile === 'woodblock') {
        this.triggerNote(profile, 523.25, offset, v * 0.85, 0.22);
        this.triggerNote(profile, 659.25, offset + 0.19, v * 0.9, 0.24);
        this.triggerNote(profile, 523.25, offset + 0.42, v * 0.75, 0.28);
      } else {
        this.triggerNote(profile, 523.25, offset, v * 0.85, 0.85);
        this.triggerNote(profile, 659.25, offset + 0.22, v * 0.88, 0.9);
        this.triggerNote(profile, 783.99, offset + 0.44, v * 0.92, 1.1);
      }
    };

    if (cueType === 'focusEnd') {
      // Play the gentle woody cadence twice at the end of focus
      playWoodCadence(now);
      playWoodCadence(now + 1.35);
      return;
    }

    // 'test': single warm 3-note wooden cadence
    playWoodCadence(now);
  }
}

window.woodyAudio = new WoodyAudioEngine();
