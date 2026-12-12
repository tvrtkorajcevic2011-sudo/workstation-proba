import React, { useRef, useState } from 'react';
import { PartConfig } from '../types/workstation';

interface PianoKeyboardProps {
  baseOctave: number; // default 3 -> C3 (MIDI 48)
  activeNotes: Set<number>;
  parts: PartConfig[];
  sustainHeld: boolean;
  chordMemory: boolean;
  pitchBend: number; // -2..+2 semitones
  modWheel: number; // 0..1
  onPitchBendChange: (val: number) => void;
  onModWheelChange: (val: number) => void;
  onNoteOn: (midi: number) => void;
  onNoteOff: (midi: number) => void;
  onToggleSustain: () => void;
  onToggleChordMemory: () => void;
  onShiftOctave: (delta: number) => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

// QWERTY labels mapped relative to baseOctave C (MIDI 48 when baseOctave=3)
const QWERTY_MAP: Record<number, string> = {
  0: 'A',
  1: 'W',
  2: 'S',
  3: 'E',
  4: 'D',
  5: 'F',
  6: 'T',
  7: 'G',
  8: 'Y',
  9: 'H',
  10: 'U',
  11: 'J',
  12: 'K',
  13: 'O',
  14: 'L',
  15: 'P',
  16: ';',
};

export const PianoKeyboard: React.FC<PianoKeyboardProps> = ({
  baseOctave,
  activeNotes,
  parts,
  sustainHeld,
  chordMemory,
  pitchBend,
  modWheel,
  onPitchBendChange,
  onModWheelChange,
  onNoteOn,
  onNoteOff,
  onToggleSustain,
  onToggleChordMemory,
  onShiftOctave,
}) => {
  // Display 3.5 octaves (41 keys: C2..E5 shifted by baseOctave - 1, or fixed comfortable range C2..C6 = 49 keys!)
  const startMidi = 36; // C2
  const totalKeys = 49; // C2 to C6 (4 octaves + top C)
  const keys = Array.from({ length: totalKeys }, (_, i) => startMidi + i);
  const whiteKeys = keys.filter((m) => !IS_BLACK[m % 12]);
  const blackKeys = keys.filter((m) => IS_BLACK[m % 12]);

  const pointerDownRef = useRef(false);
  const lastGlissNoteRef = useRef<number | null>(null);
  const [pbDragging, setPbDragging] = useState(false);
  const pbRef = useRef<HTMLDivElement | null>(null);
  const modRef = useRef<HTMLDivElement | null>(null);
  const modDragging = useRef(false);

  const qwertyBaseMidi = (baseOctave + 1) * 12; // e.g. baseOctave 3 -> C4 (48 is C3, wait: MIDI 48 is C3! (3+1)*12=48)

  const handleKeyDownPointer = (midi: number, e: React.PointerEvent) => {
    e.preventDefault();
    pointerDownRef.current = true;
    lastGlissNoteRef.current = midi;
    onNoteOn(midi);
  };

  const handleKeyEnterPointer = (midi: number) => {
    if (!pointerDownRef.current) return;
    if (lastGlissNoteRef.current !== null && lastGlissNoteRef.current !== midi) {
      onNoteOff(lastGlissNoteRef.current);
    }
    lastGlissNoteRef.current = midi;
    onNoteOn(midi);
  };

  const handleGlobalPointerUp = () => {
    if (pointerDownRef.current && lastGlissNoteRef.current !== null) {
      onNoteOff(lastGlissNoteRef.current);
    }
    pointerDownRef.current = false;
    lastGlissNoteRef.current = null;
  };

  const formatNoteName = (midi: number) => {
    const name = NOTE_NAMES[midi % 12];
    const oct = Math.floor(midi / 12) - 1;
    return `${name}${oct}`;
  };

  // Compute white key index for positioning black keys accurately
  const getWhiteIndexBefore = (midi: number) => {
    let count = 0;
    for (let m = startMidi; m < midi; m++) {
      if (!IS_BLACK[m % 12]) count++;
    }
    return count;
  };

  const activeZones = parts.filter((p) => p.enabled && !p.muted);

  return (
    <div
      className="flex items-stretch gap-3 bg-[#090B0F] border-t border-slate-800/90 px-4 py-3 rounded-b-xl select-none"
      onPointerUp={handleGlobalPointerUp}
      onPointerLeave={handleGlobalPointerUp}
    >
      {/* Left Cheek Block: Pitch Bend & Mod Wheels + Octave/Pedal */}
      <div className="w-36 shrink-0 bg-[#11151C] border border-slate-800/90 rounded-lg p-2.5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          {/* Pitch Bend Wheel */}
          <div className="flex flex-col items-center gap-1 flex-1">
            <div
              ref={pbRef}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setPbDragging(true);
                const rect = e.currentTarget.getBoundingClientRect();
                const norm = 1 - (e.clientY - rect.top) / rect.height;
                onPitchBendChange(Math.max(-2, Math.min(2, (norm - 0.5) * 4)));
              }}
              onPointerMove={(e) => {
                if (!pbDragging || !pbRef.current) return;
                const rect = pbRef.current.getBoundingClientRect();
                const norm = 1 - (e.clientY - rect.top) / rect.height;
                onPitchBendChange(Math.max(-2, Math.min(2, (norm - 0.5) * 4)));
              }}
              onPointerUp={(e) => {
                if (pbDragging) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  setPbDragging(false);
                  onPitchBendChange(0); // Spring return to center
                }
              }}
              className="relative w-8 h-24 rounded bg-[#06080B] border border-slate-700/80 cursor-ns-resize touch-none overflow-hidden flex items-center justify-center"
              title="Pitch Bend (spring return)"
            >
              <div className="absolute inset-x-1 top-1/2 h-px bg-slate-700" />
              <div
                className="absolute inset-x-1 h-4 rounded-xs border border-amber-400/70 bg-gradient-to-b from-slate-600 via-slate-800 to-slate-700 shadow"
                style={{
                  top: `calc(${(0.5 - pitchBend / 4) * 76}% + 4px)`,
                }}
              >
                <div className="w-full h-px bg-amber-400 mt-1.5" />
              </div>
            </div>
            <span className="font-mono text-[9px] text-slate-400">PITCH</span>
          </div>

          {/* Modulation Wheel */}
          <div className="flex flex-col items-center gap-1 flex-1">
            <div
              ref={modRef}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                modDragging.current = true;
                const rect = e.currentTarget.getBoundingClientRect();
                const norm = 1 - (e.clientY - rect.top) / rect.height;
                onModWheelChange(Math.max(0, Math.min(1, norm)));
              }}
              onPointerMove={(e) => {
                if (!modDragging.current || !modRef.current) return;
                const rect = modRef.current.getBoundingClientRect();
                const norm = 1 - (e.clientY - rect.top) / rect.height;
                onModWheelChange(Math.max(0, Math.min(1, norm)));
              }}
              onPointerUp={(e) => {
                if (modDragging.current) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                  modDragging.current = false;
                }
              }}
              className="relative w-8 h-24 rounded bg-[#06080B] border border-slate-700/80 cursor-ns-resize touch-none overflow-hidden flex items-center justify-center"
              title="Modulation Wheel"
            >
              <div
                className="absolute bottom-0 inset-x-0 bg-sky-500/20"
                style={{ height: `${modWheel * 100}%` }}
              />
              <div
                className="absolute inset-x-1 h-4 rounded-xs border border-sky-400/70 bg-gradient-to-b from-slate-600 via-slate-800 to-slate-700 shadow"
                style={{
                  bottom: `calc(${modWheel * 78}% + 3px)`,
                }}
              >
                <div className="w-full h-px bg-sky-400 mt-1.5" />
              </div>
            </div>
            <span className="font-mono text-[9px] text-slate-400">MOD</span>
          </div>
        </div>

        {/* Octave & Pedal Controls */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onShiftOctave(-1)}
            className="hw-btn py-1 rounded bg-[#181D27] border border-slate-700 text-[10px] font-mono text-slate-200 hover:border-slate-500 whitespace-nowrap"
            title="Octave Down (Z)"
          >
            OCT -
          </button>
          <button
            type="button"
            onClick={() => onShiftOctave(1)}
            className="hw-btn py-1 rounded bg-[#181D27] border border-slate-700 text-[10px] font-mono text-slate-200 hover:border-slate-500 whitespace-nowrap"
            title="Octave Up (X)"
          >
            OCT +
          </button>
          <button
            type="button"
            onClick={onToggleSustain}
            className={`hw-btn py-1 rounded border text-[10px] font-mono whitespace-nowrap ${
              sustainHeld
                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                : 'bg-[#181D27] border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
            title="Sustain Pedal (Spacebar)"
          >
            SUST
          </button>
          <button
            type="button"
            onClick={onToggleChordMemory}
            className={`hw-btn py-1 rounded border text-[10px] font-mono whitespace-nowrap ${
              chordMemory
                ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                : 'bg-[#181D27] border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
            title="Chord Memory Voicing (adds maj7/9 harmony)"
          >
            CHORD
          </button>
        </div>
      </div>

      {/* Main Keyboard Bed */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Multi-Zone Split Indicator Strip */}
        <div className="h-3 mb-1.5 rounded bg-[#11151C] border border-slate-800/80 relative overflow-hidden">
          {activeZones.slice(0, 4).map((part, idx) => {
            const lowPct = Math.max(0, ((part.keyLow - startMidi) / totalKeys) * 100);
            const highPct = Math.min(100, ((part.keyHigh - startMidi + 1) / totalKeys) * 100);
            const widthPct = Math.max(0, highPct - lowPct);
            if (widthPct <= 0) return null;
            return (
              <div
                key={part.id}
                className="absolute h-[3px] rounded-full opacity-85"
                style={{
                  left: `${lowPct}%`,
                  width: `${widthPct}%`,
                  top: `${1 + idx * 2}px`,
                  backgroundColor: part.color,
                }}
                title={`Part ${part.id}: ${part.name} (${formatNoteName(part.keyLow)}–${formatNoteName(part.keyHigh)})`}
              />
            );
          })}
        </div>

        {/* Keys Container */}
        <div className="relative h-36 bg-[#07090C] rounded-md border border-slate-800 p-0.5 flex overflow-hidden">
          {/* White Keys */}
          <div className="flex w-full h-full gap-[2px]">
            {whiteKeys.map((midi) => {
              const isPressed = activeNotes.has(midi);
              const rel = midi - qwertyBaseMidi;
              const qwerty = QWERTY_MAP[rel];
              const isC = midi % 12 === 0;
              return (
                <button
                  key={midi}
                  type="button"
                  onPointerDown={(e) => handleKeyDownPointer(midi, e)}
                  onPointerEnter={() => handleKeyEnterPointer(midi)}
                  onPointerUp={() => onNoteOff(midi)}
                  className={`relative flex-1 h-full rounded-b-[4px] border-b-2 transition-transform duration-75 flex flex-col justify-end items-center pb-1.5 touch-none focus-visible:outline-none ${
                    isPressed
                      ? 'bg-gradient-to-b from-amber-100 to-amber-300 border-amber-500 translate-y-[2px]'
                      : 'bg-gradient-to-b from-[#F8FAFC] via-[#F1F5F9] to-[#DCE3EC] border-slate-400 hover:from-white hover:to-slate-200'
                  }`}
                >
                  {qwerty && (
                    <span
                      className={`font-mono text-[9px] font-semibold leading-none mb-0.5 ${
                        isPressed ? 'text-amber-900' : 'text-sky-700'
                      }`}
                    >
                      {qwerty}
                    </span>
                  )}
                  {isC && (
                    <span
                      className={`font-mono text-[9px] leading-none ${
                        isPressed ? 'text-amber-950 font-bold' : 'text-slate-500'
                      }`}
                    >
                      {formatNoteName(midi)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Black Keys Overlay */}
          <div className="pointer-events-none absolute inset-x-0.5 top-0.5 h-[62%]">
            {blackKeys.map((midi) => {
              const whiteIdx = getWhiteIndexBefore(midi);
              const totalWhites = whiteKeys.length;
              const leftPct = ((whiteIdx - 0.34) / totalWhites) * 100;
              const widthPct = (0.68 / totalWhites) * 100;
              const isPressed = activeNotes.has(midi);
              const rel = midi - qwertyBaseMidi;
              const qwerty = QWERTY_MAP[rel];

              return (
                <button
                  key={midi}
                  type="button"
                  onPointerDown={(e) => handleKeyDownPointer(midi, e)}
                  onPointerEnter={() => handleKeyEnterPointer(midi)}
                  onPointerUp={() => onNoteOff(midi)}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`pointer-events-auto absolute top-0 h-full rounded-b-[4px] border border-slate-950 transition-transform duration-75 flex flex-col justify-end items-center pb-1.5 touch-none shadow-md focus-visible:outline-none ${
                    isPressed
                      ? 'bg-gradient-to-b from-amber-600 to-amber-800 translate-y-[2px]'
                      : 'bg-gradient-to-b from-[#2A313D] via-[#171B22] to-[#0D1015] hover:from-[#363E4D]'
                  }`}
                >
                  {qwerty && (
                    <span
                      className={`font-mono text-[8px] font-semibold ${
                        isPressed ? 'text-amber-100' : 'text-sky-400'
                      }`}
                    >
                      {qwerty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
