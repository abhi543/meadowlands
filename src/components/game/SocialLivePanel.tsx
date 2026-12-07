'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useGameStore } from '@/game/store';
import { CROPS } from '@/game/data';
import {
  cloudSyncEngine,
  type PublicEstateSnapshot,
  type CaravanGiftRecord,
} from '@/lib/firebase/cloudSyncEngine';
import type { DailyClimateChallenge } from '@/app/api/route';
import { playCashRegisterSound, playVictoryChime } from '@/lib/soundEffects';

const DAILY_CLAIM_STORAGE_KEY = 'meadowlands_daily_climate_claim_v1';

const GIFT_BUNDLES = [
  { id: 'starter', label: 'Trail Ration Crate', coins: 50, gems: 1 },
  { id: 'artisan', label: 'Artisan Caravan Chest', coins: 150, gems: 3 },
  { id: 'royal', label: 'Royal Valley Tribute', coins: 350, gems: 6 },
];

export function SocialLivePanel() {
  const level = useGameStore(s => s.level);
  const coins = useGameStore(s => s.coins);
  const gems = useGameStore(s => s.gems);
  const unlockedPlots = useGameStore(s => s.unlockedPlots);
  const animals = useGameStore(s => s.animals || []);
  const silo = useGameStore(s => s.silo || {});
  const addNotification = useGameStore(s => s.addNotification);

  // Daily Synced Climate Challenge state
  const [challenge, setChallenge] = useState<DailyClimateChallenge | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(true);
  const [claimedDateKey, setClaimedDateKey] = useState<string | null>(null);

  // Leaderboard & Neighbor Visit state
  const [estates, setEstates] = useState<PublicEstateSnapshot[]>([]);
  const [boardLoading, setBoardLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [visitingEstate, setVisitingEstate] = useState<PublicEstateSnapshot | null>(null);

  // Caravan Gift Code state
  const [selectedBundleId, setSelectedBundleId] = useState<string>('starter');
  const [generatedGift, setGeneratedGift] = useState<CaravanGiftRecord | null>(null);
  const [creatingGift, setCreatingGift] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [giftFeedback, setGiftFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DAILY_CLAIM_STORAGE_KEY);
      if (saved) setClaimedDateKey(saved);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const loadDailyChallenge = useCallback(async () => {
    setChallengeLoading(true);
    try {
      const res = await fetch('/api', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.challenge) {
          setChallenge(data.challenge);
        }
      }
    } catch (err) {
      console.warn('[SocialLivePanel] Failed to fetch /api climate challenge:', err);
    } finally {
      setChallengeLoading(false);
    }
  }, []);

  const loadLeaderboard = useCallback(async () => {
    setBoardLoading(true);
    try {
      const list = await cloudSyncEngine.fetchLeaderboardEstates(15);
      setEstates(list);
    } finally {
      setBoardLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDailyChallenge();
    loadLeaderboard();
  }, [loadDailyChallenge, loadLeaderboard]);

  const handleClaimChallenge = () => {
    if (!challenge || claimedDateKey === challenge.dateKey) return;
    useGameStore.setState(state => ({
      coins: state.coins + challenge.reward.coins,
      gems: state.gems + challenge.reward.gems,
      xp: state.xp + challenge.reward.xp,
      isDirty: true,
    }));
    try {
      window.localStorage.setItem(DAILY_CLAIM_STORAGE_KEY, challenge.dateKey);
    } catch {
      // Ignore storage errors
    }
    setClaimedDateKey(challenge.dateKey);
    playVictoryChime();
    addNotification(
      `🌍 Daily Climate Challenge "${challenge.title}" claimed! +${challenge.reward.coins} Coins, +${challenge.reward.gems} Gems`,
      '🌍',
      'event'
    );
  };

  const getTopCropName = (): string => {
    let bestCrop = 'Wheat';
    let bestQty = 0;
    for (const [cropId, qty] of Object.entries(silo)) {
      if ((qty || 0) > bestQty && cropId in CROPS) {
        bestQty = qty;
        bestCrop = CROPS[cropId]?.name || cropId;
      }
    }
    return bestCrop;
  };

  const handlePublishEstate = async () => {
    setPublishing(true);
    try {
      const telemetry = cloudSyncEngine.getTelemetry();
      const name = telemetry.displayName || 'Valley Steward';
      await cloudSyncEngine.publishPublicEstate({
        estateName: `${name}'s Meadowlands`,
        level,
        coins,
        gems,
        unlockedPlots,
        animalCount: animals.length,
        topCrop: getTopCropName(),
        bio: `Lv.${level} homestead with ${unlockedPlots} plots & ${animals.length} animals.`,
      });
      await loadLeaderboard();
      playCashRegisterSound();
      addNotification('📣 Your estate snapshot was published to the Valley Leaderboard!', '🏆', 'event');
    } finally {
      setPublishing(false);
    }
  };

  const handleCreateGift = async () => {
    const bundle = GIFT_BUNDLES.find(b => b.id === selectedBundleId) || GIFT_BUNDLES[0];
    if (coins < bundle.coins || gems < bundle.gems) {
      setGiftFeedback({
        ok: false,
        text: `Need ${bundle.coins} Coins and ${bundle.gems} Gems to pack this Caravan Crate.`,
      });
      return;
    }

    setCreatingGift(true);
    setGiftFeedback(null);
    try {
      useGameStore.setState(state => ({
        coins: state.coins - bundle.coins,
        gems: state.gems - bundle.gems,
        isDirty: true,
      }));
      const gift = await cloudSyncEngine.createCaravanGiftCode({
        coins: bundle.coins,
        gems: bundle.gems,
        itemLabel: bundle.label,
      });
      setGeneratedGift(gift);
      playCashRegisterSound();
      setGiftFeedback({
        ok: true,
        text: `Packed ${bundle.label}! Share code ${gift.code} with a neighbor.`,
      });
    } finally {
      setCreatingGift(false);
    }
  };

  const handleRedeemGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemCode.trim()) return;
    setRedeeming(true);
    setGiftFeedback(null);
    try {
      const result = await cloudSyncEngine.claimCaravanGiftCode(redeemCode);
      if (!result.ok || !result.gift) {
        setGiftFeedback({ ok: false, text: result.error || 'Could not claim gift code.' });
        return;
      }
      const { gift } = result;
      useGameStore.setState(state => ({
        coins: state.coins + gift.coins,
        gems: state.gems + gift.gems,
        isDirty: true,
      }));
      playVictoryChime();
      setRedeemCode('');
      setGiftFeedback({
        ok: true,
        text: `Claimed ${gift.itemLabel} from ${gift.senderName}: +${gift.coins} Coins, +${gift.gems} Gems!`,
      });
      addNotification(
        `🎁 Caravan Gift claimed (+${gift.coins} Coins, +${gift.gems} Gems)!`,
        '🎁',
        'event'
      );
    } finally {
      setRedeeming(false);
    }
  };

  const isChallengeClaimed = Boolean(challenge && claimedDateKey === challenge.dateKey);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 text-white p-5 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <span>🌐</span> Valley Live &amp; Neighbor Exchange
            </h2>
            <p className="text-xs sm:text-sm text-emerald-50/90 mt-1">
              Synced daily climate briefings, valley estate rankings, read-only neighbor visits, and async caravan gift codes.
            </p>
          </div>
          <button
            onClick={() => {
              loadDailyChallenge();
              loadLeaderboard();
            }}
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold backdrop-blur-sm transition-colors"
          >
            🔄 Refresh Live Feed
          </button>
        </div>
      </div>

      {/* (a) Today's Synced Climate Challenge */}
      <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🌦️</span>
            <div>
              <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                Today&apos;s Synced Climate Challenge
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Seeded globally via <code className="font-mono">/api</code> {challenge ? `· ${challenge.dateKey} UTC` : ''}
              </p>
            </div>
          </div>
          {challenge && (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
              {isChallengeClaimed ? '✅ Claimed Today' : '🟢 Live Now'}
            </span>
          )}
        </div>

        {challengeLoading ? (
          <div className="py-6 text-center text-sm text-stone-500">Syncing today&apos;s climate bulletin...</div>
        ) : challenge ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
            <div className="lg:col-span-2 space-y-2">
              <div className="text-lg font-black text-stone-900 dark:text-white">{challenge.title}</div>
              <p className="text-sm text-stone-600 dark:text-stone-300">{challenge.description}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-xs font-bold">
                  ⚡ {challenge.climateModifier.label}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-900/30 text-sky-800 dark:text-sky-300 text-xs font-bold">
                  🎯 {challenge.targetGoal.label}
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-800/70 border border-stone-200 dark:border-stone-700 p-4 flex flex-col gap-3">
              <div className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Daily Dispatch Reward
              </div>
              <div className="flex items-center gap-3 text-sm font-black text-stone-900 dark:text-white">
                <span>🪙 {challenge.reward.coins}</span>
                <span>💎 {challenge.reward.gems}</span>
                <span>⭐ {challenge.reward.xp} XP</span>
              </div>
              <button
                onClick={handleClaimChallenge}
                disabled={isChallengeClaimed}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all ${
                  isChallengeClaimed
                    ? 'bg-stone-200 dark:bg-stone-700 text-stone-500 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                }`}
              >
                {isChallengeClaimed ? 'Reward Claimed for Today' : 'Participate & Claim Daily Bonus'}
              </button>
            </div>
          </div>
        ) : (
          <div className="py-4 text-sm text-rose-500">Unable to load climate challenge. Try refreshing.</div>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* (b) Estate Leaderboard & Read-Only Neighbor Visits */}
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 p-5 shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <span>🏆</span> Valley Estate Leaderboard
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Publish your homestead snapshot or inspect a neighbor&apos;s estate (read-only).
              </p>
            </div>
            <button
              onClick={handlePublishEstate}
              disabled={publishing}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-extrabold transition-colors"
            >
              {publishing ? 'Publishing...' : '📣 Publish My Estate'}
            </button>
          </div>

          {boardLoading ? (
            <div className="py-8 text-center text-sm text-stone-500">Loading valley estates...</div>
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {estates.map((estate, idx) => (
                <div
                  key={estate.userId}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-black text-xs flex items-center justify-center flex-shrink-0">
                      #{idx + 1}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-stone-900 dark:text-stone-100 truncate">
                        {estate.estateName}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                        {estate.displayName} · Lv.{estate.level} · 🪙 {estate.coins.toLocaleString()} · 🌾 {estate.unlockedPlots} plots
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setVisitingEstate(estate)}
                    className="px-3 py-1.5 rounded-lg bg-teal-100 hover:bg-teal-200 dark:bg-teal-900/40 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 text-xs font-bold flex-shrink-0 transition-colors"
                  >
                    👀 Visit
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* (c) Async Caravan Gift Code Generator & Redeemer */}
        <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 p-5 shadow-sm space-y-5">
          <div>
            <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>🎁</span> Async Caravan Gift Codes
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Pack coins &amp; gems into a shareable Caravan code, or redeem a code from a fellow steward.
            </p>
          </div>

          {/* Generator */}
          <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              Send a Caravan Crate
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {GIFT_BUNDLES.map(bundle => (
                <button
                  key={bundle.id}
                  type="button"
                  onClick={() => setSelectedBundleId(bundle.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    selectedBundleId === bundle.id
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30'
                      : 'border-stone-200 dark:border-stone-700 hover:border-stone-300'
                  }`}
                >
                  <div className="text-xs font-extrabold text-stone-900 dark:text-stone-100">{bundle.label}</div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                    🪙 {bundle.coins} · 💎 {bundle.gems}
                  </div>
                </button>
              ))}
            </div>
            <button
              onClick={handleCreateGift}
              disabled={creatingGift}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 text-xs font-black transition-colors"
            >
              {creatingGift ? 'Generating Code...' : '📦 Generate Caravan Gift Code'}
            </button>
            {generatedGift && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-dashed border-amber-400">
                <code className="text-xs font-mono font-black text-amber-700 dark:text-amber-300">
                  {generatedGift.code}
                </code>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(generatedGift.code)}
                  className="px-2.5 py-1 rounded-md bg-stone-100 dark:bg-stone-800 text-[11px] font-bold hover:bg-stone-200"
                >
                  📋 Copy
                </button>
              </div>
            )}
          </div>

          {/* Redeemer */}
          <form onSubmit={handleRedeemGift} className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-stone-600 dark:text-stone-300">
              Redeem a Caravan Code
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={redeemCode}
                onChange={e => setRedeemCode(e.target.value)}
                placeholder="CARAVAN-XXXXXX"
                className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={redeeming || !redeemCode.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold transition-colors"
              >
                {redeeming ? 'Claiming...' : 'Redeem'}
              </button>
            </div>
          </form>

          {giftFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-bold ${
                giftFeedback.ok
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
              }`}
            >
              {giftFeedback.text}
            </div>
          )}
        </section>
      </div>

      {/* Read-Only Neighbor Estate Visit Preview Modal */}
      {visitingEstate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 mb-1">
                  Read-Only Neighbor Visit
                </span>
                <h4 className="text-lg font-black text-stone-900 dark:text-white">
                  {visitingEstate.estateName}
                </h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Steward: {visitingEstate.displayName}
                </p>
              </div>
              <button
                onClick={() => setVisitingEstate(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                ✕
              </button>
            </div>

            <p className="text-xs italic text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-800/70 p-3 rounded-xl">
              &ldquo;{visitingEstate.bio}&rdquo;
            </p>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                <div className="text-stone-400 font-bold">Estate Level</div>
                <div className="text-base font-black text-stone-900 dark:text-white">Lv. {visitingEstate.level}</div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                <div className="text-stone-400 font-bold">Treasury</div>
                <div className="text-base font-black text-amber-600 dark:text-amber-400">
                  🪙 {visitingEstate.coins.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                <div className="text-stone-400 font-bold">Cultivated Plots</div>
                <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                  🌾 {visitingEstate.unlockedPlots}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60">
                <div className="text-stone-400 font-bold">Herd &amp; Specialty</div>
                <div className="text-sm font-black text-stone-900 dark:text-white truncate">
                  🐄 {visitingEstate.animalCount} · {visitingEstate.topCrop}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setVisitingEstate(null)}
                className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-extrabold"
              >
                Return to My Farm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
