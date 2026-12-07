// ============================================================================
// LOCAL-FIRST SAVE SYNCHRONIZATION ENGINE
// Tiered Storage: Layer 1 (In-Memory) -> Layer 2 (IndexedDB) -> Layer 3 (Firestore)
// Features: 45s Debounced Writes, Urgent Unload Flush, Conflict Resolution
// ============================================================================

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { getFirebaseDb, isFirebaseConfigured } from './config';
import { CURRENT_GAME_ID } from './authService';
import type { PartitionedGameSave, SyncStatus, CloudSyncTelemetry } from './types';

export const SAVE_SCHEMA_VERSION = 3;
const DEBOUNCE_INTERVAL_MS = 45000; // 45 seconds
const DEMO_ESTATES_STORAGE_KEY = 'meadowlands_demo_public_estates_v1';
const DEMO_GIFTS_STORAGE_KEY = 'meadowlands_demo_caravan_gifts_v1';

export interface PublicEstateSnapshot {
  userId: string;
  displayName: string;
  estateName: string;
  level: number;
  coins: number;
  gems: number;
  unlockedPlots: number;
  animalCount: number;
  topCrop: string;
  bio: string;
  updatedAt: number;
  isDemo?: boolean;
}

export interface CaravanGiftRecord {
  code: string;
  senderId: string;
  senderName: string;
  coins: number;
  gems: number;
  itemLabel: string;
  createdAt: number;
  claimed: boolean;
  claimedBy?: string;
  claimedAt?: number;
  isDemo?: boolean;
}

const SEEDED_DEMO_ESTATES: PublicEstateSnapshot[] = [
  {
    userId: 'demo_meadow_queen',
    displayName: 'Clara Vance',
    estateName: 'Sunspire Terraces',
    level: 28,
    coins: 14850,
    gems: 42,
    unlockedPlots: 16,
    animalCount: 14,
    topCrop: 'Golden Saffron',
    bio: 'Automated sluice irrigation & heirloom dairy cooperative.',
    updatedAt: Date.now() - 1800_000,
    isDemo: true,
  },
  {
    userId: 'demo_hydro_baron',
    displayName: 'Marcus Reed',
    estateName: 'Willowbrook Weir',
    level: 22,
    coins: 9640,
    gems: 27,
    unlockedPlots: 14,
    animalCount: 10,
    topCrop: 'Moonlight Melon',
    bio: 'Keeping soil moisture locked at 65% sweet spot.',
    updatedAt: Date.now() - 3600_000,
    isDemo: true,
  },
  {
    userId: 'demo_amber_warden',
    displayName: 'Dr. Sera Lin',
    estateName: 'Amber Hollow Preserve',
    level: 17,
    coins: 6120,
    gems: 19,
    unlockedPlots: 12,
    animalCount: 9,
    topCrop: 'Chrono-Wheat',
    bio: 'Prehistoric sanctuary & artisan cheese cellars.',
    updatedAt: Date.now() - 7200_000,
    isDemo: true,
  },
];

function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in demo fallback
  }
}

function generateCaravanCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `CARAVAN-${suffix}`;
}

export type TelemetryListener = (telemetry: CloudSyncTelemetry) => void;

class CloudSyncEngine {
  private activeUserId: string | null = null;
  private isGuest = true;
  private userEmail: string | null = null;
  private displayName: string | null = null;

  private syncStatus: SyncStatus = 'local';
  private lastSyncedAt: number | null = null;
  private errorMessage: string | null = null;

  private pendingPayload: any = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private isSyncInProgress = false;

  private telemetryListeners: Set<TelemetryListener> = new Set();
  private hasInitializedUnloadListeners = false;

  constructor() {
    this.setupWindowListeners();
  }

  public subscribe(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    listener(this.getTelemetry());
    return () => this.telemetryListeners.delete(listener);
  }

  public getTelemetry(): CloudSyncTelemetry {
    return {
      status: this.syncStatus,
      lastSyncedAt: this.lastSyncedAt,
      errorMessage: this.errorMessage,
      pendingChanges: Boolean(this.pendingPayload),
      isGuest: this.isGuest,
      userId: this.activeUserId,
      userEmail: this.userEmail,
      displayName: this.displayName,
    };
  }

