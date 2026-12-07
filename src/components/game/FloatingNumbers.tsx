'use client';

import { useEffect, useState } from 'react';
import { useGameStore } from '@/game/store';

export type WorldPopupTone = 'coin' | 'xp' | 'gem' | 'coolant' | 'combo' | 'info';

export interface WorldPopupPayload {
  text: string;
  emoji?: string;
  x: number;
  y: number;
  tone?: WorldPopupTone;
}

interface ActiveWorldPopup extends WorldPopupPayload {
  id: string;
  createdAt: number;
}

const WORLD_POPUP_EVENT = 'meadowlands:world-popup';

export function emitWorldPopup(payload: WorldPopupPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<WorldPopupPayload>(WORLD_POPUP_EVENT, { detail: payload }));
}

export function emitWorldPopupFromEvent(
  event: { clientX?: number; clientY?: number; currentTarget?: EventTarget | null } | undefined,
  text: string,
  emoji?: string,
  tone: WorldPopupTone = 'info',
): void {
  if (typeof window === 'undefined') return;
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;

  if (event) {
    if (typeof event.clientX === 'number' && typeof event.clientY === 'number' && (event.clientX !== 0 || event.clientY !== 0)) {
      x = event.clientX;
      y = event.clientY;
    } else if (event.currentTarget && 'getBoundingClientRect' in event.currentTarget) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
  }

  emitWorldPopup({ text, emoji, x, y, tone });
}

const WORLD_TONE_CLASSES: Record<WorldPopupTone, string> = {
  coin: 'bg-amber-500/95 text-stone-950 border-yellow-200 shadow-amber-500/40',
  xp: 'bg-blue-600/95 text-white border-sky-300 shadow-blue-500/40',
  gem: 'bg-purple-600/95 text-white border-purple-300 shadow-purple-500/40',
  coolant: 'bg-cyan-500/95 text-stone-950 border-cyan-200 shadow-cyan-500/40',
  combo: 'bg-emerald-500/95 text-stone-950 border-emerald-200 shadow-emerald-500/40',
  info: 'bg-stone-800/95 text-white border-stone-500 shadow-stone-900/40',
};

export function FloatingNumbers() {
  const notifications = useGameStore(s => s.notifications);
  const filterMode = useGameStore(s => s.notificationFilterMode || 'critical_only');
  const [worldPopups, setWorldPopups] = useState<ActiveWorldPopup[]>([]);

  useEffect(() => {
    const handleWorldPopup = (ev: Event) => {
      const customEv = ev as CustomEvent<WorldPopupPayload>;
      if (!customEv.detail) return;
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry: ActiveWorldPopup = {
        ...customEv.detail,
        id,
        createdAt: Date.now(),
      };
      setWorldPopups(prev => [...prev.slice(-11), entry]);
      setTimeout(() => {
        setWorldPopups(prev => prev.filter(p => p.id !== id));
      }, 900);
    };

    window.addEventListener(WORLD_POPUP_EVENT, handleWorldPopup);
    return () => window.removeEventListener(WORLD_POPUP_EVENT, handleWorldPopup);
  }, []);

  const now = Date.now();
  const recent = filterMode === 'muted'
    ? []
    : notifications
        .filter(n => {
          if (now - n.createdAt >= 3500) return false;

          if (filterMode === 'critical_only') {
            const isCritical =
              n.priority === 'critical' ||
              n.type === 'danger' ||
              n.type === 'alert' ||
              n.message.includes('Strike') ||
              n.message.includes('Hazard') ||
              n.message.includes('Crisis') ||
              n.message.includes('Flood') ||
              n.message.includes('Ran Dry') ||
              n.message.includes('Collapsed') ||
              n.message.includes('Biohazard');
            return isCritical;
          }

          if (filterMode === 'important') {
            if (n.priority === 'critical' || n.priority === 'warning') return true;
            if (n.type === 'danger' || n.type === 'alert' || n.type === 'event') return true;
            return false;
          }

          return true;
        })
        .slice(0, 3);

  if (recent.length === 0 && worldPopups.length === 0) return null;

  const typeColors: Record<string, string> = {
    xp: 'bg-blue-600 text-white border border-blue-400/40',
    coin: 'bg-amber-600 text-white border border-amber-400/40',
    gem: 'bg-purple-600 text-white border border-purple-400/40',
    discovery: 'bg-emerald-600 text-white border border-emerald-400/40',
    event: 'bg-rose-600 text-white border border-rose-400/40',
    danger: 'bg-red-700 text-white border border-red-500 animate-pulse',
    alert: 'bg-rose-700 text-white border border-rose-500 animate-pulse',
    info: 'bg-stone-700 text-white border border-stone-500/40',
  };

  return (
    <>
      {/* World-Space Cursor/Element-Anchored Popups */}
      {worldPopups.length > 0 && (
        <div className="fixed inset-0 z-[110] pointer-events-none select-none overflow-hidden">
          {worldPopups.map(p => (
            <div
              key={p.id}
              className={`fixed -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full border text-xs font-black shadow-lg flex items-center gap-1 whitespace-nowrap animate-float-fade ${
                WORLD_TONE_CLASSES[p.tone || 'info']
              }`}
              style={{ left: `${p.x}px`, top: `${p.y - 12}px` }}
            >
              {p.emoji && <span>{p.emoji}</span>}
              <span>{p.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Critical Notification Toast Stack */}
      {recent.length > 0 && (
        <div className="fixed top-20 right-3 z-[100] space-y-1.5 pointer-events-none select-none">
          {recent.map(n => {
            const age = now - n.createdAt;
            const opacity = Math.max(0, 1 - age / 3500);
            return (
              <div
                key={n.id}
                className={`${typeColors[n.type] || 'bg-stone-700 text-white'} px-3 py-1.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-1.5 transition-all backdrop-blur-xs`}
                style={{ opacity }}
              >
                <span className="text-sm">{n.emoji}</span>
                <span className="truncate max-w-[280px]">{n.message}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
