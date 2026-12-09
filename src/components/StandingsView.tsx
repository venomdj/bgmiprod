import { useMemo, useState } from 'react';
import { Download, Trash2, Trophy } from 'lucide-react';
import { computeOverallStandings } from '../engine/matchEngine';
import type {
  DerivedMatchState,
  ProductionUnit,
  Team,
  Tournament,
} from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';
import { TeamEmblem } from './TeamEmblem';

interface StandingsViewProps {
  tournament: Tournament;
  unit: ProductionUnit;
  teams: Team[];
  derived: DerivedMatchState;
  actions: StudioActions;
}

export function StandingsView({
  tournament,
  unit,
  teams,
  derived,
  actions,
}: StandingsViewProps) {
  const [includeLive, setIncludeLive] = useState(true);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('OVERALL');

  const overallRows = useMemo(
    () =>
      computeOverallStandings(
        teams,
        unit.archivedMatches,
        tournament.rules,
        includeLive ? derived : null,
      ),
    [teams, unit.archivedMatches, tournament.rules, includeLive, derived],
  );

  const selectedMatch =
    selectedMatchId === 'OVERALL'
      ? null
      : unit.archivedMatches.find((m) => m.id === selectedMatchId) ?? null;

  function handleExportCsv() {
    const header = 'Rank,Tag,Team,Matches,WWCD,PlacementPts,FinishPts,TotalPts\n';
    const body = overallRows
      .map(
        (r, i) =>
          `${i + 1},"${r.tag}","${r.name}",${r.matchesPlayed},${r.wwcd},${r.placementPts},${r.finishPts},${r.totalPts}`,
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tournament.name.toLowerCase().replace(/\s+/g, '-')}-standings.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-white">
            Overall Standings — {unit.name}
          </h2>
          <p className="text-sm text-slate-400">
            {unit.archivedMatches.length} archived match
            {unit.archivedMatches.length === 1 ? '' : 'es'} · Tiebreakers: Total → WWCD → PP → FP
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer bg-[#0b1b4d] border border-white/15 px-3 py-2 rounded-lg">
            <input
              type="checkbox"
              checked={includeLive}
              onChange={(e) => setIncludeLive(e.target.checked)}
              className="rounded accent-[#1fd0e8]"
            />
            Include Live Match (#{unit.matchNumber})
          </label>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Match History Selector Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setSelectedMatchId('OVERALL')}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
            selectedMatchId === 'OVERALL'
              ? 'bg-[#1fd0e8] text-[#071238]'
              : 'bg-[#0b1b4d] text-slate-300 hover:text-white'
          }`}
        >
          Overall Table
        </button>
        {unit.archivedMatches.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setSelectedMatchId(m.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              selectedMatchId === m.id
                ? 'bg-[#1fd0e8] text-[#071238]'
                : 'bg-[#0b1b4d] text-slate-300 hover:text-white'
            }`}
          >
            M{m.matchNumber} · {m.map}
          </button>
        ))}
      </div>

      {selectedMatch ? (
        <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#0891b2]/25 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold text-white">
              Match #{selectedMatch.matchNumber} ({selectedMatch.map}) — Archived{' '}
              {new Date(selectedMatch.endedAt).toLocaleString()}
            </div>
            <button
              type="button"
              onClick={async () => {
                await actions.deleteArchivedMatch(unit.id, selectedMatch.id);
                setSelectedMatchId('OVERALL');
              }}
              className="inline-flex items-center gap-1.5 text-xs text-red-300 hover:text-red-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Archived Match
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs font-semibold text-slate-300 bg-[#071238]/60">
                  <th className="py-3 px-4 w-16">Place</th>
                  <th className="py-3 px-3">Team</th>
                  <th className="py-3 px-3 text-right">PP</th>
                  <th className="py-3 px-3 text-right">FP</th>
                  <th className="py-3 px-3 text-right">Recalls</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {Object.entries(selectedMatch.rows)
                  .sort(([, a], [, b]) => a.placement - b.placement)
                  .map(([teamId, row]) => {
                    const team = teams.find((t) => t.id === teamId);
                    return (
                      <tr key={teamId} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-300 tabular-nums">
                          #{row.placement}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5">
                            <TeamEmblem
                              tag={team?.tag ?? '??'}
                              name={team?.name ?? teamId}
                              color={team?.color ?? '#1fd0e8'}
                              logoUrl={team?.logoUrl}
                              size="sm"
                            />
                            <span className="font-semibold text-white">
                              {team?.name ?? teamId}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                          {row.placementPts}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                          {row.finishPts}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                          {row.recalls}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#1fd0e8]">
                          {row.totalPts}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#0891b2]/30 text-xs font-semibold text-white">
                  <th className="py-3 px-4 w-14">Rank</th>
                  <th className="py-3 px-3">Team</th>
                  <th className="py-3 px-3 text-right">Matches</th>
                  <th className="py-3 px-3 text-right">WWCD</th>
                  <th className="py-3 px-3 text-right">Place Pts</th>
                  <th className="py-3 px-3 text-right">Finish Pts</th>
                  <th className="py-3 px-4 text-right">Total Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {overallRows.map((row, idx) => (
                  <tr
                    key={row.teamId}
                    className={`transition-colors ${
                      idx === 0 ? 'bg-[#1fd0e8]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-bold text-xs tabular-nums text-slate-300">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3">
                        <TeamEmblem
                          tag={row.tag}
                          name={row.name}
                          color={row.color}
                          logoUrl={row.logoUrl}
                          size="sm"
                        />
                        <div>
                          <div className="font-semibold text-white">{row.name}</div>
                          <div className="text-[11px] font-mono text-slate-400">{row.tag}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-300 tabular-nums">
                      {row.matchesPlayed}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {row.wwcd > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                          <Trophy className="w-3.5 h-3.5" />
                          {row.wwcd}
                        </span>
                      ) : (
                        <span className="text-slate-500">0</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-200 tabular-nums">
                      {row.placementPts}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-200 tabular-nums">
                      {row.finishPts}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-base text-[#1fd0e8] tabular-nums">
                      {row.totalPts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
