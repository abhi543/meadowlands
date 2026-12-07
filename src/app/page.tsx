'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useGameStore } from '@/game/store';
import { HUD } from '@/components/game/HUD';
import { FarmGrid } from '@/components/game/FarmGrid';
import { AnimalsTab } from '@/components/game/AnimalsTab';
import { ProductionPanel } from '@/components/game/ProductionPanel';
import { OrderBoard } from '@/components/game/OrderBoard';
import { ShopPanel } from '@/components/game/ShopPanel';
import { FarmhandPanel } from '@/components/game/FarmhandPanel';
import { CodexPanel } from '@/components/game/CodexPanel';
import { FisheryPanel } from '@/components/game/FisheryPanel';
import { WorkersHubPanel } from '@/components/game/WorkersHubPanel';
import { ConsolidatedAlertStrip } from '@/components/game/ConsolidatedAlertStrip';
import { OnboardingChecklist } from '@/components/game/OnboardingChecklist';
import { EventDetailModal } from '@/components/game/events/EventDetailModal';
import { RelicMonumentsPanel } from '@/components/game/events/RelicMonumentsPanel';
import { GuidePanel } from '@/components/game/GuidePanel';
import { LivestockMarketPanel } from '@/components/game/LivestockMarketPanel';
import { PrehistoricSanctuaryPanel } from '@/components/game/prehistoric/PrehistoricSanctuaryPanel';
import { TerritoryMapView } from '@/components/game/TerritoryMapView';
import { FloatingNumbers } from '@/components/game/FloatingNumbers';
import { BarnTab } from '@/components/game/BarnTab';
import { WaterTab } from '@/components/game/WaterTab';
import { GasBottlingRefineryPanel } from '@/components/game/GasBottlingRefineryPanel';
import { MorningIncidentModal } from '@/components/game/MorningIncidentModal';
import { CrisisDefenseModal } from '@/components/game/CrisisDefenseModal';
import { SocialLivePanel } from '@/components/game/SocialLivePanel';
import { WeatherAtmosphereOverlay } from '@/components/game/WeatherAtmosphereOverlay';
import { OrientationGuard } from '@/components/game/OrientationGuard';
import { MobileActionDock } from '@/components/game/MobileActionDock';
import { useDeviceProfile } from '@/hooks/useDeviceProfile';
import { getCircadianClock } from '@/game/shiftEngine';
import { resolveWeatherProfileId } from '@/game/hydrologyEngine';
import { CROPS, ANIMALS, BREED_REGISTRY } from '@/game/data';
import { requestPersistentStorage } from '@/lib/idbStorage';
import { initializeAuthObserver } from '@/lib/firebase/authService';
import { cloudSyncEngine } from '@/lib/firebase/cloudSyncEngine';
import { SaveConflictModal } from '@/components/game/SaveConflictModal';
import type { PartitionedGameSave } from '@/lib/firebase/types';

type TabId = 'farm' | 'water' | 'animals' | 'production' | 'gas' | 'orders' | 'shop' | 'barn' | 'farmhands' | 'fishery' | 'wilderness' | 'territory' | 'market' | 'community' | 'codex' | 'guide';

type TabGroupId = 'homestead' | 'industry' | 'expeditions' | 'archive';

interface TabDef {
  id: TabId;
  label: string;
  emoji: string;
  group: TabGroupId;
  color: string;        // Active text/icon color
  bgActive: string;     // Active background color
  bgInactive: string;   // Inactive hover background
}

const TAB_GROUPS: { id: TabGroupId; label: string }[] = [
  { id: 'homestead', label: 'Homestead' },
  { id: 'industry', label: 'Industry & Trade' },
  { id: 'expeditions', label: 'Crew & Frontier' },
  { id: 'archive', label: 'Archive' },
];

