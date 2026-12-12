import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { audioEngine } from './audio/WorkstationAudioEngine';
import { HardwareFader } from './components/HardwareFader';
import { PadMatrix } from './components/PadMatrix';
import { PianoKeyboard } from './components/PianoKeyboard';
import { RotaryKnob } from './components/RotaryKnob';
import { TouchscreenDisplay } from './components/TouchscreenDisplay';
import { FACTORY_PATCHES, FACTORY_PERFORMANCES } from './data/workstationData';
import {
  ArpMode,
  DrumPadDef,
  MasterFxConfig,
  PartConfig,
  PatchCategory,
  PatchPreset,
  ScreenTab,
  SequencerPattern,
  SynthParams,
} from './types/workstation';

const KEY_TO_SEMITONE: Record<string, number> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
  ';': 16,
};

const SYNTH_OFFSETS = [0, 3, 5, 7, 10, 12, 15];

function loadStoredPatches(): PatchPreset[] {
  try {
    const rawUser = localStorage.getItem('vanguard_m8x_user_patches');
    const rawFavs = localStorage.getItem('vanguard_m8x_favorites');
    const userPatches: PatchPreset[] = rawUser ? JSON.parse(rawUser) : [];
    const favIds: string[] = rawFavs ? JSON.parse(rawFavs) : [];
    const merged = [...FACTORY_PATCHES, ...userPatches];
    if (favIds.length > 0) {
      return merged.map((p) => ({
        ...p,
        favorite: favIds.includes(p.id),
      }));
    }
    return merged;
  } catch {
    return FACTORY_PATCHES;
  }
}

