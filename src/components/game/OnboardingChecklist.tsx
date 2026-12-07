'use client';

import { useEffect, useState } from 'react';
import { useGameStore } from '@/game/store';

interface OnboardingChecklistProps {
  onSelectTab: (tab: 'farm' | 'orders') => void;
}

const DISMISS_KEY = 'meadowlands_onboarding_dismissed';
const PROGRESS_KEY = 'meadowlands_onboarding_steps';

interface StepProgress {
  planted: boolean;
  watered: boolean;
  harvested: boolean;
  fulfilled: boolean;
}

export function OnboardingChecklist({ onSelectTab }: OnboardingChecklistProps) {
  const plots = useGameStore(s => s.plots || []);
  const unlockedPlots = useGameStore(s => s.unlockedPlots || 6);
  const silo = useGameStore(s => s.silo || {});
  const tradeStreak = useGameStore(s => s.tradeStreak || 0);
  const clientReputation = useGameStore(s => s.clientReputation || {});
  const xp = useGameStore(s => s.xp || 0);
  const level = useGameStore(s => s.level || 1);

  const [dismissed, setDismissed] = useState<boolean>(true);
  const [latched, setLatched] = useState<StepProgress>({
    planted: false,
    watered: false,
    harvested: false,
    fulfilled: false,
  });

  // Load persisted dismissal & latched progress on mount
  useEffect(() => {
    try {
      const isDismissed = localStorage.getItem(DISMISS_KEY) === 'true';
      setDismissed(isDismissed);
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StepProgress>;
        setLatched({
          planted: Boolean(parsed.planted),
          watered: Boolean(parsed.watered),
          harvested: Boolean(parsed.harvested),
          fulfilled: Boolean(parsed.fulfilled),
        });
      }
    } catch {
      setDismissed(false);
    }
  }, []);

  const visiblePlots = plots.slice(0, unlockedPlots);
  const livePlanted = visiblePlots.some(p => Boolean(p.crop));
  const liveWatered = visiblePlots.some(p => Boolean(p.isWatered || (p.moistureLevel !== undefined && p.moistureLevel >= 55)));
  const liveHarvested = Object.values(silo).some(qty => qty > 0) || xp >= 10 || level > 1;
  const liveFulfilled =
    tradeStreak > 0 ||
    Object.values(clientReputation).some(rep => (rep?.xp || 0) > 0 || (rep?.level || 1) > 1);

  const current: StepProgress = {
    planted: latched.planted || livePlanted,
    watered: latched.watered || liveWatered,
    harvested: latched.harvested || liveHarvested,
    fulfilled: latched.fulfilled || liveFulfilled,
  };

  useEffect(() => {
    if (
      current.planted !== latched.planted ||
      current.watered !== latched.watered ||
      current.harvested !== latched.harvested ||
      current.fulfilled !== latched.fulfilled
    ) {
      setLatched(current);
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(current));
      } catch {
        // ignore storage errors
      }
    }
  }, [current.planted, current.watered, current.harvested, current.fulfilled, latched]);

  if (dismissed) return null;

  const steps = [
    { id: 'planted', label: 'Plant a Crop', done: current.planted, emoji: '🌱', tab: 'farm' as const },
    { id: 'watered', label: 'Water Soil (55%+)', done: current.watered, emoji: '💧', tab: 'farm' as const },
    { id: 'harvested', label: 'Harvest Yield', done: current.harvested, emoji: '🌾', tab: 'farm' as const },
    { id: 'fulfilled', label: 'Fulfill an Order', done: current.fulfilled, emoji: '🚚', tab: 'orders' as const },
  ];

  const completedCount = steps.filter(s => s.done).length;
  const allDone = completedCount === steps.length;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // ignore
    }
  };

  return (
    <div className="mb-3 rounded-2xl border border-emerald-300/80 dark:border-emerald-700/60 bg-white/85 dark:bg-stone-900/85 backdrop-blur-md px-3.5 py-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-base">{allDone ? '🎉' : '🧭'}</span>
          <span className="text-xs font-extrabold text-stone-800 dark:text-stone-100">
            {allDone ? 'Homestead Basics Complete!' : 'First-Day Farm Checklist'}
          </span>
          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
            {completedCount}/{steps.length}
          </span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="text-[11px] font-bold text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 px-2 py-0.5 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          title="Dismiss checklist"
        >
          {allDone ? 'Finish ✕' : 'Dismiss ✕'}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {steps.map(step => (
          <button
            key={step.id}
            type="button"
            onClick={() => onSelectTab(step.tab)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-left text-[11px] font-bold transition-all cursor-pointer ${
              step.done
                ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                : 'bg-stone-50/90 dark:bg-stone-800/70 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-amber-400'
            }`}
          >
            <span className="text-sm leading-none">{step.done ? '✅' : step.emoji}</span>
            <span className={`truncate ${step.done ? 'line-through opacity-75' : ''}`}>
              {step.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