const TABS: TabDef[] = [
  { id: 'farm',       label: 'Farm',      emoji: '🌾', group: 'homestead',   color: 'text-green-600 dark:text-green-400',       bgActive: 'bg-green-100 dark:bg-green-900/40',     bgInactive: 'hover:bg-green-50 dark:hover:bg-green-900/20' },
  { id: 'water',      label: 'Water',     emoji: '💧', group: 'homestead',   color: 'text-cyan-600 dark:text-cyan-400',         bgActive: 'bg-cyan-100 dark:bg-cyan-900/40',       bgInactive: 'hover:bg-cyan-50 dark:hover:bg-cyan-900/20' },
  { id: 'animals',    label: 'Animals',   emoji: '🐔', group: 'homestead',   color: 'text-amber-600 dark:text-amber-400',       bgActive: 'bg-amber-100 dark:bg-amber-900/40',     bgInactive: 'hover:bg-amber-50 dark:hover:bg-amber-900/20' },
  { id: 'barn',       label: 'Barn',      emoji: '🏠', group: 'homestead',   color: 'text-amber-700 dark:text-amber-300',       bgActive: 'bg-amber-100 dark:bg-amber-900/40',     bgInactive: 'hover:bg-amber-50 dark:hover:bg-amber-900/20' },
  { id: 'production', label: 'Produce',   emoji: '⚙️', group: 'industry',    color: 'text-orange-600 dark:text-orange-400',     bgActive: 'bg-orange-100 dark:bg-orange-900/40',   bgInactive: 'hover:bg-orange-50 dark:hover:bg-orange-900/20' },
  { id: 'gas',        label: 'Gas Lab',   emoji: '🏭', group: 'industry',    color: 'text-amber-500 dark:text-amber-300',       bgActive: 'bg-amber-100 dark:bg-amber-900/40',     bgInactive: 'hover:bg-amber-50 dark:hover:bg-amber-900/20' },
  { id: 'orders',     label: 'Orders',    emoji: '🚚', group: 'industry',    color: 'text-blue-600 dark:text-blue-400',         bgActive: 'bg-blue-100 dark:bg-blue-900/40',       bgInactive: 'hover:bg-blue-50 dark:hover:bg-blue-900/20' },
  { id: 'shop',       label: 'Shop',      emoji: '🏪', group: 'industry',    color: 'text-emerald-600 dark:text-emerald-400',   bgActive: 'bg-emerald-100 dark:bg-emerald-900/40', bgInactive: 'hover:bg-emerald-50 dark:hover:bg-emerald-900/20' },
  { id: 'market',     label: 'Livestock', emoji: '🐄', group: 'industry',    color: 'text-yellow-600 dark:text-yellow-400',     bgActive: 'bg-yellow-100 dark:bg-yellow-900/40',   bgInactive: 'hover:bg-yellow-50 dark:hover:bg-yellow-900/20' },
  { id: 'farmhands',  label: 'Workers',   emoji: '👷', group: 'expeditions', color: 'text-violet-600 dark:text-violet-400',     bgActive: 'bg-violet-100 dark:bg-violet-900/40',   bgInactive: 'hover:bg-violet-50 dark:hover:bg-violet-900/20' },
  { id: 'fishery',    label: 'Fishery',   emoji: '🎣', group: 'expeditions', color: 'text-cyan-600 dark:text-cyan-400',         bgActive: 'bg-cyan-100 dark:bg-cyan-900/40',       bgInactive: 'hover:bg-cyan-50 dark:hover:bg-cyan-900/20' },
  { id: 'wilderness', label: 'Sanctuary', emoji: '🦖', group: 'expeditions', color: 'text-amber-600 dark:text-amber-400',     bgActive: 'bg-amber-100 dark:bg-amber-900/40',     bgInactive: 'hover:bg-amber-50 dark:hover:bg-amber-900/20' },
  { id: 'territory',  label: 'Map',       emoji: '🗺️', group: 'expeditions', color: 'text-teal-600 dark:text-teal-400',         bgActive: 'bg-teal-100 dark:bg-teal-900/40',       bgInactive: 'hover:bg-teal-50 dark:hover:bg-teal-900/20' },
  { id: 'community',  label: 'Live',      emoji: '🌐', group: 'expeditions', color: 'text-emerald-600 dark:text-emerald-400',   bgActive: 'bg-emerald-100 dark:bg-emerald-900/40', bgInactive: 'hover:bg-emerald-50 dark:hover:bg-emerald-900/20' },
  { id: 'codex',      label: 'Codex',     emoji: '📚', group: 'archive',     color: 'text-purple-600 dark:text-purple-400',     bgActive: 'bg-purple-100 dark:bg-purple-900/40',   bgInactive: 'hover:bg-purple-50 dark:hover:bg-purple-900/20' },
  { id: 'guide',      label: 'Guide',     emoji: '📖', group: 'archive',     color: 'text-indigo-600 dark:text-indigo-400',     bgActive: 'bg-indigo-100 dark:bg-indigo-900/40',   bgInactive: 'hover:bg-indigo-50 dark:hover:bg-indigo-900/20' },
];

