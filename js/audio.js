// Procedural Spatial Web Audio Manager for Kampung Angker 3D

export class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.sfxGain = null;
    this.droneGain = null;
    this.motorOsc = null;
    this.motorGain = null;
    this.noiseBuffer = null;
    this.initialized = false;
    this.lastHeartbeat = 0;
  }

  init() {
    if (this.initialized) {
      this.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    this.masterGain = this.ctx.createGain();
    this.ambientGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();

    this.ambientGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Reusable noise buffer
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sr * 2, sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Night horror drone (two detuned low saw waves through lowpass)
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.value = 49;
    o2.frequency.value = 51.8;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.04;
    o1.connect(f);
    o2.connect(f);
    f.connect(this.droneGain);
    this.droneGain.connect(this.ambientGain);
    o1.start();
    o2.start();

    // Soft night wind
    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const wf = this.ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 340;
    wf.Q.value = 1.4;
    const wg = this.ctx.createGain();
    wg.gain.value = 0.045;
    wind.connect(wf);
    wf.connect(wg);
    wg.connect(this.ambientGain);
    wind.start();

    // Dynamic motor engine loop
    this.motorOsc = this.ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.value = 48;
    const mf = this.ctx.createBiquadFilter();
    mf.type = 'lowpass';
    mf.frequency.value = 260;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorOsc.connect(mf);
    mf.connect(this.motorGain);
    this.motorGain.connect(this.sfxGain);
    this.motorOsc.start();

    this.initialized = true;
    this.applySettings(this.settings);
    this.resume();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  applySettings(settings) {
    this.settings = settings;
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const m = settings.muted ? 0 : settings.masterVol;
    this.masterGain.gain.setTargetAtTime(m, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(settings.ambientVol, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVol, now, 0.05);
  }

  silenceDynamic() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    this.motorGain.gain.setTargetAtTime(0, now, 0.08);
    this.droneGain.gain.setTargetAtTime(0.015, now, 0.2);
  }

  updateListener(pos, forward, up) {
    if (!this.initialized) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  updateTension(nearestGhostDist, isPlaying, motorSpeedAbs, onMotor) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const threat = isPlaying ? Math.max(0, Math.min(1, (34 - nearestGhostDist) / 28)) : 0;
    this.droneGain.gain.setTargetAtTime(0.03 + threat * 0.14, now, 0.12);

    if (onMotor && isPlaying) {
      const pitch = 44 + Math.min(1, motorSpeedAbs / 19) * 95;
      this.motorOsc.frequency.setTargetAtTime(pitch, now, 0.08);
      this.motorGain.gain.setTargetAtTime(0.065 + Math.min(0.05, motorSpeedAbs * 0.003), now, 0.08);
    } else {
      this.motorGain.gain.setTargetAtTime(0, now, 0.1);
    }

    // Adaptive heartbeat when ghost is close
    if (isPlaying && threat > 0.35) {
      const interval = 0.95 - threat * 0.55;
      if (now - this.lastHeartbeat >= interval) {
        this.lastHeartbeat = now;
        this._playHeartbeat(0.09 + threat * 0.14);
      }
    }
  }

  _playHeartbeat(vol) {
    const t = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(idx === 0 ? 64 : 52, t + offset);
      o.frequency.exponentialRampToValueAtTime(30, t + offset + 0.14);
      g.gain.setValueAtTime(vol * (idx === 0 ? 1 : 0.7), t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(t + offset);
      o.stop(t + offset + 0.18);
    });
  }

  _spatialNode(x, y, z, maxDist = 52) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 4;
    p.maxDistance = maxDist;
    p.rolloffFactor = 1.4;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else if (p.setPosition) {
      p.setPosition(x, y, z);
    }
    p.connect(this.sfxGain);
    return p;
  }

  playClick() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1250, t);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.035);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.05);
  }

  playFootstep(sprinting = false) {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = sprinting ? 540 : 380;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.08 : 0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.1);
  }

  playPickup() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.11, t + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.35);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(t + i * 0.075);
      o.stop(t + i * 0.075 + 0.36);
    });
  }

  playKuntiLaugh(x, y, z) {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const pan = this._spatialNode(x, y, z, 65);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    for (let i = 0; i < 8; i++) {
      o.frequency.setValueAtTime(860 + (i % 2) * 320 - i * 18, t + i * 0.115);
      g.gain.setValueAtTime(0.16, t + i * 0.115);
      g.gain.setValueAtTime(0.005, t + i * 0.115 + 0.085);
    }
    o.connect(g);
    g.connect(pan);
    o.start(t);
    o.stop(t + 1.0);
  }

  playGenderuwoGrowl(x, y, z) {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const pan = this._spatialNode(x, y, z, 55);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(88, t);
    o.frequency.linearRampToValueAtTime(58, t + 0.85);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 210;
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(f);
    f.connect(g);
    g.connect(pan);
    o.start(t);
    o.stop(t + 0.92);
  }

  playScream(reduceScare = false, ghostType = 'kunti') {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const vol = reduceScare ? 0.42 : 1.0;

    // 1. Sub-bass impact slam (chest thump)
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(140, t);
    sub.frequency.exponentialRampToValueAtTime(30, t + 0.42);
    subG.gain.setValueAtTime(0.45 * vol, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
    sub.connect(subG);
    subG.connect(this.sfxGain);
    sub.start(t);
    sub.stop(t + 0.55);

    // 2. Dissonant horror string/horn stab (tritone + minor 2nd)
    const chord = ghostType === 'genderuwo'
      ? [98, 104, 138.6]
      : ghostType === 'pocong'
        ? [233, 247, 330]
        : [587, 622, 830];
    chord.forEach((freq, idx) => {
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = idx === 0 ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * (ghostType === 'kunti' ? 1.18 : 0.72), t + 0.55);
      f.type = ghostType === 'genderuwo' ? 'lowpass' : 'bandpass';
      f.frequency.setValueAtTime(ghostType === 'genderuwo' ? 420 : 1250 + idx * 320, t);
      f.Q.value = ghostType === 'genderuwo' ? 1.8 : 3.2;
      g.gain.setValueAtTime(0.11 * vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      o.connect(f);
      f.connect(g);
      g.connect(this.sfxGain);
      o.start(t);
      o.stop(t + 0.66);
    });

    // 3. Ghost-specific shriek / raspy breath layer
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    if (ghostType === 'kunti') {
      nf.frequency.setValueAtTime(1950, t);
      nf.frequency.exponentialRampToValueAtTime(2600, t + 0.14);
      nf.frequency.exponentialRampToValueAtTime(760, t + 0.68);
      nf.Q.value = 3.8;
    } else if (ghostType === 'genderuwo') {
      nf.frequency.setValueAtTime(520, t);
      nf.frequency.exponentialRampToValueAtTime(160, t + 0.58);
      nf.Q.value = 1.6;
    } else {
      nf.frequency.setValueAtTime(980, t);
      nf.frequency.exponentialRampToValueAtTime(340, t + 0.52);
      nf.Q.value = 2.4;
    }
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32 * vol, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(nf);
    nf.connect(ng);
    ng.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.74);

    // 4. Short VHS/camera static interference crack
    if (!reduceScare) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.18 * vol, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      crack.connect(hp);
      hp.connect(cg);
      cg.connect(this.sfxGain);
      crack.start(t);
      crack.stop(t + 0.18);
    }
  }

  playCrash() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 480;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + 0.3);
  }

  playTasbihBead() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    f.type = 'bandpass';
    f.frequency.value = 1100;
    f.Q.value = 4.5;
    o.frequency.setValueAtTime(920, t);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.055);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
    o.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.07);
  }

  playTasbihSuccess() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const chord = [293.66, 440, 587.33, 880];
    chord.forEach((freq, i) => {
      ['sine', 'triangle'].forEach((type, j) => {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.value = freq * (j === 1 ? 1.0015 : 1);
        const peak = (j === 0 ? 0.12 : 0.05) * (i === 3 ? 0.7 : 1);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0006, t + 1.2 + i * 0.12);
        o.connect(g);
        g.connect(this.sfxGain);
        o.start(t);
        o.stop(t + 1.45 + i * 0.12);
      });
    });
    const sh = this.ctx.createOscillator();
    const shg = this.ctx.createGain();
    sh.type = 'sine';
    sh.frequency.setValueAtTime(1760, t);
    sh.frequency.exponentialRampToValueAtTime(3520, t + 0.7);
    shg.gain.setValueAtTime(0.0001, t);
    shg.gain.exponentialRampToValueAtTime(0.06, t + 0.18);
    shg.gain.exponentialRampToValueAtTime(0.0004, t + 1.0);
    sh.connect(shg);
    shg.connect(this.sfxGain);
    sh.start(t);
    sh.stop(t + 1.05);
  }

  playTasbihFail() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(155, t);
    o.frequency.exponentialRampToValueAtTime(82, t + 0.34);
    f.type = 'lowpass';
    f.frequency.value = 320;
    f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0006, t + 0.36);
    o.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.4);
    const buzz = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    buzz.type = 'square';
    buzz.frequency.setValueAtTime(233, t);
    buzz.frequency.setValueAtTime(247, t + 0.09);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(0.035, t + 0.05);
    bg.gain.exponentialRampToValueAtTime(0.0004, t + 0.3);
    buzz.connect(bg);
    bg.connect(this.sfxGain);
    buzz.start(t + 0.06);
    buzz.stop(t + 0.34);
  }

  playWin() {
    if (!this.initialized) return;
    const t = this.ctx.currentTime;
    [392, 493.88, 587.33, 783.99].forEach((freq, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, t + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.16 + 0.85);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(t + i * 0.16);
      o.stop(t + i * 0.16 + 0.9);
    });
  }
}
