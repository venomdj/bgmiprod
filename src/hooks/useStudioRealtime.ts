import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BgmiMap,
  OverlayConfig,
  ProductionTier,
  StudioDatabase,
  Team,
  TournamentRules,
  UnitStatus,
} from '../engine/types';
import type { RawEventInput } from '../engine/matchEngine';
import {
  applyCreateTournament,
  applyCreateUnit,
  applyDeleteArchivedMatch,
  applyDeleteTournament,
  applyDeleteUnit,
  applyEndMatch,
  applyLogEvent,
  applyResetMatch,
  applyUndoEvent,
  applyUpdateTournament,
  applyUpdateUnit,
  createFreshDemoDatabase,
} from '../engine/studioStore';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'local';

const LOCAL_STORAGE_KEY = 'xr_production_studio_db_v1';
const BROADCAST_CHANNEL_NAME = 'xr_production_studio_sync_v1';

export interface StudioActions {
  createTournament: (payload: {
    name: string;
    organizer: string;
    stage: string;
    startDate: string;
    defaultTier?: ProductionTier;
    defaultMap?: BgmiMap;
    teams?: Team[];
  }) => Promise<void>;
  updateTournament: (
    id: string,
    payload: {
      name?: string;
      organizer?: string;
      stage?: string;
      startDate?: string;
      rules?: Partial<TournamentRules>;
      teams?: Team[];
      autoAssignNewTeams?: boolean;
    },
  ) => Promise<void>;
  deleteTournament: (id: string) => Promise<void>;
  createUnit: (payload: {
    tournamentId: string;
    name: string;
    lobbyLabel: string;
    tier: ProductionTier;
    map: BgmiMap;
    matchNumber: number;
    operatorName: string;
    casterName: string;
    planePathLabel?: string;
  }) => Promise<string | null>;
  updateUnit: (
    id: string,
    payload: {
      name?: string;
      lobbyLabel?: string;
      tier?: ProductionTier;
      status?: UnitStatus;
      map?: BgmiMap;
      matchNumber?: number;
      operatorName?: string;
      casterName?: string;
      teamIds?: string[];
      overlay?: Partial<OverlayConfig>;
    },
  ) => Promise<void>;
  deleteUnit: (id: string) => Promise<void>;
  logEvent: (unitId: string, event: RawEventInput) => Promise<void>;
  undoEvent: (unitId: string) => Promise<void>;
  endMatch: (unitId: string) => Promise<void>;
  resetMatch: (unitId: string) => Promise<void>;
  deleteArchivedMatch: (unitId: string, matchId: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
}

function loadLocalDb(): StudioDatabase {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioDatabase;
      if (parsed && Array.isArray(parsed.tournaments) && Array.isArray(parsed.units)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  const fresh = createFreshDemoDatabase();
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore quota errors
  }
  return fresh;
}

function saveLocalDb(next: StudioDatabase, channel: BroadcastChannel | null) {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
  try {
    channel?.postMessage({ type: 'LOCAL_SYNC', db: next });
  } catch {
    // Ignore BroadcastChannel errors
  }
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`API unavailable (${res.status})`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function useStudioRealtime() {
  const [db, setDb] = useState<StudioDatabase | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [error, setError] = useState<string | null>(null);

  const modeRef = useRef<'server' | 'local'>('server');
  const dbRef = useRef<StudioDatabase | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const updateDbState = useCallback((next: StudioDatabase) => {
    dbRef.current = next;
    setDb(next);
  }, []);

  const commitLocal = useCallback(
    (next: StudioDatabase) => {
      updateDbState(next);
      saveLocalDb(next, channelRef.current);
    },
    [updateDbState],
  );

  const activateLocalFallback = useCallback(() => {
    modeRef.current = 'local';
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    wsRef.current?.close();
    wsRef.current = null;

    const localData = loadLocalDb();
    updateDbState(localData);
    setConnection('local');
    setError(null);
  }, [updateDbState]);

  const probeAndConnect = useCallback(async () => {
    try {
      const res = await fetch('/api/state', {
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        // Static deployment (e.g. Vercel without Node Express backend): switch cleanly to Local + BroadcastChannel mode
        activateLocalFallback();
        return;
      }

      const data = (await res.json()) as { db?: StudioDatabase };
      if (!data?.db) {
        activateLocalFallback();
        return;
      }

      modeRef.current = 'server';
      updateDbState(data.db);
      setError(null);

      // Connect live WebSocket to server
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      const connectWs = () => {
        if (modeRef.current !== 'server') return;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setConnection('connected');
          setError(null);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.type === 'STATE_SYNC' && msg.db) {
              updateDbState(msg.db);
            }
          } catch {
            // ignore malformed frames
          }
        };

        ws.onclose = () => {
          if (modeRef.current !== 'server') return;
          setConnection('reconnecting');
          reconnectTimerRef.current = window.setTimeout(connectWs, 2000);
        };

        ws.onerror = () => {
          ws.close();
        };
      };

      connectWs();
    } catch {
      activateLocalFallback();
    }
  }, [activateLocalFallback, updateDbState]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (evt) => {
        if (modeRef.current === 'local' && evt.data?.type === 'LOCAL_SYNC' && evt.data.db) {
          updateDbState(evt.data.db);
        }
      };
    }

