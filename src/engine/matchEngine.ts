import type {
  ArchivedMatch,
  ArchivedMatchRow,
  BgmiMap,
  BroadcastBanner,
  DerivedMatchState,
  FinishCause,
  KillFeedItem,
  MatchEvent,
  OverallStandingRow,
  Team,
  TeamLiveState,
  TiebreakerKey,
  TournamentRules,
} from './types.ts';

/**
 * Default BGMI 10-point scoring table.
 * Marked rulesVerified=false by default so organizers explicitly confirm rules per event.
 */
export const DEFAULT_BGMI_RULES: TournamentRules = {
  placementPoints: {
    1: 10,
    2: 6,
    3: 5,
    4: 4,
    5: 3,
    6: 2,
    7: 1,
    8: 1,
  },
  finishPoints: 1,
  dominationThresholds: [5, 8, 10],
  tiebreakers: ['total', 'wwcd', 'placement', 'finishes', 'lastMatchPlace'],
  maxPlayersPerTeam: 4,
  recallEnabled: false,
  rulesVerified: false,
  notes:
    'Assumed standard BGMI 10-pt placement table (10-6-5-4-3-2-1-1, 1 pt/finish). Verify with tournament organizer before broadcast.',
};

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export interface RawEventInput {
  id?: string;
  ts?: number;
  type: 'FINISH' | 'RECALL' | 'OVERRIDE';
  killerTeamId?: string | null;
  killerPlayer?: string;
  victimTeamId?: string;
  victimPlayer?: string;
  cause?: FinishCause;
  batchId?: string;
  teamId?: string;
  playerName?: string;
  count?: number;
  alive?: number;
  finishes?: number;
  reason?: string;
}

export function normalizeEventInput(
  raw: RawEventInput,
  fallbackId: string,
  nowTs: number = Date.now(),
): MatchEvent {
  const id = (raw.id && raw.id.trim()) || fallbackId;
  const ts = typeof raw.ts === 'number' && Number.isFinite(raw.ts) ? raw.ts : nowTs;

  if (raw.type === 'FINISH') {
    const cause: FinishCause =
      raw.cause && ['GUN', 'ZONE', 'GRENADE', 'VEHICLE'].includes(raw.cause)
        ? raw.cause
        : raw.killerTeamId
          ? 'GUN'
          : 'ZONE';
    return {
      id,
      ts,
      type: 'FINISH',
      killerTeamId: raw.killerTeamId ? raw.killerTeamId.trim() : null,
      killerPlayer: raw.killerPlayer?.trim() || undefined,
      victimTeamId: (raw.victimTeamId || '').trim(),
      victimPlayer: raw.victimPlayer?.trim() || undefined,
      cause,
      batchId: raw.batchId?.trim() || undefined,
    };
  }

  if (raw.type === 'RECALL') {
    return {
      id,
      ts,
      type: 'RECALL',
      teamId: (raw.teamId || '').trim(),
      playerName: raw.playerName?.trim() || undefined,
      count: typeof raw.count === 'number' && raw.count >= 1 ? Math.floor(raw.count) : 1,
    };
  }

  return {
    id,
    ts,
    type: 'OVERRIDE',
    teamId: (raw.teamId || '').trim(),
    alive: typeof raw.alive === 'number' ? Math.floor(raw.alive) : undefined,
    finishes: typeof raw.finishes === 'number' ? Math.floor(raw.finishes) : undefined,
    reason: (raw.reason || 'Manual operator override').trim(),
  };
}

