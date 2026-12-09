import {
  DEFAULT_BGMI_RULES,
  createArchivedMatchSnapshot,
  deriveMatchState,
  normalizeEventInput,
  validateEventAgainstState,
  type RawEventInput,
} from './matchEngine.ts';
import { createInitialStudioDatabase } from './seedData.ts';
import type {
  BgmiMap,
  OverlayConfig,
  ProductionTier,
  ProductionUnit,
  StudioDatabase,
  Team,
  Tournament,
  TournamentRules,
  UnitStatus,
} from './types.ts';

function cloneDb(db: StudioDatabase): StudioDatabase {
  return JSON.parse(JSON.stringify(db)) as StudioDatabase;
}

export function makeStudioId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36).slice(-4);
  return `${prefix}-${time}${rand}`;
}

function getUnitContext(db: StudioDatabase, unitId: string) {
  const unit = db.units.find((u) => u.id === unitId);
  if (!unit) return null;
  const tournament = db.tournaments.find((t) => t.id === unit.tournamentId);
  if (!tournament) return null;
  const teams =
    unit.teamIds.length > 0
      ? tournament.teams.filter((t) => unit.teamIds.includes(t.id))
      : tournament.teams;
  return { unit, tournament, teams };
}

export function applyCreateTournament(
  prev: StudioDatabase,
  body: {
    name: string;
    organizer?: string;
    stage?: string;
    startDate?: string;
    defaultTier?: ProductionTier;
    defaultMap?: BgmiMap;
    rules?: Partial<TournamentRules>;
    teams?: Team[];
    createDefaultUnit?: boolean;
  },
): { db: StudioDatabase; tournament: Tournament } {
  const name = String(body.name || '').trim();
  if (!name) throw new Error('Tournament name is required.');

  const db = cloneDb(prev);
  const tournament: Tournament = {
    id: makeStudioId('trn'),
    name,
    organizer: String(body.organizer || 'XR Production').trim(),
    stage: String(body.stage || 'LEAGUE STAGE').trim().toUpperCase(),
    startDate: String(body.startDate || new Date().toISOString().slice(0, 10)),
    rules: { ...DEFAULT_BGMI_RULES, ...(body.rules ?? {}) },
    teams: Array.isArray(body.teams) ? body.teams : [],
    createdAt: new Date().toISOString(),
  };

  db.tournaments.unshift(tournament);

  if (body.createDefaultUnit !== false) {
    const tier: ProductionTier = body.defaultTier || 'ADVANCE';
    const unit: ProductionUnit = {
      id: makeStudioId('unit'),
      tournamentId: tournament.id,
      name: 'Unit A · Main Stream',
      lobbyLabel: 'Lobby 1',
      tier,
      status: 'STANDBY',
      map: body.defaultMap || 'ERANGEL',
      matchNumber: 1,
      operatorName: 'Unassigned',
      casterName: 'External / None',
      streamSpec: '2K 60 FPS',
      teamIds: tournament.teams.map((t) => t.id),
      log: [],
      archivedMatches: [],
      overlay: {
        activeScene: 'HUD',
        showAliveBoard: true,
        showMatchBug: true,
        showBanners: true,
        showForecastWidget: false,
        showKillFeed: tier === 'ELITE',
        showPlanePathTag: false,
        planePathLabel: '',
        dismissedBannerId: null,
        pinnedBannerId: null,
      },
      updatedAt: new Date().toISOString(),
    };
    db.units.unshift(unit);
  }

  return { db, tournament };
}

