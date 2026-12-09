import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BGMI_RULES,
  computeOverallStandings,
  createArchivedMatchSnapshot,
  deriveMatchState,
  normalizeEventInput,
  validateEventAgainstState,
} from './matchEngine';
import type { MatchEvent, Team, TournamentRules } from './types';

function makeTeams(count: number): Team[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `t${idx + 1}`,
    slot: idx + 1,
    tag: `T${idx + 1}`,
    name: `TEAM ${idx + 1}`,
    color: '#1fd0e8',
    players: [`P${idx + 1}A`, `P${idx + 1}B`, `P${idx + 1}C`, `P${idx + 1}D`],
  }));
}

test('full match simulation awards First Pick, Domination (5), Elimination, and WWCD with exact points', () => {
  const teams = makeTeams(3);
  const rules: TournamentRules = { ...DEFAULT_BGMI_RULES, maxPlayersPerTeam: 4 };

  const log: MatchEvent[] = [
    // T1 wipes T3 (4 finishes) -> T3 eliminated #3 (5 placement pts)
    { id: 'e1', ts: 1, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'e2', ts: 2, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'e3', ts: 3, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'e4', ts: 4, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    // T1 takes 1 on T2 -> hits 5 finishes (DOMINATION)
    { id: 'e5', ts: 5, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
    // Zone kills 1 on T2
    { id: 'e6', ts: 6, type: 'FINISH', killerTeamId: null, victimTeamId: 't2', cause: 'ZONE' },
    // T1 wipes last 2 of T2 -> T2 eliminated #2 (6 placement pts), T1 wins WWCD #1 (10 placement pts)
    { id: 'e7', ts: 7, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
    { id: 'e8', ts: 8, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
  ];

  const derived = deriveMatchState(log, teams, rules);

  assert.equal(derived.firstPickTeamId, 't1');
  assert.equal(derived.winnerTeamId, 't1');
  assert.equal(derived.appliedEventCount, 8);

  // T1: 7 finishes + 10 placement pts = 17
  assert.equal(derived.teamsById['t1'].finishes, 7);
  assert.equal(derived.teamsById['t1'].placement, 1);
  assert.equal(derived.teamsById['t1'].totalPts, 17);
  assert.equal(derived.teamsById['t1'].alive, 4);

  // T2: 0 finishes + 6 placement pts (#2) = 6
  assert.equal(derived.teamsById['t2'].eliminated, true);
  assert.equal(derived.teamsById['t2'].placement, 2);
  assert.equal(derived.teamsById['t2'].totalPts, 6);

  // T3: 0 finishes + 5 placement pts (#3) = 5
  assert.equal(derived.teamsById['t3'].eliminated, true);
  assert.equal(derived.teamsById['t3'].placement, 3);
  assert.equal(derived.teamsById['t3'].totalPts, 5);

  const bannerTypes = derived.banners.map((b) => b.type);
  assert.deepEqual(bannerTypes, ['FIRST_PICK', 'ELIMINATION', 'DOMINATION', 'ELIMINATION', 'WWCD']);
});

test('idempotency ignores duplicate event IDs without double-counting finishes or deaths', () => {
  const teams = makeTeams(4);
  const log: MatchEvent[] = [
    { id: 'dup-1', ts: 1, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
    { id: 'dup-1', ts: 2, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
  ];

  const derived = deriveMatchState(log, teams, DEFAULT_BGMI_RULES);
  assert.equal(derived.appliedEventCount, 1);
  assert.deepEqual(derived.ignoredEventIds, ['dup-1']);
  assert.equal(derived.teamsById['t1'].finishes, 1);
  assert.equal(derived.teamsById['t2'].alive, 3);
});

test('sanity guards prevent double elimination, eliminated killers, and recall overflow', () => {
  const teams = makeTeams(4);
  const rondoRules: TournamentRules = { ...DEFAULT_BGMI_RULES, recallEnabled: true };

  const log: MatchEvent[] = [
    { id: 'f1', ts: 1, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'f2', ts: 2, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'f3', ts: 3, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'f4', ts: 4, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    // Invalid: T4 is already eliminated
    { id: 'f5-extra-death', ts: 5, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    // Invalid: T4 is already eliminated so cannot score a kill
    { id: 'f6-dead-killer', ts: 6, type: 'FINISH', killerTeamId: 't4', victimTeamId: 't2', cause: 'GUN' },
    // Invalid: T1 is full (4/4), recall ignored
    { id: 'r1-full', ts: 7, type: 'RECALL', teamId: 't1', count: 1 },
    // Valid: T2 loses 2, then recalls 3 -> clamped to 4 (actual added = 2)
    { id: 'f7', ts: 8, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
    { id: 'f8', ts: 9, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't2', cause: 'GUN' },
    { id: 'r2-clamped', ts: 10, type: 'RECALL', teamId: 't2', count: 3, playerName: 'P2A' },
  ];

  const derived = deriveMatchState(log, teams, rondoRules);
  assert.equal(derived.teamsById['t4'].alive, 0);
  assert.equal(derived.teamsById['t4'].eliminated, true);
  assert.equal(derived.teamsById['t4'].finishes, 0);
  assert.equal(derived.teamsById['t1'].finishes, 6);
  assert.equal(derived.teamsById['t2'].alive, 4);
  assert.equal(derived.teamsById['t2'].recalls, 2);
  assert.deepEqual(derived.ignoredEventIds, ['f5-extra-death', 'f6-dead-killer', 'r1-full']);
});

test('simultaneous eliminations with shared batchId receive identical shared placement', () => {
  const teams = makeTeams(4);
  const log: MatchEvent[] = [
    // Bring T3 and T4 down to 1 alive each
    { id: 'a1', ts: 1, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'a2', ts: 2, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'a3', ts: 3, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't3', cause: 'GUN' },
    { id: 'b1', ts: 4, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't4', cause: 'GUN' },
    { id: 'b2', ts: 5, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't4', cause: 'GUN' },
    { id: 'b3', ts: 6, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't4', cause: 'GUN' },
    // Simultaneous elimination in zone
    { id: 'sim1', ts: 7, type: 'FINISH', killerTeamId: null, victimTeamId: 't3', cause: 'ZONE', batchId: 'zone-4' },
    { id: 'sim2', ts: 7, type: 'FINISH', killerTeamId: null, victimTeamId: 't4', cause: 'ZONE', batchId: 'zone-4' },
  ];

  const derived = deriveMatchState(log, teams, DEFAULT_BGMI_RULES);
  // 2 teams alive (#1, #2) -> both T3 and T4 share #3 placement (5 pts each)
  assert.equal(derived.teamsById['t3'].placement, 3);
  assert.equal(derived.teamsById['t4'].placement, 3);
  assert.equal(derived.teamsById['t3'].placementPts, 5);
  assert.equal(derived.teamsById['t4'].placementPts, 5);
});

test('Forecast v1 probabilities sum to 1 across alive teams and equal 0 for eliminated teams', () => {
  const teams = makeTeams(4);
  const log: MatchEvent[] = [
    { id: 'e1', ts: 1, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'e2', ts: 2, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'e3', ts: 3, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'e4', ts: 4, type: 'FINISH', killerTeamId: 't1', victimTeamId: 't4', cause: 'GUN' },
    { id: 'e5', ts: 5, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't3', cause: 'GUN' },
  ];

  const derived = deriveMatchState(log, teams, DEFAULT_BGMI_RULES);
  assert.equal(derived.teamsById['t4'].winProbability, 0);
  const sum = derived.rankedTeams.reduce((acc, t) => acc + t.winProbability, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, `Expected probability sum 1, got ${sum}`);
  // T1 (4 alive, 4 fin) > T2 (4 alive, 1 fin) > T3 (3 alive, 0 fin)
  assert.ok(derived.teamsById['t1'].winProbability > derived.teamsById['t2'].winProbability);
  assert.ok(derived.teamsById['t2'].winProbability > derived.teamsById['t3'].winProbability);
});

test('configurable custom ruleset and overall standings tiebreakers resolve accurately', () => {
  const teams = makeTeams(3);
  const customRules: TournamentRules = {
    ...DEFAULT_BGMI_RULES,
    placementPoints: { 1: 15, 2: 12, 3: 10 },
    finishPoints: 2,
    tiebreakers: ['total', 'wwcd', 'placement', 'finishes', 'lastMatchPlace'],
    rulesVerified: true,
  };

  const derived = deriveMatchState(
    [
      { id: 'x1', ts: 1, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't3', cause: 'GUN' },
      { id: 'x2', ts: 2, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't3', cause: 'GUN' },
      { id: 'x3', ts: 3, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't3', cause: 'GUN' },
      { id: 'x4', ts: 4, type: 'FINISH', killerTeamId: 't2', victimTeamId: 't3', cause: 'GUN' },
    ],
    teams,
    customRules,
  );

  // T2 has 4 finishes * 2 = 8 finish pts
  assert.equal(derived.teamsById['t2'].finishPts, 8);
  // T3 placed #3 -> 10 placement pts
  assert.equal(derived.teamsById['t3'].placementPts, 10);

  const archived = createArchivedMatchSnapshot(derived, 1, 'ERANGEL', customRules, 'm1');
  const standings = computeOverallStandings(teams, [archived], customRules);

  // T2 (4 alive, 4 fin -> #1 -> 15 + 8 = 23) > T1 (4 alive, 0 fin -> #2 -> 12) > T3 (#3 -> 10)
  assert.equal(standings[0].teamId, 't2');
  assert.equal(standings[0].totalPts, 23);
  assert.equal(standings[0].wwcd, 1);
  assert.equal(standings[1].teamId, 't1');
  assert.equal(standings[1].totalPts, 12);
  assert.equal(standings[2].teamId, 't3');
  assert.equal(standings[2].totalPts, 10);
});

test('manual override events adjust state cleanly and remain auditable', () => {
  const teams = makeTeams(3);
  const ev = normalizeEventInput(
    { type: 'OVERRIDE', teamId: 't1', alive: 2, finishes: 6, reason: 'Spectator HUD correction' },
    'ov-1',
  );
  const initial = deriveMatchState([], teams, DEFAULT_BGMI_RULES);
  const check = validateEventAgainstState(ev, initial, DEFAULT_BGMI_RULES, new Set());
  assert.equal(check.valid, true);

  const next = deriveMatchState([ev], teams, DEFAULT_BGMI_RULES);
  assert.equal(next.teamsById['t1'].alive, 2);
  assert.equal(next.teamsById['t1'].finishes, 6);
});