export function validateEventAgainstState(
  event: MatchEvent,
  current: DerivedMatchState,
  rules: TournamentRules,
  existingIds: Set<string>,
): ValidationResult {
  if (!event.id || !event.id.trim()) {
    return { valid: false, reason: 'Event ID is required.' };
  }
  if (existingIds.has(event.id)) {
    return { valid: false, reason: 'Duplicate event ID ignored (idempotent).' };
  }

  if (event.type === 'FINISH') {
    const victim = current.teamsById[event.victimTeamId];
    if (!victim) {
      return { valid: false, reason: 'Victim team does not exist in this lobby.' };
    }
    if (victim.eliminated || victim.alive <= 0) {
      return { valid: false, reason: `${victim.tag} is already eliminated.` };
    }
    if (event.killerTeamId) {
      const killer = current.teamsById[event.killerTeamId];
      if (!killer) {
        return { valid: false, reason: 'Killer team does not exist in this lobby.' };
      }
      if (killer.eliminated) {
        return {
          valid: false,
          reason: `${killer.tag} is already eliminated and cannot log a finish.`,
        };
      }
    }
    return { valid: true };
  }

  if (event.type === 'RECALL') {
    if (!rules.recallEnabled) {
      return {
        valid: false,
        reason: 'Recall is disabled in this tournament ruleset (enable for Rondo).',
      };
    }
    const team = current.teamsById[event.teamId];
    if (!team) {
      return { valid: false, reason: 'Team does not exist in this lobby.' };
    }
    if (team.eliminated) {
      return { valid: false, reason: `${team.tag} is already eliminated.` };
    }
    if (team.alive >= rules.maxPlayersPerTeam) {
      return {
        valid: false,
        reason: `${team.tag} already has all ${rules.maxPlayersPerTeam} players alive.`,
      };
    }
    return { valid: true };
  }

  if (event.type === 'OVERRIDE') {
    const team = current.teamsById[event.teamId];
    if (!team) {
      return { valid: false, reason: 'Target team does not exist in this lobby.' };
    }
    if (event.alive === undefined && event.finishes === undefined) {
      return { valid: false, reason: 'Override must modify alive count or finishes.' };
    }
    if (
      event.alive !== undefined &&
      (event.alive < 0 || event.alive > rules.maxPlayersPerTeam)
    ) {
      return {
        valid: false,
        reason: `Alive count must be between 0 and ${rules.maxPlayersPerTeam}.`,
      };
    }
    if (event.finishes !== undefined && event.finishes < 0) {
      return { valid: false, reason: 'Finishes cannot be negative.' };
    }
    return { valid: true };
  }

  return { valid: false, reason: 'Unknown event type.' };
}

export function getPlacementPoints(
  placement: number | null,
  rules: TournamentRules,
): number {
  if (!placement || placement < 1) return 0;
  return rules.placementPoints[placement] ?? 0;
}

/**
 * Uncalibrated Forecast v1 heuristic:
 * w = (alive / maxPlayers)^1.5 * (1 + 0.15 * finishes)
 * P(win) = w / sum(w) over alive teams.
 */
export function computeWinProbabilities(
  teams: TeamLiveState[],
  maxPlayersPerTeam: number,
): Record<string, number> {
  const weights: Record<string, number> = {};
  let sumWeights = 0;

  for (const t of teams) {
    if (t.eliminated || t.alive <= 0) {
      weights[t.teamId] = 0;
      continue;
    }
    const aliveRatio = Math.max(0, t.alive) / Math.max(1, maxPlayersPerTeam);
    const w = Math.pow(aliveRatio, 1.5) * (1 + 0.15 * Math.max(0, t.finishes));
    weights[t.teamId] = w;
    sumWeights += w;
  }

  const probs: Record<string, number> = {};
  for (const t of teams) {
    probs[t.teamId] = sumWeights > 0 ? weights[t.teamId] / sumWeights : 0;
  }
  return probs;
}

