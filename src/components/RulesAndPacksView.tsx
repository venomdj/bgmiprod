import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Save } from 'lucide-react';
import {
  TIER_SPECS,
  type ProductionTier,
  type ProductionUnit,
  type TiebreakerKey,
  type Tournament,
} from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';

interface RulesAndPacksViewProps {
  tournament: Tournament;
  activeUnit: ProductionUnit | null;
  actions: StudioActions;
}

const TIEBREAKER_LABELS: Record<TiebreakerKey, string> = {
  total: 'Total Points (TP)',
  wwcd: 'WWCD Count',
  placement: 'Placement Points (PP)',
  finishes: 'Finish Points (FP)',
  lastMatchPlace: 'Last Match Placement',
};

export function RulesAndPacksView({
  tournament,
  activeUnit,
  actions,
}: RulesAndPacksViewProps) {
  const [placementMap, setPlacementMap] = useState<Record<number, number>>(
    tournament.rules.placementPoints,
  );
  const [finishPoints, setFinishPoints] = useState(tournament.rules.finishPoints);
  const [domInput, setDomInput] = useState(tournament.rules.dominationThresholds.join(', '));
  const [recallEnabled, setRecallEnabled] = useState(tournament.rules.recallEnabled);
  const [rulesVerified, setRulesVerified] = useState(tournament.rules.rulesVerified);
  const [notes, setNotes] = useState(tournament.rules.notes);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setPlacementMap(tournament.rules.placementPoints);
    setFinishPoints(tournament.rules.finishPoints);
    setDomInput(tournament.rules.dominationThresholds.join(', '));
    setRecallEnabled(tournament.rules.recallEnabled);
    setRulesVerified(tournament.rules.rulesVerified);
    setNotes(tournament.rules.notes);
  }, [tournament]);

  async function handleSaveRules(e: React.FormEvent) {
    e.preventDefault();
    const thresholds = domInput
      .split(',')
      .map((v) => parseInt(v.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);

    try {
      await actions.updateTournament(tournament.id, {
        rules: {
          placementPoints: placementMap,
          finishPoints: Math.max(0, Number(finishPoints) || 0),
          dominationThresholds: thresholds.length > 0 ? thresholds : [5, 8, 10],
          recallEnabled,
          rulesVerified,
          notes: notes.trim(),
        },
      });
      setSavedMsg('Tournament ruleset saved and broadcast to all units.');
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Failed to save rules.');
    }
  }

  return (
    <div className="space-y-8">
      {/* Unverified Rules Callout */}
      {!rulesVerified && (
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-amber-500/10 border border-amber-400/35 text-sm">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-amber-200">
                Ruleset Unverified (Assumed Standard BGMI 10-pt Table)
              </div>
              <p className="text-xs text-amber-100/80 mt-0.5">
                Confirm placement points, finish multiplier, and tiebreaker order with the tournament organizer before going live.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRulesVerified(true)}
            className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-amber-300 text-[#071238] hover:bg-amber-200 transition-colors whitespace-nowrap"
          >
            Mark as Verified
          </button>
        </div>
      )}

      {/* Configurable Ruleset Form */}
      <form
        onSubmit={handleSaveRules}
        className="bg-[#0b1b4d]/80 border border-white/10 rounded-lg p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-bold text-white">
              Scoring &amp; Rules Configuration — {tournament.name}
            </h2>
            <p className="text-sm text-slate-400">
              Rules are configuration-driven per tournament, never hardcoded.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {savedMsg && (
              <span className="text-xs text-emerald-300 font-medium">{savedMsg}</span>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              Save Ruleset
            </button>
          </div>
        </div>

        {/* Placement Points Grid */}
        <div>
          <div className="text-xs font-semibold text-slate-300 mb-2.5">
            Placement Points Table (Rank #1 – #16)
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5">
            {Array.from({ length: 16 }, (_, idx) => {
              const rank = idx + 1;
              return (
                <div
                  key={rank}
                  className="bg-[#071238] border border-white/10 rounded-md p-2"
                >
                  <label
                    htmlFor={`place-pts-${rank}`}
                    className="block text-[11px] font-mono text-slate-400 mb-1"
                  >
                    #{rank}
                  </label>
                  <input
                    id={`place-pts-${rank}`}
                    type="number"
                    min={0}
                    max={50}
                    value={placementMap[rank] ?? 0}
                    onChange={(e) =>
                      setPlacementMap((prev) => ({
                        ...prev,
                        [rank]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full bg-transparent text-sm font-mono font-bold text-white tabular-nums focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Finish Pts, Domination Thresholds, Recall */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/10">
          <div>
            <label htmlFor="finish-pts" className="block text-xs font-medium text-slate-300 mb-1.5">
              Points Per Finish
            </label>
            <input
              id="finish-pts"
              type="number"
              min={0}
              max={10}
              value={finishPoints}
              onChange={(e) => setFinishPoints(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm font-mono text-white tabular-nums focus:outline-none focus:border-[#1fd0e8]"
            />
          </div>
          <div>
            <label htmlFor="dom-thresholds" className="block text-xs font-medium text-slate-300 mb-1.5">
              Domination Banner Thresholds (CSV)
            </label>
            <input
              id="dom-thresholds"
              type="text"
              value={domInput}
              onChange={(e) => setDomInput(e.target.value)}
              placeholder="5, 8, 10"
              className="w-full px-3 py-2 rounded-md bg-[#071238] border border-white/15 text-sm font-mono text-white focus:outline-none focus:border-[#1fd0e8]"
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={recallEnabled}
                onChange={(e) => setRecallEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[#1fd0e8]"
              />
              Enable Recall Events (Rondo lobbies)
            </label>
            <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={rulesVerified}
                onChange={(e) => setRulesVerified(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-400"
              />
              Organizer rules verified
            </label>
          </div>
        </div>

        {/* Tiebreaker Order + Notes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10">
          <div>
            <div className="text-xs font-medium text-slate-300 mb-1.5">
              Standings Tiebreaker Priority Order
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-200 bg-[#071238] border border-white/10 rounded-md p-3">
              {tournament.rules.tiebreakers.map((tb, i) => (
                <React.Fragment key={tb}>
                  {i > 0 && <span className="text-slate-500">→</span>}
                  <span>
                    {i + 1}. {TIEBREAKER_LABELS[tb]}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="rules-notes" className="block text-xs font-medium text-slate-300 mb-1.5">
              Assumptions &amp; Organizer Notes
            </label>
            <input
              id="rules-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2.5 rounded-md bg-[#071238] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-[#1fd0e8]"
            />
          </div>
        </div>
      </form>

      {/* XR Production Pack Tiers Matrix */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-display font-bold text-white">
            XR Production Broadcast Packs
          </h2>
          <p className="text-sm text-slate-400">
            All packs deliver 2K 60 FPS stream and game quality · Pricing excludes GFX &amp; caster.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(['BASIC', 'ADVANCE', 'ELITE'] as ProductionTier[]).map((tierKey) => {
            const spec = TIER_SPECS[tierKey];
            const isActiveTier = activeUnit?.tier === tierKey;
            return (
              <div
                key={tierKey}
                className={`rounded-lg border p-5 flex flex-col justify-between ${
                  isActiveTier
                    ? 'bg-[#0e2363] border-[#1fd0e8]'
                    : 'bg-[#0b1b4d]/80 border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-display font-bold text-white">
                      {spec.name} Pack
                    </h3>
                    <div className="text-xl font-display font-bold text-[#1fd0e8] tabular-nums">
                      ₹{spec.priceInr}
                      <span className="text-xs font-normal text-slate-400"> / match</span>
                    </div>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {spec.streamSpec}
                    {spec.priceUnverified && (
                      <span className="text-amber-300"> · Price placement unconfirmed</span>
                    )}
                  </div>
                  <p className="mt-3 text-xs text-slate-300 leading-relaxed">{spec.summary}</p>
                  <ul className="mt-4 space-y-2 border-t border-white/10 pt-3">
                    {spec.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2 text-xs text-slate-200"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#1fd0e8] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {activeUnit && (
                  <div className="mt-5 pt-3 border-t border-white/10">
                    <button
                      type="button"
                      disabled={isActiveTier}
                      onClick={() => actions.updateUnit(activeUnit.id, { tier: tierKey })}
                      className={`w-full py-2 rounded-md text-xs font-semibold transition-colors ${
                        isActiveTier
                          ? 'bg-[#1fd0e8]/15 text-[#1fd0e8] cursor-default'
                          : 'bg-[#071238] hover:bg-[#10225c] border border-white/15 text-white'
                      }`}
                    >
                      {isActiveTier
                        ? `Active on ${activeUnit.name}`
                        : `Assign ${spec.name} to ${activeUnit.name.split('·')[0].trim()}`}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
