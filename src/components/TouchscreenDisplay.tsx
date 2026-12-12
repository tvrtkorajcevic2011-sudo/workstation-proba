import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Music,
  Play,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Square,
  Star,
  Volume2,
  Waves,
} from 'lucide-react';
import { audioEngine } from '../audio/WorkstationAudioEngine';
import {
  ArpMode,
  MasterFxConfig,
  PartConfig,
  PatchCategory,
  PatchPreset,
  PerformancePreset,
  SceneSnapshot,
  ScreenTab,
  SequencerPattern,
  SynthEngineType,
  SynthParams,
} from '../types/workstation';

interface TouchscreenDisplayProps {
  activeTab: ScreenTab;
  onTabChange: (tab: ScreenTab) => void;
  performances: PerformancePreset[];
  currentPerfId: string;
  onSelectPerformance: (perfId: string) => void;
  parts: PartConfig[];
  selectedPartIndex: number;
  onSelectPartIndex: (idx: number) => void;
  onUpdatePart: (idx: number, patch: Partial<PartConfig>) => void;
  onUpdatePartParams: (idx: number, params: Partial<SynthParams>) => void;
  activeScene: SceneSnapshot;
  superKnob: number;
  bpm: number;
  onBpmChange: (next: number) => void;
  baseOctave: number;
  patches: PatchPreset[];
  onAssignPatchToSelectedPart: (patch: PatchPreset) => void;
  onTogglePatchFavorite: (patchId: string) => void;
  onSaveUserPatch: (name: string, category: PatchCategory) => void;
  onAuditionChord: () => void;
  // Sequencer & Arp
  arpEnabled: boolean;
  arpLatch: boolean;
  arpMode: ArpMode;
  arpRate: '1/4' | '1/8' | '1/16' | '1/8t';
  arpGate: number;
  arpOctaves: 1 | 2 | 3;
  onArpChange: (updates: {
    arpEnabled?: boolean;
    arpLatch?: boolean;
    arpMode?: ArpMode;
    arpRate?: '1/4' | '1/8' | '1/16' | '1/8t';
    arpGate?: number;
    arpOctaves?: 1 | 2 | 3;
  }) => void;
  seqPlaying: boolean;
  seqStep: number;
  swing: number;
  onSwingChange: (val: number) => void;
  onToggleSeqPlay: () => void;
  sequencer: SequencerPattern;
  onToggleSeqDrum: (lane: 'kick' | 'snare' | 'hat' | 'perc', step: number) => void;
  onToggleSeqSynth: (step: number) => void;
  onCycleSeqSynthNote: (step: number) => void;
  onClearSequencer: () => void;
  onRandomizeSequencer: () => void;
  // Master FX
  fx: MasterFxConfig;
  onUpdateFx: (updates: Partial<MasterFxConfig>) => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const midiToName = (midi: number) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

const CATEGORIES: ('All' | 'Favorites' | PatchCategory)[] = [
  'All',
  'Favorites',
  'Piano',
  'E.Piano',
  'Synth Lead',
  'Synth Pad',
  'Bass',
  'Strings',
  'Brass',
  'Organ',
];

const SYNTH_OFFSETS = [0, 3, 5, 7, 10, 12, 15];
const OFFSET_LABELS: Record<number, string> = {
  0: 'R',
  3: 'm3',
  5: '4th',
  7: '5th',
  10: 'm7',
  12: '8ve',
  15: '10th',
};

export const TouchscreenDisplay: React.FC<TouchscreenDisplayProps> = ({
  activeTab,
  onTabChange,
  performances,
  currentPerfId,
  onSelectPerformance,
  parts,
  selectedPartIndex,
  onSelectPartIndex,
  onUpdatePart,
  onUpdatePartParams,
  activeScene,
  superKnob,
  bpm,
  onBpmChange,
  baseOctave,
  patches,
  onAssignPatchToSelectedPart,
  onTogglePatchFavorite,
  onSaveUserPatch,
  onAuditionChord,
  arpEnabled,
  arpLatch,
  arpMode,
  arpRate,
  arpGate,
  arpOctaves,
  onArpChange,
  seqPlaying,
  seqStep,
  swing,
  onSwingChange,
  onToggleSeqPlay,
  sequencer,
  onToggleSeqDrum,
  onToggleSeqSynth,
  onCycleSeqSynthNote,
  onClearSequencer,
  onRandomizeSequencer,
  fx,
  onUpdateFx,
}) => {
  const currentPerfIdx = performances.findIndex((p) => p.id === currentPerfId);
  const currentPerf = performances[currentPerfIdx] ?? performances[0];
  const selectedPart = parts[selectedPartIndex] ?? parts[0];

  const [patchSearch, setPatchSearch] = useState('');
  const [patchCategory, setPatchCategory] = useState<'All' | 'Favorites' | PatchCategory>('All');
  const [savingPatch, setSavingPatch] = useState(false);
  const [newPatchName, setNewPatchName] = useState('');
  const [newPatchCat, setNewPatchCat] = useState<PatchCategory>(selectedPart.category);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [voiceCount, setVoiceCount] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);