export function applyUpdateTournament(
  prev: StudioDatabase,
  id: string,
  body: {
    name?: string;
    organizer?: string;
    stage?: string;
    startDate?: string;
    rules?: Partial<TournamentRules>;
    teams?: Partial<Team>[];
    autoAssignNewTeams?: boolean;
  },
): StudioDatabase {
  const db = cloneDb(prev);
  const tournament = db.tournaments.find((t) => t.id === id);
  if (!tournament) throw new Error('Tournament not found.');

  if (typeof body.name === 'string' && body.name.trim()) tournament.name = body.name.trim();
  if (typeof body.organizer === 'string') tournament.organizer = body.organizer.trim();
  if (typeof body.stage === 'string') tournament.stage = body.stage.trim().toUpperCase();
  if (typeof body.startDate === 'string') tournament.startDate = body.startDate.trim();
  if (body.rules && typeof body.rules === 'object') {
    tournament.rules = { ...tournament.rules, ...body.rules };
  }

  if (Array.isArray(body.teams)) {
    const sanitizedTeams: Team[] = body.teams.map((t, idx) => ({
      id: (t.id && String(t.id).trim()) || makeStudioId('team'),
      slot: typeof t.slot === 'number' && t.slot > 0 ? Math.floor(t.slot) : idx + 1,
      tag: String(t.tag || `T${idx + 1}`).trim().toUpperCase().slice(0, 6),
      name: String(t.name || `TEAM ${idx + 1}`).trim().toUpperCase().slice(0, 28),
      color: typeof t.color === 'string' && t.color.startsWith('#') ? t.color : '#1fd0e8',
      logoUrl: typeof t.logoUrl === 'string' && t.logoUrl.trim() ? t.logoUrl.trim() : undefined,
      players: [
        String(t.players?.[0] || '').trim(),
        String(t.players?.[1] || '').trim(),
        String(t.players?.[2] || '').trim(),
        String(t.players?.[3] || '').trim(),
      ],
    }));
    tournament.teams = sanitizedTeams;

    const validIds = new Set(sanitizedTeams.map((t) => t.id));
    for (const unit of db.units) {
      if (unit.tournamentId === tournament.id) {
        const kept = unit.teamIds.filter((tid) => validIds.has(tid));
        if (kept.length === 0) {
          unit.teamIds = sanitizedTeams.map((t) => t.id);
        } else {
          for (const team of sanitizedTeams) {
            if (!kept.includes(team.id) && body.autoAssignNewTeams !== false) {
              kept.push(team.id);
            }
          }
          unit.teamIds = kept;
        }
        unit.updatedAt = new Date().toISOString();
      }
    }
  }

  return db;
}

export function applyDeleteTournament(prev: StudioDatabase, id: string): StudioDatabase {
  const db = cloneDb(prev);
  db.tournaments = db.tournaments.filter((t) => t.id !== id);
  db.units = db.units.filter((u) => u.tournamentId !== id);
  return db;
}

export function applyCreateUnit(
  prev: StudioDatabase,
  body: {
    tournamentId: string;
    name: string;
    lobbyLabel?: string;
    tier?: ProductionTier;
    map?: BgmiMap;
    matchNumber?: number;
    operatorName?: string;
    casterName?: string;
    teamIds?: string[];
    planePathLabel?: string;
  },
): { db: StudioDatabase; unit: ProductionUnit } {
  const db = cloneDb(prev);
  const tournament = db.tournaments.find((t) => t.id === body.tournamentId);
  if (!tournament) throw new Error('Valid tournamentId is required.');
  const name = String(body.name || '').trim();
  if (!name) throw new Error('Production unit name is required.');

  const tier: ProductionTier = body.tier || 'ADVANCE';
  const unit: ProductionUnit = {
    id: makeStudioId('unit'),
    tournamentId: tournament.id,
    name,
    lobbyLabel: String(body.lobbyLabel || 'Main Lobby').trim(),
    tier,
    status: 'STANDBY',
    map: body.map || 'ERANGEL',
    matchNumber: Math.max(1, Number(body.matchNumber) || 1),
    operatorName: String(body.operatorName || 'Unassigned').trim(),
    casterName: String(body.casterName || 'None (Clean Feed)').trim(),
    streamSpec: '2K 60 FPS',
    teamIds:
      Array.isArray(body.teamIds) && body.teamIds.length > 0
        ? body.teamIds
        : tournament.teams.map((t) => t.id),
    log: [],
    archivedMatches: [],
    overlay: {
      activeScene: 'HUD',
      showAliveBoard: tier !== 'BASIC',
      showMatchBug: true,
      showBanners: tier !== 'BASIC',
      showForecastWidget: false,
      showKillFeed: tier === 'ELITE',
      showPlanePathTag: false,
      planePathLabel: String(body.planePathLabel || '').trim(),
      dismissedBannerId: null,
      pinnedBannerId: null,
    },
    updatedAt: new Date().toISOString(),
  };

  db.units.push(unit);
  return { db, unit };
}

