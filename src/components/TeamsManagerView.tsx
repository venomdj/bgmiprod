import React, { useState } from 'react';
import { Plus, Search, Trash2, Upload, CheckSquare, Square } from 'lucide-react';
import type { ProductionUnit, Team, Tournament } from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';
import { TeamEmblem } from './TeamEmblem';

interface TeamsManagerViewProps {
  tournament: Tournament;
  activeUnit: ProductionUnit | null;
  actions: StudioActions;
}

const SWATCH_COLORS = [
  '#1fd0e8',
  '#f59e0b',
  '#fb7185',
  '#38bdf8',
  '#ef4444',
  '#a855f7',
  '#22c55e',
  '#eab308',
  '#f97316',
  '#14b8a6',
  '#ec4899',
  '#6366f1',
];

export function TeamsManagerView({
  tournament,
  activeUnit,
  actions,
}: TeamsManagerViewProps) {
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [tag, setTag] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState(SWATCH_COLORS[0]);
  const [logoUrl, setLogoUrl] = useState('');
  const [players, setPlayers] = useState<[string, string, string, string]>(['', '', '', '']);

  const filteredTeams = tournament.teams.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.tag.toLowerCase().includes(q) ||
      t.players.some((p) => p.toLowerCase().includes(q))
    );
  });

  async function handleAddTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!tag.trim() || !name.trim()) return;

    const newTeam: Team = {
      id: `team-${Date.now().toString(36)}`,
      slot: tournament.teams.length + 1,
      tag: tag.trim().toUpperCase().slice(0, 6),
      name: name.trim().toUpperCase().slice(0, 28),
      color,
      logoUrl: logoUrl.trim() || undefined,
      players: [
        players[0].trim() || `${tag.trim().toUpperCase()}xP1`,
        players[1].trim() || `${tag.trim().toUpperCase()}xP2`,
        players[2].trim() || `${tag.trim().toUpperCase()}xP3`,
        players[3].trim() || `${tag.trim().toUpperCase()}xP4`,
      ],
    };

    try {
      await actions.updateTournament(tournament.id, {
        teams: [...tournament.teams, newTeam],
        autoAssignNewTeams: true,
      });
      setTag('');
      setName('');
      setLogoUrl('');
      setPlayers(['', '', '', '']);
      setShowAddForm(false);
      setFeedback(`Added ${newTeam.name} (${newTeam.tag}) to ${tournament.name}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to add team.');
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const imported: Team[] = lines.map((line, i) => {
      const parts = line.split(/[,\t|]/).map((s) => s.trim());
      const rawTag = (parts[0] || `T${i + 1}`).toUpperCase().slice(0, 6);
      const rawName = (parts[1] || rawTag).toUpperCase().slice(0, 28);
      return {
        id: `team-imp-${Date.now().toString(36)}-${i}`,
        slot: tournament.teams.length + i + 1,
        tag: rawTag,
        name: rawName,
        color: SWATCH_COLORS[(tournament.teams.length + i) % SWATCH_COLORS.length],
        players: [
          parts[2] || `${rawTag}xP1`,
          parts[3] || `${rawTag}xP2`,
          parts[4] || `${rawTag}xP3`,
          parts[5] || `${rawTag}xP4`,
        ],
      };
    });

    try {
      await actions.updateTournament(tournament.id, {
        teams: [...tournament.teams, ...imported],
        autoAssignNewTeams: true,
      });
      setBulkText('');
      setShowBulkModal(false);
      setFeedback(`Imported ${imported.length} teams into ${tournament.name}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to import teams.');
    }
  }

  async function handleRemoveTeam(teamId: string) {
    const remaining = tournament.teams
      .filter((t) => t.id !== teamId)
      .map((t, idx) => ({ ...t, slot: idx + 1 }));
    try {
      await actions.updateTournament(tournament.id, {
        teams: remaining,
        autoAssignNewTeams: false,
      });
      setFeedback('Team removed and lobby slots re-indexed.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to remove team.');
    }
  }

  async function handleToggleUnitMembership(teamId: string) {
    if (!activeUnit) return;
    const current = new Set(activeUnit.teamIds);
    if (current.has(teamId)) {
      current.delete(teamId);
    } else {
      current.add(teamId);
    }
    try {
      await actions.updateUnit(activeUnit.id, { teamIds: Array.from(current) });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update lobby assignment.');
    }
  }

  function handleLogoFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 250_000) {
      setFeedback('Logo file should be under 250 KB for fast OBS overlay loading.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-white">
            Teams &amp; Rosters — {tournament.name}
          </h2>
          <p className="text-sm text-slate-400">
            Manage custom team logos, tags, 4-player rosters, and lobby assignments per production unit.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowBulkModal((v) => !v);
              setShowAddForm(false);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium bg-[#0b1b4d] hover:bg-[#13296e] border border-white/15 text-slate-100 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#1fd0e8]" />
            Bulk Import
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowBulkModal(false);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Team
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg bg-[#0d2461] border border-[#1fd0e8]/30 text-sm text-slate-100"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs text-[#1fd0e8] hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddTeam}
          className="bg-[#0b1b4d] border border-[#1fd0e8]/35 rounded-lg p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label htmlFor="team-tag" className="block text-xs font-medium text-slate-300 mb-1.5">
                Short Tag (2–6 chars)
              </label>
              <input
                id="team-tag"
                type="text"
                required
                maxLength={6}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="e.g. VLT"
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white uppercase focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="team-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Team Name
              </label>
              <input
                id="team-name"
                type="text"
                required
                maxLength={28}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. VOLT ESPORTS"
                className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white uppercase focus:outline-none focus:border-[#1fd0e8]"
              />
            </div>
            <div>
              <label htmlFor="team-logo-url" className="block text-xs font-medium text-slate-300 mb-1.5">
                Logo URL or Upload PNG
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="team-logo-url"
                  type="text"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://... or upload"
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-xs text-white focus:outline-none focus:border-[#1fd0e8]"
                />
                <label className="px-2.5 py-2 rounded-md bg-[#071238] border border-white/15 text-xs text-[#1fd0e8] hover:text-white cursor-pointer whitespace-nowrap shrink-0">
                  File
                  <input
                    type="file"
                    accept="image/png,image/webp,image/svg+xml,image/jpeg"
                    className="sr-only"
                    onChange={(e) => handleLogoFile(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx}>
                <label
                  htmlFor={`team-p-${idx}`}
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Player {idx + 1} IGN
                </label>
                <input
                  id={`team-p-${idx}`}
                  type="text"
                  value={players[idx]}
                  onChange={(e) => {
                    const next = [...players] as [string, string, string, string];
                    next[idx] = e.target.value;
                    setPlayers(next);
                  }}
                  placeholder={`Player ${idx + 1}`}
                  className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 mr-1">Emblem accent:</span>
              {SWATCH_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Select color ${c}`}
                  onClick={() => setColor(c)}
                  className={`w-5 h-5 rounded-full transition-transform ${
                    color === c ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-sm text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238]"
              >
                Save Team
              </button>
            </div>
          </div>
        </form>
      )}

      {showBulkModal && (
        <form
          onSubmit={handleBulkImport}
          className="bg-[#0b1b4d] border border-[#1fd0e8]/35 rounded-lg p-5 space-y-3"
        >
          <div className="text-sm font-semibold text-white">
            Bulk Import Teams (CSV or Tab-Separated)
          </div>
          <p className="text-xs text-slate-400">
            One team per line: <span className="font-mono text-slate-200">TAG, Team Name, Player1, Player2, Player3, Player4</span>
          </p>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'VLT, VOLT ESPORTS, VLTxRaju, VLTxMukul, VLTxHarsh, VLTxNitin\nHYD, HYDRA IND, HYDxArjun, HYDxKabir, HYDxDev, HYDxSam'}
            className="w-full p-3 rounded-md bg-[#071238] border border-white/15 font-mono text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
          />
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="px-4 py-2 text-sm text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238]"
            >
              Import Teams
            </button>
          </div>
        </form>
      )}

      {/* Search + Lobby filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by team name, tag, or player..."
            aria-label="Filter teams"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0b1b4d] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#1fd0e8]"
          />
        </div>
        {activeUnit && (
          <div className="text-xs text-slate-300 tabular-nums">
            Lobby assignment for <span className="font-semibold text-white">{activeUnit.name}</span>:{' '}
            <span className="text-[#1fd0e8] font-mono">
              {activeUnit.teamIds.length}/{tournament.teams.length} teams active
            </span>
          </div>
        )}
      </div>

      {/* Teams Table */}
      {filteredTeams.length === 0 ? (
        <div className="bg-[#0b1b4d]/60 border border-white/10 rounded-lg p-10 text-center">
          <p className="text-sm text-slate-300">
            {tournament.teams.length === 0
              ? 'No teams registered in this tournament yet.'
              : 'No teams match your search filter.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto bg-[#0b1b4d]/80 border border-white/10 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-[#0891b2]/25 text-xs font-semibold text-slate-200">
                <th className="py-3 px-4 w-14">Slot</th>
                <th className="py-3 px-3">Team</th>
                <th className="py-3 px-3">Roster (4 Players)</th>
                {activeUnit && (
                  <th className="py-3 px-3 text-center whitespace-nowrap">
                    In {activeUnit.name.split('·')[0].trim()}
                  </th>
                )}
                <th className="py-3 px-4 text-right w-20">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-sm">
              {filteredTeams.map((team) => {
                const inUnit = activeUnit ? activeUnit.teamIds.includes(team.id) : true;
                return (
                  <tr key={team.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-slate-400 tabular-nums">
                      #{String(team.slot).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3">
                        <TeamEmblem
                          tag={team.tag}
                          name={team.name}
                          color={team.color}
                          logoUrl={team.logoUrl}
                          size="md"
                        />
                        <div>
                          <div className="font-semibold text-white">{team.name}</div>
                          <div className="text-xs font-mono text-[#1fd0e8]">{team.tag}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                        {team.players.filter(Boolean).map((p, idx) => (
                          <React.Fragment key={idx}>
                            {idx > 0 && <span className="text-slate-500">·</span>}
                            <span>{p}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    </td>
                    {activeUnit && (
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleUnitMembership(team.id)}
                          aria-label={`Toggle ${team.name} in ${activeUnit.name}`}
                          className="inline-flex items-center justify-center p-1.5 rounded hover:bg-white/10 transition-colors"
                        >
                          {inUnit ? (
                            <CheckSquare className="w-4 h-4 text-[#1fd0e8]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-500" />
                          )}
                        </button>
                      </td>
                    )}
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveTeam(team.id)}
                        aria-label={`Remove ${team.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
