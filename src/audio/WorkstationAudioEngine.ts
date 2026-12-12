import { MasterFxConfig, PartConfig } from '../types/workstation';

interface ActivePartVoice {
  stop: (immediate?: boolean) => void;
  setPitchBend: (semitones: number) => void;
  setModWheel: (amount: number) => void;
  baseFreq: number;
  oscs: OscillatorNode[];
  filter: BiquadFilterNode;
  lfoGain: GainNode;
}

interface ActiveNoteGroup {
  midiNote: number;
  voices: ActivePartVoice[];
  sustained: boolean;
}

export class WorkstationAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private eqLow: BiquadFilterNode | null = null;
  private eqMid: BiquadFilterNode | null = null;
  private eqHigh: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;

  // FX send busses
  private chorusSendBus: GainNode | null = null;
  private chorusDelay: DelayNode | null = null;
  private chorusLfo: OscillatorNode | null = null;
  private chorusLfoGain: GainNode | null = null;
  private chorusWetGain: GainNode | null = null;

  private delaySendBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedbackGain: GainNode | null = null;
  private delayToneFilter: BiquadFilterNode | null = null;
  private delayWetGain: GainNode | null = null;

  private reverbSendBus: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbDampFilter: BiquadFilterNode | null = null;
  private reverbWetGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private activeNotes: Map<number, ActiveNoteGroup> = new Map();
  private sustainHeld = false;
  private masterVolume = 0.82;
  private pitchBendSemitones = 0;
  private modWheel = 0.15;

  public ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Noise buffer for drums & piano hammer transients
    const bufferSize = ctx.sampleRate * 2;
    const noise = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noise;

    // Master EQ + Limiter + Gain + Analyser
    this.eqLow = ctx.createBiquadFilter();
    this.eqLow.type = 'lowshelf';
    this.eqLow.frequency.value = 120;

    this.eqMid = ctx.createBiquadFilter();
    this.eqMid.type = 'peaking';
    this.eqMid.frequency.value = 1100;
    this.eqMid.Q.value = 0.9;

    this.eqHigh = ctx.createBiquadFilter();
    this.eqHigh.type = 'highshelf';
    this.eqHigh.frequency.value = 6500;

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 12;
    this.limiter.ratio.value = 6;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.18;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.8;

    this.eqLow.connect(this.eqMid);
    this.eqMid.connect(this.eqHigh);
    this.eqHigh.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    // Stereo Chorus Send
    this.chorusSendBus = ctx.createGain();
    this.chorusDelay = ctx.createDelay(0.1);
    this.chorusDelay.delayTime.value = 0.018;
    this.chorusLfo = ctx.createOscillator();
    this.chorusLfo.type = 'sine';
    this.chorusLfo.frequency.value = 1.2;
    this.chorusLfoGain = ctx.createGain();
    this.chorusLfoGain.gain.value = 0.004;
    this.chorusWetGain = ctx.createGain();
    this.chorusWetGain.gain.value = 0.35;

    this.chorusLfo.connect(this.chorusLfoGain);
    this.chorusLfoGain.connect(this.chorusDelay.delayTime);
    this.chorusLfo.start();

    this.chorusSendBus.connect(this.chorusDelay);
    this.chorusDelay.connect(this.chorusWetGain);
    this.chorusWetGain.connect(this.eqLow);

    // Tape Delay Send
    this.delaySendBus = ctx.createGain();
    this.delayNode = ctx.createDelay(1.5);
    this.delayNode.delayTime.value = 0.375;
    this.delayFeedbackGain = ctx.createGain();
    this.delayFeedbackGain.gain.value = 0.34;
    this.delayToneFilter = ctx.createBiquadFilter();
    this.delayToneFilter.type = 'lowpass';
    this.delayToneFilter.frequency.value = 3400;
    this.delayWetGain = ctx.createGain();
    this.delayWetGain.gain.value = 0.25;

    this.delaySendBus.connect(this.delayNode);
    this.delayNode.connect(this.delayToneFilter);
    this.delayToneFilter.connect(this.delayFeedbackGain);
    this.delayFeedbackGain.connect(this.delayNode);
    this.delayToneFilter.connect(this.delayWetGain);
    this.delayWetGain.connect(this.eqLow);

    // Hall Reverb Send
    this.reverbSendBus = ctx.createGain();
    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = this.createImpulseResponse(ctx, 2.6);
    this.reverbDampFilter = ctx.createBiquadFilter();
    this.reverbDampFilter.type = 'lowpass';
    this.reverbDampFilter.frequency.value = 4800;
    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.value = 0.42;

    this.reverbSendBus.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbDampFilter);
    this.reverbDampFilter.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.eqLow);

    return ctx;
  }

  private createImpulseResponse(ctx: AudioContext, decaySeconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * decaySeconds));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channelData = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const progress = i / length;
        const envelope = Math.pow(1 - progress, 2.4);
        channelData[i] = (Math.random() * 2 - 1) * envelope;
      }
    }
    return impulse;
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public updateMasterFx(fx: MasterFxConfig): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.chorusLfo) this.chorusLfo.frequency.setTargetAtTime(fx.chorusRate, now, 0.03);
    if (this.chorusLfoGain) this.chorusLfoGain.gain.setTargetAtTime(fx.chorusDepth * 0.008, now, 0.03);
    if (this.chorusWetGain) this.chorusWetGain.gain.setTargetAtTime(fx.chorusMix, now, 0.03);

    if (this.delayNode) this.delayNode.delayTime.setTargetAtTime(fx.delayTime, now, 0.04);
    if (this.delayFeedbackGain) this.delayFeedbackGain.gain.setTargetAtTime(fx.delayFeedback, now, 0.03);
    if (this.delayWetGain) this.delayWetGain.gain.setTargetAtTime(fx.delayMix, now, 0.03);

    if (this.reverbDampFilter) this.reverbDampFilter.frequency.setTargetAtTime(fx.reverbDamp, now, 0.04);
    if (this.reverbWetGain) this.reverbWetGain.gain.setTargetAtTime(fx.reverbMix, now, 0.03);

    if (this.eqLow) this.eqLow.gain.setTargetAtTime(fx.eqLow, now, 0.03);
    if (this.eqMid) this.eqMid.gain.setTargetAtTime(fx.eqMid, now, 0.03);
    if (this.eqHigh) this.eqHigh.gain.setTargetAtTime(fx.eqHigh, now, 0.03);
  }

  public rebuildReverbImpulse(decaySeconds: number): void {
    if (!this.ctx || !this.reverbConvolver) return;
    this.reverbConvolver.buffer = this.createImpulseResponse(this.ctx, decaySeconds);
  }

  public setPitchBend(semitones: number): void {
    this.pitchBendSemitones = semitones;
    this.activeNotes.forEach((group) => {
      group.voices.forEach((v) => v.setPitchBend(semitones));
    });
  }

  public setModWheel(amount: number): void {
    this.modWheel = amount;
    this.activeNotes.forEach((group) => {
      group.voices.forEach((v) => v.setModWheel(amount));
    });
  }

  public setSustain(held: boolean): void {
    this.sustainHeld = held;
    if (!held) {
      this.activeNotes.forEach((group, note) => {
        if (group.sustained) {
          group.voices.forEach((v) => v.stop());
          this.activeNotes.delete(note);
        }
      });
    }
  }

  public midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public noteOn(
    midiNote: number,
    velocity: number,
    parts: PartConfig[],
    superKnob: number,
    cutoffOffset: number
  ): void {
    const ctx = this.ensureContext();
    if (!this.eqLow || !this.chorusSendBus || !this.delaySendBus || !this.reverbSendBus) return;

    // Retrigger same note cleanly
    const existing = this.activeNotes.get(midiNote);
    if (existing) {
      existing.voices.forEach((v) => v.stop(true));
      this.activeNotes.delete(midiNote);
    }

    const anySolo = parts.some((p) => p.solo);
    const activeParts = parts.filter((p) => {
      if (!p.enabled || p.muted) return false;
      if (anySolo && !p.solo) return false;
      return midiNote >= p.keyLow && midiNote <= p.keyHigh;
    });

    if (activeParts.length === 0) return;

    const voices: ActivePartVoice[] = [];
    const velGain = Math.max(0.15, Math.min(1, velocity));

    for (const part of activeParts) {
      const voice = this.createPartVoice(ctx, midiNote, velGain, part, superKnob, cutoffOffset);
      if (voice) voices.push(voice);
    }

    this.activeNotes.set(midiNote, {
      midiNote,
      voices,
      sustained: false,
    });
  }

  public noteOff(midiNote: number): void {
    const group = this.activeNotes.get(midiNote);
    if (!group) return;

    if (this.sustainHeld) {
      group.sustained = true;
      return;
    }

    group.voices.forEach((v) => v.stop());
    this.activeNotes.delete(midiNote);
  }

  public panicAllNotesOff(): void {
    this.sustainHeld = false;
    this.activeNotes.forEach((group) => {
      group.voices.forEach((v) => v.stop(true));
    });
    this.activeNotes.clear();
  }

  private createPartVoice(
    ctx: AudioContext,
    midiNote: number,
    velocity: number,
    part: PartConfig,
    superKnob: number,
    cutoffOffset: number
  ): ActivePartVoice | null {
    if (!this.eqLow || !this.chorusSendBus || !this.delaySendBus || !this.reverbSendBus) return null;

    const now = ctx.currentTime;
    const shiftedMidi = midiNote + part.octaveShift * 12;
    const baseFreq = this.midiToFreq(shiftedMidi);
    const { params } = part;

    const voiceAmp = ctx.createGain();
    voiceAmp.gain.setValueAtTime(0.0001, now);

    // Stereo panner
    const panner = ctx.createStereoPanner();
    panner.pan.value = part.pan;

    // Resonant Filter
    const filter = ctx.createBiquadFilter();
    filter.type = params.filterType;
    const morphMultiplier = 1 + (superKnob - 0.3) * 0.85 + cutoffOffset;
    const targetCutoff = Math.max(80, Math.min(18000, params.cutoff * morphMultiplier));
    filter.frequency.setValueAtTime(targetCutoff, now);
    filter.Q.setValueAtTime(params.resonance, now);

    // Envelope on gain
    const peakLevel = Math.max(0.01, part.volume * velocity * 0.28);
    const sustainLevel = Math.max(0.0005, peakLevel * params.sustain);
    const attack = Math.max(0.003, params.attack);
    const decay = Math.max(0.02, params.decay);

    voiceAmp.gain.linearRampToValueAtTime(peakLevel, now + attack);
    voiceAmp.gain.exponentialRampToValueAtTime(sustainLevel, now + attack + decay);

    const oscs: OscillatorNode[] = [];
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = Math.max(0.1, params.lfoRate);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = (params.lfoDepth + this.modWheel * 45) * 4;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);

    // Primary Carrier Oscillator
    const osc1 = ctx.createOscillator();
    osc1.type = params.waveform;
    osc1.frequency.setValueAtTime(baseFreq * Math.pow(2, this.pitchBendSemitones / 12), now);
    oscs.push(osc1);

    // Second Detuned Oscillator for warmth / width
    const osc2 = ctx.createOscillator();
    osc2.type = params.waveform === 'sine' ? 'triangle' : params.waveform;
    osc2.frequency.setValueAtTime(baseFreq * Math.pow(2, this.pitchBendSemitones / 12), now);
    osc2.detune.value = params.detune;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.65;
    oscs.push(osc2);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);

    // Engine-specific harmonic layers
    if (part.engine === 'FM-X') {
      const modOsc = ctx.createOscillator();
      modOsc.type = 'sine';
      modOsc.frequency.setValueAtTime(baseFreq * params.fmRatio, now);
      const modGain = ctx.createGain();
      const dynamicFm = params.fmDepth * (0.7 + superKnob * 0.9) * velocity;
      modGain.gain.setValueAtTime(dynamicFm, now);
      modGain.gain.exponentialRampToValueAtTime(Math.max(5, dynamicFm * 0.25), now + attack + decay * 0.8);
      modOsc.connect(modGain);
      modGain.connect(osc1.frequency);
      modOsc.start(now);
      oscs.push(modOsc);
    } else if (part.engine === 'AN-X') {
      // Sub-oscillator one octave below
      if (params.subMix > 0.02) {
        const subOsc = ctx.createOscillator();
        subOsc.type = 'square';
        subOsc.frequency.setValueAtTime((baseFreq * Math.pow(2, this.pitchBendSemitones / 12)) / 2, now);
        const subGain = ctx.createGain();
        subGain.gain.value = params.subMix * 0.45;
        subOsc.connect(subGain);
        subGain.connect(filter);
        subOsc.start(now);
        oscs.push(subOsc);
      }
    } else if (part.engine === 'AWM2') {
      // Acoustic harmonic overtone & subtle hammer transient
      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(baseFreq * 2, now);
      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(params.brightness * 0.28, now);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + attack + decay * 0.7);
      overtone.connect(overGain);
      overGain.connect(filter);
      overtone.start(now);
      oscs.push(overtone);

      if (this.noiseBuffer && part.category === 'Piano') {
        const hammer = ctx.createBufferSource();
        hammer.buffer = this.noiseBuffer;
        const hFilter = ctx.createBiquadFilter();
        hFilter.type = 'bandpass';
        hFilter.frequency.value = Math.min(4800, baseFreq * 4);
        hFilter.Q.value = 2;
        const hGain = ctx.createGain();
        hGain.gain.setValueAtTime(0.06 * velocity, now);
        hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
        hammer.connect(hFilter);
        hFilter.connect(hGain);
        hGain.connect(filter);
        hammer.start(now);
        hammer.stop(now + 0.035);
      }
    }

    filter.connect(voiceAmp);
    voiceAmp.connect(panner);
    panner.connect(this.eqLow);

    // Send FX routing
    if (part.chorusSend > 0.01) {
      const cs = ctx.createGain();
      cs.gain.value = part.chorusSend;
      panner.connect(cs);
      cs.connect(this.chorusSendBus);
    }
    if (part.delaySend > 0.01) {
      const ds = ctx.createGain();
      ds.gain.value = part.delaySend * (0.7 + superKnob * 0.45);
      panner.connect(ds);
      ds.connect(this.delaySendBus);
    }
    if (part.reverbSend > 0.01) {
      const rs = ctx.createGain();
      rs.gain.value = part.reverbSend * (0.7 + superKnob * 0.5);
      panner.connect(rs);
      rs.connect(this.reverbSendBus);
    }

    osc1.start(now);
    osc2.start(now);

    let stopped = false;

    return {
      baseFreq,
      oscs,
      filter,
      lfoGain,
      setPitchBend: (semitones: number) => {
        if (stopped) return;
        const t = ctx.currentTime;
        const factor = Math.pow(2, semitones / 12);
        osc1.frequency.setTargetAtTime(baseFreq * factor, t, 0.01);
        osc2.frequency.setTargetAtTime(baseFreq * factor, t, 0.01);
      },
      setModWheel: (amount: number) => {
        if (stopped) return;
        lfoGain.gain.setTargetAtTime((params.lfoDepth + amount * 55) * 4, ctx.currentTime, 0.02);
      },
      stop: (immediate = false) => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        const rel = immediate ? 0.03 : Math.max(0.04, params.release);
        voiceAmp.gain.cancelScheduledValues(t);
        voiceAmp.gain.setValueAtTime(Math.max(0.0001, voiceAmp.gain.value), t);
        voiceAmp.gain.exponentialRampToValueAtTime(0.0001, t + rel);

        const cleanupDelay = rel + 0.06;
        oscs.forEach((o) => {
          try {
            o.stop(t + cleanupDelay);
          } catch {
            // already stopped
          }
        });
        try {
          lfo.stop(t + cleanupDelay);
        } catch {
          // already stopped
        }
      },
    };
  }

  public triggerDrum(
    type: 'kick' | 'snare' | 'clap' | 'closedHat' | 'openHat' | 'tom' | 'rim' | 'crash',
    gainLevel = 0.85
  ): void {
    const ctx = this.ensureContext();
    if (!this.eqLow || !this.reverbSendBus) return;
    const now = ctx.currentTime;

    if (type === 'kick') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(0.95 * gainLevel, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.eqLow);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (type === 'tom') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.2);
      gain.gain.setValueAtTime(0.65 * gainLevel, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.eqLow);
      gain.connect(this.reverbSendBus);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'rim') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(840, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
      gain.gain.setValueAtTime(0.45 * gainLevel, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(this.eqLow);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      if (type === 'snare') {
        filter.type = 'highpass';
        filter.frequency.value = 1100;
        gain.gain.setValueAtTime(0.55 * gainLevel, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

        const body = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(210, now);
        body.frequency.exponentialRampToValueAtTime(115, now + 0.08);
        bodyGain.gain.setValueAtTime(0.5 * gainLevel, now);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        body.connect(bodyGain);
        bodyGain.connect(this.eqLow);
        body.start(now);
        body.stop(now + 0.14);
      } else if (type === 'clap') {
        filter.type = 'bandpass';
        filter.frequency.value = 1800;
        filter.Q.value = 1.1;
        gain.gain.setValueAtTime(0.55 * gainLevel, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      } else if (type === 'closedHat') {
        filter.type = 'highpass';
        filter.frequency.value = 6800;
        gain.gain.setValueAtTime(0.28 * gainLevel, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      } else if (type === 'openHat') {
        filter.type = 'highpass';
        filter.frequency.value = 6200;
        gain.gain.setValueAtTime(0.32 * gainLevel, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      } else {
        // crash
        filter.type = 'highpass';
        filter.frequency.value = 4600;
        gain.gain.setValueAtTime(0.38 * gainLevel, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      }

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.eqLow);
      if (type === 'snare' || type === 'clap' || type === 'crash') {
        const revSend = ctx.createGain();
        revSend.gain.value = 0.25;
        gain.connect(revSend);
        revSend.connect(this.reverbSendBus);
      }
      noise.start(now);
      noise.stop(now + 1.0);
    }
  }

  public triggerMetronome(accent: boolean): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    gain.gain.setValueAtTime(accent ? 0.22 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public getAnalyserData(freqData: Uint8Array<ArrayBuffer>, timeData: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(freqData);
    this.analyser.getByteTimeDomainData(timeData);
    return true;
  }

  public getActiveVoiceCount(): number {
    let count = 0;
    this.activeNotes.forEach((g) => {
      count += g.voices.length;
    });
    return count;
  }
}

export const audioEngine = new WorkstationAudioEngine();