export function applyUpdateUnit(
  prev: StudioDatabase,
  id: string,
  body: {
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
): StudioDatabase {
  const db = cloneDb(prev);
  const unit = db.units.find((u) => u.id === id);
  if (!unit) throw new Error('Production unit not found.');

  if (typeof body.name === 'string' && body.name.trim()) unit.name = body.name.trim();
  if (typeof body.lobbyLabel === 'string') unit.lobbyLabel = body.lobbyLabel.trim();
  if (body.tier) unit.tier = body.tier;
  if (body.status) unit.status = body.status;
  if (body.map) unit.map = body.map;
  if (typeof body.matchNumber === 'number' && body.matchNumber >= 1) {
    unit.matchNumber = Math.floor(body.matchNumber);
  }
  if (typeof body.operatorName === 'string') unit.operatorName = body.operatorName.trim();
  if (typeof body.casterName === 'string') unit.casterName = body.casterName.trim();
  if (Array.isArray(body.teamIds)) unit.teamIds = body.teamIds;
  if (body.overlay && typeof body.overlay === 'object') {
    unit.overlay = { ...unit.overlay, ...body.overlay };
  }
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function applyDeleteUnit(prev: StudioDatabase, id: string): StudioDatabase {
  const db = cloneDb(prev);
  db.units = db.units.filter((u) => u.id !== id);
  return db;
}

export function applyLogEvent(
  prev: StudioDatabase,
  unitId: string,
  raw: RawEventInput,
): StudioDatabase {
  const db = cloneDb(prev);
  const ctx = getUnitContext(db, unitId);
  if (!ctx) throw new Error('Production unit not found.');

  const { unit, tournament, teams } = ctx;
  const event = normalizeEventInput(raw, makeStudioId('evt'));
  const effectiveRules: TournamentRules = {
    ...tournament.rules,
    recallEnabled: tournament.rules.recallEnabled || unit.map === 'RONDO',
  };

  const currentDerived = deriveMatchState(unit.log, teams, effectiveRules);
  const existingIds = new Set(unit.log.map((e) => e.id));
  const check = validateEventAgainstState(event, currentDerived, effectiveRules, existingIds);
  if (!check.valid) {
    throw new Error(check.reason || 'Invalid match event.');
  }

  unit.log.push(event);
  unit.status = 'LIVE';
  unit.overlay.dismissedBannerId = null;
  unit.overlay.pinnedBannerId = null;
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function applyUndoEvent(prev: StudioDatabase, unitId: string): StudioDatabase {
  const db = cloneDb(prev);
  const unit = db.units.find((u) => u.id === unitId);
  if (!unit) throw new Error('Production unit not found.');
  if (unit.log.length === 0) throw new Error('Event log is already empty.');
  unit.log.pop();
  unit.overlay.dismissedBannerId = null;
  unit.overlay.pinnedBannerId = null;
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function applyEndMatch(prev: StudioDatabase, unitId: string): StudioDatabase {
  const db = cloneDb(prev);
  const ctx = getUnitContext(db, unitId);
  if (!ctx) throw new Error('Production unit not found.');
  const { unit, tournament, teams } = ctx;
  if (teams.length === 0) throw new Error('No teams assigned to this production unit.');

  const effectiveRules: TournamentRules = {
    ...tournament.rules,
    recallEnabled: tournament.rules.recallEnabled || unit.map === 'RONDO',
  };
  const derived = deriveMatchState(unit.log, teams, effectiveRules);
  const archived = createArchivedMatchSnapshot(
    derived,
    unit.matchNumber,
    unit.map,
    effectiveRules,
    makeStudioId('match'),
  );

  unit.archivedMatches.push(archived);
  unit.log = [];
  unit.matchNumber += 1;
  unit.status = 'INTERMISSION';
  unit.overlay.activeScene = 'WWCD';
  unit.overlay.dismissedBannerId = null;
  unit.overlay.pinnedBannerId = null;
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function applyResetMatch(prev: StudioDatabase, unitId: string): StudioDatabase {
  const db = cloneDb(prev);
  const unit = db.units.find((u) => u.id === unitId);
  if (!unit) throw new Error('Production unit not found.');
  unit.log = [];
  unit.overlay.dismissedBannerId = null;
  unit.overlay.pinnedBannerId = null;
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function applyDeleteArchivedMatch(
  prev: StudioDatabase,
  unitId: string,
  matchId: string,
): StudioDatabase {
  const db = cloneDb(prev);
  const unit = db.units.find((u) => u.id === unitId);
  if (!unit) throw new Error('Production unit not found.');
  unit.archivedMatches = unit.archivedMatches.filter((m) => m.id !== matchId);
  unit.updatedAt = new Date().toISOString();
  return db;
}

export function createFreshDemoDatabase(): StudioDatabase {
  return createInitialStudioDatabase();
}
