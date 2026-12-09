import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  DEFAULT_BGMI_RULES,
  createArchivedMatchSnapshot,
  deriveMatchState,
  normalizeEventInput,
  validateEventAgainstState,
} from './src/engine/matchEngine.ts';
import { createInitialStudioDatabase } from './src/engine/seedData.ts';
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
} from './src/engine/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const PRIMARY_DATA_DIR = path.resolve(process.cwd(), 'data');
const FALLBACK_DATA_DIR = '/tmp/xr-studio-data';
let activeDataFile = path.join(PRIMARY_DATA_DIR, 'xr-studio-state.json');

function resolveWritableDataFile(): string {
  for (const dir of [PRIMARY_DATA_DIR, FALLBACK_DATA_DIR]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return path.join(dir, 'xr-studio-state.json');
    } catch {
      // Try next directory
    }
  }
  return activeDataFile;
}

function loadDatabase(): StudioDatabase {
  activeDataFile = resolveWritableDataFile();
  try {
    if (fs.existsSync(activeDataFile)) {
      const raw = fs.readFileSync(activeDataFile, 'utf-8');
      const parsed = JSON.parse(raw) as StudioDatabase;
      if (
        parsed &&
        Array.isArray(parsed.tournaments) &&
        Array.isArray(parsed.units)
      ) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[XR Studio] Failed to load persisted DB, re-seeding:', err);
  }
  const seed = createInitialStudioDatabase();
  saveDatabase(seed);
  return seed;
}

function saveDatabase(db: StudioDatabase): void {
  try {
    const dir = path.dirname(activeDataFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpFile = `${activeDataFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpFile, activeDataFile);
  } catch (err) {
    console.warn('[XR Studio] Persistence write skipped (continuing in memory):', err);
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

async function startServer() {
  let db: StudioDatabase = loadDatabase();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  function broadcastState(changedUnitId?: string) {
    const payload = JSON.stringify({
      type: 'STATE_SYNC',
      db,
      changedUnitId: changedUnitId ?? null,
      serverTime: Date.now(),
    });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  function commit(changedUnitId?: string) {
    saveDatabase(db);
    broadcastState(changedUnitId);
  }

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'STATE_SYNC',
        db,
        changedUnitId: null,
        serverTime: Date.now(),
      }),
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', serverTime: Date.now() }));
        } else if (msg?.type === 'REQUEST_SYNC') {
          ws.send(
            JSON.stringify({
              type: 'STATE_SYNC',
              db,
              changedUnitId: null,
              serverTime: Date.now(),
            }),
          );
        }
      } catch {
        // Ignore malformed socket frames
      }
    });
  });

  // Helper to resolve unit + parent tournament + assigned teams
  function getUnitContext(unitId: string) {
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

  // --- REST API ---

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, clients: wss.clients.size, units: db.units.length });
  });

  app.get('/api/state', (_req, res) => {
    res.json({ db, serverTime: Date.now() });
  });

  // Tournaments
  app.post('/api/tournaments', (req, res) => {
    const body = req.body ?? {};
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Tournament name is required.' });
      return;
    }

    const tournament: Tournament = {
      id: makeId('trn'),
      name,
      organizer: String(body.organizer || 'XR Production').trim(),
      stage: String(body.stage || 'LEAGUE STAGE').trim().toUpperCase(),
      startDate: String(body.startDate || new Date().toISOString().slice(0, 10)),
      rules: {
        ...DEFAULT_BGMI_RULES,
        ...(body.rules ?? {}),
      },
      teams: Array.isArray(body.teams) ? body.teams : [],
      createdAt: new Date().toISOString(),
    };

    db.tournaments.unshift(tournament);

    // Optionally spin up an initial production unit for convenience
    if (body.createDefaultUnit !== false) {
      const unit: ProductionUnit = {
        id: makeId('unit'),
        tournamentId: tournament.id,
        name: 'Unit A · Main Stream',
        lobbyLabel: 'Lobby 1',
        tier: (body.defaultTier as ProductionTier) || 'ADVANCE',
        status: 'STANDBY',
        map: (body.defaultMap as BgmiMap) || 'ERANGEL',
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
          showKillFeed: body.defaultTier === 'ELITE',
          showPlanePathTag: false,
          planePathLabel: '',
          dismissedBannerId: null,
          pinnedBannerId: null,
        },
        updatedAt: new Date().toISOString(),
      };
      db.units.unshift(unit);
    }

    commit();
    res.status(201).json({ tournament, db });
  });

  app.patch('/api/tournaments/:id', (req, res) => {
    const tournament = db.tournaments.find((t) => t.id === req.params.id);
    if (!tournament) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }

    const body = req.body ?? {};
    if (typeof body.name === 'string' && body.name.trim()) {
      tournament.name = body.name.trim();
    }
    if (typeof body.organizer === 'string') {
      tournament.organizer = body.organizer.trim();
    }
    if (typeof body.stage === 'string') {
      tournament.stage = body.stage.trim().toUpperCase();
    }
    if (typeof body.startDate === 'string') {
      tournament.startDate = body.startDate.trim();
    }
    if (body.rules && typeof body.rules === 'object') {
      tournament.rules = {
        ...tournament.rules,
        ...(body.rules as Partial<TournamentRules>),
      };
    }
    if (Array.isArray(body.teams)) {
      const sanitizedTeams: Team[] = body.teams.map((t: Partial<Team>, idx: number) => ({
        id: (t.id && String(t.id).trim()) || makeId('team'),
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

      // Sync newly added teams into units of this tournament that track all teams, and prune deleted IDs
      const validIds = new Set(sanitizedTeams.map((t) => t.id));
      for (const unit of db.units) {
        if (unit.tournamentId === tournament.id) {
          const kept = unit.teamIds.filter((id) => validIds.has(id));
          if (kept.length === 0) {
            unit.teamIds = sanitizedTeams.map((t) => t.id);
          } else {
            // Also include any brand new team IDs if unit had all previous teams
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

    commit();
    res.json({ tournament, db });
  });

  app.delete('/api/tournaments/:id', (req, res) => {
    const idx = db.tournaments.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Tournament not found.' });
      return;
    }
    const [removed] = db.tournaments.splice(idx, 1);
    db.units = db.units.filter((u) => u.tournamentId !== removed.id);
    commit();
    res.json({ ok: true, db });
  });

  // Production Units
  app.post('/api/units', (req, res) => {
    const body = req.body ?? {};
    const tournament = db.tournaments.find((t) => t.id === body.tournamentId);
    if (!tournament) {
      res.status(400).json({ error: 'Valid tournamentId is required.' });
      return;
    }
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Production unit name is required.' });
      return;
    }

    const tier: ProductionTier = ['BASIC', 'ADVANCE', 'ELITE'].includes(body.tier)
      ? body.tier
      : 'ADVANCE';
    const map: BgmiMap = ['ERANGEL', 'MIRAMAR', 'SANHOK', 'VIKENDI', 'RONDO'].includes(body.map)
      ? body.map
      : 'ERANGEL';

    const unit: ProductionUnit = {
      id: makeId('unit'),
      tournamentId: tournament.id,
      name,
      lobbyLabel: String(body.lobbyLabel || 'Main Lobby').trim(),
      tier,
      status: 'STANDBY',
      map,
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
    commit(unit.id);
    res.status(201).json({ unit, db });
  });

  app.patch('/api/units/:id', (req, res) => {
    const unit = db.units.find((u) => u.id === req.params.id);
    if (!unit) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }

    const body = req.body ?? {};
    if (typeof body.name === 'string' && body.name.trim()) unit.name = body.name.trim();
    if (typeof body.lobbyLabel === 'string') unit.lobbyLabel = body.lobbyLabel.trim();
    if (['BASIC', 'ADVANCE', 'ELITE'].includes(body.tier)) unit.tier = body.tier as ProductionTier;
    if (['STANDBY', 'LIVE', 'INTERMISSION', 'COMPLETED'].includes(body.status)) {
      unit.status = body.status as UnitStatus;
    }
    if (['ERANGEL', 'MIRAMAR', 'SANHOK', 'VIKENDI', 'RONDO'].includes(body.map)) {
      unit.map = body.map as BgmiMap;
    }
    if (typeof body.matchNumber === 'number' && body.matchNumber >= 1) {
      unit.matchNumber = Math.floor(body.matchNumber);
    }
    if (typeof body.operatorName === 'string') unit.operatorName = body.operatorName.trim();
    if (typeof body.casterName === 'string') unit.casterName = body.casterName.trim();
    if (Array.isArray(body.teamIds)) unit.teamIds = body.teamIds;
    if (body.overlay && typeof body.overlay === 'object') {
      unit.overlay = {
        ...unit.overlay,
        ...(body.overlay as Partial<OverlayConfig>),
      };
    }

    unit.updatedAt = new Date().toISOString();
    commit(unit.id);
    res.json({ unit, db });
  });

  app.delete('/api/units/:id', (req, res) => {
    const idx = db.units.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }
    db.units.splice(idx, 1);
    commit();
    res.json({ ok: true, db });
  });

  // Live Match Pipeline: Normalizer -> Validator -> Append-only Log -> Broadcast
  app.post('/api/units/:id/events', (req, res) => {
    const ctx = getUnitContext(req.params.id);
    if (!ctx) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }

    const { unit, tournament, teams } = ctx;
    const raw = req.body ?? {};
    const event = normalizeEventInput(raw, makeId('evt'));
    const effectiveRules: TournamentRules = {
      ...tournament.rules,
      // Auto-allow recall when unit is on Rondo OR rules explicitly allow it
      recallEnabled: tournament.rules.recallEnabled || unit.map === 'RONDO',
    };

    const currentDerived = deriveMatchState(unit.log, teams, effectiveRules);
    const existingIds = new Set(unit.log.map((e) => e.id));
    const check = validateEventAgainstState(event, currentDerived, effectiveRules, existingIds);

    if (!check.valid) {
      res.status(400).json({ error: check.reason || 'Invalid match event.' });
      return;
    }

    unit.log.push(event);
    unit.status = 'LIVE';
    unit.overlay.dismissedBannerId = null;
    unit.overlay.pinnedBannerId = null;
    unit.updatedAt = new Date().toISOString();

    commit(unit.id);
    res.status(201).json({ event, unit, db });
  });

  app.post('/api/units/:id/undo', (req, res) => {
    const unit = db.units.find((u) => u.id === req.params.id);
    if (!unit) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }
    if (unit.log.length === 0) {
      res.status(400).json({ error: 'Event log is already empty.' });
      return;
    }
    const popped = unit.log.pop();
    unit.overlay.dismissedBannerId = null;
    unit.overlay.pinnedBannerId = null;
    unit.updatedAt = new Date().toISOString();
    commit(unit.id);
    res.json({ popped, unit, db });
  });

  app.post('/api/units/:id/end-match', (req, res) => {
    const ctx = getUnitContext(req.params.id);
    if (!ctx) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }
    const { unit, tournament, teams } = ctx;
    if (teams.length === 0) {
      res.status(400).json({ error: 'No teams assigned to this production unit.' });
      return;
    }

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
      makeId('match'),
    );

    unit.archivedMatches.push(archived);
    unit.log = [];
    unit.matchNumber += 1;
    unit.status = 'INTERMISSION';
    unit.overlay.activeScene = 'WWCD';
    unit.overlay.dismissedBannerId = null;
    unit.overlay.pinnedBannerId = null;
    unit.updatedAt = new Date().toISOString();

    commit(unit.id);
    res.json({ archived, unit, db });
  });

  app.post('/api/units/:id/reset-match', (req, res) => {
    const unit = db.units.find((u) => u.id === req.params.id);
    if (!unit) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }
    unit.log = [];
    unit.overlay.dismissedBannerId = null;
    unit.overlay.pinnedBannerId = null;
    unit.updatedAt = new Date().toISOString();
    commit(unit.id);
    res.json({ unit, db });
  });

  app.delete('/api/units/:id/matches/:matchId', (req, res) => {
    const unit = db.units.find((u) => u.id === req.params.id);
    if (!unit) {
      res.status(404).json({ error: 'Production unit not found.' });
      return;
    }
    unit.archivedMatches = unit.archivedMatches.filter((m) => m.id !== req.params.matchId);
    unit.updatedAt = new Date().toISOString();
    commit(unit.id);
    res.json({ unit, db });
  });

  app.post('/api/reset-demo', (_req, res) => {
    db = createInitialStudioDatabase();
    commit();
    res.json({ db });
  });

  // Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[XR Production Studio] Live server & WebSocket running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[XR Production Studio] Fatal startup error:', err);
  process.exit(1);
});
