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

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting';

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

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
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
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const fetchInitial = useCallback(async () => {
    try {
      const data = await apiRequest<{ db: StudioDatabase }>('/api/state');
      setDb(data.db);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach studio server.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchInitial();

    function connect() {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setConnection('connected');
        setError(null);
      };

      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'STATE_SYNC' && msg.db) {
            setDb(msg.db);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnection('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      active = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [fetchInitial]);

  const actions: StudioActions = {
    async createTournament(payload) {
      const res = await apiRequest<{ db: StudioDatabase }>('/api/tournaments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setDb(res.db);
    },
    async updateTournament(id, payload) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/tournaments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setDb(res.db);
    },
    async deleteTournament(id) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/tournaments/${id}`, {
        method: 'DELETE',
      });
      setDb(res.db);
    },
    async createUnit(payload) {
      const res = await apiRequest<{ unit: { id: string }; db: StudioDatabase }>('/api/units', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setDb(res.db);
      return res.unit?.id ?? null;
    },
    async updateUnit(id, payload) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setDb(res.db);
    },
    async deleteUnit(id) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${id}`, {
        method: 'DELETE',
      });
      setDb(res.db);
    },
    async logEvent(unitId, event) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/events`, {
        method: 'POST',
        body: JSON.stringify(event),
      });
      setDb(res.db);
    },
    async undoEvent(unitId) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/undo`, {
        method: 'POST',
      });
      setDb(res.db);
    },
    async endMatch(unitId) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/end-match`, {
        method: 'POST',
      });
      setDb(res.db);
    },
    async resetMatch(unitId) {
      const res = await apiRequest<{ db: StudioDatabase }>(`/api/units/${unitId}/reset-match`, {
        method: 'POST',
      });
      setDb(res.db);
    },
    async deleteArchivedMatch(unitId, matchId) {
      const res = await apiRequest<{ db: StudioDatabase }>(
        `/api/units/${unitId}/matches/${matchId}`,
        { method: 'DELETE' },
      );
      setDb(res.db);
    },
    async resetDemoData() {
      const res = await apiRequest<{ db: StudioDatabase }>('/api/reset-demo', {
        method: 'POST',
      });
      setDb(res.db);
    },
  };

  return { db, connection, error, actions, refresh: fetchInitial };
}
