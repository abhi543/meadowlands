'use client';

import React, { useEffect, useState } from 'react';
import { useGameStore } from '@/game/store';

export function CrisisDefenseModal() {
  const activeCrisis = useGameStore(s => s.activeCrisis);
  const isCrisisModalOpen = useGameStore(s => s.isCrisisModalOpen);
  const setCrisisModalOpen = useGameStore(s => s.setCrisisModalOpen);
  const resolveCrisisDefense = useGameStore(s => s.resolveCrisisDefense);
  const resolveCrisisFailure = useGameStore(s => s.resolveCrisisFailure);
  const coins = useGameStore(s => s.coins);

  const [now, setNow] = useState(() => Date.now());

  const isVisible = Boolean(
    isCrisisModalOpen && activeCrisis && activeCrisis.resolvedStatus === 'pending'
  );

  useEffect(() => {
    if (!isVisible) return;
    setNow(Date.now());
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      const crisis = useGameStore.getState().activeCrisis;
      if (crisis && crisis.resolvedStatus === 'pending' && current >= crisis.expiresAt) {
        useGameStore.getState().resolveCrisisFailure();
      }
    }, 250);
    return () => clearInterval(interval);
  }, [isVisible]);

  if (!isVisible || !activeCrisis) {
    return null;
  }

  const totalMs = Math.max(1000, activeCrisis.timer * 1000);
  const remainingMs = Math.max(0, activeCrisis.expiresAt - now);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
  const isUrgent = remainingSec <= 10;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-stone-900 border-2 border-rose-500/80 shadow-2xl overflow-hidden">
        {/* Top Crisis Banner */}
        <div
          className={`px-5 py-4 text-white flex items-center justify-between gap-3 ${
            isUrgent
              ? 'bg-gradient-to-r from-red-700 via-rose-600 to-red-700 animate-pulse'
              : 'bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600'
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="text-3xl">{activeCrisis.emoji}</span>
            <div>
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-100">
                Active Radar Crisis
              </div>
              <h3 className="text-lg font-black leading-tight">{activeCrisis.title}</h3>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-black tabular-nums leading-none">{remainingSec}s</div>
            <div className="text-[10px] font-bold text-amber-100">remaining</div>
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="w-full h-2 bg-stone-200 dark:bg-stone-800">
          <div
            className={`h-full transition-all duration-200 ${
              isUrgent ? 'bg-rose-600' : 'bg-amber-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-stone-700 dark:text-stone-300">{activeCrisis.description}</p>

          {/* Triage Choices by Crisis Type */}
          {activeCrisis.type === 'predator_raid' && (
            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Choose Defense Triage
              </div>
              <button
                onClick={() => resolveCrisisDefense('alarm')}
                className="w-full p-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-sm flex items-center justify-between transition-colors shadow-sm"
              >
                <span>🔔 Sound Valley Alarm (Free · Rapid Tap)</span>
                <span className="px-2.5 py-0.5 rounded-full bg-stone-950/15 text-xs">
                  {activeCrisis.alarmTaps || 0} / 4 taps
                </span>
              </button>
              <button
                onClick={() => resolveCrisisDefense('dog')}
                disabled={coins < 20}
                className="w-full p-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-sm flex items-center justify-between transition-colors shadow-sm"
              >
                <span>🐕 Deploy Guard Dog (Instant Repel)</span>
                <span className="px-2.5 py-0.5 rounded-full bg-black/20 text-xs">20 Coins</span>
              </button>
            </div>
          )}

          {activeCrisis.type === 'crop_blight' && (
            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Infected Plots ({activeCrisis.targetIds.length} remaining)
              </div>
              <div className="space-y-2">
                {activeCrisis.targetIds.map(pid => (
                  <button
                    key={String(pid)}
                    onClick={() => resolveCrisisDefense('quarantine', pid)}
                    disabled={coins < 20}
                    className="w-full p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-between transition-colors"
                  >
                    <span>🧪 Quarantine Plot #{Number(pid) + 1}</span>
                    <span className="px-2 py-0.5 rounded-full bg-black/20">20 Coins</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeCrisis.type === 'flash_weather' && (
            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Weather Countermeasure ({activeCrisis.weatherType === 'drought' ? '☀️ Drought' : '❄️ Blizzard'})
              </div>
              {activeCrisis.shieldActive ? (
                <div className="p-3.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-sm font-black text-center">
                  🛡️ Emergency Shield Active — Crops Protected!
                </div>
              ) : (
                <button
                  onClick={() => resolveCrisisDefense('shield')}
                  disabled={coins < 25}
                  className="w-full p-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-sm flex items-center justify-between transition-colors"
                >
                  <span>🛡️ Activate Emergency Shield</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-black/20 text-xs">25 Coins</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-stone-200 dark:border-stone-800">
            <span className="text-xs text-stone-500 dark:text-stone-400">
              Treasury: <strong className="text-stone-800 dark:text-stone-200">🪙 {coins}</strong>
            </span>
            <button
              onClick={() => setCrisisModalOpen(false)}
              className="px-3.5 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-xs font-bold text-stone-700 dark:text-stone-300"
            >
              Minimize to Alert Strip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