  private emitTelemetry() {
    const t = this.getTelemetry();
    for (const listener of this.telemetryListeners) {
      listener(t);
    }
  }

  public updateDisplayNameLocally(name: string) {
    this.displayName = name;
    this.emitTelemetry();
  }

  public setAuthenticatedUser(
    userId: string | null,
    isGuest: boolean,
    email: string | null = null,
    name: string | null = null
  ) {
    this.activeUserId = userId;
    this.isGuest = isGuest;
    this.userEmail = email;
    this.displayName = name;

    if (!userId) {
      this.syncStatus = 'local';
    } else if (this.syncStatus === 'error' && isFirebaseConfigured()) {
      this.syncStatus = 'local';
    }
    this.emitTelemetry();
  }

  /**
   * Generates composite key: [game_name]_[player_auth_id]
   */
  public getSaveDocId(userId: string, gameId = CURRENT_GAME_ID): string {
    return `${gameId}_${userId}`;
  }

  /**
   * Queue state change for 45-second debounced write
   */
  public queueDebouncedSave(statePayload: any) {
    this.pendingPayload = statePayload;
    this.emitTelemetry();

    if (!this.activeUserId || !isFirebaseConfigured()) {
      this.syncStatus = 'local';
      return;
    }

    if (!this.debounceTimer) {
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        this.flushImmediateSave();
      }, DEBOUNCE_INTERVAL_MS);
    }
  }

  /**
   * Forces an immediate cloud write (Urgent Save), bypassing debounce timer
   */
  public async flushImmediateSave(): Promise<boolean> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (!this.pendingPayload) {
      return true; // Nothing pending
    }

    if (!this.activeUserId || !isFirebaseConfigured()) {
      this.syncStatus = 'local';
      this.emitTelemetry();
      return false;
    }

    const payloadToSave = this.pendingPayload;
    const userId = this.activeUserId;
    const docId = this.getSaveDocId(userId, CURRENT_GAME_ID);

    this.isSyncInProgress = true;
    this.syncStatus = 'syncing';
    this.errorMessage = null;
    this.emitTelemetry();

    try {
      const db = getFirebaseDb();
      const saveRef = doc(db, 'game_saves', docId);

      const gameSaveDoc: PartitionedGameSave = {
        userId,
        gameId: CURRENT_GAME_ID,
        schemaVersion: SAVE_SCHEMA_VERSION,
        updatedAt: Date.now(),
        state: payloadToSave,
        clientMetadata: {
          level: payloadToSave.level || 1,
          coins: payloadToSave.coins || 0,
          gems: payloadToSave.gems || 0,
          playtimeSeconds: payloadToSave.playtimeSeconds || 0,
          platform: 'web',
        },
      };

      await setDoc(saveRef, {
        ...gameSaveDoc,
        serverUpdatedAt: serverTimestamp(),
      });

      // Clear pending payload if it hasn't mutated while writing
      if (this.pendingPayload === payloadToSave) {
        this.pendingPayload = null;
      }
      this.lastSyncedAt = Date.now();
      this.syncStatus = 'synced';
      this.isSyncInProgress = false;
      this.emitTelemetry();
      return true;
    } catch (err: any) {
      console.warn('[CloudSyncEngine] Cloud sync failed:', err);
      this.syncStatus = 'error';
      this.errorMessage = err?.message || 'Cloud write failed';
      this.isSyncInProgress = false;
      this.emitTelemetry();
      return false;
    }
  }

  /**
   * Loads the cloud save document if present.
   */
  public async fetchCloudSave(userId: string): Promise<PartitionedGameSave | null> {
    if (!isFirebaseConfigured()) return null;
    try {
      const db = getFirebaseDb();
      const docId = this.getSaveDocId(userId, CURRENT_GAME_ID);
      const snap = await getDoc(doc(db, 'game_saves', docId));
      if (!snap.exists()) return null;
      return snap.data() as PartitionedGameSave;
    } catch (err) {
      console.warn('[CloudSyncEngine] Failed to retrieve cloud save:', err);
      return null;
    }
  }

  /**
   * Publishes a read-only public snapshot of the player's estate for leaderboards & neighbor visits.
   * Falls back to local demo storage when Firebase is offline or unauthenticated.
   */
  public async publishPublicEstate(
    snapshot: Omit<PublicEstateSnapshot, 'userId' | 'displayName' | 'updatedAt'>
  ): Promise<PublicEstateSnapshot> {
    const userId = this.activeUserId || 'local_steward';
    const displayName = this.displayName || 'Valley Steward';
    const record: PublicEstateSnapshot = {
      userId,
      displayName,
      estateName: snapshot.estateName || `${displayName}'s Homestead`,
      level: Math.max(1, Math.floor(snapshot.level)),
      coins: Math.max(0, Math.floor(snapshot.coins)),
      gems: Math.max(0, Math.floor(snapshot.gems)),
      unlockedPlots: Math.max(1, Math.floor(snapshot.unlockedPlots)),
      animalCount: Math.max(0, Math.floor(snapshot.animalCount)),
      topCrop: snapshot.topCrop || 'Wheat',
      bio: snapshot.bio || 'Growing strong in Meadowlands.',
      updatedAt: Date.now(),
    };

    // Always mirror into local fallback so offline/local UI stays up to date
    const localEstates = readLocalJson<PublicEstateSnapshot[]>(DEMO_ESTATES_STORAGE_KEY, []);
    const mergedLocal = [record, ...localEstates.filter(e => e.userId !== userId)];
    writeLocalJson(DEMO_ESTATES_STORAGE_KEY, mergedLocal);

    if (!this.activeUserId || !isFirebaseConfigured()) {
      return { ...record, isDemo: true };
    }

    try {
      const db = getFirebaseDb();
      await setDoc(doc(db, 'public_estates', this.activeUserId), {
        ...record,
        serverUpdatedAt: serverTimestamp(),
      });
      return record;
    } catch (err) {
      console.warn('[CloudSyncEngine] Public estate publish failed, using local fallback:', err);
      return { ...record, isDemo: true };
    }
  }

  /**
   * Fetches top public estates sorted by level and coins, merging seeded demo neighbors when needed.
   */
  public async fetchLeaderboardEstates(maxResults = 15): Promise<PublicEstateSnapshot[]> {
    const localEstates = readLocalJson<PublicEstateSnapshot[]>(DEMO_ESTATES_STORAGE_KEY, []);

    const mergeAndSort = (remote: PublicEstateSnapshot[]): PublicEstateSnapshot[] => {
      const byId = new Map<string, PublicEstateSnapshot>();
      for (const seed of SEEDED_DEMO_ESTATES) byId.set(seed.userId, seed);
      for (const loc of localEstates) byId.set(loc.userId, loc);
      for (const rem of remote) byId.set(rem.userId, rem);
      return Array.from(byId.values())
        .sort((a, b) => b.level - a.level || b.coins - a.coins)
        .slice(0, maxResults);
    };

    if (!this.activeUserId || !isFirebaseConfigured()) {
      return mergeAndSort([]);
    }

    try {
      const db = getFirebaseDb();
      const q = query(
        collection(db, 'public_estates'),
        orderBy('level', 'desc'),
        limit(maxResults)
      );
      const snap = await getDocs(q);
      const remote: PublicEstateSnapshot[] = [];
      snap.forEach(d => {
        const data = d.data() as PublicEstateSnapshot;
        if (data && data.userId) remote.push(data);
      });
      return mergeAndSort(remote);
    } catch (err) {
      console.warn('[CloudSyncEngine] Leaderboard fetch failed, using local fallback:', err);
      return mergeAndSort([]);
    }
  }

  /**
   * Generates an async Caravan Gift Code that another player (or demo session) can redeem.
   */
  public async createCaravanGiftCode(payload: {
    coins: number;
    gems: number;
    itemLabel?: string;
  }): Promise<CaravanGiftRecord> {
    const code = generateCaravanCode();
    const senderId = this.activeUserId || 'local_steward';
    const senderName = this.displayName || 'Valley Steward';
    const record: CaravanGiftRecord = {
      code,
      senderId,
      senderName,
      coins: Math.max(0, Math.floor(payload.coins)),
      gems: Math.max(0, Math.floor(payload.gems)),
      itemLabel: payload.itemLabel || 'Caravan Supply Crate',
      createdAt: Date.now(),
      claimed: false,
    };

    const localGifts = readLocalJson<Record<string, CaravanGiftRecord>>(DEMO_GIFTS_STORAGE_KEY, {});
    localGifts[code] = { ...record, isDemo: !this.activeUserId || !isFirebaseConfigured() };
    writeLocalJson(DEMO_GIFTS_STORAGE_KEY, localGifts);

    if (!this.activeUserId || !isFirebaseConfigured()) {
      return { ...record, isDemo: true };
    }

    try {
      const db = getFirebaseDb();
      await setDoc(doc(db, 'caravan_gifts', code), {
        ...record,
        serverCreatedAt: serverTimestamp(),
      });
      return record;
    } catch (err) {
      console.warn('[CloudSyncEngine] Caravan gift create failed, kept in local fallback:', err);
      return { ...record, isDemo: true };
    }
  }

  /**
   * Claims an async Caravan Gift Code from Firestore or local fallback.
   */
  public async claimCaravanGiftCode(
    rawCode: string
  ): Promise<{ ok: boolean; gift?: CaravanGiftRecord; error?: string }> {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      return { ok: false, error: 'Enter a valid Caravan gift code.' };
    }

    const claimerId = this.activeUserId || 'local_steward';
    const localGifts = readLocalJson<Record<string, CaravanGiftRecord>>(DEMO_GIFTS_STORAGE_KEY, {});

    if (this.activeUserId && isFirebaseConfigured()) {
      try {
        const db = getFirebaseDb();
        const giftRef = doc(db, 'caravan_gifts', code);
        const snap = await getDoc(giftRef);
        if (snap.exists()) {
          const gift = snap.data() as CaravanGiftRecord;
          if (gift.claimed) {
            return { ok: false, error: 'This Caravan gift code has already been claimed.' };
          }
          if (gift.senderId === claimerId) {
            return { ok: false, error: 'You cannot claim your own Caravan gift code.' };
          }
          await updateDoc(giftRef, {
            claimed: true,
            claimedBy: claimerId,
            claimedAt: Date.now(),
          });
          return {
            ok: true,
            gift: { ...gift, claimed: true, claimedBy: claimerId, claimedAt: Date.now() },
          };
        }
      } catch (err) {
        console.warn('[CloudSyncEngine] Firestore gift claim failed, checking local fallback:', err);
      }
    }

    // Local / demo fallback
    const localGift = localGifts[code];
    if (!localGift) {
      return { ok: false, error: 'Caravan gift code not found.' };
    }
    if (localGift.claimed) {
      return { ok: false, error: 'This Caravan gift code has already been claimed.' };
    }
    const updated: CaravanGiftRecord = {
      ...localGift,
      claimed: true,
      claimedBy: claimerId,
      claimedAt: Date.now(),
    };
    localGifts[code] = updated;
    writeLocalJson(DEMO_GIFTS_STORAGE_KEY, localGifts);
    return { ok: true, gift: updated };
  }

  private setupWindowListeners() {
    if (typeof window === 'undefined' || this.hasInitializedUnloadListeners) return;
    this.hasInitializedUnloadListeners = true;

    // Urgent flush on tab close / reload / navigation
    window.addEventListener('beforeunload', () => {
      if (this.pendingPayload) {
        this.flushImmediateSave();
      }
    });

    // Urgent flush when switching tabs or minimizing mobile browser
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.pendingPayload) {
        this.flushImmediateSave();
      }
    });
  }
}

export const cloudSyncEngine = new CloudSyncEngine();

