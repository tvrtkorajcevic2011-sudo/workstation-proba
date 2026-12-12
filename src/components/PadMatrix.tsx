import React, { useState } from 'react';
import { DRUM_PADS } from '../data/workstationData';
import { DrumPadDef } from '../types/workstation';

interface PadMatrixProps {
  onPadHit: (pad: DrumPadDef) => void;
  onPadRelease: (pad: DrumPadDef) => void;
}

export const PadMatrix: React.FC<PadMatrixProps> = ({ onPadHit, onPadRelease }) => {
  const [activePads, setActivePads] = useState<Record<number, boolean>>({});

  const pressPad = (pad: DrumPadDef) => {
    setActivePads((prev) => ({ ...prev, [pad.id]: true }));
    onPadHit(pad);
  };

  const releasePad = (pad: DrumPadDef) => {
    setActivePads((prev) => {
      if (!prev[pad.id]) return prev;
      const next = { ...prev };
      delete next[pad.id];
      return next;
    });
    onPadRelease(pad);
  };

  return (
    <div className="grid grid-cols-4 gap-1.5">
      {DRUM_PADS.map((pad) => {
        const isHit = !!activePads[pad.id];
        return (
          <button
            key={pad.id}
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              pressPad(pad);
            }}
            onPointerUp={(e) => {
              e.currentTarget.releasePointerCapture(e.pointerId);
              releasePad(pad);
            }}
            onPointerCancel={() => releasePad(pad)}
            className="hw-btn relative h-12 rounded-md border text-left p-1.5 flex flex-col justify-between select-none touch-none transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            style={{
              backgroundColor: isHit ? `${pad.color}28` : '#141922',
              borderColor: isHit ? pad.color : '#262F3F',
              boxShadow: isHit
                ? `inset 0 0 12px ${pad.color}40, 0 0 8px ${pad.color}30`
                : 'inset 0 1px 0 rgba(255,255,255,0.04)',
            }}
          >
            <div className="flex items-center justify-between w-full">
              <span className="font-mono text-[9px] text-slate-400 tabular-nums">
                {pad.subLabel}
              </span>
              <span
                className="w-2.5 h-1 rounded-xs"
                style={{
                  backgroundColor: isHit ? pad.color : `${pad.color}55`,
                }}
              />
            </div>
            <span className="font-display text-[10px] font-semibold text-slate-100 truncate w-full">
              {pad.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