export function deriveMatchState(
  log: MatchEvent[],
  teams: Team[],
  rules: TournamentRules,
): DerivedMatchState {
  const maxPlayers = Math.max(1, rules.maxPlayersPerTeam || 4);
  const teamsById: Record<string, TeamLiveState> = {};

  for (const team of teams) {
    teamsById[team.id] = {
      teamId: team.id,
      slot: team.slot,
      tag: team.tag,
      name: team.name,
      color: team.color,
      logoUrl: team.logoUrl,
      alive: maxPlayers,
      finishes: 0,
      recalls: 0,
      placement: null,
      eliminated: false,
      eliminatedOrder: null,
      placementPts: 0,
      finishPts: 0,
      totalPts: 0,
      winProbability: 0,
    };
  }

  const seenIds = new Set<string>();
  const ignoredEventIds: string[] = [];
  const banners: BroadcastBanner[] = [];
  const killFeed: KillFeedItem[] = [];
  const batchElimGroups = new Map<string, string[]>();

  let firstPickTeamId: string | null = null;
  let appliedEventCount = 0;
  let elimCounter = 0;

  const countAliveTeams = () =>
    Object.values(teamsById).filter((t) => !t.eliminated).length;

  for (const event of log) {
    if (!event.id || seenIds.has(event.id)) {
      if (event.id) ignoredEventIds.push(event.id);
      continue;
    }

    if (event.type === 'FINISH') {
      const victim = teamsById[event.victimTeamId];
      if (!victim || victim.eliminated || victim.alive <= 0) {
        ignoredEventIds.push(event.id);
        continue;
      }

      const rawKiller =
        event.killerTeamId && event.killerTeamId !== event.victimTeamId
          ? teamsById[event.killerTeamId]
          : null;
      const killer = rawKiller && !rawKiller.eliminated ? rawKiller : null;

      // If an explicit killer was supplied but that killer is eliminated or unknown, reject
      if (event.killerTeamId && event.killerTeamId !== event.victimTeamId && !killer) {
        ignoredEventIds.push(event.id);
        continue;
      }

      seenIds.add(event.id);
      appliedEventCount++;

      if (killer) {
        killer.finishes += 1;

        if (!firstPickTeamId) {
          firstPickTeamId = killer.teamId;
          banners.push({
            id: `banner-fp-${event.id}`,
            eventId: event.id,
            type: 'FIRST_PICK',
            teamId: killer.teamId,
            teamName: killer.name,
            teamTag: killer.tag,
            teamColor: killer.color,
            teamLogoUrl: killer.logoUrl,
            headline: 'FIRST PICK',
            subline: killer.name,
            metricValue: 1,
            metricLabel: 'FIRST BLOOD',
            ts: event.ts,
          });
        }

        if (rules.dominationThresholds.includes(killer.finishes)) {
          banners.push({
            id: `banner-dom-${event.id}`,
            eventId: event.id,
            type: 'DOMINATION',
            teamId: killer.teamId,
            teamName: killer.name,
            teamTag: killer.tag,
            teamColor: killer.color,
            teamLogoUrl: killer.logoUrl,
            headline: `${killer.finishes} FINISHES`,
            subline: `${killer.name} · DOMINATION`,
            metricValue: killer.finishes,
            metricLabel: 'DOMINATION',
            ts: event.ts,
          });
        }
      }

      killFeed.push({
        id: `kf-${event.id}`,
        eventId: event.id,
        ts: event.ts,
        killerTeamId: killer ? killer.teamId : null,
        killerTag: killer ? killer.tag : event.cause === 'ZONE' ? 'ZONE' : 'ENV',
        killerName: killer ? killer.name : event.cause === 'ZONE' ? 'PLAYZONE' : 'ENVIRONMENT',
        killerColor: killer ? killer.color : '#1fd0e8',
        killerLogoUrl: killer?.logoUrl,
        killerPlayer: event.killerPlayer,
        victimTeamId: victim.teamId,
        victimTag: victim.tag,
        victimName: victim.name,
        victimColor: victim.color,
        victimLogoUrl: victim.logoUrl,
        victimPlayer: event.victimPlayer,
        cause: event.cause,
      });

      victim.alive -= 1;

      if (victim.alive === 0) {
        victim.eliminated = true;
        elimCounter += 1;
        victim.eliminatedOrder = elimCounter;

        const remainingAlive = countAliveTeams();
        const assignedPlace = remainingAlive + 1;

        if (event.batchId) {
          const group = batchElimGroups.get(event.batchId) ?? [];
          group.push(victim.teamId);
          batchElimGroups.set(event.batchId, group);
          // All teams eliminated in the same batch share the highest tied rank (remainingAlive + 1)
          for (const tid of group) {
            teamsById[tid].placement = assignedPlace;
          }
        } else {
          victim.placement = assignedPlace;
        }

        banners.push({
          id: `banner-elim-${event.id}`,
          eventId: event.id,
          type: 'ELIMINATION',
          teamId: victim.teamId,
          teamName: victim.name,
          teamTag: victim.tag,
          teamColor: victim.color,
          teamLogoUrl: victim.logoUrl,
          headline: victim.name,
          subline: `ELIMINATED · #${victim.placement}`,
          metricValue: victim.finishes,
          metricLabel: `FINISHES: ${victim.finishes}`,
          ts: event.ts,
        });
      }
    } else if (event.type === 'RECALL') {
      const team = teamsById[event.teamId];
      if (
        !rules.recallEnabled ||
        !team ||
        team.eliminated ||
        team.alive >= maxPlayers
      ) {
        ignoredEventIds.push(event.id);
        continue;
      }

      seenIds.add(event.id);
      appliedEventCount++;

      const requested = Math.max(1, event.count ?? 1);
      const actualAdded = Math.min(requested, maxPlayers - team.alive);
      team.alive += actualAdded;
      team.recalls += actualAdded;

      banners.push({
        id: `banner-rec-${event.id}`,
        eventId: event.id,
        type: 'RECALL',
        teamId: team.teamId,
        teamName: team.name,
        teamTag: team.tag,
        teamColor: team.color,
        teamLogoUrl: team.logoUrl,
        headline: 'RECALL',
        subline: event.playerName
          ? `${team.name} · ${event.playerName}`
          : `${team.name} · +${actualAdded} RECALLED`,
        metricValue: team.recalls,
        metricLabel: `TOTAL RECALLED: ${team.recalls}`,
        ts: event.ts,
      });
    } else if (event.type === 'OVERRIDE') {
      const team = teamsById[event.teamId];
      if (!team) {
        ignoredEventIds.push(event.id);
        continue;
      }
      seenIds.add(event.id);
      appliedEventCount++;

      if (typeof event.finishes === 'number') {
        team.finishes = Math.max(0, Math.floor(event.finishes));
      }
      if (typeof event.alive === 'number') {
        const clampedAlive = Math.max(0, Math.min(maxPlayers, Math.floor(event.alive)));
        const wasEliminated = team.eliminated;
        team.alive = clampedAlive;
        if (clampedAlive === 0 && !wasEliminated) {
          team.eliminated = true;
          elimCounter += 1;
          team.eliminatedOrder = elimCounter;
          team.placement = countAliveTeams() + 1;
        } else if (clampedAlive > 0 && wasEliminated) {
          team.eliminated = false;
          team.eliminatedOrder = null;
          team.placement = null;
        }
      }
    }
  }

  // Update banner placements if a simultaneous batch updated an earlier team's placement
  for (const banner of banners) {
    if (banner.type === 'ELIMINATION') {
      const t = teamsById[banner.teamId];
      if (t && t.placement !== null) {
        banner.subline = `ELIMINATED · #${t.placement}`;
      }
    }
  }

  // Detect Winner Winner Chicken Dinner (WWCD) when exactly 1 team remains after >= 1 applied event
  const surviving = Object.values(teamsById).filter((t) => !t.eliminated);
  let winnerTeamId: string | null = null;
  if (surviving.length === 1 && teams.length > 1 && appliedEventCount > 0) {
    const winner = surviving[0];
    winnerTeamId = winner.teamId;
    winner.placement = 1;
    banners.push({
      id: `banner-wwcd-${winner.teamId}-${appliedEventCount}`,
      eventId: log[log.length - 1]?.id ?? 'wwcd',
      type: 'WWCD',
      teamId: winner.teamId,
      teamName: winner.name,
      teamTag: winner.tag,
      teamColor: winner.color,
      teamLogoUrl: winner.logoUrl,
      headline: 'WINNER WINNER CHICKEN DINNER',
      subline: winner.name,
      metricValue: winner.finishes,
      metricLabel: `${winner.finishes} FINISHES`,
      ts: log[log.length - 1]?.ts ?? Date.now(),
    });
  }

  // Compute points and win probabilities
  const allTeamStates = Object.values(teamsById);
  const winProbs = computeWinProbabilities(allTeamStates, maxPlayers);

  let alivePlayersTotal = 0;
  let totalFinishes = 0;

  for (const state of allTeamStates) {
    state.finishPts = state.finishes * rules.finishPoints;
    state.placementPts = getPlacementPoints(state.placement, rules);
    state.totalPts = state.finishPts + state.placementPts;
    state.winProbability = winProbs[state.teamId] ?? 0;

    if (!state.eliminated) {
      alivePlayersTotal += state.alive;
    }
    totalFinishes += state.finishes;
  }

  const sortLive = (a: TeamLiveState, b: TeamLiveState) => {
    if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
    if (b.finishes !== a.finishes) return b.finishes - a.finishes;
    if (b.alive !== a.alive) return b.alive - a.alive;
    return a.slot - b.slot;
  };

  const rankedTeams = [...allTeamStates].sort(sortLive);
  const aliveTeams = rankedTeams.filter((t) => !t.eliminated);
  const eliminatedTeams = rankedTeams.filter((t) => t.eliminated);

  return {
    teamsById,
    rankedTeams,
    aliveTeams,
    eliminatedTeams,
    alivePlayersTotal,
    totalFinishes,
    firstPickTeamId,
    winnerTeamId,
    banners,
    latestBanner: banners.length > 0 ? banners[banners.length - 1] : null,
    killFeed: killFeed.slice(-6).reverse(),
    appliedEventCount,
    ignoredEventIds,
  };
}

