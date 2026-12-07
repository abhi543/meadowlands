'use client';

import React, { useState, useEffect } from 'react';
import { useGameStore } from '@/game/store';
import { SYSTEMIC_EVENTS } from '@/game/eventsData';
import { HOURLY_EVENTS } from '@/game/data';
import { formatEventTimeLeft } from '@/lib/eventNotifications';
import { EventTopBanner } from './events/EventTopBanner';
import { PicketAlertBanner } from './PicketAlertBanner';
import { EventBanner } from './EventBanner';

interface ConsolidatedAlertStripProps {
  activeTab: string;
  onOpenDetail: () => void;
  onOpenRelics: () => void;
}

export function ConsolidatedAlertStrip({
  activeTab,
  onOpenDetail,
  onOpenRelics,
}: ConsolidatedAlertStripProps) {
  const {
    systemicEvent,
    activeCrisis,
    setCrisisModalOpen,
    activeEvent,
    relics,
    nextSurpriseEventTime,
    unifiedWorkers,
    specialistWorkers,
    safetyInfrastructure,
  } = useGameStore();

  const [expanded, setExpanded] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const now = Date.now();

  // Count active alerts across all 3 sources
  let strikeCount = 0;
  if (unifiedWorkers) {
    for (const w of Object.values(unifiedWorkers)) {
      if (w?.isHired && w.moraleTier === 'striking') strikeCount++;
    }
  }
  if (specialistWorkers) {
    for (const sp of Object.values(specialistWorkers)) {
      if (sp?.isHired && (sp.moraleTier === 'striking' || sp.isStriking)) strikeCount++;
    }
  }
  const hasStrike = strikeCount > 0 || Boolean(safetyInfrastructure?.isWildcatStrikeActive);
  const hasCrisis = Boolean(activeCrisis && activeCrisis.resolvedStatus === 'pending');
  const hasSystemic = Boolean(systemicEvent);
  const hasHourly = Boolean(activeEvent && activeTab !== 'animals');

  const activeAlertsCount =
    (hasStrike ? 1 : 0) +
    (hasCrisis ? 1 : 0) +
    (hasSystemic ? 1 : 0) +
    (hasHourly ? 1 : 0);

  const activeBuffsCount = [
    Boolean(relics.royalCrownCrestUntil && relics.royalCrownCrestUntil > now),
    Boolean(relics.mineralAshUntil && relics.mineralAshUntil > now),
    relics.superFeedCharges > 0,
    relics.countyFairTrophy,
    relics.ancientSunRelic,
    relics.circusCub,
    relics.smugglersCompass,
    relics.masterArtisanLedger,
    relics.feastOfKingsUnlocked,
    relics.glowingSpores > 0,
  ].filter(Boolean).length;

  // Determine headline summary for the compact strip
  let headlineEmoji = '📡';
  let headlineText =
    nextSurpriseEventTime && nextSurpriseEventTime > now
      ? `Radar Sweep: Anomaly in ~${Math.max(1, Math.ceil((nextSurpriseEventTime - now) / 60000))}m`
      : 'Radar Scanning: Monitoring regional phenomena...';
  let stripTone =
    'bg-white/80 dark:bg-stone-900/80 border-stone-200/80 dark:border-stone-800 text-stone-700 dark:text-stone-200';
  let primaryActionLabel: string | null = null;
  let primaryAction: (() => void) | null = null;

  if (hasCrisis && activeCrisis) {
    const rem = Math.max(0, Math.ceil((activeCrisis.expiresAt - now) / 1000));
    headlineEmoji = activeCrisis.emoji;
    headlineText = `${activeCrisis.title} (${rem}s)`;
    stripTone =
      rem <= 10
        ? 'bg-gradient-to-r from-red-600 via-rose-700 to-red-600 border-red-400 text-white animate-pulse'
        : 'bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 border-amber-400 text-white';
    primaryActionLabel = '🛡️ Defend';
    primaryAction = () => setCrisisModalOpen(true);
  } else if (hasStrike) {
    headlineEmoji = '🪧';
    headlineText =
      strikeCount > 0
        ? `Labor Dispute: ${strikeCount} worker${strikeCount > 1 ? 's' : ''} on strike`
        : 'Wildcat Strike Active at Dock';
    stripTone = 'bg-gradient-to-r from-rose-950 via-rose-900 to-rose-950 border-rose-500 text-rose-100';
    primaryActionLabel = expanded ? 'Hide' : 'Resolve';
    primaryAction = () => setExpanded(v => !v);
  } else if (hasSystemic && systemicEvent) {
    const def = SYSTEMIC_EVENTS[systemicEvent.id];
    const expiry = systemicEvent.phase === 'forecast' ? systemicEvent.forecastEndsAt : systemicEvent.activeEndsAt;
    const rem = formatEventTimeLeft(Math.max(0, expiry - now));
    headlineEmoji = def?.emoji || '⚡';
    headlineText = `${def?.name || 'Systemic Event'} · ${systemicEvent.phase.toUpperCase()} (${rem})`;
    stripTone =
      systemicEvent.phase === 'settlement'
        ? 'bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-500 border-yellow-300 text-stone-950'
        : 'bg-gradient-to-r from-rose-600 via-amber-600 to-rose-600 border-amber-400 text-white';
    primaryActionLabel = systemicEvent.phase === 'settlement' ? '🎉 Claim' : 'Respond →';
    primaryAction = onOpenDetail;
  } else if (hasHourly && activeEvent) {
    const def = HOURLY_EVENTS[activeEvent.type];
    const rem = Math.max(0, Math.ceil((def.durationMs - (now - activeEvent.startedAt)) / 1000));
    headlineEmoji = def.emoji;
    headlineText = `${def.name} (${rem}s)`;
    stripTone = 'bg-gradient-to-r from-sky-600 to-indigo-600 border-sky-400 text-white';
    primaryActionLabel = expanded ? 'Hide' : 'Interact';
    primaryAction = () => setExpanded(v => !v);
  }

  return (
    <div className="mb-3 space-y-2">
      {/* Compact Consolidated Alert Strip */}
      <div
        className={`rounded-2xl px-3 py-2 border backdrop-blur-md shadow-sm flex items-center justify-between gap-2 transition-all ${stripTone}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="text-lg leading-none flex-shrink-0">{headlineEmoji}</span>
          <span className="text-xs font-bold truncate">{headlineText}</span>
          {activeAlertsCount > 1 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-black/25 text-white border border-white/20 flex-shrink-0">
              +{activeAlertsCount - 1} more
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenRelics}
            className="px-2 py-1 rounded-xl text-[11px] font-bold bg-black/15 hover:bg-black/25 transition-colors flex items-center gap-1 cursor-pointer"
            title="Open Relics Vault"
          >
            <span>🏛️</span>
            <span className="hidden sm:inline">Relics</span>
            {activeBuffsCount > 0 && (
              <span className="px-1 rounded-full text-[9px] font-black bg-amber-400 text-stone-950">
                {activeBuffsCount}
              </span>
            )}
          </button>

          {primaryAction && primaryActionLabel && (
            <button
              type="button"
              onClick={primaryAction}
              className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-white/90 hover:bg-white text-stone-900 shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              {primaryActionLabel}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="px-2 py-1 rounded-xl text-[11px] font-bold bg-black/15 hover:bg-black/25 transition-colors cursor-pointer"
            title={expanded ? 'Collapse alert details' : 'Expand all active alerts & radar'}
            aria-expanded={expanded}
          >
            {expanded ? '▴' : '▾'}
          </button>
        </div>
      </div>

      {/* Expandable Full Alert Stack */}
      {expanded && (
        <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-150">
          <EventTopBanner onOpenDetail={onOpenDetail} onOpenRelics={onOpenRelics} />
          <PicketAlertBanner />
          {activeTab !== 'animals' && <EventBanner />}
        </div>
      )}
    </div>
  );
}