  // Live FFT + Waveform Visualizer inside LCD
  useEffect(() => {
    const freq = new Uint8Array(512);
    const time = new Uint8Array(512);
    let rafId = 0;

    const renderFrame = () => {
      const hasData = audioEngine.getAnalyserData(freq, time);
      setVoiceCount(audioEngine.getActiveVoiceCount());

      let peak = 0;
      if (hasData) {
        for (let i = 0; i < time.length; i++) {
          const v = Math.abs(time[i] - 128) / 128;
          if (v > peak) peak = v;
        }
      }
      setPeakLevel(peak);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Grid lines
          ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
          ctx.lineWidth = 1;
          for (let y = h / 4; y < h; y += h / 4) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          // Spectrum Bars
          const bars = 44;
          const barW = w / bars;
          for (let i = 0; i < bars; i++) {
            const bin = Math.floor((i / bars) * 160);
            const mag = hasData ? freq[bin] / 255 : 0.03;
            const barH = Math.max(2, mag * (h - 8));
            ctx.fillStyle = mag > 0.72 ? 'rgba(245, 158, 11, 0.78)' : 'rgba(56, 189, 248, 0.45)';
            ctx.fillRect(i * barW + 1, h - barH, Math.max(2, barW - 2), barH);
          }

          // Oscilloscope Waveform Overlay
          ctx.beginPath();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 1.6;
          for (let i = 0; i < time.length; i += 2) {
            const x = (i / time.length) * w;
            const y = hasData ? (time[i] / 255) * h : h / 2;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  const filteredPatches = useMemo(() => {
    return patches.filter((p) => {
      if (patchCategory === 'Favorites' && !p.favorite) return false;
      if (patchCategory !== 'All' && patchCategory !== 'Favorites' && p.category !== patchCategory) {
        return false;
      }
      if (patchSearch.trim()) {
        const q = patchSearch.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.engine.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [patches, patchCategory, patchSearch]);

  // Filter XY Pad interaction
  const filterPadRef = useRef<HTMLDivElement | null>(null);
  const draggingFilter = useRef(false);
  const updateFilterFromPointer = (clientX: number, clientY: number) => {
    if (!filterPadRef.current) return;
    const rect = filterPadRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    // Logarithmic cutoff 80Hz..16000Hz
    const cutoff = Math.round(80 * Math.pow(200, nx));
    const resonance = Number((0.5 + ny * 15.5).toFixed(1));
    onUpdatePartParams(selectedPartIndex, { cutoff, resonance });
  };

  const cutoffNorm = Math.max(0, Math.min(1, Math.log(selectedPart.params.cutoff / 80) / Math.log(200)));
  const resNorm = Math.max(0, Math.min(1, (selectedPart.params.resonance - 0.5) / 15.5));

  const switchPerformanceDelta = (delta: number) => {
    const nextIdx = (currentPerfIdx + delta + performances.length) % performances.length;
    onSelectPerformance(performances[nextIdx].id);
  };

  return (
    <div className="lcd-bezel rounded-xl p-2 border border-slate-800/90 flex flex-col">
      <div className="lcd-screen rounded-lg border border-slate-800/80 overflow-hidden flex flex-col h-[412px]">
        {/* LCD Top Status Header */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2 bg-[#070A10] border-b border-slate-800/80">
          {/* Performance Selector */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => switchPerformanceDelta(-1)}
              className="hw-btn p-1 rounded bg-[#131924] border border-slate-800 text-slate-300 hover:border-slate-600"
              title="Previous Performance"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums shrink-0">
                {currentPerf.bankCode}
              </span>
              <select
                value={currentPerfId}
                onChange={(e) => onSelectPerformance(e.target.value)}
                aria-label="Select Performance"
                className="bg-transparent font-display text-sm font-semibold text-slate-100 focus:outline-none cursor-pointer truncate max-w-[230px]"
              >
                {performances.map((perf) => (
                  <option key={perf.id} value={perf.id} className="bg-[#0F141D] text-slate-100">
                    {perf.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => switchPerformanceDelta(1)}
              className="hw-btn p-1 rounded bg-[#131924] border border-slate-800 text-slate-300 hover:border-slate-600"
              title="Next Performance"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <span className="hidden lg:inline text-xs text-slate-500 truncate">
              · Scene {activeScene.id}: {activeScene.name}
            </span>
          </div>

          {/* LCD Right Readouts: Tempo, Voices, Peak Meter */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400">Tempo</span>
              <button
                type="button"
                onClick={() => onBpmChange(Math.max(60, bpm - 1))}
                className="w-5 h-5 rounded bg-[#131924] border border-slate-800 text-xs text-slate-300 hover:border-slate-600"
              >
                -
              </button>
              <span className="font-mono text-xs font-semibold tabular-nums text-sky-300 w-11 text-center">
                {bpm.toFixed(0)}
              </span>
              <button
                type="button"
                onClick={() => onBpmChange(Math.min(180, bpm + 1))}
                className="w-5 h-5 rounded bg-[#131924] border border-slate-800 text-xs text-slate-300 hover:border-slate-600"
              >
                +
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-400">
              <span>Oct {baseOctave - 3 >= 0 ? `+${baseOctave - 3}` : baseOctave - 3}</span>
              <span>·</span>
              <span>Voices {voiceCount}</span>
            </div>

            {/* Stereo Peak Meter */}
            <div className="flex flex-col gap-0.5 w-14" title="Output Peak Level">
              <div className="h-1.5 rounded-full bg-[#111722] overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${Math.min(100, peakLevel * 145)}%`,
                    backgroundColor: peakLevel > 0.78 ? '#F59E0B' : '#38BDF8',
                  }}
                />
              </div>
              <div className="h-1.5 rounded-full bg-[#111722] overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${Math.min(100, peakLevel * 135)}%`,
                    backgroundColor: peakLevel > 0.78 ? '#F59E0B' : '#38BDF8',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* LCD Primary Content Area */}
        <div className="flex-1 min-h-0 p-3 overflow-y-auto lcd-scroll">
          {activeTab === 'performance' && (
            <div className="grid grid-cols-12 gap-3 h-full">
              {/* Left 8-Part Multi-Timbral Strip Table */}
              <div className="col-span-12 lg:col-span-8 flex flex-col gap-1">
                <div className="grid grid-cols-12 px-2 py-1 text-[10px] font-medium text-slate-400 border-b border-slate-800/70">
                  <span className="col-span-1">Part</span>
                  <span className="col-span-4">Voice / Engine</span>
                  <span className="col-span-3">Key Range</span>
                  <span className="col-span-2 text-right">Level</span>
                  <span className="col-span-2 text-right">Zone</span>
                </div>

                {parts.map((part, idx) => {
                  const isSelected = idx === selectedPartIndex;
                  const lowPct = ((part.keyLow - 24) / 72) * 100;
                  const widthPct = Math.max(6, ((part.keyHigh - part.keyLow) / 72) * 100);
                  return (
                    <div
                      key={part.id}
                      onClick={() => onSelectPartIndex(idx)}
                      className={`grid grid-cols-12 items-center px-2 py-1.5 rounded border cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#141E2E] border-sky-500/60'
                          : 'bg-[#0C1119]/70 border-slate-800/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="col-span-1 flex items-center gap-1.5">
                        <span
                          className="w-1.5 h-4 rounded-full"
                          style={{ backgroundColor: part.enabled && !part.muted ? part.color : '#334155' }}
                        />
                        <span className="font-mono text-xs tabular-nums text-slate-200">{part.id}</span>
                      </div>

                      <div className="col-span-4 min-w-0 pr-2">
                        <div className="text-xs font-medium text-slate-100 truncate">{part.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {part.engine} · {part.category}
                        </div>
                      </div>

                      <div className="col-span-3 pr-2">
                        <div className="h-2 rounded bg-[#070A0F] border border-slate-800 relative overflow-hidden">
                          <div
                            className="absolute inset-y-0 rounded"
                            style={{
                              left: `${Math.max(0, lowPct)}%`,
                              width: `${Math.min(100, widthPct)}%`,
                              backgroundColor: part.enabled ? part.color : '#475569',
                              opacity: part.muted ? 0.25 : 0.8,
                            }}
                          />
                        </div>
                        <div className="font-mono text-[9px] text-slate-400 tabular-nums mt-0.5">
                          {midiToName(part.keyLow)} – {midiToName(part.keyHigh)}
                        </div>
                      </div>

                      <div className="col-span-2 flex items-center justify-end gap-1.5">
                        <div className="w-14 h-1.5 rounded bg-[#070A0F] overflow-hidden">
                          <div
                            className="h-full"
                            style={{
                              width: `${part.volume * 100}%`,
                              backgroundColor: part.color,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-slate-300 w-7 text-right">
                          {Math.round(part.volume * 127)}
                        </span>
                      </div>

                      <div
                        className="col-span-2 flex items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onUpdatePart(idx, { enabled: !part.enabled })}
                          className={`px-1.5 py-0.5 rounded font-mono text-[9px] border ${
                            part.enabled
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                              : 'bg-[#090D14] border-slate-800 text-slate-500'
                          }`}
                        >
                          {part.enabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdatePart(idx, { solo: !part.solo })}
                          className={`px-1.5 py-0.5 rounded font-mono text-[9px] border ${
                            part.solo
                              ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                              : 'bg-[#090D14] border-slate-800 text-slate-500'
                          }`}
                        >
                          S
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right Live Spectral Analyzer + Selected Part Summary */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-2.5">
                <div className="bg-[#080C12] border border-slate-800/80 rounded-lg p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Master Spectrum & Scope</span>
                    <span className="font-mono tabular-nums text-sky-400">48 kHz</span>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={320}
                    height={118}
                    className="w-full h-[118px] rounded bg-[#05070B] border border-slate-800/60"
                  />
                </div>

                <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-3 flex-1 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">
                        Selected Part {selectedPart.id}
                      </span>
                      <span className="font-mono text-[11px] text-amber-400">
                        {selectedPart.engine}
                      </span>
                    </div>
                    <div className="font-display text-base font-semibold text-slate-100 mt-0.5 truncate">
                      {selectedPart.name}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {currentPerf.description}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/70 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400">Cutoff</div>
                      <div className="font-mono text-xs tabular-nums text-slate-100">
                        {selectedPart.params.cutoff} Hz
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Super Knob</div>
                      <div className="font-mono text-xs tabular-nums text-amber-300">
                        {Math.round(superKnob * 100)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Reverb</div>
                      <div className="font-mono text-xs tabular-nums text-sky-300">
                        {Math.round(selectedPart.reverbSend * 100)}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'engine' && (
            <div className="grid grid-cols-12 gap-3 h-full">
              {/* Column 1: Engine & Filter XY Pad */}
              <div className="col-span-12 md:col-span-5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between bg-[#0C1119] border border-slate-800/80 rounded-lg px-2.5 py-2">
                  <div>
                    <div className="text-[10px] text-slate-400">Editing Part {selectedPart.id}</div>
                    <div className="text-xs font-semibold text-slate-100 truncate max-w-[150px]">
                      {selectedPart.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#070A0F] p-0.5 rounded border border-slate-800">
                    {(['AWM2', 'FM-X', 'AN-X'] as SynthEngineType[]).map((eng) => (
                      <button
                        key={eng}
                        type="button"
                        onClick={() => onUpdatePart(selectedPartIndex, { engine: eng })}
                        className={`px-2 py-1 rounded text-[10px] font-mono transition-colors whitespace-nowrap ${
                          selectedPart.engine === eng
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {eng}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resonant Filter XY Pad */}
                <div className="bg-[#080C12] border border-slate-800/80 rounded-lg p-2.5 flex-1 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-medium">Filter Cutoff & Resonance</span>
                    <span className="font-mono text-[11px] tabular-nums text-sky-300">
                      {selectedPart.params.cutoff} Hz · Q {selectedPart.params.resonance.toFixed(1)}
                    </span>
                  </div>
                  <div
                    ref={filterPadRef}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      draggingFilter.current = true;
                      updateFilterFromPointer(e.clientX, e.clientY);
                    }}
                    onPointerMove={(e) => {
                      if (draggingFilter.current) updateFilterFromPointer(e.clientX, e.clientY);
                    }}
                    onPointerUp={(e) => {
                      if (draggingFilter.current) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                        draggingFilter.current = false;
                      }
                    }}
                    className="relative flex-1 min-h-[145px] rounded bg-[#05070B] border border-slate-800 cursor-crosshair touch-none overflow-hidden"
                  >
                    <svg viewBox="0 0 300 140" className="w-full h-full">
                      {/* Frequency response curve */}
                      <path
                        d={`M 0 ${110 - resNorm * 10} L ${Math.max(20, cutoffNorm * 260 - 25)} ${
                          105 - resNorm * 12
                        } Q ${cutoffNorm * 260} ${100 - resNorm * 78} ${Math.min(
                          298,
                          cutoffNorm * 260 + 42
                        )} 136 L 0 136 Z`}
                        fill="rgba(56, 189, 248, 0.14)"
                      />
                      <path
                        d={`M 0 ${110 - resNorm * 10} L ${Math.max(20, cutoffNorm * 260 - 25)} ${
                          105 - resNorm * 12
                        } Q ${cutoffNorm * 260} ${100 - resNorm * 78} ${Math.min(
                          298,
                          cutoffNorm * 260 + 42
                        )} 136`}
                        fill="none"
                        stroke="#38BDF8"
                        strokeWidth="2"
                      />
                    </svg>
                    {/* Crosshair Handle */}
                    <div
                      className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-400 bg-amber-400/30 shadow"
                      style={{
                        left: `${cutoffNorm * 100}%`,
                        top: `${(1 - resNorm) * 100}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {(['lowpass', 'bandpass', 'highpass'] as BiquadFilterType[]).map((ft) => (
                      <button
                        key={ft}
                        type="button"
                        onClick={() => onUpdatePartParams(selectedPartIndex, { filterType: ft })}
                        className={`flex-1 py-1 rounded text-[10px] font-mono border capitalize ${
                          selectedPart.params.filterType === ft
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-[#0D131D] border-slate-800 text-slate-400'
                        }`}
                      >
                        {ft}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Column 2: ADSR Envelope + Oscillator & Key Zone */}
              <div className="col-span-12 md:col-span-7 flex flex-col gap-2.5">
                {/* ADSR Envelope Visualizer & Sliders */}
                <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-2.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-medium text-slate-300">Amp Envelope (ADSR)</span>
                    <div className="flex items-center gap-1">
                      {(['sine', 'triangle', 'sawtooth', 'square'] as OscillatorType[]).map((wf) => (
                        <button
                          key={wf}
                          type="button"
                          onClick={() => onUpdatePartParams(selectedPartIndex, { waveform: wf })}
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border capitalize ${
                            selectedPart.params.waveform === wf
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-[#080C12] border-slate-800 text-slate-400'
                          }`}
                        >
                          {wf.slice(0, 3)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* ADSR SVG Curve */}
                  <div className="h-16 bg-[#05070B] rounded border border-slate-800/80 mb-2">
                    <svg viewBox="0 0 320 64" className="w-full h-full">
                      {(() => {
                        const aX = Math.min(85, 8 + selectedPart.params.attack * 65);
                        const dX = aX + Math.min(95, 14 + selectedPart.params.decay * 45);
                        const sY = 58 - selectedPart.params.sustain * 48;
                        const rX = Math.min(312, dX + 25 + selectedPart.params.release * 40);
                        const path = `M 6 58 L ${aX} 8 L ${dX} ${sY} L 235 ${sY} L ${rX} 58`;
                        return (
                          <>
                            <path d={`${path} L 6 58 Z`} fill="rgba(245, 158, 11, 0.14)" />
                            <path d={path} fill="none" stroke="#F59E0B" strokeWidth="2" />
                          </>
                        );
                      })()}
                    </svg>
                  </div>

                  <div className="grid grid-cols-4 gap-2.5">
                    {[
                      { label: 'Attack', key: 'attack', min: 0.003, max: 1.5, step: 0.01, unit: 's' },
                      { label: 'Decay', key: 'decay', min: 0.03, max: 2.5, step: 0.02, unit: 's' },
                      { label: 'Sustain', key: 'sustain', min: 0.02, max: 1.0, step: 0.02, unit: '%' },
                      { label: 'Release', key: 'release', min: 0.04, max: 2.5, step: 0.02, unit: 's' },
                    ].map((ctrl) => {
                      const val = selectedPart.params[ctrl.key as keyof SynthParams] as number;
                      return (
                        <div key={ctrl.key} className="flex flex-col gap-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-slate-400">{ctrl.label}</span>
                            <span className="font-mono tabular-nums text-slate-200">
                              {ctrl.unit === '%' ? `${Math.round(val * 100)}%` : `${val.toFixed(2)}s`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={ctrl.min}
                            max={ctrl.max}
                            step={ctrl.step}
                            value={val}
                            onChange={(e) =>
                              onUpdatePartParams(selectedPartIndex, {
                                [ctrl.key]: parseFloat(e.target.value),
                              })
                            }
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Engine Harmonics, LFO, Octave & Zone Split */}
                <div className="grid grid-cols-2 gap-2.5 flex-1">
                  <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-2.5 flex flex-col justify-between gap-1.5">
                    <div className="text-[11px] font-medium text-slate-300">
                      {selectedPart.engine} Tone & Modulation
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">
                          {selectedPart.engine === 'FM-X' ? 'FM Depth' : 'Detune'}
                        </span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {selectedPart.engine === 'FM-X'
                            ? `${Math.round(selectedPart.params.fmDepth)}`
                            : `${selectedPart.params.detune} ct`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={selectedPart.engine === 'FM-X' ? 500 : 40}
                        step={1}
                        value={
                          selectedPart.engine === 'FM-X'
                            ? selectedPart.params.fmDepth
                            : selectedPart.params.detune
                        }
                        onChange={(e) =>
                          onUpdatePartParams(
                            selectedPartIndex,
                            selectedPart.engine === 'FM-X'
                              ? { fmDepth: parseFloat(e.target.value) }
                              : { detune: parseFloat(e.target.value) }
                          )
                        }
                        className="w-full accent-sky-400 cursor-pointer"
                      />

                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">LFO Rate</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {selectedPart.params.lfoRate.toFixed(1)} Hz
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={12}
                        step={0.1}
                        value={selectedPart.params.lfoRate}
                        onChange={(e) =>
                          onUpdatePartParams(selectedPartIndex, { lfoRate: parseFloat(e.target.value) })
                        }
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-2.5 flex flex-col justify-between gap-1.5">
                    <div className="text-[11px] font-medium text-slate-300">Part Split & Sends</div>
                    <div className="grid grid-cols-2 gap-2 text-[10px]">
                      <div>
                        <span className="text-slate-400 block">Low Key</span>
                        <select
                          value={selectedPart.keyLow}
                          onChange={(e) =>
                            onUpdatePart(selectedPartIndex, { keyLow: Number(e.target.value) })
                          }
                          className="w-full mt-0.5 bg-[#070A0F] border border-slate-700 rounded px-1.5 py-1 font-mono text-slate-200"
                        >
                          {[24, 36, 41, 48, 53, 60, 65].map((m) => (
                            <option key={m} value={m}>
                              {midiToName(m)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="text-slate-400 block">High Key</span>
                        <select
                          value={selectedPart.keyHigh}
                          onChange={(e) =>
                            onUpdatePart(selectedPartIndex, { keyHigh: Number(e.target.value) })
                          }
                          className="w-full mt-0.5 bg-[#070A0F] border border-slate-700 rounded px-1.5 py-1 font-mono text-slate-200"
                        >
                          {[47, 54, 59, 64, 72, 84, 96].map((m) => (
                            <option key={m} value={m}>
                              {midiToName(m)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[10px] pt-1">
                      <span className="text-slate-400">Part Octave</span>
                      <div className="flex items-center gap-1">
                        {[-2, -1, 0, 1, 2].map((oct) => (
                          <button
                            key={oct}
                            type="button"
                            onClick={() => onUpdatePart(selectedPartIndex, { octaveShift: oct })}
                            className={`w-6 py-0.5 rounded font-mono border ${
                              selectedPart.octaveShift === oct
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : 'bg-[#070A0F] border-slate-800 text-slate-400'
                            }`}
                          >
                            {oct > 0 ? `+${oct}` : oct}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'patches' && (
            <div className="flex flex-col gap-2.5 h-full">
              {/* Top Search & Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={patchSearch}
                    onChange={(e) => setPatchSearch(e.target.value)}
                    placeholder={`Search patch for Part ${selectedPart.id} (${selectedPart.name})...`}
                    className="w-full bg-[#070A0F] border border-slate-800 rounded-md pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onAuditionChord}
                    className="hw-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-500/20 border border-sky-500/50 text-xs font-medium text-sky-200 hover:bg-sky-500/30 whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Audition
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPatchName(`${selectedPart.name} Custom`);
                      setNewPatchCat(selectedPart.category);
                      setSavingPatch((v) => !v);
                    }}
                    className="hw-btn flex items-center gap-1 px-3 py-1.5 rounded-md bg-amber-500/20 border border-amber-500/50 text-xs font-medium text-amber-200 hover:bg-amber-500/30 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Store Patch
                  </button>
                </div>
              </div>

              {savingPatch && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newPatchName.trim()) return;
                    onSaveUserPatch(newPatchName.trim(), newPatchCat);
                    setSavingPatch(false);
                  }}
                  className="flex items-center gap-2 bg-[#111824] border border-amber-500/40 rounded-md p-2"
                >
                  <input
                    type="text"
                    value={newPatchName}
                    onChange={(e) => setNewPatchName(e.target.value)}
                    placeholder="Patch name..."
                    className="flex-1 bg-[#070A0F] border border-slate-700 rounded px-2.5 py-1 text-xs text-slate-100"
                  />
                  <select
                    value={newPatchCat}
                    onChange={(e) => setNewPatchCat(e.target.value as PatchCategory)}
                    className="bg-[#070A0F] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                  >
                    {CATEGORIES.filter((c) => c !== 'All' && c !== 'Favorites').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded bg-amber-500 text-slate-950 text-xs font-semibold"
                  >
                    Save
                  </button>
                </form>
              )}

              {/* Category Filter Strip */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPatchCategory(cat)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      patchCategory === cat
                        ? 'bg-sky-500/20 text-sky-200 border border-sky-500/50'
                        : 'bg-[#0C1119] text-slate-400 border border-slate-800/80 hover:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Patch Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 overflow-y-auto lcd-scroll pr-1">
                {filteredPatches.map((patch) => {
                  const isAssigned = selectedPart.patchId === patch.id;
                  return (
                    <div
                      key={patch.id}
                      onClick={() => onAssignPatchToSelectedPart(patch)}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded border cursor-pointer transition-colors ${
                        isAssigned
                          ? 'bg-[#142032] border-amber-400/70'
                          : 'bg-[#0C1119] border-slate-800/80 hover:border-slate-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-amber-400 tabular-nums">
                            {patch.number}
                          </span>
                          <span className="text-xs font-medium text-slate-100 truncate">
                            {patch.name}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {patch.engine} · {patch.category}
                          {patch.isUser ? ' · User' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePatchFavorite(patch.id);
                        }}
                        className="text-slate-500 hover:text-amber-400 shrink-0"
                        title="Toggle Favorite"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            patch.favorite ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'sequencer' && (
            <div className="flex flex-col gap-2.5 h-full">
              {/* Arpeggiator + Sequencer Transport Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0C1119] border border-slate-800/80 rounded-lg px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onArpChange({ arpEnabled: !arpEnabled })}
                    className={`hw-btn px-2.5 py-1 rounded text-xs font-mono border whitespace-nowrap ${
                      arpEnabled
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#070A0F] border-slate-800 text-slate-400'
                    }`}
                  >
                    ARP {arpEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onArpChange({ arpLatch: !arpLatch })}
                    className={`hw-btn px-2 py-1 rounded text-[11px] font-mono border whitespace-nowrap ${
                      arpLatch
                        ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                        : 'bg-[#070A0F] border-slate-800 text-slate-400'
                    }`}
                  >
                    HOLD
                  </button>
                  <select
                    value={arpMode}
                    onChange={(e) => onArpChange({ arpMode: e.target.value as ArpMode })}
                    className="bg-[#070A0F] border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-slate-200"
                  >
                    <option value="up">Up</option>
                    <option value="down">Down</option>
                    <option value="updown">Up / Down</option>
                    <option value="chord">Chord</option>
                    <option value="random">Random</option>
                  </select>
                  <select
                    value={arpRate}
                    onChange={(e) =>
                      onArpChange({ arpRate: e.target.value as '1/4' | '1/8' | '1/16' | '1/8t' })
                    }
                    className="bg-[#070A0F] border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-slate-200"
                  >
                    <option value="1/4">1/4</option>
                    <option value="1/8">1/8</option>
                    <option value="1/16">1/16</option>
                    <option value="1/8t">1/8T</option>
                  </select>
                  <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-slate-400">
                    <span>Gate</span>
                    <input
                      type="range"
                      min={0.2}
                      max={0.95}
                      step={0.05}
                      value={arpGate}
                      onChange={(e) => onArpChange({ arpGate: parseFloat(e.target.value) })}
                      className="w-14 accent-sky-400"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span>Swing</span>
                    <input
                      type="range"
                      min={0}
                      max={0.35}
                      step={0.05}
                      value={swing}
                      onChange={(e) => onSwingChange(parseFloat(e.target.value))}
                      className="w-14 accent-amber-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onRandomizeSequencer}
                    className="px-2 py-1 rounded bg-[#070A0F] border border-slate-700 text-[11px] text-slate-300 hover:border-slate-500"
                  >
                    Random
                  </button>
                  <button
                    type="button"
                    onClick={onClearSequencer}
                    className="px-2 py-1 rounded bg-[#070A0F] border border-slate-700 text-[11px] text-slate-300 hover:border-slate-500"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSeqPlay}
                    className={`hw-btn flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border ${
                      seqPlaying
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#131B26] border-slate-700 text-slate-200'
                    }`}
                  >
                    {seqPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {seqPlaying ? 'Stop' : 'Run Seq'}
                  </button>
                </div>
              </div>

              {/* 16-Step Matrix */}
              <div className="bg-[#080C12] border border-slate-800/80 rounded-lg p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                {/* Step Number Header */}
                <div className="grid grid-cols-[68px_repeat(16,minmax(0,1fr))] gap-1 items-center">
                  <span className="font-mono text-[10px] text-slate-500">16-STEP</span>
                  {Array.from({ length: 16 }, (_, s) => (
                    <div
                      key={s}
                      className={`text-center font-mono text-[9px] tabular-nums rounded py-0.5 ${
                        seqPlaying && seqStep === s
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : s % 4 === 0
                          ? 'text-slate-300'
                          : 'text-slate-600'
                      }`}
                    >
                      {s + 1}
                    </div>
                  ))}
                </div>

                {/* 4 Drum Lanes */}
                {(
                  [
                    { key: 'kick', label: 'Kick', color: '#F59E0B' },
                    { key: 'snare', label: 'Snare', color: '#38BDF8' },
                    { key: 'hat', label: 'Hi-Hat', color: '#34D399' },
                    { key: 'perc', label: 'Perc', color: '#A78BFA' },
                  ] as const
                ).map((lane) => (
                  <div
                    key={lane.key}
                    className="grid grid-cols-[68px_repeat(16,minmax(0,1fr))] gap-1 items-center"
                  >
                    <span className="text-[11px] font-medium text-slate-300 truncate">
                      {lane.label}
                    </span>
                    {sequencer[lane.key].map((on, s) => {
                      const isCurrent = seqPlaying && seqStep === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => onToggleSeqDrum(lane.key, s)}
                          className="h-6 rounded-[3px] border transition-colors"
                          style={{
                            backgroundColor: on ? `${lane.color}40` : s % 4 === 0 ? '#121822' : '#0C1018',
                            borderColor: isCurrent
                              ? '#FFFFFF'
                              : on
                              ? lane.color
                              : '#1E293B',
                          }}
                          title={`${lane.label} Step ${s + 1}`}
                        />
                      );
                    })}
                  </div>
                ))}

                {/* Synth Bassline / Arp Interval Lane */}
                <div className="grid grid-cols-[68px_repeat(16,minmax(0,1fr))] gap-1 items-center pt-1 border-t border-slate-800/70">
                  <span className="text-[11px] font-medium text-amber-300 truncate">Synth Seq</span>
                  {sequencer.synthSteps.map((step, s) => {
                    const isCurrent = seqPlaying && seqStep === s;
                    const label = OFFSET_LABELS[step.noteOffset] ?? `+${step.noteOffset}`;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onToggleSeqSynth(s)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onCycleSeqSynthNote(s);
                        }}
                        className={`h-8 rounded-[3px] border font-mono text-[9px] flex items-center justify-center transition-colors ${
                          step.active
                            ? 'bg-amber-500/25 text-amber-200 border-amber-400/80'
                            : 'bg-[#0C1018] text-slate-600 border-slate-800'
                        } ${isCurrent ? 'ring-1 ring-white' : ''}`}
                        title="Click to toggle · Right-click to change interval"
                      >
                        {step.active ? label : '·'}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>Click any Synth Seq step to toggle · Right-click to cycle interval ({SYNTH_OFFSETS.map((o) => OFFSET_LABELS[o]).join(', ')})</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'effects' && (
            <div className="grid grid-cols-12 gap-3 h-full">
              {/* Chorus, Delay, Reverb Cards */}
              <div className="col-span-12 md:col-span-8 grid grid-cols-3 gap-2.5">
                {/* Stereo Chorus */}
                <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold text-sky-300">Stereo Chorus</div>
                    <div className="text-[10px] text-slate-400">Dual BBD Ensemble</div>
                  </div>
                  <div className="space-y-2.5 my-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Rate</span>
                        <span className="font-mono tabular-nums text-slate-200">{fx.chorusRate.toFixed(1)} Hz</span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={6}
                        step={0.1}
                        value={fx.chorusRate}
                        onChange={(e) => onUpdateFx({ chorusRate: parseFloat(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Depth</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.chorusDepth * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={fx.chorusDepth}
                        onChange={(e) => onUpdateFx({ chorusDepth: parseFloat(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Return Mix</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.chorusMix * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={fx.chorusMix}
                        onChange={(e) => onUpdateFx({ chorusMix: parseFloat(e.target.value) })}
                        className="w-full accent-sky-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Tape Delay */}
                <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold text-amber-300">Tape Echo</div>
                    <div className="text-[10px] text-slate-400">Warm Analog Feedback</div>
                  </div>
                  <div className="space-y-2.5 my-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Time</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.delayTime * 1000)} ms</span>
                      </div>
                      <input
                        type="range"
                        min={0.08}
                        max={0.75}
                        step={0.01}
                        value={fx.delayTime}
                        onChange={(e) => onUpdateFx({ delayTime: parseFloat(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Feedback</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.delayFeedback * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.82}
                        step={0.02}
                        value={fx.delayFeedback}
                        onChange={(e) => onUpdateFx({ delayFeedback: parseFloat(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Return Mix</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.delayMix * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={fx.delayMix}
                        onChange={(e) => onUpdateFx({ delayMix: parseFloat(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Concert Hall Reverb */}
                <div className="bg-[#0C1119] border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold text-emerald-300">HD Hall Reverb</div>
                    <div className="text-[10px] text-slate-400">Convolution Chamber</div>
                  </div>
                  <div className="space-y-2.5 my-2">
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Decay</span>
                        <span className="font-mono tabular-nums text-slate-200">{fx.reverbDecay.toFixed(1)} s</span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={4.5}
                        step={0.1}
                        value={fx.reverbDecay}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateFx({ reverbDecay: val });
                          audioEngine.rebuildReverbImpulse(val);
                        }}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">HF Damp</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.reverbDamp)} Hz</span>
                      </div>
                      <input
                        type="range"
                        min={1200}
                        max={10000}
                        step={100}
                        value={fx.reverbDamp}
                        onChange={(e) => onUpdateFx({ reverbDamp: parseFloat(e.target.value) })}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-0.5">
                        <span className="text-slate-400">Return Mix</span>
                        <span className="font-mono tabular-nums text-slate-200">{Math.round(fx.reverbMix * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={fx.reverbMix}
                        onChange={(e) => onUpdateFx({ reverbMix: parseFloat(e.target.value) })}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Master 3-Band EQ */}
              <div className="col-span-12 md:col-span-4 bg-[#0C1119] border border-slate-800/80 rounded-lg p-3 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-100">Master 3-Band EQ</div>
                  <div className="text-[10px] text-slate-400">Final Output Bus Shaping</div>
                </div>

                {/* EQ Curve SVG */}
                <div className="h-20 bg-[#05070B] rounded border border-slate-800 my-2">
                  <svg viewBox="0 0 240 80" className="w-full h-full">
                    <line x1="0" y1="40" x2="240" y2="40" stroke="#1E293B" strokeDasharray="3 3" />
                    {(() => {
                      const yLow = 40 - fx.eqLow * 2.4;
                      const yMid = 40 - fx.eqMid * 2.4;
                      const yHigh = 40 - fx.eqHigh * 2.4;
                      const path = `M 0 ${yLow} C 55 ${yLow}, 80 ${yMid}, 120 ${yMid} C 160 ${yMid}, 185 ${yHigh}, 240 ${yHigh}`;
                      return (
                        <>
                          <path d={`${path} L 240 80 L 0 80 Z`} fill="rgba(245, 158, 11, 0.14)" />
                          <path d={path} fill="none" stroke="#F59E0B" strokeWidth="2" />
                        </>
                      );
                    })()}
                  </svg>
                </div>

                <div className="space-y-2">
                  {[
                    { label: 'Low 120Hz', key: 'eqLow' as const },
                    { label: 'Mid 1.1kHz', key: 'eqMid' as const },
                    { label: 'High 6.5kHz', key: 'eqHigh' as const },
                  ].map((band) => (
                    <div key={band.key}>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-400">{band.label}</span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {fx[band.key] > 0 ? `+${fx[band.key].toFixed(1)}` : fx[band.key].toFixed(1)} dB
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={fx[band.key]}
                        onChange={(e) => onUpdateFx({ [band.key]: parseFloat(e.target.value) })}
                        className="w-full accent-amber-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* LCD Bottom Navigation Tabs */}
        <div className="grid grid-cols-5 bg-[#070A10] border-t border-slate-800/80">
          {(
            [
              { id: 'performance', label: 'Performance', icon: Layers },
              { id: 'engine', label: 'Sound Engine', icon: Sliders },
              { id: 'patches', label: 'Patch Bank', icon: Music },
              { id: 'sequencer', label: 'Arp & Seq', icon: Sparkles },
              { id: 'effects', label: 'Master FX', icon: Waves },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium border-r last:border-r-0 border-slate-800/60 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#121C2B] text-amber-300 border-t-2 border-t-amber-400'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#0D131D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
