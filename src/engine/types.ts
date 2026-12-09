export type ProductionTier = 'BASIC' | 'ADVANCE' | 'ELITE';

export type BgmiMap = 'ERANGEL' | 'MIRAMAR' | 'SANHOK' | 'VIKENDI' | 'RONDO';

export type TiebreakerKey =
  | 'total'
  | 'wwcd'
  | 'placement'
  | 'finishes'
  | 'lastMatchPlace';

export type UnitStatus = 'STANDBY' | 'LIVE' | 'INTERMISSION' | 'COMPLETED';

export type OverlayScene = 'HUD' | 'STANDINGS' | 'WWCD' | 'FORECAST';

export interface TierSpec {
  id: ProductionTier;
  name: string;
  priceInr: number;
  priceUnverified?: boolean;
  priceNote: string;
  streamSpec: string;
  summary: string;
  features: string[];
  capabilities: {
    firstPick: boolean;
    domination: boolean;
    overallStanding: boolean;
    wwcdStats: boolean;
    forecast: boolean;
    teamElimination: boolean;
    aliveStats: boolean;
    recall: boolean;
    eliteKillFeed: boolean;
    playerCards: boolean;
  };
}

export const TIER_SPECS: Record<ProductionTier, TierSpec> = {
  BASIC: {
    id: 'BASIC',
    name: 'Basic',
    priceInr: 120,
    priceNote: '120 INR / match · Without GFX & caster',
    streamSpec: '2K 60 FPS (Stream & Game)',
    summary: 'Core spectator production feeds and essential match framing.',
    features: [
      'Dual POV, Other Side, Map + POV, Plane Path',
      'Stream starting & ending scenes',
      'Match overlay badge & optional map intro',
      'Optional plane flag & match highlights',
    ],
    capabilities: {
      firstPick: false,
      domination: false,
      overallStanding: false,
      wwcdStats: false,
      forecast: false,
      teamElimination: false,
      aliveStats: false,
      recall: false,
      eliteKillFeed: false,
      playerCards: false,
    },
  },
  ADVANCE: {
    id: 'ADVANCE',
    name: 'Advance',
    priceInr: 250,
    priceUnverified: true,
    priceNote: '250 INR / match (confirm pack placement) · Without GFX & caster',
    streamSpec: '2K 60 FPS (Stream & Game)',
    summary: 'Full live telemetry overlays, win forecast, standings, and Rondo Recall.',
    features: [
      'Everything in Basic pack',
      'First Pick & Domination broadcast banners',
      'Alive Stats (team name, logo, live points) & Team Elimination',
      'Overall Standing, WWCD Stats & Win Forecast',
      'Recall alert (Rondo lobbies: team & players recalled)',
    ],
    capabilities: {
      firstPick: true,
      domination: true,
      overallStanding: true,
      wwcdStats: true,
      forecast: true,
      teamElimination: true,
      aliveStats: true,
      recall: true,
      eliteKillFeed: false,
      playerCards: false,
    },
  },
  ELITE: {
    id: 'ELITE',
    name: 'Elite',
    priceInr: 350,
    priceNote: '350 INR / match · Without GFX & caster',
    streamSpec: '2K 60 FPS (Stream & Game)',
    summary: 'Flagship broadcast suite with team-branded kill feed and player cards.',
    features: [
      'Everything in Advance pack',
      'Team logo and tag in live kill feed',
      'On-screen player spotlight cards',
      'Enhanced elimination breakdowns',
    ],
    capabilities: {
      firstPick: true,
      domination: true,
      overallStanding: true,
      wwcdStats: true,
      forecast: true,
      teamElimination: true,
      aliveStats: true,
      recall: true,
      eliteKillFeed: true,
      playerCards: true,
    },
  },
};

export interface TournamentRules {
  placementPoints: Record<number, number>;
  finishPoints: number;
  dominationThresholds: number[];
  tiebreakers: TiebreakerKey[];
  maxPlayersPerTeam: number;
  recallEnabled: boolean;
  rulesVerified: boolean;
  notes: string;
}

export interface Team {
  id: string;
  slot: number;
  tag: string;
  name: string;
  color: string;
  logoUrl?: string;
  players: [string, string, string, string];
}

export type FinishCause = 'GUN' | 'ZONE' | 'GRENADE' | 'VEHICLE';

