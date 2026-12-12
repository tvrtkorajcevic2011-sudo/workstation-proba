export type SynthEngineType = 'AWM2' | 'FM-X' | 'AN-X';

export type PatchCategory =
  | 'Piano'
  | 'E.Piano'
  | 'Synth Lead'
  | 'Synth Pad'
  | 'Bass'
  | 'Strings'
  | 'Brass'
  | 'Organ';

export type ScreenTab = 'performance' | 'engine' | 'patches' | 'sequencer' | 'effects';

export type ArpMode = 'up' | 'down' | 'updown' | 'chord' | 'random';

export interface SynthParams {
  waveform: OscillatorType;
  fmRatio: number;
  fmDepth: number;
  subMix: number;
  detune: number; // cents
  cutoff: number; // Hz 80 - 16000
  resonance: number; // Q 0.5 - 16
  filterType: BiquadFilterType;
  attack: number; // seconds
  decay: number; // seconds
  sustain: number; // 0 - 1
  release: number; // seconds
  lfoRate: number; // Hz
  lfoDepth: number; // filter/pitch mod depth
  brightness: number; // harmonic shimmer 0 - 1
}

export interface PatchPreset {
  id: string;
  number: string;
  name: string;
  category: PatchCategory;
  engine: SynthEngineType;
  favorite?: boolean;
  isUser?: boolean;
  params: SynthParams;
}

export interface PartConfig {
  id: number; // 1..8
  patchId: string;
  name: string;
  category: PatchCategory;
  engine: SynthEngineType;
  enabled: boolean;
  muted: boolean;
  solo: boolean;
  volume: number; // 0..1
  pan: number; // -1..1
  octaveShift: number; // -2..2
  keyLow: number; // MIDI note
  keyHigh: number; // MIDI note
  color: string;
  chorusSend: number; // 0..1
  delaySend: number; // 0..1
  reverbSend: number; // 0..1
  params: SynthParams;
}

export interface MasterFxConfig {
  chorusRate: number; // 0.2..6 Hz
  chorusDepth: number; // 0..1
  chorusMix: number; // 0..1
  delayTime: number; // 0.08..0.75 s
  delayFeedback: number; // 0..0.82
  delayMix: number; // 0..1
  reverbDecay: number; // 0.6..4.5 s
  reverbDamp: number; // 1200..10000 Hz
  reverbMix: number; // 0..1
  eqLow: number; // -12..12 dB
  eqMid: number; // -12..12 dB
  eqHigh: number; // -12..12 dB
}

export interface SceneSnapshot {
  id: number; // 1..8
  name: string;
  superKnob: number; // 0..1
  cutoffOffset: number; // -0.4..0.4 multiplier
  partEnabled: boolean[]; // length 8
  arpActive: boolean;
}

export interface SequencerPattern {
  kick: boolean[]; // 16 steps
  snare: boolean[];
  hat: boolean[];
  perc: boolean[];
  synthSteps: { active: boolean; noteOffset: number; accent: boolean }[];
}

export interface PerformancePreset {
  id: string;
  bankCode: string;
  name: string;
  genre: string;
  bpm: number;
  description: string;
  parts: PartConfig[];
  fx: MasterFxConfig;
  scenes: SceneSnapshot[];
  sequencer: SequencerPattern;
}

export interface DrumPadDef {
  id: number;
  label: string;
  subLabel: string;
  type: 'kick' | 'snare' | 'clap' | 'closedHat' | 'openHat' | 'tom' | 'rim' | 'crash' | 'chord';
  chordNotes?: number[];
  color: string;
}