export function createArchivedMatchSnapshot(
  derived: DerivedMatchState,
  matchNumber: number,
  map: BgmiMap,
  rules: TournamentRules,
  matchId: string,
  endedAt: string = new Date().toISOString(),
): ArchivedMatch {
  const rows: Record<string, ArchivedMatchRow> = {};

  // Assign provisional placements to still-alive teams if match ended early
  const aliveRemaining = [...derived.aliveTeams].sort((a, b) => {
    if (b.alive !== a.alive) return b.alive - a.alive;
    if (b.finishes !== a.finishes) return b.finishes - a.finishes;
    return a.slot - b.slot;
  });

  const placementOverrides = new Map<string, number>();
  aliveRemaining.forEach((team, idx) => {
    placementOverrides.set(team.teamId, team.placement ?? idx + 1);
  });

  for (const team of derived.rankedTeams) {
    const finalPlacement = team.placement ?? placementOverrides.get(team.teamId) ?? derived.rankedTeams.length;
    const placementPts = getPlacementPoints(finalPlacement, rules);
    const finishPts = team.finishes * rules.finishPoints;
    rows[team.teamId] = {
      finishes: team.finishes,
      placement: finalPlacement,
      placementPts,
      finishPts,
      totalPts: placementPts + finishPts,
      recalls: team.recalls,
    };
  }

  const winnerTeamId =
    derived.winnerTeamId ??
    (aliveRemaining.length > 0 ? aliveRemaining[0].teamId : null);

  return {
    id: matchId,
    matchNumber,
    map,
    endedAt,
    winnerTeamId,
    eventCount: derived.appliedEventCount,
    rows,
  };
}