export default function App() {
  const initialPerf = FACTORY_PERFORMANCES[0];

  const [currentPerfId, setCurrentPerfId] = useState<string>(initialPerf.id);
  const [parts, setParts] = useState<PartConfig[]>(() =>
    initialPerf.parts.map((p) => ({ ...p, params: { ...p.params } }))
  );
  const [fx, setFx] = useState<MasterFxConfig>(() => ({ ...initialPerf.fx }));
  const [scenes, setScenes] = useState(() => initialPerf.scenes.map((s) => ({ ...s })));
  const [activeSceneId, setActiveSceneId] = useState<number>(1);
  const [selectedPartIndex, setSelectedPartIndex] = useState<number>(0);

  const [activeTab, setActiveTab] = useState<ScreenTab>('performance');
  const [patches, setPatches] = useState<PatchPreset[]>(loadStoredPatches);

  // Global Hardware Controls
  const [masterVol, setMasterVol] = useState<number>(0.82);
  const [superKnob, setSuperKnob] = useState<number>(initialPerf.scenes[0].superKnob);
  const [cutoffOffset, setCutoffOffset] = useState<number>(initialPerf.scenes[0].cutoffOffset);
  const [pitchBend, setPitchBend] = useState<number>(0);
  const [modWheel, setModWheel] = useState<number>(0.15);
  const [baseOctave, setBaseOctave] = useState<number>(3);
  const [sustainHeld, setSustainHeld] = useState<boolean>(false);
  const [chordMemory, setChordMemory] = useState<boolean>(false);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [showKeyHelp, setShowKeyHelp] = useState<boolean>(false);

  // Arpeggiator & Sequencer State
  const [bpm, setBpm] = useState<number>(initialPerf.bpm);
  const [swing, setSwing] = useState<number>(0.05);
  const [arpEnabled, setArpEnabled] = useState<boolean>(false);
  const [arpLatch, setArpLatch] = useState<boolean>(false);
  const [arpMode, setArpMode] = useState<ArpMode>('up');
  const [arpRate, setArpRate] = useState<'1/4' | '1/8' | '1/16' | '1/8t'>('1/16');
  const [arpGate, setArpGate] = useState<number>(0.65);
  const [arpOctaves, setArpOctaves] = useState<1 | 2 | 3>(2);
  const [seqPlaying, setSeqPlaying] = useState<boolean>(false);
  const [seqStep, setSeqStep] = useState<number>(0);
  const [metronomeOn, setMetronomeOn] = useState<boolean>(false);
  const [sequencer, setSequencer] = useState<SequencerPattern>(() => ({
    kick: [...initialPerf.sequencer.kick],
    snare: [...initialPerf.sequencer.snare],
    hat: [...initialPerf.sequencer.hat],
    perc: [...initialPerf.sequencer.perc],
    synthSteps: initialPerf.sequencer.synthSteps.map((s) => ({ ...s })),
  }));

  // Refs for real-time audio clock callbacks
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const superKnobRef = useRef(superKnob);
  superKnobRef.current = superKnob;
  const cutoffOffsetRef = useRef(cutoffOffset);
  cutoffOffsetRef.current = cutoffOffset;
  const heldPhysicalNotesRef = useRef<Set<number>>(new Set());
  const latchedNotesRef = useRef<number[]>([]);
  const arpStepCounterRef = useRef<number>(0);
  const tapTimesRef = useRef<number[]>([]);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) ?? scenes[0],
    [scenes, activeSceneId]
  );

  // Sync FX & Master Volume to AudioEngine
  useEffect(() => {
    audioEngine.setMasterVolume(masterVol);
  }, [masterVol]);

  useEffect(() => {
    audioEngine.updateMasterFx(fx);
  }, [fx]);

  useEffect(() => {
    audioEngine.setPitchBend(pitchBend);
  }, [pitchBend]);

  useEffect(() => {
    audioEngine.setModWheel(modWheel);
  }, [modWheel]);

  useEffect(() => {
    audioEngine.setSustain(sustainHeld);
  }, [sustainHeld]);

  // Persist user patches & favorites
  useEffect(() => {
    try {
      const userOnly = patches.filter((p) => p.isUser);
      const favIds = patches.filter((p) => p.favorite).map((p) => p.id);
      localStorage.setItem('vanguard_m8x_user_patches', JSON.stringify(userOnly));
      localStorage.setItem('vanguard_m8x_favorites', JSON.stringify(favIds));
    } catch {
      // ignore storage quota errors
    }
  }, [patches]);

  const triggerSingleNoteOn = useCallback((midi: number, vel = 0.85) => {
    audioEngine.noteOn(
      midi,
      vel,
      partsRef.current,
      superKnobRef.current,
      cutoffOffsetRef.current
    );
    setActiveNotes((prev) => {
      const next = new Set(prev);
      next.add(midi);
      return next;
    });
  }, []);

  const triggerSingleNoteOff = useCallback((midi: number) => {
    audioEngine.noteOff(midi);
    setActiveNotes((prev) => {
      if (!prev.has(midi)) return prev;
      const next = new Set(prev);
      next.delete(midi);
      return next;
    });
  }, []);

  const handleNoteOn = useCallback(
    (midi: number) => {
      const notesToTrigger = chordMemory ? [midi, midi + 4, midi + 7, midi + 11] : [midi];
      notesToTrigger.forEach((n) => heldPhysicalNotesRef.current.add(n));

      if (arpEnabled) {
        latchedNotesRef.current = Array.from(heldPhysicalNotesRef.current).sort((a, b) => a - b);
        setActiveNotes(new Set(notesToTrigger));
        return;
      }

      notesToTrigger.forEach((n) => triggerSingleNoteOn(n, 0.88));
    },
    [arpEnabled, chordMemory, triggerSingleNoteOn]
  );

  const handleNoteOff = useCallback(
    (midi: number) => {
      const notesToRelease = chordMemory ? [midi, midi + 4, midi + 7, midi + 11] : [midi];
      notesToRelease.forEach((n) => heldPhysicalNotesRef.current.delete(n));

      if (arpEnabled) {
        if (!arpLatch) {
          latchedNotesRef.current = Array.from(heldPhysicalNotesRef.current).sort((a, b) => a - b);
        }
        if (heldPhysicalNotesRef.current.size === 0 && !arpLatch) {
          setActiveNotes(new Set());
        }
        return;
      }

      notesToRelease.forEach((n) => triggerSingleNoteOff(n));
    },
    [arpEnabled, arpLatch, chordMemory, triggerSingleNoteOff]
  );

  // Switch Performance
  const handleSelectPerformance = useCallback((perfId: string) => {
    const perf = FACTORY_PERFORMANCES.find((p) => p.id === perfId);
    if (!perf) return;
    audioEngine.panicAllNotesOff();
    setActiveNotes(new Set());
    setCurrentPerfId(perf.id);
    setParts(perf.parts.map((p) => ({ ...p, params: { ...p.params } })));
    setFx({ ...perf.fx });
    audioEngine.rebuildReverbImpulse(perf.fx.reverbDecay);
    setScenes(perf.scenes.map((s) => ({ ...s })));
    setActiveSceneId(1);
    setSuperKnob(perf.scenes[0].superKnob);
    setCutoffOffset(perf.scenes[0].cutoffOffset);
    setArpEnabled(perf.scenes[0].arpActive);
    setBpm(perf.bpm);
    setSequencer({
      kick: [...perf.sequencer.kick],
      snare: [...perf.sequencer.snare],
      hat: [...perf.sequencer.hat],
      perc: [...perf.sequencer.perc],
      synthSteps: perf.sequencer.synthSteps.map((s) => ({ ...s })),
    });
    setSelectedPartIndex(0);
  }, []);

  // Recall Scene Snapshot (1..8)
  const handleRecallScene = useCallback(
    (sceneId: number) => {
      const sc = scenes.find((s) => s.id === sceneId);
      if (!sc) return;
      setActiveSceneId(sceneId);
      setSuperKnob(sc.superKnob);
      setCutoffOffset(sc.cutoffOffset);
      setArpEnabled(sc.arpActive);
      setParts((prev) =>
        prev.map((part, i) => ({
          ...part,
          enabled: sc.partEnabled[i] ?? part.enabled,
        }))
      );
    },
    [scenes]
  );

  // Update Part helpers
  const handleUpdatePart = useCallback((idx: number, updates: Partial<PartConfig>) => {
    setParts((prev) => prev.map((p, i) => (i === idx ? { ...p, ...updates } : p)));
  }, []);

  const handleUpdatePartParams = useCallback((idx: number, paramUpdates: Partial<SynthParams>) => {
    setParts((prev) =>
      prev.map((p, i) =>
        i === idx ? { ...p, params: { ...p.params, ...paramUpdates } } : p
      )
    );
  }, []);

  // Assign Patch to Selected Part
  const handleAssignPatchToSelectedPart = useCallback((patch: PatchPreset) => {
    setParts((prev) =>
      prev.map((p, i) =>
        i === selectedPartIndex
          ? {
              ...p,
              patchId: patch.id,
              name: patch.name,
              category: patch.category,
              engine: patch.engine,
              enabled: true,
              muted: false,
              params: { ...patch.params },
            }
          : p
      )
    );
  }, [selectedPartIndex]);

  const handleTogglePatchFavorite = useCallback((patchId: string) => {
    setPatches((prev) =>
      prev.map((p) => (p.id === patchId ? { ...p, favorite: !p.favorite } : p))
    );
  }, []);

  const handleSaveUserPatch = useCallback(
    (name: string, category: PatchCategory) => {
      const src = parts[selectedPartIndex];
      const userCount = patches.filter((p) => p.isUser).length + 1;
      const newPatch: PatchPreset = {
        id: `user-${Date.now()}`,
        number: `U${String(userCount).padStart(2, '0')}`,
        name,
        category,
        engine: src.engine,
        favorite: true,
        isUser: true,
        params: { ...src.params },
      };
      setPatches((prev) => [newPatch, ...prev]);
      handleUpdatePart(selectedPartIndex, {
        patchId: newPatch.id,
        name: newPatch.name,
        category: newPatch.category,
      });
    },
    [handleUpdatePart, parts, patches, selectedPartIndex]
  );

  // Audition Chord button
  const handleAuditionChord = useCallback(() => {
    audioEngine.ensureContext();
    const chord = [48, 55, 60, 64, 67, 71]; // lush Cmaj9
    chord.forEach((n, idx) => {
      setTimeout(() => {
        triggerSingleNoteOn(n, 0.78);
      }, idx * 28);
      setTimeout(() => {
        triggerSingleNoteOff(n);
      }, 1150 + idx * 20);
    });
  }, [triggerSingleNoteOff, triggerSingleNoteOn]);

  // 16-Step Sequencer Clock
  useEffect(() => {
    if (!seqPlaying) return;
    const stepMs = (60 / bpm / 4) * 1000;
    let stepIdx = 0;

    const tick = () => {
      const current = stepIdx % 16;
      setSeqStep(current);

      if (metronomeOn && current % 4 === 0) {
        audioEngine.triggerMetronome(current === 0);
      }
      if (sequencer.kick[current]) audioEngine.triggerDrum('kick', 0.92);
      if (sequencer.snare[current]) audioEngine.triggerDrum('snare', 0.8);
      if (sequencer.hat[current]) audioEngine.triggerDrum('closedHat', 0.52);
      if (sequencer.perc[current]) audioEngine.triggerDrum('rim', 0.58);

      const synthStep = sequencer.synthSteps[current];
      if (synthStep?.active) {
        const note = 36 + synthStep.noteOffset;
        const vel = synthStep.accent ? 0.95 : 0.68;
        audioEngine.noteOn(note, vel, partsRef.current, superKnobRef.current, cutoffOffsetRef.current);
        setTimeout(() => audioEngine.noteOff(note), stepMs * 0.72);
      }

      stepIdx = (stepIdx + 1) % 16;
    };

    tick();
    const id = window.setInterval(tick, stepMs);
    return () => window.clearInterval(id);
  }, [bpm, metronomeOn, seqPlaying, sequencer]);

  // Arpeggiator Clock
  useEffect(() => {
    if (!arpEnabled) {
      arpStepCounterRef.current = 0;
      return;
    }

    const rateMultiplier =
      arpRate === '1/4' ? 1 : arpRate === '1/8' ? 0.5 : arpRate === '1/8t' ? 1 / 3 : 0.25;
    const stepMs = (60 / bpm) * rateMultiplier * 1000;

    const id = window.setInterval(() => {
      const baseNotes = latchedNotesRef.current;
      if (baseNotes.length === 0) return;

      // Expand octaves
      const expanded: number[] = [];
      for (let o = 0; o < arpOctaves; o++) {
        baseNotes.forEach((n) => expanded.push(n + o * 12));
      }

      const step = arpStepCounterRef.current++;
      if (arpMode === 'chord') {
        baseNotes.forEach((n) => {
          triggerSingleNoteOn(n, 0.8);
          setTimeout(() => triggerSingleNoteOff(n), stepMs * arpGate);
        });
        return;
      }

      let note = expanded[0];
      if (arpMode === 'up') {
        note = expanded[step % expanded.length];
      } else if (arpMode === 'down') {
        const rev = [...expanded].reverse();
        note = rev[step % rev.length];
      } else if (arpMode === 'updown') {
        const upDown = expanded.length > 1 ? [...expanded, ...expanded.slice(1, -1).reverse()] : expanded;
        note = upDown[step % upDown.length];
      } else if (arpMode === 'random') {
        note = expanded[Math.floor(Math.random() * expanded.length)];
      }

      triggerSingleNoteOn(note, 0.82);
      setTimeout(() => triggerSingleNoteOff(note), Math.max(40, stepMs * arpGate));
    }, stepMs);

    return () => window.clearInterval(id);
  }, [arpEnabled, arpGate, arpMode, arpOctaves, arpRate, bpm, triggerSingleNoteOff, triggerSingleNoteOn]);

  // Computer QWERTY Keyboard Playback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        setSustainHeld(true);
        return;
      }
      if (key === 'z') {
        setBaseOctave((o) => Math.max(1, o - 1));
        return;
      }
      if (key === 'x') {
        setBaseOctave((o) => Math.min(5, o + 1));
        return;
      }
      if (key in KEY_TO_SEMITONE) {
        const midi = (baseOctave + 1) * 12 + KEY_TO_SEMITONE[key];
        handleNoteOn(midi);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === ' ') {
        setSustainHeld(false);
        return;
      }
      if (key in KEY_TO_SEMITONE) {
        const midi = (baseOctave + 1) * 12 + KEY_TO_SEMITONE[key];
        handleNoteOff(midi);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [baseOctave, handleNoteOff, handleNoteOn]);

  // Tap Tempo
  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2200);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      const nextBpm = Math.round(Math.max(60, Math.min(180, 60000 / avgMs)));
      setBpm(nextBpm);
    }
  };

  // Drum/Chord Pad Triggers
  const handlePadHit = (pad: DrumPadDef) => {
    if (pad.type === 'chord' && pad.chordNotes) {
      pad.chordNotes.forEach((n) => triggerSingleNoteOn(n, 0.85));
    } else if (pad.type !== 'chord') {
      audioEngine.triggerDrum(pad.type, 0.9);
    }
  };

  const handlePadRelease = (pad: DrumPadDef) => {
    if (pad.type === 'chord' && pad.chordNotes) {
      pad.chordNotes.forEach((n) => triggerSingleNoteOff(n));
    }
  };

  const selectedPart = parts[selectedPartIndex] ?? parts[0];
  const cutoffNorm = Math.max(
    0,
    Math.min(1, Math.log(selectedPart.params.cutoff / 80) / Math.log(200))
  );
  const resNorm = Math.max(0, Math.min(1, (selectedPart.params.resonance - 0.5) / 15.5));
  const attackNorm = Math.max(0, Math.min(1, selectedPart.params.attack / 1.5));
  const releaseNorm = Math.max(0, Math.min(1, selectedPart.params.release / 2.5));

  return (
    <div className="min-h-screen bg-[#07090D] text-slate-100 flex flex-col items-center justify-center p-2 sm:p-4 lg:p-6">
      {/* Main Flagship Hardware Chassis */}
      <div className="w-full max-w-[1440px] chassis-surface rounded-2xl border border-slate-800/90 shadow-2xl overflow-hidden flex flex-col">
        {/* Hardware Nameplate & Quick Utility Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-b border-slate-800/90 bg-[#0D1016]">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap">
              VANGUARD M8X
            </h1>
            <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">
              88-Key Flagship Synthesizer Workstation
            </span>
          </div>

          {/* Quick Performance Bank Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {FACTORY_PERFORMANCES.map((perf) => {
              const active = perf.id === currentPerfId;
              return (
                <button
                  key={perf.id}
                  type="button"
                  onClick={() => handleSelectPerformance(perf.id)}
                  className={`hw-btn px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#141922] border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {perf.bankCode} · {perf.name.split(' ')[0]}
                </button>
              );
            })}
          </div>

          {/* Primary Actions */}
          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={handleAuditionChord}
              className="hw-btn flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Audition
            </button>
            <button
              type="button"
              onClick={() => {
                audioEngine.panicAllNotesOff();
                setActiveNotes(new Set());
                setSeqPlaying(false);
                setArpEnabled(false);
              }}
              className="hw-btn flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#161B24] border border-slate-700 text-xs text-slate-300 hover:border-slate-500 whitespace-nowrap"
              title="All Notes Off (Panic)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Panic
            </button>
            <button
              type="button"
              onClick={() => setShowKeyHelp((v) => !v)}
              className={`hw-btn flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs whitespace-nowrap ${
                showKeyHelp
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-[#161B24] border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
              title="Computer Keyboard Controls"
            >
              <Keyboard className="w-3.5 h-3.5" />
              Keys
            </button>

            {showKeyHelp && (
              <div className="absolute right-0 top-10 z-30 w-72 rounded-lg bg-[#111620] border border-slate-700 p-3 shadow-xl text-xs text-slate-300 space-y-1.5">
                <div className="font-semibold text-slate-100">QWERTY Keyboard Mapping</div>
                <div className="font-mono text-[11px] text-sky-300">
                  White Keys: A S D F G H J K L ;
                </div>
                <div className="font-mono text-[11px] text-amber-300">
                  Black Keys: W E · T Y U · O P
                </div>
                <div className="text-[11px] text-slate-400">
                  Z / X shifts octave · Hold Spacebar for Sustain pedal · Drag mouse across keys for glissando.
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Upper Console Deck: Left Wing + Center Touchscreen + Right Wing */}
        <div className="grid grid-cols-12 gap-4 p-4 items-stretch">
          {/* LEFT WING: Master Volume, Super Knob, 4 Tone Encoders, 8 Scene Buttons */}
          <aside className="col-span-12 xl:col-span-3 bg-[#10141C] border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between gap-3">
            {/* Master Vol + Super Knob */}
            <div className="flex items-center justify-around bg-[#0B0E14] border border-slate-800/70 rounded-lg py-2.5 px-2">
              <RotaryKnob
                label="Master Vol"
                value={masterVol}
                displayValue={`${Math.round(masterVol * 100)}%`}
                defaultValue={0.82}
                size="md"
                accentColor="#38BDF8"
                onChange={setMasterVol}
              />
              <RotaryKnob
                label="Super Knob"
                value={superKnob}
                displayValue={`${Math.round(superKnob * 100)}%`}
                defaultValue={0.3}
                size="lg"
                accentColor="#F59E0B"
                onChange={setSuperKnob}
              />
            </div>

            {/* 4 Live Sound Shaping Encoders */}
            <div className="bg-[#0B0E14] border border-slate-800/70 rounded-lg p-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-slate-300">
                  Quick Edit · Part {selectedPart.id}
                </span>
                <span className="font-mono text-[10px] text-amber-400">{selectedPart.engine}</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <RotaryKnob
                  label="Cutoff"
                  value={cutoffNorm}
                  displayValue={`${selectedPart.params.cutoff}`}
                  defaultValue={0.65}
                  size="sm"
                  accentColor="#38BDF8"
                  onChange={(norm) =>
                    handleUpdatePartParams(selectedPartIndex, {
                      cutoff: Math.round(80 * Math.pow(200, norm)),
                    })
                  }
                />
                <RotaryKnob
                  label="Reson"
                  value={resNorm}
                  displayValue={selectedPart.params.resonance.toFixed(1)}
                  defaultValue={0.15}
                  size="sm"
                  accentColor="#38BDF8"
                  onChange={(norm) =>
                    handleUpdatePartParams(selectedPartIndex, {
                      resonance: Number((0.5 + norm * 15.5).toFixed(1)),
                    })
                  }
                />
                <RotaryKnob
                  label="Attack"
                  value={attackNorm}
                  displayValue={`${selectedPart.params.attack.toFixed(2)}s`}
                  defaultValue={0.02}
                  size="sm"
                  accentColor="#F59E0B"
                  onChange={(norm) =>
                    handleUpdatePartParams(selectedPartIndex, {
                      attack: Number(Math.max(0.004, norm * 1.5).toFixed(3)),
                    })
                  }
                />
                <RotaryKnob
                  label="Release"
                  value={releaseNorm}
                  displayValue={`${selectedPart.params.release.toFixed(2)}s`}
                  defaultValue={0.25}
                  size="sm"
                  accentColor="#F59E0B"
                  onChange={(norm) =>
                    handleUpdatePartParams(selectedPartIndex, {
                      release: Number(Math.max(0.04, norm * 2.5).toFixed(2)),
                    })
                  }
                />
              </div>
            </div>

            {/* 8 Illuminated Scene Recall Buttons */}
            <div className="bg-[#0B0E14] border border-slate-800/70 rounded-lg p-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-slate-300">Scene Memory</span>
                <span className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                  {activeScene.name}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {scenes.map((sc) => {
                  const isActive = sc.id === activeSceneId;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleRecallScene(sc.id)}
                      className={`hw-btn py-2 px-1 rounded border text-center transition-colors ${
                        isActive
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#131822] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                      title={`Recall Scene ${sc.id}: ${sc.name}`}
                    >
                      <div className="font-mono text-xs font-semibold tabular-nums">{sc.id}</div>
                      <div className="text-[9px] truncate mt-0.5 px-0.5">{sc.name.split(' ')[0]}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* CENTER STAGE: 10.1" Flagship Workstation Touchscreen Replica */}
          <main className="col-span-12 xl:col-span-6 flex flex-col justify-center">
            <TouchscreenDisplay
              activeTab={activeTab}
              onTabChange={setActiveTab}
              performances={FACTORY_PERFORMANCES}
              currentPerfId={currentPerfId}
              onSelectPerformance={handleSelectPerformance}
              parts={parts}
              selectedPartIndex={selectedPartIndex}
              onSelectPartIndex={setSelectedPartIndex}
              onUpdatePart={handleUpdatePart}
              onUpdatePartParams={handleUpdatePartParams}
              activeScene={activeScene}
              superKnob={superKnob}
              bpm={bpm}
              onBpmChange={setBpm}
              baseOctave={baseOctave}
              patches={patches}
              onAssignPatchToSelectedPart={handleAssignPatchToSelectedPart}
              onTogglePatchFavorite={handleTogglePatchFavorite}
              onSaveUserPatch={handleSaveUserPatch}
              onAuditionChord={handleAuditionChord}
              arpEnabled={arpEnabled}
              arpLatch={arpLatch}
              arpMode={arpMode}
              arpRate={arpRate}
              arpGate={arpGate}
              arpOctaves={arpOctaves}
              onArpChange={(u) => {
                if (u.arpEnabled !== undefined) {
                  setArpEnabled(u.arpEnabled);
                  if (!u.arpEnabled) latchedNotesRef.current = [];
                }
                if (u.arpLatch !== undefined) setArpLatch(u.arpLatch);
                if (u.arpMode !== undefined) setArpMode(u.arpMode);
                if (u.arpRate !== undefined) setArpRate(u.arpRate);
                if (u.arpGate !== undefined) setArpGate(u.arpGate);
                if (u.arpOctaves !== undefined) setArpOctaves(u.arpOctaves);
              }}
              seqPlaying={seqPlaying}
              seqStep={seqStep}
              swing={swing}
              onSwingChange={setSwing}
              onToggleSeqPlay={() => {
                audioEngine.ensureContext();
                setSeqPlaying((p) => !p);
              }}
              sequencer={sequencer}
              onToggleSeqDrum={(lane, step) => {
                setSequencer((prev) => ({
                  ...prev,
                  [lane]: prev[lane].map((v, i) => (i === step ? !v : v)),
                }));
              }}
              onToggleSeqSynth={(step) => {
                setSequencer((prev) => ({
                  ...prev,
                  synthSteps: prev.synthSteps.map((s, i) =>
                    i === step ? { ...s, active: !s.active } : s
                  ),
                }));
              }}
              onCycleSeqSynthNote={(step) => {
                setSequencer((prev) => ({
                  ...prev,
                  synthSteps: prev.synthSteps.map((s, i) => {
                    if (i !== step) return s;
                    const idx = SYNTH_OFFSETS.indexOf(s.noteOffset);
                    const nextOffset = SYNTH_OFFSETS[(idx + 1) % SYNTH_OFFSETS.length];
                    return { ...s, active: true, noteOffset: nextOffset };
                  }),
                }));
              }}
              onClearSequencer={() => {
                setSequencer({
                  kick: Array(16).fill(false),
                  snare: Array(16).fill(false),
                  hat: Array(16).fill(false),
                  perc: Array(16).fill(false),
                  synthSteps: Array.from({ length: 16 }, () => ({
                    active: false,
                    noteOffset: 0,
                    accent: false,
                  })),
                });
              }}
              onRandomizeSequencer={() => {
                setSequencer({
                  kick: Array.from({ length: 16 }, (_, i) => i % 4 === 0 || Math.random() < 0.14),
                  snare: Array.from({ length: 16 }, (_, i) => i === 4 || i === 12 || Math.random() < 0.08),
                  hat: Array.from({ length: 16 }, (_, i) => i % 2 === 0 || Math.random() < 0.35),
                  perc: Array.from({ length: 16 }, () => Math.random() < 0.2),
                  synthSteps: Array.from({ length: 16 }, (_, i) => ({
                    active: i % 2 === 0 || Math.random() < 0.35,
                    noteOffset: SYNTH_OFFSETS[Math.floor(Math.random() * SYNTH_OFFSETS.length)],
                    accent: i % 4 === 0,
                  })),
                });
              }}
              fx={fx}
              onUpdateFx={(updates) => setFx((prev) => ({ ...prev, ...updates }))}
            />
          </main>

          {/* RIGHT WING: 8 Channel Faders + Transport + 4x4 Drum/Chord Pads */}
          <aside className="col-span-12 xl:col-span-3 bg-[#10141C] border border-slate-800/80 rounded-xl p-3 flex flex-col justify-between gap-3">
            {/* 8 Motorized-Style Part Faders */}
            <div className="bg-[#0B0E14] border border-slate-800/70 rounded-lg p-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-medium text-slate-300">8-Part Mixer Faders</span>
                <span className="font-mono text-[10px] text-slate-400">
                  Sel: P{selectedPart.id}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-0.5">
                {parts.map((part, idx) => (
                  <HardwareFader
                    key={part.id}
                    partNumber={part.id}
                    label={part.name}
                    value={part.volume}
                    active={part.enabled}
                    muted={part.muted}
                    selected={idx === selectedPartIndex}
                    color={part.color}
                    onChange={(val) => handleUpdatePart(idx, { volume: val })}
                    onSelect={() => setSelectedPartIndex(idx)}
                    onToggleMute={() => handleUpdatePart(idx, { muted: !part.muted })}
                  />
                ))}
              </div>
            </div>

            {/* Hardware Transport Strip */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  audioEngine.ensureContext();
                  setSeqPlaying((p) => !p);
                }}
                className={`hw-btn py-1.5 rounded border text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap ${
                  seqPlaying
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-[#131822] border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                {seqPlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {seqPlaying ? 'STOP' : 'PLAY'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !arpEnabled;
                  setArpEnabled(next);
                  if (!next) latchedNotesRef.current = [];
                }}
                className={`hw-btn py-1.5 rounded border text-[11px] font-mono whitespace-nowrap ${
                  arpEnabled
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#131822] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                ARP
              </button>

              <button
                type="button"
                onClick={() => setMetronomeOn((m) => !m)}
                className={`hw-btn py-1.5 rounded border text-[11px] font-mono whitespace-nowrap ${
                  metronomeOn
                    ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                    : 'bg-[#131822] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                CLICK
              </button>

              <button
                type="button"
                onClick={handleTapTempo}
                className="hw-btn py-1.5 rounded border bg-[#131822] border-slate-800 text-[11px] font-mono text-slate-300 hover:border-slate-600 whitespace-nowrap"
                title="Tap repeatedly to set tempo"
              >
                TAP
              </button>
            </div>

            {/* 4x4 Drum & Chord Pads */}
            <div className="bg-[#0B0E14] border border-slate-800/70 rounded-lg p-2">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-slate-300">Drums & Chord Pads</span>
                <span className="font-mono text-[10px] text-slate-500">16 Velocity Pads</span>
              </div>
              <PadMatrix onPadHit={handlePadHit} onPadRelease={handlePadRelease} />
            </div>
          </aside>
        </div>

        {/* Lower Console Deck: Playable 49-Key Bed & Pitch/Mod Wheels */}
        <PianoKeyboard
          baseOctave={baseOctave}
          activeNotes={activeNotes}
          parts={parts}
          sustainHeld={sustainHeld}
          chordMemory={chordMemory}
          pitchBend={pitchBend}
          modWheel={modWheel}
          onPitchBendChange={setPitchBend}
          onModWheelChange={setModWheel}
          onNoteOn={handleNoteOn}
          onNoteOff={handleNoteOff}
          onToggleSustain={() => setSustainHeld((s) => !s)}
          onToggleChordMemory={() => setChordMemory((c) => !c)}
          onShiftOctave={(delta) => setBaseOctave((o) => Math.max(1, Math.min(5, o + delta)))}
        />
      </div>
    </div>
  );
}
