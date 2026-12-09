import { useMemo } from 'react';
import { computeOverallStandings } from '../engine/matchEngine';
import {
  TIER_SPECS,
  type BroadcastBanner,
  type DerivedMatchState,
  type OverlayScene,
  type ProductionUnit,
  type Team,
  type Tournament,
} from '../engine/types';
import { TeamEmblem } from './TeamEmblem';

interface BroadcastOverlayProps {
  tournament: Tournament;
  unit: ProductionUnit;
  teams: Team[];
  derived: DerivedMatchState;
  sceneOverride?: OverlayScene | null;
  bannerOverride?: BroadcastBanner | null;
  backdropMode?: 'transparent' | 'dark' | 'chroma';
}

export function BroadcastOverlay({
  tournament,
  unit,
  teams,
  derived,
  sceneOverride = null,
  bannerOverride = null,
  backdropMode = 'transparent',
}: BroadcastOverlayProps) {
  const activeScene = sceneOverride ?? unit.overlay.activeScene;
  const maxPlayers = tournament.rules.maxPlayersPerTeam || 4;
  const tierCaps = TIER_SPECS[unit.tier].capabilities;

  const activeBanner: BroadcastBanner | null = useMemo(() => {
    if (bannerOverride) return bannerOverride;
    if (!unit.overlay.showBanners) return null;
    if (unit.overlay.pinnedBannerId) {
      return derived.banners.find((b) => b.id === unit.overlay.pinnedBannerId) ?? null;
    }
    if (!derived.latestBanner) return null;
    if (unit.overlay.dismissedBannerId === derived.latestBanner.id) return null;
    return derived.latestBanner;
  }, [
    bannerOverride,
    unit.overlay.showBanners,
    unit.overlay.pinnedBannerId,
    unit.overlay.dismissedBannerId,
    derived.banners,
    derived.latestBanner,
  ]);

  const standingsRows = useMemo(
    () =>
      computeOverallStandings(
        teams,
        unit.archivedMatches,
        tournament.rules,
        derived,
      ),
    [teams, unit.archivedMatches, tournament.rules, derived],
  );

  const wwcdWinner = useMemo(() => {
    if (derived.winnerTeamId) {
      return derived.teamsById[derived.winnerTeamId] ?? null;
    }
    const lastArchived = unit.archivedMatches[unit.archivedMatches.length - 1];
    if (lastArchived?.winnerTeamId) {
      const t = teams.find((x) => x.id === lastArchived.winnerTeamId);
      const row = lastArchived.rows[lastArchived.winnerTeamId];
      if (t && row) {
        return {
          teamId: t.id,
          tag: t.tag,
          name: t.name,
          color: t.color,
          logoUrl: t.logoUrl,
          finishes: row.finishes,
          placementPts: row.placementPts,
          totalPts: row.totalPts,
          recalls: row.recalls,
          matchLabel: `M${lastArchived.matchNumber} - ${lastArchived.map}`,
        };
      }
    }
    const leader = derived.rankedTeams[0];
    return leader
      ? {
          teamId: leader.teamId,
          tag: leader.tag,
          name: leader.name,
          color: leader.color,
          logoUrl: leader.logoUrl,
          finishes: leader.finishes,
          placementPts: leader.placementPts,
          totalPts: leader.totalPts,
          recalls: leader.recalls,
          matchLabel: `M${unit.matchNumber} - ${unit.map}`,
        }
      : null;
  }, [derived, unit.archivedMatches, unit.matchNumber, unit.map, teams]);

  const bgClass =
    backdropMode === 'chroma'
      ? 'bg-[#00ff00]'
      : backdropMode === 'dark'
        ? 'bg-gradient-to-br from-[#06133a] via-[#0a2159] to-[#051030]'
        : 'bg-transparent';

  return (
    <div
      data-testid="broadcast-overlay"
      data-scene={activeScene}
      className={`relative w-full h-full overflow-hidden select-none font-condensed ${bgClass}`}
    >
      {/* FULL-SCREEN SCENE: OVERALL STANDINGS */}
      {activeScene === 'STANDINGS' && (
        <div className="absolute inset-0 bg-gradient-to-br from-[#06143d] via-[#092058] to-[#041030] text-white p-8 flex flex-col justify-between">
          <div className="flex items-end justify-between border-b-2 border-[#009cb5] pb-4">
            <div>
              <div className="text-xs font-display font-bold tracking-[0.22em] text-[#1cc8dc] uppercase">
                XR PRODUCTION · {tournament.name}
              </div>
              <h1 className="text-4xl font-display font-black tracking-wide uppercase mt-0.5">
                OVERALL STANDINGS
              </h1>
            </div>
            <div className="text-right">
              <div className="text-lg font-condensed font-extrabold text-[#1cc8dc] uppercase tracking-wider">
                {tournament.stage}
              </div>
              <div className="text-xs font-mono text-slate-300">
                AFTER {unit.archivedMatches.length} COMPLETED MATCH
                {unit.archivedMatches.length === 1 ? '' : 'ES'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-1.5 my-4 flex-1 content-start">
            {standingsRows.slice(0, 16).map((row, idx) => (
              <div
                key={row.teamId}
                className="flex items-stretch h-10 shadow-md overflow-hidden"
              >
                <div className="w-10 bg-[#0092aa] text-white font-condensed font-extrabold text-base flex items-center justify-center tabular-nums shrink-0">
                  {idx + 1}
                </div>
                <div className="flex-1 bg-white text-[#0d1829] px-3 flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TeamEmblem
                      tag={row.tag}
                      name={row.name}
                      color={row.color}
                      logoUrl={row.logoUrl}
                      size="sm"
                      variant="light"
                    />
                    <span className="font-condensed font-extrabold text-base tracking-wide uppercase truncate">
                      {row.name}
                    </span>
                  </div>
                  <span className="font-condensed font-bold text-xs text-[#008299] uppercase shrink-0 tabular-nums">
                    {row.wwcd > 0 ? `${row.wwcd} WWCD` : ''}
                  </span>
                </div>
                <div className="bg-[#0092aa] text-white flex items-center divide-x divide-white/20 shrink-0 font-condensed font-bold text-sm tabular-nums">
                  <span className="w-12 text-center">{row.placementPts}</span>
                  <span className="w-12 text-center">{row.finishPts}</span>
                  <span className="w-14 text-center bg-[#007a90] h-full flex items-center justify-center font-extrabold text-base">
                    {row.totalPts}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs font-display font-semibold tracking-wider text-slate-300 border-t border-white/15 pt-3 uppercase">
            <span>{unit.name} · {unit.streamSpec}</span>
            <span>COLUMNS: PLACE PTS · FINISH PTS · TOTAL PTS</span>
          </div>
        </div>
      )}

      {/* FULL-SCREEN SCENE: WWCD STATS */}
      {activeScene === 'WWCD' && wwcdWinner && (
        <div className="absolute inset-0 bg-gradient-to-br from-[#06143d] via-[#092058] to-[#041030] text-white p-10 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-stretch shadow-lg">
              <div className="bg-[#1cc8dc] text-[#091426] px-4 py-1 font-condensed font-extrabold text-sm tracking-wider uppercase">
                {tournament.stage}
              </div>
              <div className="bg-[#008fa6] text-white px-4 py-1 font-condensed font-extrabold text-sm tracking-wider uppercase">
                {'matchLabel' in wwcdWinner
                  ? wwcdWinner.matchLabel
                  : `M${unit.matchNumber} - ${unit.map}`}
              </div>
            </div>
            <div className="font-display font-extrabold text-xs tracking-[0.22em] text-[#1cc8dc] uppercase">
              XR PRODUCTION
            </div>
          </div>

          <div className="my-auto flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex items-center gap-6">
              <div className="w-28 h-28 bg-white flex items-center justify-center p-3 shadow-2xl">
                <TeamEmblem
                  tag={wwcdWinner.tag}
                  name={wwcdWinner.name}
                  color={wwcdWinner.color}
                  logoUrl={wwcdWinner.logoUrl}
                  size="xl"
                  variant="light"
                />
              </div>
              <div>
                <div className="inline-block bg-white text-[#0a1426] px-3 py-0.5 font-display font-extrabold text-xs tracking-[0.2em] uppercase">
                  WINNER WINNER CHICKEN DINNER
                </div>
                <div className="text-5xl md:text-7xl font-condensed font-extrabold uppercase tracking-wide mt-2 leading-none">
                  {wwcdWinner.name}
                </div>
                <div className="mt-2 bg-[#0092aa] inline-block px-4 py-1 text-sm font-condensed font-bold tracking-wider uppercase xr-slant-bottom-right pr-7">
                  {tournament.name} · {unit.lobbyLabel}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 shrink-0">
              <div className="bg-white text-[#0a1426] px-6 py-4 text-center min-w-[116px]">
                <div className="text-xs font-condensed font-bold tracking-wider uppercase text-slate-600">
                  FINISHES
                </div>
                <div className="text-5xl font-condensed font-extrabold tabular-nums leading-none mt-1">
                  {wwcdWinner.finishes}
                </div>
              </div>
              <div className="bg-white text-[#0a1426] px-6 py-4 text-center min-w-[116px]">
                <div className="text-xs font-condensed font-bold tracking-wider uppercase text-slate-600">
                  PLACE PTS
                </div>
                <div className="text-5xl font-condensed font-extrabold tabular-nums leading-none mt-1">
                  {wwcdWinner.placementPts}
                </div>
              </div>
              <div className="bg-[#0092aa] text-white px-6 py-4 text-center min-w-[116px]">
                <div className="text-xs font-condensed font-bold tracking-wider uppercase text-cyan-100">
                  TOTAL PTS
                </div>
                <div className="text-5xl font-condensed font-extrabold tabular-nums leading-none mt-1">
                  {wwcdWinner.totalPts}
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-white/15 pt-4 flex items-center justify-between text-xs font-display tracking-wider text-slate-300 uppercase">
            <span>{teams.length} TEAMS LOBBY · 2K 60 FPS</span>
            <span>XR PRODUCTION LIVE BROADCAST</span>
          </div>
        </div>
      )}

      {/* FULL-SCREEN SCENE: FORECAST */}
      {activeScene === 'FORECAST' && (
        <div className="absolute inset-0 bg-gradient-to-br from-[#06143d] via-[#092058] to-[#041030] text-white p-10 flex flex-col justify-between">
          <div className="flex items-end justify-between border-b-2 border-[#009cb5] pb-4">
            <div>
              <div className="text-xs font-display font-bold tracking-[0.22em] text-[#1cc8dc] uppercase">
                LIVE WIN PROBABILITY · {tournament.name}
              </div>
              <h1 className="text-4xl font-display font-black uppercase mt-0.5">
                WWCD FORECAST — M{unit.matchNumber} {unit.map}
              </h1>
            </div>
            <div className="text-sm font-condensed font-bold text-slate-200 tabular-nums uppercase">
              {derived.aliveTeams.length} TEAMS · {derived.alivePlayersTotal} PLAYERS ALIVE
            </div>
          </div>

          <div className="space-y-3 my-6 flex-1 flex flex-col justify-center">
            {[...derived.aliveTeams]
              .sort((a, b) => b.winProbability - a.winProbability)
              .slice(0, 6)
              .map((team, idx) => {
                const pct = team.winProbability * 100;
                return (
                  <div
                    key={team.teamId}
                    className="flex items-stretch bg-white text-[#0d1829] shadow-lg overflow-hidden"
                  >
                    <div className="w-12 bg-[#0092aa] text-white font-condensed font-extrabold text-xl flex items-center justify-center tabular-nums">
                      #{idx + 1}
                    </div>
                    <div className="flex-1 px-4 py-2.5 flex flex-col justify-center">
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2.5">
                          <TeamEmblem
                            tag={team.tag}
                            name={team.name}
                            color={team.color}
                            logoUrl={team.logoUrl}
                            size="sm"
                            variant="light"
                          />
                          <span className="font-condensed font-extrabold text-xl uppercase tracking-wide">
                            {team.name}
                          </span>
                          <span className="text-xs font-condensed font-bold text-slate-500 uppercase">
                            {team.alive}/{maxPlayers} ALIVE · {team.finishes} FIN
                          </span>
                        </div>
                        <span className="font-condensed font-extrabold text-2xl text-[#008299] tabular-nums">
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-[#0097ae] transition-all duration-300"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>

          <div className="text-xs font-display tracking-wider text-slate-300 flex items-center justify-between uppercase">
            <span>FORECAST MODEL V1 (UNCALIBRATED HEURISTIC)</span>
            <span>XR PRODUCTION · {unit.name}</span>
          </div>
        </div>
      )}

      {/* =====================================================================
          LIVE IN-GAME HUD SCENE — 1:1 EXACT MATCH TO ATTACHED REFERENCE SHEETS
         ===================================================================== */}
      {activeScene === 'HUD' && (
        <>
          {/* TOP-LEFT STACK: ELITE KILL FEED + OPTIONAL FORECAST WIDGET */}
          <div className="absolute top-4 left-4 z-20 flex flex-col gap-2.5 w-[290px]">
            {unit.overlay.showKillFeed && derived.killFeed.length > 0 && (
              <div className="space-y-1">
                {derived.killFeed.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 bg-[#0b1526]/85 border-l-2 border-[#00a6bf] text-white text-xs font-condensed font-bold tracking-wide shadow"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="bg-white p-0.5 flex items-center justify-center shrink-0">
                        <TeamEmblem
                          tag={item.killerTag}
                          name={item.killerName}
                          color={item.killerColor}
                          logoUrl={item.killerLogoUrl}
                          size="xs"
                          variant="light"
                        />
                      </span>
                      <span className="text-[#1cc8dc] shrink-0">{item.killerTag}</span>
                      {item.killerPlayer && (
                        <span className="truncate text-white font-semibold">
                          {item.killerPlayer}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-300 shrink-0 px-1">
                      {item.cause === 'ZONE' ? 'ZONE' : '✕'}
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0 justify-end">
                      {item.victimPlayer && (
                        <span className="truncate text-slate-200 font-semibold">
                          {item.victimPlayer}
                        </span>
                      )}
                      <span className="text-rose-300 shrink-0">{item.victimTag}</span>
                      <span className="bg-white p-0.5 flex items-center justify-center shrink-0">
                        <TeamEmblem
                          tag={item.victimTag}
                          name={item.victimName}
                          color={item.victimColor}
                          logoUrl={item.victimLogoUrl}
                          size="xs"
                          variant="light"
                        />
                      </span>
                    </div>
                  </div>
                ))}
                {!tierCaps.eliteKillFeed && (
                  <div className="text-[10px] font-mono text-amber-300 bg-[#0b1526]/85 px-2 py-0.5">
                    Previewing Elite Kill Feed
                  </div>
                )}
              </div>
            )}

            {unit.overlay.showForecastWidget && derived.aliveTeams.length > 0 && (
              <div className="w-[235px] bg-[#0b1526]/90 border-t-2 border-[#009cb5] p-2.5 text-white shadow-xl">
                <div className="flex items-center justify-between text-[11px] font-condensed font-extrabold tracking-wider text-[#1cc8dc] uppercase mb-1.5">
                  <span>WIN FORECAST V1</span>
                  <span className="tabular-nums">{derived.aliveTeams.length} ALIVE</span>
                </div>
                <div className="space-y-1.5">
                  {[...derived.aliveTeams]
                    .sort((a, b) => b.winProbability - a.winProbability)
                    .slice(0, 4)
                    .map((t) => (
                      <div key={t.teamId} className="text-xs font-condensed font-bold">
                        <div className="flex items-center justify-between">
                          <span className="truncate uppercase">{t.name}</span>
                          <span className="text-[#1cc8dc] tabular-nums">
                            {(t.winProbability * 100).toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-1 bg-white/15 mt-0.5">
                          <div
                            className="h-full bg-[#00a6bf]"
                            style={{ width: `${Math.min(100, t.winProbability * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* =================================================================
              TOP-CENTER: TEAM ELIMINATION / RECALL BANNER
              EXACT MATCH to image_7cd2bc9a.png top:
              White square logo left + Solid Teal center plate (#0096ad)
              with centered WHITE top notch ("ELIMINATED") & bottom notch ("FINISHES: X")
             ================================================================= */}
          {activeBanner &&
            (activeBanner.type === 'ELIMINATION' || activeBanner.type === 'RECALL') && (
              <div
                data-testid="banner-elimination"
                className="absolute top-[9%] left-1/2 -translate-x-1/2 z-30 flex items-center drop-shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
              >
                {/* Left White Square Logo Box */}
                <div className="w-[64px] h-[64px] bg-white flex items-center justify-center p-2 shrink-0">
                  <TeamEmblem
                    tag={activeBanner.teamTag}
                    name={activeBanner.teamName}
                    color={activeBanner.teamColor}
                    logoUrl={activeBanner.teamLogoUrl}
                    size="lg"
                    variant="light"
                  />
                </div>

                {/* Right Solid Teal Plate with Top & Bottom White Caps */}
                <div className="relative h-[64px] min-w-[238px] bg-[#0096ad] flex flex-col items-center justify-center px-6">
                  {/* Centered Top White Notch */}
                  <div className="absolute -top-[1px] left-1/2 -translate-x-1/2 bg-white text-[#0b1526] font-condensed font-extrabold text-[11px] leading-none tracking-[0.12em] px-4 py-[3px] uppercase whitespace-nowrap">
                    {activeBanner.type === 'RECALL' ? 'RECALL' : 'ELIMINATED'}
                  </div>

                  {/* Center Bold White Team Name */}
                  <div className="font-condensed font-extrabold text-[26px] leading-none text-white tracking-wide uppercase whitespace-nowrap mt-0.5">
                    {activeBanner.teamName}
                  </div>

                  {/* Centered Bottom White Notch */}
                  <div className="absolute -bottom-[1px] left-1/2 -translate-x-1/2 bg-white text-[#0b1526] font-condensed font-extrabold text-[11px] leading-none tracking-[0.08em] px-4 py-[3px] uppercase whitespace-nowrap tabular-nums">
                    {activeBanner.type === 'RECALL'
                      ? activeBanner.subline.replace(`${activeBanner.teamName} · `, '')
                      : activeBanner.metricLabel || `FINISHES: ${activeBanner.metricValue ?? 0}`}
                  </div>
                </div>
              </div>
            )}

          {/* =================================================================
              MIDDLE-LEFT: FIRST PICK BANNER
              EXACT MATCH to image_ba86c0a0.png top:
              Flush-left White Bar (straight right edge) with Emblem + Bold Black "FIRST PICK"
              Underneath: 80%-width Teal Bar slanted bottom-right with White Team Name
             ================================================================= */}
          {activeBanner && activeBanner.type === 'FIRST_PICK' && (
            <div
              data-testid="banner-first-pick"
              className="absolute bottom-[32%] left-0 z-30 flex flex-col items-start drop-shadow-[0_6px_16px_rgba(0,0,0,0.4)]"
            >
              <div className="bg-white h-[54px] min-w-[295px] flex items-center pl-4 pr-7 gap-3.5">
                <TeamEmblem
                  tag={activeBanner.teamTag}
                  name={activeBanner.teamName}
                  color={activeBanner.teamColor}
                  logoUrl={activeBanner.teamLogoUrl}
                  size="lg"
                  variant="light"
                />
                <span className="font-display font-black text-[26px] leading-none tracking-tight text-[#0a0a0a] uppercase whitespace-nowrap">
                  FIRST PICK
                </span>
              </div>
              <div className="bg-[#0097ae] xr-slant-bottom-right h-[26px] min-w-[240px] flex items-center pl-4 pr-8">
                <span className="font-condensed font-bold text-[15px] leading-none tracking-wider text-white uppercase whitespace-nowrap">
                  {activeBanner.teamName}
                </span>
              </div>
            </div>
          )}

          {/* =================================================================
              MIDDLE-LEFT: DOMINATION BROADCAST & WWCD BANNER
              EXACT MATCH to image_ba86c0a0.png bottom:
              Flush-left White Bar with Team Logo left + Big Black "10" & "FINISHES"
              Directly below: Full-width Teal Bar with Team Name left & "DOMINATION" right
             ================================================================= */}
          {activeBanner &&
            (activeBanner.type === 'DOMINATION' || activeBanner.type === 'WWCD') && (
              <div
                data-testid="banner-domination"
                className="absolute bottom-[25%] left-0 z-30 flex flex-col items-start drop-shadow-[0_6px_16px_rgba(0,0,0,0.4)]"
              >
                <div className="bg-white h-[58px] min-w-[315px] flex items-center justify-between pl-5 pr-8 gap-5">
                  <TeamEmblem
                    tag={activeBanner.teamTag}
                    name={activeBanner.teamName}
                    color={activeBanner.teamColor}
                    logoUrl={activeBanner.teamLogoUrl}
                    size="lg"
                    variant="light"
                  />
                  {activeBanner.type === 'DOMINATION' ? (
                    <div className="flex items-baseline gap-2.5 text-[#0a0a0a] leading-none">
                      <span className="font-condensed font-extrabold text-[40px] leading-none tabular-nums">
                        {activeBanner.metricValue}
                      </span>
                      <span className="font-condensed font-extrabold text-[22px] tracking-wide uppercase">
                        FINISHES
                      </span>
                    </div>
                  ) : (
                    <span className="font-condensed font-extrabold text-[26px] tracking-wide text-[#0a0a0a] uppercase whitespace-nowrap">
                      CHICKEN DINNER
                    </span>
                  )}
                </div>
                <div className="bg-[#0097ae] xr-slant-bottom-right h-[25px] min-w-[315px] flex items-center justify-between pl-4 pr-9">
                  <span className="font-condensed font-bold text-[13px] leading-none tracking-wider text-white uppercase whitespace-nowrap">
                    {activeBanner.teamName}
                  </span>
                  <span className="font-condensed font-extrabold text-[14px] leading-none tracking-[0.1em] text-white uppercase whitespace-nowrap">
                    {activeBanner.type === 'WWCD' ? 'WWCD WINNER' : 'DOMINATION'}
                  </span>
                </div>
              </div>
            )}

          {/* =================================================================
              BOTTOM-LEFT: MATCH & TOURNAMENT BUG
              EXACT MATCH to image_ba86c0a0.png & image_7cd2bc9a.png bottom-left:
              Flush bottom-left: White logo trapezoid with "/" diagonal seam
              into Bright Cyan top strip (DARK text "GRAND FINALS")
              over Teal bottom strip (WHITE tall condensed text "M2 - ERANGEL")
              with straight vertical right edge
             ================================================================= */}
          {unit.overlay.showMatchBug && (
            <div
              data-testid="match-bug"
              className="absolute bottom-0 left-0 z-20 flex flex-col items-start"
            >
              {unit.overlay.showPlanePathTag && unit.overlay.planePathLabel && (
                <div className="bg-[#0b1526]/92 border-l-4 border-[#1cc8dc] text-white px-3 py-1 mb-1 text-xs font-condensed font-bold tracking-wider uppercase">
                  PLANE PATH: <span className="text-[#1cc8dc]">{unit.overlay.planePathLabel}</span>
                </div>
              )}

              <div className="relative flex items-stretch h-[72px] shadow-[0_4px_20px_rgba(0,0,0,0.45)]">
                {/* Left White Logo Trapezoid with Diagonal Right Cut */}
                <div className="xr-bug-logo-cut bg-white w-[122px] flex flex-col items-center justify-center pr-5 pl-2 z-10">
                  <span className="font-display font-black text-[26px] leading-none tracking-tighter text-[#071238]">
                    XR
                  </span>
                  <span className="font-condensed font-bold text-[10px] leading-none tracking-[0.18em] text-[#008fa6] uppercase mt-0.5">
                    PRODUCTION
                  </span>
                </div>

                {/* Right Teal/Cyan Block overlapping under diagonal cut, straight right edge */}
                <div className="xr-bug-info-cut -ml-[22px] bg-[#0b1526] pl-[2px] flex flex-col min-w-[200px]">
                  {/* Top Bright Cyan Strip with DARK text (exact match: GRAND FINALS) */}
                  <div className="bg-[#1cc8dc] text-[#091426] pl-7 pr-4 py-[4px] flex items-center justify-center border-b-2 border-[#091426]">
                    <span className="font-condensed font-extrabold text-[17px] leading-none tracking-[0.06em] uppercase whitespace-nowrap">
                      {tournament.stage}
                    </span>
                  </div>
                  {/* Bottom Solid Teal Strip with WHITE bold condensed text (exact match: M2 - ERANGEL) */}
                  <div className="flex-1 bg-[#008fa6] text-white pl-6 pr-4 flex items-center justify-center">
                    <span className="font-condensed font-extrabold text-[27px] leading-none tracking-[0.04em] uppercase whitespace-nowrap tabular-nums">
                      M{unit.matchNumber} - {unit.map}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              RIGHT RAIL: ALIVE STATS BOARD
              1:1 PIXEL-EXACT MATCH to image_7cd2bc9a.png close-up & top-right:
              - WHITE header row (#, TEAM NAME, STATUS, FIN, PTS) with dark text
              - TEAL rank (#) column (#0091a8) with white numbers
              - WHITE Team Name + Transparent Crest + 4 SOLID BLACK vertical alive bars
                (dead slots blank/cyan matching legend)
              - SOLID TEAL FIN & PTS columns (#0091a8) with crisp white numbers
              - TEAL "ELIMINATED" divider strip + muted eliminated rows below
              - SOLID TEAL bottom legend strip: [Black box] ALIVE  [Cyan box] ELIMINATED
             ================================================================= */}
          {unit.overlay.showAliveBoard && (
            <div
              data-testid="alive-stats-board"
              className="absolute top-[22%] right-0 bottom-0 w-[252px] z-20 flex flex-col justify-end"
            >
              <div className="w-full shadow-[0_6px_24px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col max-h-full bg-[#008fa6]">
                {/* CRISP WHITE HEADER ROW (Exact Match to Reference Close-Up!) */}
                <div className="grid grid-cols-[26px_1fr_44px_30px_32px] items-center bg-white text-[#111827] text-[11px] font-condensed font-extrabold tracking-wider h-[24px] border-b border-slate-300 uppercase">
                  <span className="text-center">#</span>
                  <span className="pl-2">TEAM NAME</span>
                  <span className="text-center">STATUS</span>
                  <span className="text-center border-l border-slate-200">FIN</span>
                  <span className="text-center border-l border-slate-200">PTS</span>
                </div>

                {/* ALIVE TEAMS ROWS */}
                <div className="divide-y divide-slate-200/90 overflow-hidden">
                  {derived.aliveTeams.slice(0, 16).map((team, idx) => (
                    <div
                      key={team.teamId}
                      className="grid grid-cols-[26px_1fr_44px_30px_32px] items-center h-[23px]"
                    >
                      {/* Solid Teal Rank Column */}
                      <span className="bg-[#008fa6] text-white font-condensed font-bold text-[13px] h-full flex items-center justify-center tabular-nums">
                        {idx + 1}
                      </span>

                      {/* White Team Name + Transparent Logo */}
                      <div className="bg-white text-[#111827] h-full flex items-center gap-1.5 pl-1.5 pr-1 min-w-0">
                        <TeamEmblem
                          tag={team.tag}
                          name={team.name}
                          color={team.color}
                          logoUrl={team.logoUrl}
                          size="xs"
                          variant="light"
                          className="w-[17px] h-[17px]"
                        />
                        <span className="font-condensed font-bold text-[13px] leading-none tracking-wide uppercase truncate">
                          {team.name}
                        </span>
                      </div>

                      {/* White Status Cell with 4 Sharp Vertical Bars (Black = Alive, Empty/Cyan = Knocked/Out) */}
                      <div className="bg-white h-full flex items-center justify-start pl-1.5 gap-[3px]">
                        {Array.from({ length: maxPlayers }, (_, b) => (
                          <span
                            key={b}
                            className={`w-[4px] h-[13px] ${
                              b < team.alive ? 'bg-[#0a0a0a]' : 'bg-transparent'
                            }`}
                          />
                        ))}
                      </div>

                      {/* Unified Solid Teal FIN & PTS Columns */}
                      <span className="bg-[#008fa6] text-white font-condensed font-bold text-[13px] h-full flex items-center justify-center tabular-nums">
                        {team.finishes}
                      </span>
                      <span className="bg-[#008fa6] text-white font-condensed font-bold text-[13px] h-full flex items-center justify-center tabular-nums">
                        {team.totalPts}
                      </span>
                    </div>
                  ))}
                </div>

                {/* ELIMINATED DIVIDER & ROWS (Matches image_7cd2bc9a.png Top-Right) */}
                {derived.eliminatedTeams.length > 0 && (
                  <>
                    <div className="bg-[#008096] text-white text-[10px] font-condensed font-extrabold tracking-[0.16em] text-center py-[2px] uppercase border-y border-white/20">
                      ELIMINATED
                    </div>
                    <div className="divide-y divide-slate-200/80">
                      {derived.eliminatedTeams.slice(0, 6).map((team) => (
                        <div
                          key={team.teamId}
                          className="grid grid-cols-[26px_1fr_44px_30px_32px] items-center h-[21px]"
                        >
                          <span className="bg-[#008fa6] text-white/90 font-condensed font-bold text-[12px] h-full flex items-center justify-center tabular-nums">
                            {team.placement}
                          </span>
                          <div className="bg-[#eef4f6] text-slate-500 h-full flex items-center gap-1.5 pl-1.5 pr-1 min-w-0">
                            <TeamEmblem
                              tag={team.tag}
                              name={team.name}
                              color={team.color}
                              logoUrl={team.logoUrl}
                              size="xs"
                              variant="light"
                              className="w-[15px] h-[15px] opacity-60 grayscale"
                            />
                            <span className="font-condensed font-bold text-[12px] leading-none tracking-wide uppercase truncate">
                              {team.name}
                            </span>
                          </div>
                          {/* Eliminated 4 Teal/Cyan Bars Matching Legend */}
                          <div className="bg-[#eef4f6] h-full flex items-center justify-start pl-1.5 gap-[3px]">
                            {Array.from({ length: maxPlayers }, (_, b) => (
                              <span
                                key={b}
                                className="w-[4px] h-[12px] bg-[#1ebad2]/80"
                              />
                            ))}
                          </div>
                          <span className="bg-[#008fa6] text-white/90 font-condensed font-bold text-[12px] h-full flex items-center justify-center tabular-nums">
                            {team.finishes}
                          </span>
                          <span className="bg-[#008fa6] text-white font-condensed font-bold text-[12px] h-full flex items-center justify-center tabular-nums">
                            {team.totalPts}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* BOTTOM LEGEND STRIP — SOLID TEAL with Black "ALIVE" + Lighter Cyan "ELIMINATED" */}
                <div className="bg-[#00869d] px-2 h-[24px] flex items-center justify-center gap-5 text-[11px] font-condensed font-extrabold tracking-wider text-white border-t border-white/20 uppercase">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 bg-[#0a0a0a] inline-block" />
                    ALIVE
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 bg-[#1ebad2] inline-block" />
                    ELIMINATED
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
