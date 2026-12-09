import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Plus,
  Radio,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import {
  TIER_SPECS,
  type BgmiMap,
  type ProductionTier,
  type ProductionUnit,
  type Tournament,
  type UnitStatus,
} from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';

interface UnitsManagerViewProps {
  tournaments: Tournament[];
  units: ProductionUnit[];
  activeTournamentId: string;
  activeUnitId: string;
  onSelectTournament: (id: string) => void;
  onSelectUnit: (id: string, goToOperator?: boolean) => void;
  actions: StudioActions;
}

const MAPS: BgmiMap[] = ['ERANGEL', 'MIRAMAR', 'SANHOK', 'VIKENDI', 'RONDO'];
const TIERS: ProductionTier[] = ['BASIC', 'ADVANCE', 'ELITE'];
const STATUSES: UnitStatus[] = ['STANDBY', 'LIVE', 'INTERMISSION', 'COMPLETED'];

export function UnitsManagerView({
  tournaments,
  units,
  activeTournamentId,
  activeUnitId,
  onSelectTournament,
  onSelectUnit,
  actions,
}: UnitsManagerViewProps) {
  const [showNewTournament, setShowNewTournament] = useState(false);
  const [showNewUnit, setShowNewUnit] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // New tournament form state
  const [tName, setTName] = useState('');
  const [tOrganizer, setTOrganizer] = useState('XR Production');
  const [tStage, setTStage] = useState('QUALIFIERS');
  const [tDate, setTDate] = useState(new Date().toISOString().slice(0, 10));
  const [tTier, setTTier] = useState<ProductionTier>('ADVANCE');
  const [tMap, setTMap] = useState<BgmiMap>('ERANGEL');

  // New production unit form state
  const [uName, setUName] = useState('');
  const [uLobby, setULobby] = useState('');
  const [uTier, setUTier] = useState<ProductionTier>('ADVANCE');
  const [uMap, setUMap] = useState<BgmiMap>('ERANGEL');
  const [uMatchNo, setUMatchNo] = useState(1);
  const [uOperator, setUOperator] = useState('Devansh');
  const [uCaster, setUCaster] = useState('None (Clean Feed)');

  const activeTournament = tournaments.find((t) => t.id === activeTournamentId) ?? tournaments[0];
  const tournamentUnits = activeTournament
    ? units.filter((u) => u.tournamentId === activeTournament.id)
    : [];

  const liveUnitCount = units.filter((u) => u.status === 'LIVE').length;
  const estPerMatchInr = tournamentUnits.reduce(
    (sum, u) => sum + TIER_SPECS[u.tier].priceInr,
    0,
  );

  function buildOverlayUrl(unitId: string, scene = 'HUD') {
    const origin = window.location.origin;
    return `${origin}/?mode=overlay&unit=${encodeURIComponent(unitId)}&scene=${scene}&bg=transparent`;
  }

  async function handleCopyUrl(unitId: string) {
    const url = buildOverlayUrl(unitId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(unitId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setFeedback(`OBS URL: ${url}`);
    }
  }

  async function handleCreateTournament(e: React.FormEvent) {
    e.preventDefault();
    if (!tName.trim()) return;
    try {
      await actions.createTournament({
        name: tName.trim(),
        organizer: tOrganizer.trim() || 'XR Production',
        stage: tStage.trim() || 'GROUP STAGE',
        startDate: tDate,
        defaultTier: tTier,
        defaultMap: tMap,
      });
      setTName('');
      setShowNewTournament(false);
      setFeedback('Tournament created with an initial production unit.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to create tournament.');
    }
  }

  async function handleCreateUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTournament || !uName.trim()) return;
    try {
      const createdId = await actions.createUnit({
        tournamentId: activeTournament.id,
        name: uName.trim(),
        lobbyLabel: uLobby.trim() || 'Main Lobby',
        tier: uTier,
        map: uMap,
        matchNumber: uMatchNo,
        operatorName: uOperator.trim() || 'Unassigned',
        casterName: uCaster.trim() || 'None (Clean Feed)',
      });
      setUName('');
      setULobby('');
      setUMatchNo(1);
      setShowNewUnit(false);
      setFeedback('Production unit added and synced to broadcast server.');
      if (createdId) {
        onSelectUnit(createdId, false);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to create unit.');
    }
  }

  async function handleDeleteUnit(unitId: string) {
    if (confirmDeleteUnitId !== unitId) {
      setConfirmDeleteUnitId(unitId);
      return;
    }
    try {
      await actions.deleteUnit(unitId);
      setConfirmDeleteUnitId(null);
      setFeedback('Production unit removed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to remove unit.');
    }
  }

  return (
    <div className="space-y-8">
      {/* Top KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0b1b4d]/80 border border-white/10 rounded-lg p-4">
          <div className="text-xs text-slate-400">Active Tournaments</div>
          <div className="mt-1.5 text-2xl font-display font-bold text-white tabular-nums">
            {tournaments.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Organized event workspaces
          </div>
        </div>

        <div className="bg-[#0b1b4d]/80 border border-white/10 rounded-lg p-4">
          <div className="text-xs text-slate-400">Production Units</div>
          <div className="mt-1.5 text-2xl font-display font-bold text-white tabular-nums">
            {units.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {liveUnitCount} live · {units.length - liveUnitCount} standby/other
          </div>
        </div>

        <div className="bg-[#0b1b4d]/80 border border-white/10 rounded-lg p-4">
          <div className="text-xs text-slate-400">Active Roster Size</div>
          <div className="mt-1.5 text-2xl font-display font-bold text-white tabular-nums">
            {activeTournament?.teams.length ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Teams in {activeTournament?.name ?? 'selected event'}
          </div>
        </div>

        <div className="bg-[#0b1b4d]/80 border border-white/10 rounded-lg p-4">
          <div className="text-xs text-slate-400">Event Rate (Per Round)</div>
          <div className="mt-1.5 text-2xl font-display font-bold text-[#1fd0e8] tabular-nums">
            ₹{estPerMatchInr}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Across {tournamentUnits.length} unit{tournamentUnits.length === 1 ? '' : 's'} · 2K 60 FPS
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg bg-[#0d2461] border border-[#1fd0e8]/30 text-sm text-slate-100"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs text-[#1fd0e8] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tournaments Bar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-bold text-white">
              Tournaments
            </h2>
            <p className="text-sm text-slate-400">
              Select a tournament to organize its broadcast units, lobbies, and OBS endpoints.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewTournament((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#0f2568] hover:bg-[#163282] text-white border border-white/15 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Tournament
          </button>
        </div>

        {showNewTournament && (
          <form
            onSubmit={handleCreateTournament}
            className="bg-[#0b1b4d] border border-[#1fd0e8]/35 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <div>
              <label htmlFor="trn-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Tournament Name
              </label>
              <input
                id="trn-name"
                type="text"
                required
                value={tName}
                onChange={(e) => setTName(e.target.value)}
                placeholder="e.g. India Masters Cup S2"
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div>
              <label htmlFor="trn-org" className="block text-xs font-medium text-slate-300 mb-1.5">
                Organizer / Client
              </label>
              <input
                id="trn-org"
                type="text"
                value={tOrganizer}
                onChange={(e) => setTOrganizer(e.target.value)}
                placeholder="Client or organizer name"
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div>
              <label htmlFor="trn-stage" className="block text-xs font-medium text-slate-300 mb-1.5">
                Broadcast Stage Label
              </label>
              <input
                id="trn-stage"
                type="text"
                value={tStage}
                onChange={(e) => setTStage(e.target.value)}
                placeholder="e.g. GRAND FINALS"
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div>
              <label htmlFor="trn-date" className="block text-xs font-medium text-slate-300 mb-1.5">
                Start Date
              </label>
              <input
                id="trn-date"
                type="date"
                value={tDate}
                onChange={(e) => setTDate(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div>
              <label htmlFor="trn-tier" className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Unit Pack
              </label>
              <select
                id="trn-tier"
                value={tTier}
                onChange={(e) => setTTier(e.target.value as ProductionTier)}
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
              >
                {TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {TIER_SPECS[tier].name} — ₹{TIER_SPECS[tier].priceInr}/match
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="trn-map" className="block text-xs font-medium text-slate-300 mb-1.5">
                Opening Map
              </label>
              <select
                id="trn-map"
                value={tMap}
                onChange={(e) => setTMap(e.target.value as BgmiMap)}
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
              >
                {MAPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3 flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowNewTournament(false)}
                className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
              >
                Create Tournament
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tournaments.map((trn) => {
            const isSelected = trn.id === activeTournament?.id;
            const unitCount = units.filter((u) => u.tournamentId === trn.id).length;
            return (
              <button
                key={trn.id}
                type="button"
                onClick={() => onSelectTournament(trn.id)}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-[#0e2363] border-[#1fd0e8]'
                    : 'bg-[#0b1b4d]/70 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-display font-bold text-base text-white truncate">
                    {trn.name}
                  </div>
                  <span className="text-xs font-mono text-[#1fd0e8] shrink-0">
                    {unitCount} {unitCount === 1 ? 'unit' : 'units'}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                  <span>{trn.organizer}</span>
                  <span aria-hidden="true">·</span>
                  <span>{trn.stage}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{trn.teams.length} teams</span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className="text-slate-400 tabular-nums">{trn.startDate}</span>
                  <span className={trn.rules.rulesVerified ? 'text-emerald-400' : 'text-amber-300'}>
                    {trn.rules.rulesVerified ? 'Rules verified' : 'Rules unverified'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Production Units for Active Tournament */}
      {activeTournament && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div>
              <h2 className="text-lg font-display font-bold text-white">
                Production Units — {activeTournament.name}
              </h2>
              <p className="text-sm text-slate-400">
                Each unit has its own live match log, OBS Browser Source URL, pack tier, and operator desk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewUnit((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Production Unit
            </button>
          </div>

          {showNewUnit && (
            <form
              onSubmit={handleCreateUnit}
              className="bg-[#0b1b4d] border border-[#1fd0e8]/35 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
            >
              <div>
                <label htmlFor="unit-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Unit Name
                </label>
                <input
                  id="unit-name"
                  type="text"
                  required
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="e.g. Unit C · Miramar B-Stream"
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
              <div>
                <label htmlFor="unit-lobby" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Lobby / Group Label
                </label>
                <input
                  id="unit-lobby"
                  type="text"
                  value={uLobby}
                  onChange={(e) => setULobby(e.target.value)}
                  placeholder="e.g. Group B · Lobby 2"
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
              <div>
                <label htmlFor="unit-tier" className="block text-xs font-medium text-slate-300 mb-1.5">
                  XR Production Pack Tier
                </label>
                <select
                  id="unit-tier"
                  value={uTier}
                  onChange={(e) => setUTier(e.target.value as ProductionTier)}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
                >
                  {TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {TIER_SPECS[tier].name} (₹{TIER_SPECS[tier].priceInr}/match)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="unit-map" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Map
                </label>
                <select
                  id="unit-map"
                  value={uMap}
                  onChange={(e) => setUMap(e.target.value as BgmiMap)}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white focus:outline-none focus:border-[#1fd0e8]"
                >
                  {MAPS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="unit-match" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Starting Match #
                </label>
                <input
                  id="unit-match"
                  type="number"
                  min={1}
                  value={uMatchNo}
                  onChange={(e) => setUMatchNo(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white tabular-nums focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
              <div>
                <label htmlFor="unit-operator" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Assigned Operator
                </label>
                <input
                  id="unit-operator"
                  type="text"
                  value={uOperator}
                  onChange={(e) => setUOperator(e.target.value)}
                  placeholder="Operator name"
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
              <div className="md:col-span-3 flex items-center justify-end gap-3 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowNewUnit(false)}
                  className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
                >
                  Save Production Unit
                </button>
              </div>
            </form>
          )}

          {tournamentUnits.length === 0 ? (
            <div className="bg-[#0b1b4d]/60 border border-white/10 rounded-lg p-10 text-center">
              <p className="text-sm text-slate-300">
                No production units configured for {activeTournament.name} yet.
              </p>
              <button
                type="button"
                onClick={() => setShowNewUnit(true)}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] text-[#071238]"
              >
                <Plus className="w-4 h-4" />
                Add First Production Unit
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto bg-[#0b1b4d]/80 border border-white/10 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-[#0891b2]/25 text-xs font-semibold text-slate-200">
                    <th className="py-3 px-4">Production Unit</th>
                    <th className="py-3 px-3">Pack Tier</th>
                    <th className="py-3 px-3">Match &amp; Map</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Crew &amp; Lobby</th>
                    <th className="py-3 px-4 text-right">Broadcast Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                  {tournamentUnits.map((unit) => {
                    const isActive = unit.id === activeUnitId;
                    const tierSpec = TIER_SPECS[unit.tier];
                    return (
                      <tr
                        key={unit.id}
                        className={`transition-colors ${
                          isActive ? 'bg-[#10296e]/70' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <td className="py-3.5 px-4 align-middle">
                          <div className="font-semibold text-white">{unit.name}</div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {unit.lobbyLabel} · {unit.archivedMatches.length} archived ·{' '}
                            <span className="tabular-nums">{unit.log.length} live events</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <select
                            aria-label={`Pack tier for ${unit.name}`}
                            value={unit.tier}
                            onChange={(e) =>
                              actions.updateUnit(unit.id, {
                                tier: e.target.value as ProductionTier,
                              })
                            }
                            className="bg-[#071238] border border-white/15 rounded px-2.5 py-1.5 text-xs font-medium text-white focus:outline-none focus:border-[#1fd0e8]"
                          >
                            {TIERS.map((t) => (
                              <option key={t} value={t}>
                                {TIER_SPECS[t].name} (₹{TIER_SPECS[t].priceInr})
                              </option>
                            ))}
                          </select>
                          <div className="text-[11px] text-slate-400 mt-1">
                            {tierSpec.streamSpec}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1 font-mono text-xs text-[#1fd0e8]">
                              <span>M</span>
                              <input
                                type="number"
                                min={1}
                                max={99}
                                aria-label={`Match number for ${unit.name}`}
                                value={unit.matchNumber}
                                onChange={(e) =>
                                  actions.updateUnit(unit.id, {
                                    matchNumber: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-11 px-1.5 py-1 rounded bg-[#071238] border border-white/15 text-xs font-mono text-[#1fd0e8] tabular-nums focus:outline-none focus:border-[#1fd0e8]"
                              />
                            </label>
                            <select
                              aria-label={`Map for ${unit.name}`}
                              value={unit.map}
                              onChange={(e) =>
                                actions.updateUnit(unit.id, {
                                  map: e.target.value as BgmiMap,
                                })
                              }
                              className="bg-[#071238] border border-white/15 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#1fd0e8]"
                            >
                              {MAPS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <select
                            aria-label={`Broadcast status for ${unit.name}`}
                            value={unit.status}
                            onChange={(e) =>
                              actions.updateUnit(unit.id, {
                                status: e.target.value as UnitStatus,
                              })
                            }
                            className={`bg-[#071238] border rounded px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#1fd0e8] ${
                              unit.status === 'LIVE'
                                ? 'border-emerald-400/60 text-emerald-300'
                                : unit.status === 'INTERMISSION'
                                  ? 'border-amber-400/50 text-amber-300'
                                  : 'border-white/15 text-slate-200'
                            }`}
                          >
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-3 align-middle">
                          <div className="text-xs text-slate-200">{unit.operatorName}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 tabular-nums">
                            <Users className="w-3 h-3" />
                            {unit.teamIds.length || activeTournament.teams.length} teams
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopyUrl(unit.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium bg-[#071238] hover:bg-[#10225c] border border-white/15 text-slate-200 transition-colors"
                              title="Copy transparent OBS Browser Source URL"
                            >
                              {copiedId === unit.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#1fd0e8]" />
                                  OBS URL
                                </>
                              )}
                            </button>
                            <a
                              href={buildOverlayUrl(unit.id).replace('bg=transparent', 'bg=dark')}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium bg-[#071238] hover:bg-[#10225c] border border-white/15 text-slate-200 transition-colors"
                              aria-label={`Open live overlay for ${unit.name}`}
                            >
                              <Tv className="w-3.5 h-3.5" />
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => onSelectUnit(unit.id, true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors"
                            >
                              <Radio className="w-3.5 h-3.5" />
                              Operate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUnit(unit.id)}
                              className={`p-1.5 rounded border transition-colors ${
                                confirmDeleteUnitId === unit.id
                                  ? 'bg-red-600/90 border-red-400 text-white'
                                  : 'bg-[#071238] border-white/10 text-slate-400 hover:text-red-300'
                              }`}
                              aria-label={
                                confirmDeleteUnitId === unit.id
                                  ? `Confirm delete ${unit.name}`
                                  : `Delete ${unit.name}`
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