    const onStorage = (evt: StorageEvent) => {
      if (modeRef.current === 'local' && evt.key === LOCAL_STORAGE_KEY && evt.newValue) {
        try {
          const parsed = JSON.parse(evt.newValue) as StudioDatabase;
          if (parsed?.tournaments && parsed?.units) {
            updateDbState(parsed);
          }
        } catch {
          // ignore corrupted storage
        }
      }
    };
    window.addEventListener('storage', onStorage);

    probeAndConnect();

    return () => {
      window.removeEventListener('storage', onStorage);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      channelRef.current?.close();
    };
  }, [probeAndConnect, updateDbState]);

  const actions: StudioActions = {
    async createTournament(payload) {
      if (modeRef.current === 'local' && dbRef.current) {
        const { db: next } = applyCreateTournament(dbRef.current, payload);
        commitLocal(next);
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>('/api/tournaments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      updateDbState(res.db);
    },
    async updateTournament(id, payload) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyUpdateTournament(dbRef.current, id, payload));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/tournaments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      updateDbState(res.db);
    },
    async deleteTournament(id) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyDeleteTournament(dbRef.current, id));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/tournaments/${id}`, {
        method: 'DELETE',
      });
      updateDbState(res.db);
    },
    async createUnit(payload) {
      if (modeRef.current === 'local' && dbRef.current) {
        const { db: next, unit } = applyCreateUnit(dbRef.current, payload);
        commitLocal(next);
        return unit.id;
      }
      const res = await apiRequest<{ unit: { id: string }; db: StudioDatabase }>('/api/units', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      updateDbState(res.db);
      return res.unit?.id ?? null;
    },
    async updateUnit(id, payload) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyUpdateUnit(dbRef.current, id, payload));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      updateDbState(res.db);
    },
    async deleteUnit(id) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyDeleteUnit(dbRef.current, id));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${id}`, {
        method: 'DELETE',
      });
      updateDbState(res.db);
    },
    async logEvent(unitId, event) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyLogEvent(dbRef.current, unitId, event));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/events`, {
        method: 'POST',
        body: JSON.stringify(event),
      });
      updateDbState(res.db);
    },
    async undoEvent(unitId) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyUndoEvent(dbRef.current, unitId));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/undo`, {
        method: 'POST',
      });
      updateDbState(res.db);
    },
    async endMatch(unitId) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyEndMatch(dbRef.current, unitId));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/end-match`, {
        method: 'POST',
      });
      updateDbState(res.db);
    },
    async resetMatch(unitId) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyResetMatch(dbRef.current, unitId));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/reset-match`, {
        method: 'POST',
      });
      updateDbState(res.db);
    },
    async deleteArchivedMatch(unitId, matchId) {
      if (modeRef.current === 'local' && dbRef.current) {
        commitLocal(applyDeleteArchivedMatch(dbRef.current, unitId, matchId));
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>(
        `/api/units/${unitId}/matches/${matchId}`,
        { method: 'DELETE' },
      );
      updateDbState(res.db);
    },
    async resetDemoData() {
      if (modeRef.current === 'local') {
        commitLocal(createFreshDemoDatabase());
        return;
      }
      const res = await apiRequest<{ db: StudioDatabase }>('/api/reset-demo', {
        method: 'POST',
      });
      updateDbState(res.db);
    },
  };

  return { db, connection, error, actions, refresh: probeAndConnect };
}
