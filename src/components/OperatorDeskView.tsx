import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Flag,
  HeartPulse,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import {
  TIER_SPECS,
  type BgmiMap,
  type DerivedMatchState,
  type FinishCause,
  type OverlayScene,
  type ProductionUnit,
  type Team,
  type Tournament,
  type UnitStatus,
} from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';
import { TeamEmblem } from './TeamEmblem';

interface OperatorDeskViewProps {
  tournament: Tournament;
  unit: ProductionUnit;
  teams: Team[];
  derived: DerivedMatchState;
  actions: StudioActions;
}

const MAPS: BgmiMap[] = ['ERANGEL', 'MIRAMAR', 'SANHOK', 'VIKENDI', 'RONDO'];
const SCENES: { id: OverlayScene; label: string }[] = [
  { id: 'HUD', label: 'Live HUD' },
  { id: 'STANDINGS', label: 'Standings' },
  { id: 'WWCD', label: 'WWCD Card' },
  { id: 'FORECAST', label: 'Forecast' },
];

export function OperatorDeskView({
  tournament,
  unit,
  teams,
  derived,
  actions,
}: OperatorDeskViewProps) {
  const [killerId, setKillerId] = useState<string>('');
  const [killerPlayer, setKillerPlayer] = useState<string>('');
  const [victimId, setVictimId] = useState<string>('');
  const [victimPlayer, setVictimPlayer] = useState<string>('');
  const [cause, setCause] = useState<FinishCause>('GUN');
  const [isZoneDeath, setIsZoneDeath] = useState(false);
  const [batchId, setBatchId] = useState('');

  // Recall form
  const [recallTeamId, setRecallTeamId] = useState('');
  const [recallPlayer, setRecallPlayer] = useState('');

  // Override drawer
  const [showOverride, setShowOverride] = useState(false);
  const [ovTeamId, setOvTeamId] = useState('');
  const [ovAlive, setOvAlive] = useState('');
  const [ovFinishes, setOvFinishes] = useState('');
  const [ovReason, setOvReason] = useState('Spectator HUD sync correction');

  // Two-click confirmations
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const recallAllowed = tournament.rules.recallEnabled || unit.map === 'RONDO';
  const tierCaps = TIER_SPECS[unit.tier].capabilities;

  const teamMap = useMemo(() => {
    const m = new Map<string, Team>();
    for (const t of teams) m.set(t.id, t);
    return m;
  }, [teams]);

  const aliveTeams = derived.aliveTeams;
  const recallEligible = aliveTeams.filter(
    (t) => t.alive < tournament.rules.maxPlayersPerTeam,
  );

  const selectedKillerTeam = killerId ? teamMap.get(killerId) : null;
  const selectedVictimTeam = victimId ? teamMap.get(victimId) : null;
  const selectedRecallTeam = recallTeamId ? teamMap.get(recallTeamId) : null;

  async function runAction(fn: () => Promise<void>) {
    setBusy(true);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogFinish(e: React.FormEvent) {
    e.preventDefault();
    if (!victimId) {
      setErrorMsg('Select a victim team to log a finish.');
      return;
    }
    if (!isZoneDeath && !killerId) {
      setErrorMsg('Select a killer team, or switch to Zone / Environment death.');
      return;
    }

    await runAction(async () => {
      await actions.logEvent(unit.id, {
        type: 'FINISH',
        killerTeamId: isZoneDeath ? null : killerId,
        killerPlayer: isZoneDeath ? undefined : killerPlayer || undefined,
        victimTeamId: victimId,
        victimPlayer: victimPlayer || undefined,
        cause: isZoneDeath ? 'ZONE' : cause,
        batchId: batchId.trim() || undefined,
      });
      setVictimPlayer('');
      setKillerPlayer('');
    });
  }

  async function handleLogRecall(e: React.FormEvent) {
    e.preventDefault();
    const targetId = recallTeamId || recallEligible[0]?.teamId || '';
    if (!targetId) {
      setErrorMsg('No active team is below 4 players alive to recall.');
      return;
    }
    await runAction(async () => {
      await actions.logEvent(unit.id, {
        type: 'RECALL',
        teamId: targetId,
        playerName: recallPlayer.trim() || undefined,
        count: 1,
      });
      setRecallPlayer('');
    });
  }

  async function handleLogOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!ovTeamId) {
      setErrorMsg('Select a team for manual override.');
      return;
    }
    const parsedAlive = ovAlive.trim() === '' ? undefined : Number(ovAlive);
    const parsedFin = ovFinishes.trim() === '' ? undefined : Number(ovFinishes);
    await runAction(async () => {
      await actions.logEvent(unit.id, {
        type: 'OVERRIDE',
        teamId: ovTeamId,
        alive: parsedAlive,
        finishes: parsedFin,
        reason: ovReason.trim() || 'Manual operator override',
      });
      setOvAlive('');
      setOvFinishes('');
      setShowOverride(false);
    });
  }

  async function handleEndMatch() {
    if (!confirmEnd) {
      setConfirmEnd(true);
      setTimeout(() => setConfirmEnd(false), 4000);
      return;
    }
    setConfirmEnd(false);
    await runAction(() => actions.endMatch(unit.id));
  }

  async function handleResetMatch() {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfirmReset(false);
    await runAction(() => actions.resetMatch(unit.id));
  }

  return (
    <div className="space-y-5">
      {/* Match Control Strip */}
      <section className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{tournament.stage}</span>
              <span aria-hidden="true">·</span>
              <span>{unit.lobbyLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#1fd0e8] font-medium">{TIER_SPECS[unit.tier].name} Pack</span>
            </div>
            <div className="mt-0.5 flex items-center gap-3">
              <h2 className="text-lg font-display font-bold text-white">
                Match #{unit.matchNumber} — {unit.map}
              </h2>
              <select
                aria-label="Current match map"
                value={unit.map}
                onChange={(e) =>
                  actions.updateUnit(unit.id, { map: e.target.value as BgmiMap })
                }
                className="bg-[#071238] border border-white/15 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-[#1fd0e8]"
              >
                {MAPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Unit broadcast status"
                value={unit.status}
                onChange={(e) =>
                  actions.updateUnit(unit.id, { status: e.target.value as UnitStatus })
                }
                className="bg-[#071238] border border-white/15 rounded px-2 py-1 text-xs font-semibold text-emerald-300 focus:outline-none focus:border-[#1fd0e8]"
              >
                <option value="STANDBY">STANDBY</option>
                <option value="LIVE">LIVE</option>
                <option value="INTERMISSION">INTERMISSION</option>
                <option value="COMPLETED">COMPLETED</option>
              </select>
            </div>
          </div>

          <div className="h-9 w-px bg-white/10 hidden md:block" />

          <div className="flex items-center gap-5 text-xs">
            <div>
              <div className="text-slate-400">Alive Teams</div>
              <div className="font-mono text-base font-bold text-white tabular-nums">
                {derived.aliveTeams.length}/{teams.length}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Alive Players</div>
              <div className="font-mono text-base font-bold text-[#1fd0e8] tabular-nums">
                {derived.alivePlayersTotal}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Total Finishes</div>
              <div className="font-mono text-base font-bold text-white tabular-nums">
                {derived.totalFinishes}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || unit.log.length === 0}
            onClick={() => runAction(() => actions.undoEvent(unit.id))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#071238] hover:bg-[#10225c] disabled:opacity-40 border border-white/15 text-slate-100 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo Last
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleEndMatch}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              confirmEnd
                ? 'bg-emerald-400 text-[#071238]'
                : 'bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238]'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            {confirmEnd ? 'Click Again to Archive Match' : 'End Match & Save'}
          </button>
          <button
            type="button"
            disabled={busy || unit.log.length === 0}
            onClick={handleResetMatch}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap disabled:opacity-40 ${
              confirmReset
                ? 'bg-red-600 border-red-400 text-white'
                : 'bg-[#071238] hover:bg-red-950/50 border-white/15 text-red-300'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {confirmReset ? 'Confirm Reset Log' : 'Reset Match'}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-300" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="Dismiss error"
            className="text-red-200 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {derived.winnerTeamId && (
        <div className="px-4 py-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-emerald-200">
            WWCD Detected: {derived.teamsById[derived.winnerTeamId]?.name} (
            {derived.teamsById[derived.winnerTeamId]?.finishes} finishes ·{' '}
            {derived.teamsById[derived.winnerTeamId]?.totalPts} pts). Archive match to lock standings.
          </div>
          <button
            type="button"
            onClick={() =>
              actions.updateUnit(unit.id, {
                overlay: { activeScene: 'WWCD' },
              })
            }
            className="px-3 py-1.5 rounded text-xs font-semibold bg-emerald-400 text-[#071238] whitespace-nowrap"
          >
            Push WWCD Scene to OBS
          </button>
        </div>
      )}

      {/* Main 2-Column Operator Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Fast Event Entry + OBS Scene Controls + Log */}
        <div className="xl:col-span-5 space-y-5">
          {/* Finish / Elimination Entry */}
          <form
            onSubmit={handleLogFinish}
            className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-display font-bold text-white flex items-center gap-2">
                <Swords className="w-4 h-4 text-[#1fd0e8]" />
                Log Finish / Elimination
              </h3>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isZoneDeath}
                  onChange={(e) => setIsZoneDeath(e.target.checked)}
                  className="rounded accent-[#1fd0e8]"
                />
                Playzone / No Killer
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Killer Team */}
              <div>
                <label
                  htmlFor="op-killer-team"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Killer Team
                </label>
                <select
                  id="op-killer-team"
                  disabled={isZoneDeath}
                  value={isZoneDeath ? '' : killerId}
                  onChange={(e) => {
                    setKillerId(e.target.value);
                    setKillerPlayer('');
                  }}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white disabled:opacity-40 focus:outline-none focus:border-[#1fd0e8]"
                >
                  <option value="">
                    {isZoneDeath ? 'Playzone (No Killer)' : 'Select killer team...'}
                  </option>
                  {aliveTeams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      [{t.tag}] {t.name} ({t.finishes} fin)
                    </option>
                  ))}
                </select>
                {!isZoneDeath && selectedKillerTeam && (
                  <select
                    aria-label="Killer player (optional)"
                    value={killerPlayer}
                    onChange={(e) => setKillerPlayer(e.target.value)}
                    className="mt-1.5 w-full px-2.5 py-1.5 rounded bg-[#071238]/80 border border-white/10 text-xs text-slate-300 focus:outline-none focus:border-[#1fd0e8]"
                  >
                    <option value="">Any player (optional for Elite feed)</option>
                    {selectedKillerTeam.players.filter(Boolean).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Victim Team */}
              <div>
                <label
                  htmlFor="op-victim-team"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Victim Team
                </label>
                <select
                  id="op-victim-team"
                  value={victimId}
                  onChange={(e) => {
                    setVictimId(e.target.value);
                    setVictimPlayer('');
                  }}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
                >
                  <option value="">Select victim team...</option>
                  {aliveTeams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      [{t.tag}] {t.name} ({t.alive} alive)
                    </option>
                  ))}
                </select>
                {selectedVictimTeam && (
                  <select
                    aria-label="Victim player (optional)"
                    value={victimPlayer}
                    onChange={(e) => setVictimPlayer(e.target.value)}
                    className="mt-1.5 w-full px-2.5 py-1.5 rounded bg-[#071238]/80 border border-white/10 text-xs text-slate-300 focus:outline-none focus:border-[#1fd0e8]"
                  >
                    <option value="">Any player (optional)</option>
                    {selectedVictimTeam.players.filter(Boolean).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="op-cause" className="block text-[11px] text-slate-400 mb-1">
                  Elimination Cause
                </label>
                <select
                  id="op-cause"
                  disabled={isZoneDeath}
                  value={isZoneDeath ? 'ZONE' : cause}
                  onChange={(e) => setCause(e.target.value as FinishCause)}
                  className="w-full px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-slate-200 disabled:opacity-50"
                >
                  <option value="GUN">Weapon / Gunfight</option>
                  <option value="GRENADE">Throwable / Grenade</option>
                  <option value="VEHICLE">Vehicle</option>
                  <option value="ZONE">Bluezone</option>
                </select>
              </div>
              <div>
                <label htmlFor="op-batch" className="block text-[11px] text-slate-400 mb-1">
                  Shared Elim Batch (Optional)
                </label>
                <input
                  id="op-batch"
                  type="text"
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  placeholder="e.g. zone-5 (tied rank)"
                  className="w-full px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg text-sm font-bold bg-[#1fd0e8] hover:bg-[#3adbf0] disabled:opacity-50 text-[#071238] transition-colors"
            >
              {isZoneDeath ? 'Log Zone Elimination (-1 Alive)' : 'Log Finish (+1 FIN / -1 Alive)'}
            </button>
          </form>

          {/* Rondo Recall + Manual Override */}
          <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 space-y-4">
            <form onSubmit={handleLogRecall} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-white flex items-center gap-2">
                  <HeartPulse className="w-4 h-4 text-[#1fd0e8]" />
                  Recall Event (Rondo)
                </h3>
                <span className="text-[11px] text-slate-400">
                  {recallAllowed ? 'Active' : 'Disabled in ruleset'}
                </span>
              </div>

              {recallAllowed ? (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <select
                    aria-label="Recall team"
                    value={recallTeamId}
                    onChange={(e) => setRecallTeamId(e.target.value)}
                    className="flex-1 min-w-[140px] px-2.5 py-2 rounded-md bg-[#071238] border border-white/15 text-xs text-white focus:outline-none focus:border-[#1fd0e8]"
                  >
                    <option value="">
                      {recallEligible.length === 0
                        ? 'All alive teams at 4/4'
                        : 'Select team to recall...'}
                    </option>
                    {recallEligible.map((t) => (
                      <option key={t.teamId} value={t.teamId}>
                        [{t.tag}] {t.name} ({t.alive}/4)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Recalled player name"
                    value={recallPlayer}
                    onChange={(e) => setRecallPlayer(e.target.value)}
                    placeholder={selectedRecallTeam?.players[0] || 'Player (optional)'}
                    className="w-36 px-2.5 py-2 rounded-md bg-[#071238] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                  />
                  <button
                    type="submit"
                    disabled={busy || recallEligible.length === 0}
                    className="px-3.5 py-2 rounded-md text-xs font-semibold bg-[#0ea5b7] hover:bg-[#1fd0e8] text-[#071238] disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    +1 Recall
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <span>Switch map to RONDO or enable Recall in Rules to log recalls.</span>
                  <button
                    type="button"
                    onClick={() => actions.updateUnit(unit.id, { map: 'RONDO' })}
                    className="text-[#1fd0e8] hover:text-white whitespace-nowrap"
                  >
                    Set Map: Rondo
                  </button>
                </div>
              )}
            </form>

            <div className="pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowOverride((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
                {showOverride ? 'Hide Manual Override' : 'Manual Override (Auditable Log Event)'}
              </button>

              {showOverride && (
                <form onSubmit={handleLogOverride} className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      aria-label="Override target team"
                      value={ovTeamId}
                      onChange={(e) => setOvTeamId(e.target.value)}
                      className="col-span-3 sm:col-span-1 px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white"
                    >
                      <option value="">Team...</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          [{t.tag}] {t.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={tournament.rules.maxPlayersPerTeam}
                      aria-label="Override alive count"
                      value={ovAlive}
                      onChange={(e) => setOvAlive(e.target.value)}
                      placeholder="Alive (0-4)"
                      className="px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      aria-label="Override finishes count"
                      value={ovFinishes}
                      onChange={(e) => setOvFinishes(e.target.value)}
                      placeholder="Finishes"
                      className="px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Override reason"
                      value={ovReason}
                      onChange={(e) => setOvReason(e.target.value)}
                      placeholder="Reason for manual override"
                      className="flex-1 px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-3 py-1.5 rounded text-xs font-semibold bg-amber-300 text-[#071238] whitespace-nowrap"
                    >
                      Apply Override
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* OBS Broadcast Scene & Widget Switcher */}
          <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-white flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#1fd0e8]" />
                OBS Broadcast Controls
              </h3>
              <span className="text-[11px] text-slate-400">Live WebSocket Sync</span>
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#071238]">
              {SCENES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    actions.updateUnit(unit.id, { overlay: { activeScene: s.id } })
                  }
                  className={`py-1.5 px-2 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                    unit.overlay.activeScene === s.id
                      ? 'bg-[#1fd0e8] text-[#071238]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  ['showAliveBoard', 'Alive Stats Rail', tierCaps.aliveStats],
                  ['showBanners', 'Event Banners', tierCaps.firstPick],
                  ['showMatchBug', 'Match & Stage Bug', true],
                  ['showForecastWidget', 'Win Forecast Widget', tierCaps.forecast],
                  ['showKillFeed', 'Elite Kill Feed', tierCaps.eliteKillFeed],
                  ['showPlanePathTag', 'Plane Path Tag', true],
                ] as const
              ).map(([key, label, includedInTier]) => {
                const active = unit.overlay[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      actions.updateUnit(unit.id, { overlay: { [key]: !active } })
                    }
                    className={`flex items-center justify-between px-3 py-2 rounded border text-left transition-colors ${
                      active
                        ? 'bg-[#0e2a6d] border-[#1fd0e8]/60 text-white'
                        : 'bg-[#071238] border-white/10 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">
                      {label}
                      {!includedInTier && (
                        <span className="text-[10px] text-amber-300 ml-1">*</span>
                      )}
                    </span>
                    <span className="font-mono text-[10px] ml-2 shrink-0">
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>

            {unit.overlay.showPlanePathTag && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  aria-label="Plane path route label"
                  defaultValue={unit.overlay.planePathLabel}
                  onBlur={(e) =>
                    actions.updateUnit(unit.id, {
                      overlay: { planePathLabel: e.target.value },
                    })
                  }
                  placeholder="Plane path (e.g. Georgopol -> Mylta)"
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#071238] border border-white/15 text-xs text-white"
                />
              </div>
            )}

            {derived.latestBanner && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                <div className="truncate text-slate-300">
                  Latest banner:{' '}
                  <span className="font-semibold text-[#1fd0e8]">
                    {derived.latestBanner.type} · {derived.latestBanner.teamTag}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    actions.updateUnit(unit.id, {
                      overlay: {
                        dismissedBannerId:
                          unit.overlay.dismissedBannerId === derived.latestBanner?.id
                            ? null
                            : derived.latestBanner?.id ?? null,
                      },
                    })
                  }
                  className="text-xs text-slate-300 hover:text-white underline whitespace-nowrap shrink-0"
                >
                  {unit.overlay.dismissedBannerId === derived.latestBanner.id
                    ? 'Show Banner'
                    : 'Clear Banner'}
                </button>
              </div>
            )}
          </div>

          {/* Append-Only Event Log */}
          <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-display font-bold text-white">
                Append-Only Event Log
              </h3>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {unit.log.length} events
              </span>
            </div>

            {unit.log.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No match events logged yet. Log a finish above to begin live tracking.
              </p>
            ) : (
              <div className="max-h-52 overflow-y-auto divide-y divide-white/10 font-mono text-xs">
                {[...unit.log].reverse().map((ev, idx) => {
                  const seq = unit.log.length - idx;
                  const timeStr = new Date(ev.ts).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  let summary = '';
                  if (ev.type === 'FINISH') {
                    const kTag = ev.killerTeamId
                      ? teamMap.get(ev.killerTeamId)?.tag ?? ev.killerTeamId
                      : 'ZONE';
                    const vTag = teamMap.get(ev.victimTeamId)?.tag ?? ev.victimTeamId;
                    summary = `${kTag} → ${vTag} (${ev.cause})`;
                  } else if (ev.type === 'RECALL') {
                    const tTag = teamMap.get(ev.teamId)?.tag ?? ev.teamId;
                    summary = `RECALL ${tTag} (+${ev.count ?? 1})`;
                  } else {
                    const tTag = teamMap.get(ev.teamId)?.tag ?? ev.teamId;
                    summary = `OVERRIDE ${tTag}: ${ev.reason}`;
                  }
                  return (
                    <div
                      key={ev.id}
                      className="py-2 flex items-center justify-between gap-2 text-slate-200"
                    >
                      <div className="truncate">
                        <span className="text-slate-500 mr-2 tabular-nums">#{seq}</span>
                        <span>{summary}</span>
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {timeStr}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Board + Quick Pickers + Forecast v1 */}
        <div className="xl:col-span-7 space-y-5">
          {/* Live Board */}
          <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#0891b2]/30 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-bold text-white">
                  Live Lobby Board
                </h3>
                <p className="text-[11px] text-slate-300">
                  Sorted by PTS → FIN → ALIVE · Click K or V on any row to pre-fill Killer / Victim.
                </p>
              </div>
              <span className="font-mono text-xs text-[#1fd0e8] tabular-nums">
                {derived.aliveTeams.length} ALIVE · {derived.eliminatedTeams.length} OUT
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-semibold text-slate-300 bg-[#071238]/60">
                    <th className="py-2.5 px-3 w-10">#</th>
                    <th className="py-2.5 px-3">Team</th>
                    <th className="py-2.5 px-3 w-24">Status</th>
                    <th className="py-2.5 px-3 text-right w-14">FIN</th>
                    <th className="py-2.5 px-3 text-right w-14">PTS</th>
                    <th className="py-2.5 px-3 text-right w-36">Quick Select</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                  {derived.aliveTeams.map((team, idx) => (
                    <tr
                      key={team.teamId}
                      className="hover:bg-white/[0.04] transition-colors"
                    >
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <TeamEmblem
                            tag={team.tag}
                            name={team.name}
                            color={team.color}
                            logoUrl={team.logoUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-white text-xs sm:text-sm truncate">
                              {team.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {team.tag}
                              {team.recalls > 0 ? ` · ${team.recalls} recalled` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className="flex items-center gap-1"
                          aria-label={`${team.alive} of ${tournament.rules.maxPlayersPerTeam} alive`}
                        >
                          {Array.from(
                            { length: tournament.rules.maxPlayersPerTeam },
                            (_, barIdx) => (
                              <span
                                key={barIdx}
                                className={`w-1.5 h-4 rounded-[1px] ${
                                  barIdx < team.alive ? 'bg-[#1fd0e8]' : 'bg-white/15'
                                }`}
                              />
                            ),
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-white tabular-nums">
                        {team.finishes}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1fd0e8] tabular-nums">
                        {team.totalPts}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsZoneDeath(false);
                              setKillerId(team.teamId);
                              setKillerPlayer('');
                            }}
                            className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                              !isZoneDeath && killerId === team.teamId
                                ? 'bg-[#1fd0e8] text-[#071238]'
                                : 'bg-[#071238] text-slate-300 hover:text-white border border-white/15'
                            }`}
                            aria-label={`Set ${team.name} as killer`}
                          >
                            K
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVictimId(team.teamId);
                              setVictimPlayer('');
                            }}
                            className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                              victimId === team.teamId
                                ? 'bg-rose-400 text-[#071238]'
                                : 'bg-[#071238] text-slate-300 hover:text-white border border-white/15'
                            }`}
                            aria-label={`Set ${team.name} as victim`}
                          >
                            V
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {derived.eliminatedTeams.length > 0 && (
              <div className="border-t border-white/15">
                <div className="px-4 py-1.5 bg-[#071238] text-[11px] font-semibold tracking-wider text-slate-400">
                  ELIMINATED ({derived.eliminatedTeams.length})
                </div>
                <div className="divide-y divide-white/5">
                  {derived.eliminatedTeams.map((team) => (
                    <div
                      key={team.teamId}
                      className="px-4 py-2 flex items-center justify-between text-xs text-slate-400 bg-[#071238]/40"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono w-7 tabular-nums">
                          #{team.placement}
                        </span>
                        <TeamEmblem
                          tag={team.tag}
                          name={team.name}
                          color={team.color}
                          logoUrl={team.logoUrl}
                          size="xs"
                          className="opacity-65"
                        />
                        <span className="font-medium text-slate-300">{team.name}</span>
                      </div>
                      <div className="flex items-center gap-5 font-mono tabular-nums">
                        <span>{team.finishes} FIN</span>
                        <span className="text-slate-200 font-semibold">
                          {team.totalPts} PTS
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Forecast v1 Live Panel */}
          <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-display font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#1fd0e8]" />
                Win Forecast (v1 Uncalibrated Heuristic)
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                w = (alive/4)^1.5 × (1 + 0.15×fin)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[...derived.aliveTeams]
                .sort((a, b) => b.winProbability - a.winProbability)
                .slice(0, 6)
                .map((team) => {
                  const pct = (team.winProbability * 100).toFixed(1);
                  return (
                    <div
                      key={team.teamId}
                      className="bg-[#071238] border border-white/10 rounded px-3 py-2"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-white truncate">
                          {team.tag} · {team.name}
                        </span>
                        <span className="font-mono font-bold text-[#1fd0e8] tabular-nums ml-2">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[#1fd0e8] rounded-full transition-all duration-200"
                          style={{ width: `${Math.min(100, team.winProbability * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