function compareByTiebreaker(
  a: OverallStandingRow,
  b: OverallStandingRow,
  key: TiebreakerKey,
): number {
  switch (key) {
    case 'total':
      return b.totalPts - a.totalPts;
    case 'wwcd':
      return b.wwcd - a.wwcd;
    case 'placement':
      return b.placementPts - a.placementPts;
    case 'finishes':
      return b.finishPts - a.finishPts;
    case 'lastMatchPlace': {
      const pa = a.lastMatchPlace ?? 999;
      const pb = b.lastMatchPlace ?? 999;
      return pa - pb;
    }
    default:
      return 0;
  }
}

export function computeOverallStandings(
  teams: Team[],
  archivedMatches: ArchivedMatch[],
  rules: TournamentRules,
  liveState?: DerivedMatchState | null,
): OverallStandingRow[] {
  const map = new Map<string, OverallStandingRow>();

  for (const t of teams) {
    map.set(t.id, {
      teamId: t.id,
      slot: t.slot,
      tag: t.tag,
      name: t.name,
      color: t.color,
      logoUrl: t.logoUrl,
      matchesPlayed: 0,
      wwcd: 0,
      placementPts: 0,
      finishPts: 0,
      totalPts: 0,
      lastMatchPlace: null,
    });
  }

  for (const match of archivedMatches) {
    for (const [teamId, row] of Object.entries(match.rows)) {
      const target = map.get(teamId);
      if (!target) continue;
      target.matchesPlayed += 1;
      if (row.placement === 1) target.wwcd += 1;
      target.placementPts += row.placementPts;
      target.finishPts += row.finishPts;
      target.totalPts += row.totalPts;
      target.lastMatchPlace = row.placement;
    }
  }

  if (liveState && liveState.appliedEventCount > 0) {
    for (const liveTeam of liveState.rankedTeams) {
      const target = map.get(liveTeam.teamId);
      if (!target) continue;
      target.matchesPlayed += 1;
      if (liveTeam.placement === 1) target.wwcd += 1;
      target.placementPts += liveTeam.placementPts;
      target.finishPts += liveTeam.finishPts;
      target.totalPts += liveTeam.totalPts;
      if (liveTeam.placement !== null) {
        target.lastMatchPlace = liveTeam.placement;
      }
    }
  }

  const rows = Array.from(map.values());
  rows.sort((a, b) => {
    for (const key of rules.tiebreakers) {
      const diff = compareByTiebreaker(a, b, key);
      if (diff !== 0) return diff;
    }
    return a.slot - b.slot;
  });

  return rows;
}