// Hydration-safe hook for zustand persist
function useHydrated() {
  return useSyncExternalStore(
    (onStoreChange) => {
      return () => {};
    },
    () => true,
    () => false,
  );
}

export default function Home() {
  const tick = useGameStore(s => s.tick);
  const animals = useGameStore(s => s.animals || []);
  const plots = useGameStore(s => s.plots || []);
  const unlockedPlots = useGameStore(s => s.unlockedPlots || 6);
  const orders = useGameStore(s => s.orders || []);
  const silo = useGameStore(s => s.silo || {});
  const barn = useGameStore(s => s.barn || {});
  const unifiedWorkers = useGameStore(s => s.unifiedWorkers);
  const specialistWorkers = useGameStore(s => s.specialistWorkers);
  const safetyInfrastructure = useGameStore(s => s.safetyInfrastructure);
  const amberBioLab = useGameStore(s => s.amberBioLab);
  const farmEpochStart = useGameStore(s => s.farmEpochStart);
  const hydrology = useGameStore(s => s.hydrology);
  const isSluiceModalOpen = useGameStore(s => s.isSluiceModalOpen);
  const setSluiceModalOpen = useGameStore(s => s.setSluiceModalOpen);
  const [activeTab, setActiveTab] = useState<TabId>('farm');
  const [guideInitialTab, setGuideInitialTab] = useState<any>(undefined);

  useEffect(() => {
    if (isSluiceModalOpen) {
      setActiveTab('water');
      setSluiceModalOpen(false);
    }
  }, [isSluiceModalOpen, setSluiceModalOpen]);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [relicsModalOpen, setRelicsModalOpen] = useState(false);
  const [conflictModalData, setConflictModalData] = useState<{
    localSave: { level: number; coins: number; gems: number; updatedAt: number };
    cloudSave: PartitionedGameSave;
  } | null>(null);
  const [menuPosition, setMenuPosition] = useState<'left' | 'right'>('left');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const hydrated = useHydrated();
  const { isMobileDevice } = useDeviceProfile();

  useEffect(() => {
    const saved = localStorage.getItem('meadowlands_menu_pos');
    if (saved === 'left' || saved === 'right') {
      setMenuPosition(saved);
    }
    const savedCollapsed = localStorage.getItem('meadowlands_menu_collapsed');
    if (savedCollapsed !== null) {
      setIsSidebarCollapsed(savedCollapsed === 'true');
    }
  }, []);

  const handleToggleMenuPosition = () => {
    const next = menuPosition === 'left' ? 'right' : 'left';
    setMenuPosition(next);
    localStorage.setItem('meadowlands_menu_pos', next);
  };

  const handleToggleCollapse = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    localStorage.setItem('meadowlands_menu_collapsed', String(next));
  };

  // Request browser storage persistence so IndexedDB is never evicted
  useEffect(() => {
    requestPersistentStorage();
  }, []);

  // Firebase Silent Onboarding & Cloud Conflict Detection
  useEffect(() => {
    const unsubscribe = initializeAuthObserver(async (user, profile) => {
      if (!user) {
        cloudSyncEngine.setAuthenticatedUser(null, true);
        return;
      }
      cloudSyncEngine.setAuthenticatedUser(
        user.uid,
        user.isAnonymous,
        user.email,
        profile?.displayName || user.displayName || `Guest_${user.uid.slice(0, 5)}`
      );

      // Check cloud save for conflict resolution
      const cloudSave = await cloudSyncEngine.fetchCloudSave(user.uid);
      if (cloudSave && cloudSave.state) {
        const storeState = useGameStore.getState();
        const localTimestamp = storeState.lastTick || 0;
        const cloudTimestamp = cloudSave.updatedAt || 0;

        // If local is strictly newer and differs from cloud, prompt user with modal
        if (localTimestamp > cloudTimestamp + 60000 && Math.abs(storeState.coins - (cloudSave.state.coins || 0)) > 50) {
          setConflictModalData({
            localSave: {
              level: storeState.level,
              coins: storeState.coins,
              gems: storeState.gems,
              updatedAt: localTimestamp,
            },
            cloudSave,
          });
        }
      }
    });

    return () => unsubscribe();
  }, []);


  // Game tick loop
  useEffect(() => {
    if (!hydrated) return;
    const interval = setInterval(() => {
      tick();
    }, 500);
    return () => clearInterval(interval);
  }, [tick, hydrated]);

  // Force re-render every second for progress bars
  const [, setRenderTick] = useState(0);
  useEffect(() => {
    if (!hydrated) return;
    const interval = setInterval(() => setRenderTick(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, [hydrated]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-sky-200 via-green-100 to-amber-100 dark:from-gray-900 dark:via-gray-900 dark:to-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="text-5xl mb-4 animate-bounce">🌾</div>
          <p className="text-lg font-semibold text-green-800 dark:text-green-300">Loading Meadowlands...</p>
        </div>
      </div>
    );
  }

  // Circadian & Weather Stage Lighting
  const now = Date.now();
  const clock = getCircadianClock(now, farmEpochStart);
  const weatherId = resolveWeatherProfileId(hydrology?.weatherCondition);
  const hour = clock.inGameHour;
  const stagePeriod: 'dawn' | 'day' | 'dusk' | 'night' =
    hour >= 5 && hour < 8
      ? 'dawn'
      : hour >= 8 && hour < 17
      ? 'day'
      : hour >= 17 && hour < 20
      ? 'dusk'
      : 'night';

  const isStormyWeather = ['rain', 'monsoon', 'thunderstorm', 'supercell_deluge', 'drizzle', 'alchemical_monsoon'].includes(weatherId);
  const isHeatWeather = ['heatwave', 'drought', 'plasma_firestorm', 'haboob_sandstorm'].includes(weatherId);
  const isFrostWeather = ['snow', 'polar_vortex', 'frost'].includes(weatherId);

  const stageBackdropClass = isStormyWeather
    ? 'from-slate-300 via-sky-200/80 to-stone-300 dark:from-slate-950 dark:via-slate-900 dark:to-cyan-950/60'
    : isHeatWeather
    ? 'from-amber-200 via-orange-100 to-rose-100 dark:from-stone-950 dark:via-amber-950/50 dark:to-rose-950/40'
    : isFrostWeather
    ? 'from-sky-100 via-cyan-50 to-slate-200 dark:from-slate-950 dark:via-cyan-950/40 dark:to-slate-900'
    : stagePeriod === 'dawn'
    ? 'from-rose-200 via-amber-100 to-emerald-100 dark:from-indigo-950 dark:via-rose-950/50 dark:to-stone-950'
    : stagePeriod === 'dusk'
    ? 'from-orange-200 via-rose-100 to-indigo-200 dark:from-slate-950 dark:via-purple-950/50 dark:to-amber-950/40'
    : stagePeriod === 'night'
    ? 'from-indigo-950 via-slate-900 to-stone-950 dark:from-slate-950 dark:via-indigo-950 dark:to-black'
    : 'from-sky-100 via-green-50 to-amber-50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950';

  // Live Actionable Tab Badges
  const readyHarvestsCount = plots.slice(0, unlockedPlots).filter(p => {
    if (!p.crop) return false;
    if (p.ready || (p.growthProgress ?? 0) >= 0.999) return true;
    if (p.plantedAt) {
      const speed = p.growthSpeedMultiplier ?? 1.0;
      const growTime = CROPS[p.crop]?.growTimeSec || 120;
      return (now - p.plantedAt) * speed >= growTime * 1000;
    }
    return false;
  }).length;

  const readyAnimalsCount = animals.filter(a => {
    if (a.productReady) return true;
    if (a.fed && a.fedAt) {
      const bDef = BREED_REGISTRY[a.breedId];
      const pSec = bDef ? bDef.baseIntervalMs / 1000 : ANIMALS[a.species].productionTimeSec;
      return now - a.fedAt >= pSec * 1000;
    }
    return false;
  }).length;

  const fillableOrdersCount = orders.filter(order =>
    (order.requiredItems || []).every(item => {
      const isCrop =
        item.itemId in CROPS ||
        item.itemId === 'feed' ||
        item.itemId === 'cotton' ||
        item.itemId === 'honey_comb' ||
        item.itemId === 'wild_berries' ||
        item.itemId === 'gold_nugget';
      const storage = isCrop ? silo : barn;
      return (storage[item.itemId] || 0) >= item.quantity;
    }),
  ).length;

  let activeStrikesCount = safetyInfrastructure?.isWildcatStrikeActive ? 1 : 0;
  if (unifiedWorkers) {
    for (const w of Object.values(unifiedWorkers)) {
      if (w?.isHired && w.moraleTier === 'striking') activeStrikesCount++;
    }
  }
  if (specialistWorkers) {
    for (const sp of Object.values(specialistWorkers)) {
      if (sp?.isHired && (sp.moraleTier === 'striking' || sp.isStriking)) activeStrikesCount++;
    }
  }

  const readyIncubationsCount = (amberBioLab?.chambers || []).filter(
    c => c.status === 'READY_TO_REVIVE',
  ).length;

  const getTabBadge = (tabId: TabId): { count: number; tone: string } | null => {
    if (tabId === 'farm' && readyHarvestsCount > 0) {
      return { count: readyHarvestsCount, tone: 'bg-emerald-500 text-stone-950' };
    }
    if (tabId === 'animals') {
      if (readyAnimalsCount > 0) return { count: readyAnimalsCount, tone: 'bg-amber-400 text-stone-950' };
      if (animals.length > 0) return { count: animals.length, tone: 'bg-stone-300 dark:bg-stone-700 text-stone-800 dark:text-stone-200' };
    }
    if (tabId === 'orders' && fillableOrdersCount > 0) {
      return { count: fillableOrdersCount, tone: 'bg-blue-500 text-white' };
    }
    if (tabId === 'farmhands' && activeStrikesCount > 0) {
      return { count: activeStrikesCount, tone: 'bg-rose-500 text-white animate-pulse' };
    }
    if (tabId === 'wilderness' && readyIncubationsCount > 0) {
      return { count: readyIncubationsCount, tone: 'bg-amber-400 text-stone-950 animate-bounce' };
    }
    return null;
  };

  return (
    <div className={`min-h-screen bg-gradient-to-b ${stageBackdropClass} transition-colors duration-1000 flex flex-col md:flex-row safe-top safe-bottom safe-left safe-right ${menuPosition === 'right' ? 'md:flex-row-reverse' : ''}`}>
      {/* Mobile Orientation Lock / Advisory Modal */}
      <OrientationGuard />

      {/* Side Navigation (Docked on Left or Right Side) */}
      <aside
        className={`w-full md:w-auto ${isSidebarCollapsed ? 'md:w-16' : 'md:w-56 lg:w-60'} flex-shrink-0 bg-white/95 dark:bg-stone-900/95 backdrop-blur-lg border-b md:border-b-0 ${
          menuPosition === 'left' ? 'md:border-r border-stone-200 dark:border-stone-800' : 'md:border-l border-stone-200 dark:border-stone-800'
        } z-40 md:sticky md:top-0 md:h-screen flex flex-col transition-all duration-300 shadow-md md:shadow-none`}
      >
        {/* Sidebar Brand & Side-Switcher Header */}
        <div className="p-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="text-2xl flex-shrink-0 animate-bounce">🌾</span>
            {!isSidebarCollapsed && (
              <div className="truncate">
                <span className="font-extrabold text-sm text-stone-900 dark:text-gray-100 tracking-tight">Meadowlands</span>
                <div className="text-[10px] text-stone-400 font-medium">Farmstead Hub</div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            {/* Collapse toggle (Desktop only) */}
            <button
              onClick={handleToggleCollapse}
              className="hidden md:flex p-1.5 rounded-lg text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold transition-all"
              title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isSidebarCollapsed ? (menuPosition === 'left' ? '▶' : '◀') : (menuPosition === 'left' ? '◀' : '▶')}
            </button>
            {/* Dock switch: Left / Right */}
            <button
              onClick={handleToggleMenuPosition}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-bold transition-all"
              title={`Move navigation to ${menuPosition === 'left' ? 'Right' : 'Left'} side`}
            >
              {menuPosition === 'left' ? '➡️' : '⬅️'}
            </button>
          </div>
        </div>

        {/* Grouped Tab Items List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-2 flex md:flex-col flex-row overflow-x-auto md:overflow-x-hidden no-scrollbar">
          {TAB_GROUPS.map(group => {
            const groupTabs = TABS.filter(t => t.group === group.id);
            return (
              <div key={group.id} className="flex md:flex-col flex-row items-center md:items-stretch gap-1 md:gap-0.5 flex-shrink-0 md:flex-shrink">
                {!isSidebarCollapsed && (
                  <div className="hidden md:block px-2 pt-1 pb-0.5 text-[9px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500">
                    {group.label}
                  </div>
                )}
                {groupTabs.map(tab => {
                  const isActive = activeTab === tab.id;
                  const badge = getTabBadge(tab.id);
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-auto md:w-full py-2 px-3 rounded-xl flex items-center gap-2.5 transition-all duration-200 relative group flex-shrink-0 md:flex-shrink ${
                        isActive
                          ? `${tab.bgActive} ${tab.color} shadow-sm font-extrabold border-b-2 md:border-b-0 md:border-l-4 border-emerald-500`
                          : `text-stone-600 dark:text-gray-400 ${tab.bgInactive} hover:text-stone-900 dark:hover:text-gray-100 font-medium`
                      }`}
                      title={tab.label}
                    >
                      <span className={`text-lg flex-shrink-0 transition-transform group-hover:scale-110 leading-none ${isActive ? 'scale-110' : ''}`}>
                        {tab.emoji}
                      </span>

                      {!isSidebarCollapsed && (
                        <span className="text-xs tracking-tight truncate flex-1 text-left">
                          {tab.label}
                        </span>
                      )}

                      {badge && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shadow-sm leading-none border border-white dark:border-stone-800 ${badge.tone} ${isSidebarCollapsed ? 'absolute -top-1 -right-1' : ''}`}>
                          {badge.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer with Quick Switch Action */}
        <div className="p-2.5 border-t border-stone-200 dark:border-stone-800 hidden md:flex flex-col gap-1.5 text-xs text-stone-500 dark:text-gray-400">
          <button
            onClick={handleToggleMenuPosition}
            className="w-full py-1.5 px-2 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold text-[11px] transition-colors flex items-center justify-center gap-1.5"
            title="Toggle Menu Side"
          >
            <span>↔️</span>
            {!isSidebarCollapsed && <span>Dock: {menuPosition === 'left' ? 'Switch to Right' : 'Switch to Left'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header HUD */}
        <header className="sticky top-0 z-30 p-3 pb-0">
          <div className="w-full max-w-[1600px] mx-auto">
            <HUD onSelectTab={setActiveTab} />
          </div>
        </header>

        <main className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 pb-16 min-h-[calc(100vh-80px)] flex flex-col transition-all">
          {/* Consolidated Expandable Alert Strip */}
          <ConsolidatedAlertStrip
            activeTab={activeTab}
            onOpenDetail={() => setEventModalOpen(true)}
            onOpenRelics={() => setRelicsModalOpen(true)}
          />

          {/* First-Time Onboarding Checklist */}
          <OnboardingChecklist onSelectTab={(tab) => setActiveTab(tab)} />

          {/* Tab Content */}
          <div className={activeTab === 'animals' ? 'flex-1 min-h-0' : 'min-h-[400px]'}>
            {activeTab === 'farm' && <FarmGrid onSelectTab={setActiveTab} />}
            {activeTab === 'water' && <WaterTab />}
            {activeTab === 'animals' && <AnimalsTab />}
            {activeTab === 'production' && <ProductionPanel onSelectTab={(tab) => setActiveTab(tab as TabId)} />}
            {activeTab === 'gas' && (
              <GasBottlingRefineryPanel
                onNavigateToOrders={() => setActiveTab('orders')}
                onNavigateToGuide={() => {
                  setGuideInitialTab('gas');
                  setActiveTab('guide');
                }}
              />
            )}
            {activeTab === 'orders' && <OrderBoard />}
            {activeTab === 'shop' && <ShopPanel />}
            {activeTab === 'barn' && <BarnTab onSelectTab={(tab) => setActiveTab(tab as TabId)} />}
            {activeTab === 'farmhands' && (
              <WorkersHubPanel onSelectTab={(tab) => setActiveTab(tab as TabId)} />
            )}
            {activeTab === 'fishery' && <FisheryPanel />}
            {activeTab === 'wilderness' && <PrehistoricSanctuaryPanel onSelectTab={(tab) => setActiveTab(tab as TabId)} />}
            {activeTab === 'territory' && <TerritoryMapView />}
            {activeTab === 'market' && <LivestockMarketPanel />}
            {activeTab === 'community' && <SocialLivePanel />}
            {activeTab === 'codex' && <CodexPanel />}
            {activeTab === 'guide' && <GuidePanel initialTab={guideInitialTab} />}
          </div>
        </main>
      </div>

      {/** Modals & Overlays **/}
      <WeatherAtmosphereOverlay />
      <MorningIncidentModal />
      <CrisisDefenseModal />
      {conflictModalData && (
        <SaveConflictModal
          isOpen={Boolean(conflictModalData)}
          localSave={conflictModalData.localSave}
          cloudSave={conflictModalData.cloudSave}
          onSelectLocal={() => {
            // Keep local: force upload local state to cloud immediately
            cloudSyncEngine.flushImmediateSave();
            setConflictModalData(null);
          }}
          onSelectCloud={() => {
            // Restore cloud save
            if (conflictModalData.cloudSave.state) {
              useGameStore.setState(conflictModalData.cloudSave.state);
            }
            setConflictModalData(null);
          }}
        />
      )}
      <EventDetailModal
        isOpen={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        onOpenRelics={() => {
          setEventModalOpen(false);
          setRelicsModalOpen(true);
        }}
      />
      <RelicMonumentsPanel
        isOpen={relicsModalOpen}
        onClose={() => setRelicsModalOpen(false)}
      />

      {/** Floating Notifications */}
      <FloatingNumbers />

      {/** Mobile Quick-Action Dock (Rendered on mobile coarse touch devices) */}
      {isMobileDevice && (
        <div className="fixed bottom-3 right-3 z-40">
          <MobileActionDock
            onOpenBarn={() => setActiveTab('barn')}
            onOpenProduce={() => setActiveTab('production')}
            onOpenOrders={() => setActiveTab('orders')}
          />
        </div>
      )}
    </div>
  );
}