export type MatchEvent =
  | {
      id: string;
      ts: number;
      type: 'FINISH';
      killerTeamId: string | null;
      killerPlayer?: string;
      victimTeamId: string;
      victimPlayer?: string;
      cause: FinishCause;
      batchId?: string;
    }
  | {
      id: string;
      ts: number;
      type: 'RECALL';
      teamId: string;
      playerName?: string;
      count?: number;
    }
  | {
      id: string;
      ts: number;
      type: 'OVERRIDE';
      teamId: string;
      alive?: number;
      finishes?: number;
      reason: string;
    };

export type BannerType =
  | 'FIRST_PICK'
  | 'DOMINATION'
  | 'RECALL'
  | 'ELIMINATION'
  | 'WWCD';

export interface BroadcastBanner {
  id: string;
  eventId: string;
  type: BannerType;
  teamId: string;
  teamName: string;
  teamTag: string;
  teamColor: string;
  teamLogoUrl?: string;
  headline: string;
  subline: string;
  metricValue?: number;
  metricLabel?: string;
  ts: number;
}

export interface KillFeedItem {
  id: string;
  eventId: string;
  ts: number;
  killerTeamId: string | null;
  killerTag: string;
  killerName: string;
  killerColor: string;
  killerLogoUrl?: string;
  killerPlayer?: string;
  victimTeamId: string;
  victimTag: string;
  victimName: string;
  victimColor: string;
  victimLogoUrl?: string;
  victimPlayer?: string;
  cause: FinishCause;
}

export interface TeamLiveState {
  teamId: string;
  slot: number;
  tag: string;
  name: string;
  color: string;
  logoUrl?: string;
  alive: number;
  finishes: number;
  recalls: number;
  placement: number | null;
  eliminated: boolean;
  eliminatedOrder: number | null;
  placementPts: number;
  finishPts: number;
  totalPts: number;
  winProbability: number;
}

export interface DerivedMatchState {
  teamsById: Record<string, TeamLiveState>;
  rankedTeams: TeamLiveState[];
  aliveTeams: TeamLiveState[];
  eliminatedTeams: TeamLiveState[];
  alivePlayersTotal: number;
  totalFinishes: number;
  firstPickTeamId: string | null;
  winnerTeamId: string | null;
  banners: BroadcastBanner[];
  latestBanner: BroadcastBanner | null;
  killFeed: KillFeedItem[];
  appliedEventCount: number;
  ignoredEventIds: string[];
}

export interface ArchivedMatchRow {
  finishes: number;
  placement: number;
  placementPts: number;
  finishPts: number;
  totalPts: number;
  recalls: number;
}

export interface ArchivedMatch {
  id: string;
  matchNumber: number;
  map: BgmiMap;
  endedAt: string;
  winnerTeamId: string | null;
  eventCount: number;
  rows: Record<string, ArchivedMatchRow>;
}

export interface OverallStandingRow {
  teamId: string;
  slot: number;
  tag: string;
  name: string;
  color: string;
  logoUrl?: string;
  matchesPlayed: number;
  wwcd: number;
  placementPts: number;
  finishPts: number;
  totalPts: number;
  lastMatchPlace: number | null;
}

export interface OverlayConfig {
  activeScene: OverlayScene;
  showAliveBoard: boolean;
  showMatchBug: boolean;
  showBanners: boolean;
  showForecastWidget: boolean;
  showKillFeed: boolean;
  showPlanePathTag: boolean;
  planePathLabel: string;
  dismissedBannerId: string | null;
  pinnedBannerId: string | null;
}

export interface ProductionUnit {
  id: string;
  tournamentId: string;
  name: string;
  lobbyLabel: string;
  tier: ProductionTier;
  status: UnitStatus;
  map: BgmiMap;
  matchNumber: number;
  operatorName: string;
  casterName: string;
  streamSpec: string;
  teamIds: string[];
  log: MatchEvent[];
  archivedMatches: ArchivedMatch[];
  overlay: OverlayConfig;
  updatedAt: string;
}

export interface Tournament {
  id: string;
  name: string;
  organizer: string;
  stage: string;
  startDate: string;
  rules: TournamentRules;
  teams: Team[];
  createdAt: string;
}

export interface StudioDatabase {
  version: number;
  tournaments: Tournament[];
  units: ProductionUnit[];
}
