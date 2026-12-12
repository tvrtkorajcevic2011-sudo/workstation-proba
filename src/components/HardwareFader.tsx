import React, { useCallback, useRef } from 'react';

interface HardwareFaderProps {
  partNumber: number;
  label: string;
  value: number; // 0..1
  active: boolean;
  muted: boolean;
  selected: boolean;
  color: string;
  onChange: (next: number) => void;
  onSelect: () => void;
  onToggleMute: () => void;
}

export const HardwareFader: React.FC<HardwareFaderProps> = ({
  partNumber,
  label,
  value,
  active,
  muted,
  selected,
  color,
  onChange,
  onSelect,
  onToggleMute,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const clamped = Math.max(0, Math.min(1, value));
  const dbValue = clamped <= 0.01 ? '-∞' : `${(20 * Math.log10(clamped)).toFixed(1)}`;

  const updateFromClientY = useCallback(
    (clientY: number) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const ratio = 1 - (clientY - rect.top) / rect.height;
      onChange(Math.max(0, Math.min(1, ratio)));
    },
    [onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = true;
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging.current) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      dragging.current = false;
    }
  };

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      {/* Select / Mute LED Button */}
      <button
        type="button"
        onClick={onSelect}
        className={`hw-btn w-9 h-6 rounded text-[10px] font-mono font-semibold border transition-colors whitespace-nowrap ${
          selected
            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
            : active && !muted
            ? 'bg-[#19202B] border-slate-700 text-slate-200 hover:border-slate-500'
            : 'bg-[#11151C] border-slate-800 text-slate-500'
        }`}
        title={`Select Part ${partNumber}: ${label}`}
      >
        P{partNumber}
      </button>

      {/* Fader Track */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={`Part ${partNumber} Level`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(1, clamped + 0.05));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(0, clamped - 0.05));
          }
        }}
        className="relative w-8 h-32 flex items-center justify-center cursor-ns-resize touch-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded"
      >
        {/* Calibration ticks */}
        <div className="absolute inset-y-2 left-0.5 right-0.5 flex flex-col justify-between pointer-events-none">
          {[0, 1, 2, 3, 4, 5].map((t) => (
            <div key={t} className="flex justify-between items-center">
              <span className="w-1.5 h-px bg-slate-700" />
              <span className="w-1.5 h-px bg-slate-700" />
            </div>
          ))}
        </div>

        {/* Center Recessed Groove */}
        <div className="w-1.5 h-28 rounded-full bg-[#06080C] border border-slate-800/80 relative overflow-hidden">
          <div
            className="absolute bottom-0 inset-x-0 rounded-full transition-opacity"
            style={{
              height: `${clamped * 100}%`,
              backgroundColor: active && !muted ? color : '#334155',
              opacity: active && !muted ? 0.75 : 0.3,
            }}
          />
        </div>

        {/* Tactile Fader Cap */}
        <div
          className="absolute left-1/2 -translate-x-1/2 w-6 h-4 rounded-[3px] border border-slate-500/80 shadow-md pointer-events-none flex items-center justify-center"
          style={{
            bottom: `calc(${clamped * 82}% + 4px)`,
            background: 'linear-gradient(180deg, #475569 0%, #1E293B 48%, #0F172A 52%, #334155 100%)',
          }}
        >
          <div className="w-4 h-[1.5px] bg-slate-100/90" />
        </div>
      </div>

      {/* dB Readout & Mute */}
      <div className="font-mono text-[9px] tabular-nums text-slate-400 whitespace-nowrap">
        {dbValue}
      </div>
      <button
        type="button"
        onClick={onToggleMute}
        className={`hw-btn w-8 h-4 rounded text-[9px] font-mono border whitespace-nowrap ${
          muted
            ? 'bg-rose-500/20 border-rose-500/70 text-rose-300'
            : active
            ? 'bg-emerald-500/15 border-emerald-600/50 text-emerald-300'
            : 'bg-[#11151C] border-slate-800 text-slate-600'
        }`}
        title={muted ? 'Unmute Part' : 'Mute Part'}
      >
        {muted ? 'MUTE' : active ? 'ON' : 'OFF'}
      </button>
    </div>
  );
};
