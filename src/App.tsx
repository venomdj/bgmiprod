import { useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  Menu,
  MonitorPlay,
  Radio,
  Scale,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { deriveMatchState } from './engine/matchEngine';
import type { OverlayScene } from './engine/types';
import { useStudioRealtime } from './hooks/useStudioRealtime';
import { BroadcastOverlay } from './components/BroadcastOverlay';
import { OperatorDeskView } from './components/OperatorDeskView';
import { OverlayStudioView } from './components/OverlayStudioView';
import { RulesAndPacksView } from './components/RulesAndPacksView';
import { StandingsView } from './components/StandingsView';
import { TeamsManagerView } from './components/TeamsManagerView';
import { UnitsManagerView } from './components/UnitsManagerView';

type AdminTab =
  | 'units'
  | 'operator'
  | 'overlay'
  | 'teams'
  | 'standings'
  | 'rules';

const NAV_ITEMS: { id: AdminTab; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'units', label: 'Production Units', icon: LayoutGrid },
  { id: 'operator', label: 'Live Operator Desk', icon: Radio },
  { id: 'overlay', label: 'OBS Overlay Studio', icon: MonitorPlay },
  { id: 'teams', label: 'Teams & Rosters', icon: Users },
  { id: 'standings', label: 'Standings & History', icon: Trophy },
  { id: 'rules', label: 'Rules & Packs', icon: Scale },
];

function getUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const hashOverlay = window.location.hash.replace('#', '').toLowerCase() === 'overlay';
  const isOverlay = params.get('mode') === 'overlay' || hashOverlay;
  const unitId = params.get('unit') || '';
  const rawScene = (params.get('scene') || '').toUpperCase();
  const sceneOverride: OverlayScene | null = ['HUD', 'STANDINGS', 'WWCD', 'FORECAST'].includes(
    rawScene,
  )
    ? (rawScene as OverlayScene)
    : null;
  const rawBg = (params.get('bg') || 'transparent').toLowerCase();
  const bg: 'transparent' | 'dark' | 'chroma' =
    rawBg === 'dark' || rawBg === 'chroma' ? rawBg : 'transparent';

  return { isOverlay, unitId, sceneOverride, bg };
}

export default function App() {
  const urlConfig = useMemo(() => getUrlParams(), []);
  const { db, connection, error, actions, refresh } = useStudioRealtime();

  const [activeTab, setActiveTab] = useState<AdminTab>('units');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>(urlConfig.unitId);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Make body transparent in OBS overlay mode when bg=transparent
  useEffect(() => {
    if (urlConfig.isOverlay && urlConfig.bg === 'transparent') {
      document.body.style.backgroundColor = 'transparent';
    }
    return () => {
      document.body.style.backgroundColor = '';
    };
  }, [urlConfig.isOverlay, urlConfig.bg]);

  // Resolve active unit and tournament safely
  const activeUnit = useMemo(() => {
    if (!db || db.units.length === 0) return null;
    if (selectedUnitId) {
      const found = db.units.find((u) => u.id === selectedUnitId);
      if (found) return found;
    }
    if (selectedTournamentId) {
      const inTrn = db.units.find((u) => u.tournamentId === selectedTournamentId);
      if (inTrn) return inTrn;
    }
    return db.units[0];
  }, [db, selectedUnitId, selectedTournamentId]);

  const activeTournament = useMemo(() => {
    if (!db || db.tournaments.length === 0) return null;
    if (selectedTournamentId) {
      const found = db.tournaments.find((t) => t.id === selectedTournamentId);
      if (found) return found;
    }
    if (activeUnit) {
      const parent = db.tournaments.find((t) => t.id === activeUnit.tournamentId);
      if (parent) return parent;
    }
    return db.tournaments[0];
  }, [db, selectedTournamentId, activeUnit]);

  const unitTeams = useMemo(() => {
    if (!activeTournament) return [];
    if (!activeUnit || activeUnit.teamIds.length === 0) return activeTournament.teams;
    const assigned = activeTournament.teams.filter((t) =>
      activeUnit.teamIds.includes(t.id),
    );
    return assigned.length > 0 ? assigned : activeTournament.teams;
  }, [activeTournament, activeUnit]);

  const derivedMatch = useMemo(() => {
    if (!activeTournament || !activeUnit) return null;
    const effectiveRules = {
      ...activeTournament.rules,
      recallEnabled: activeTournament.rules.recallEnabled || activeUnit.map === 'RONDO',
    };
    return deriveMatchState(activeUnit.log, unitTeams, effectiveRules);
  }, [activeTournament, activeUnit, unitTeams]);

  // Loading state
  if (!db) {
    return (
      <div className="min-h-screen bg-[#071238] text-slate-200 flex flex-col items-center justify-center p-6">
        <div className="text-lg font-display font-bold text-white">
          XR Production Studio
        </div>
        <p className="mt-2 text-sm text-slate-400">
          {error ? error : 'Connecting to real-time broadcast server...'}
        </p>
        {error && (
          <button
            type="button"
            onClick={refresh}
            className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#1fd0e8] text-[#071238]"
          >
            Retry Connection
          </button>
        )}
      </div>
    );
  }

  // Standalone OBS Browser Source Mode (Zero Admin Chrome)
  if (urlConfig.isOverlay) {
    const overlayUnit =
      db.units.find((u) => u.id === urlConfig.unitId) ?? db.units[0] ?? null;
    const overlayTournament = overlayUnit
      ? db.tournaments.find((t) => t.id === overlayUnit.tournamentId) ?? null
      : null;

    if (!overlayUnit || !overlayTournament) {
      return (
        <div className="w-screen h-screen flex items-center justify-center bg-transparent text-white font-mono text-sm">
          Production unit not found.
        </div>
      );
    }

    const overlayTeams =
      overlayUnit.teamIds.length > 0
        ? overlayTournament.teams.filter((t) => overlayUnit.teamIds.includes(t.id))
        : overlayTournament.teams;

    const overlayDerived = deriveMatchState(overlayUnit.log, overlayTeams, {
      ...overlayTournament.rules,
      recallEnabled:
        overlayTournament.rules.recallEnabled || overlayUnit.map === 'RONDO',
    });

    return (
      <div className="w-screen h-screen overflow-hidden">
        <BroadcastOverlay
          tournament={overlayTournament}
          unit={overlayUnit}
          teams={overlayTeams}
          derived={overlayDerived}
          sceneOverride={urlConfig.sceneOverride}
          backdropMode={urlConfig.bg}
        />
      </div>
    );
  }

  const currentNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  function handleSelectTournament(id: string) {
    setSelectedTournamentId(id);
    const firstUnit = db?.units.find((u) => u.tournamentId === id);
    if (firstUnit) {
      setSelectedUnitId(firstUnit.id);
    }
  }

  function handleSelectUnit(id: string, goToOperator = false) {
    setSelectedUnitId(id);
    const unit = db?.units.find((u) => u.id === id);
    if (unit) {
      setSelectedTournamentId(unit.tournamentId);
    }
    if (goToOperator) {
      setActiveTab('operator');
    }
  }

  return (
    <div className="min-h-screen bg-[#071238] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 h-screen sticky top-0 bg-[#050d2b] border-r border-white/10">
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <span className="font-display font-extrabold text-lg tracking-tight text-white whitespace-nowrap">
            XR Production
          </span>
        </div>

        {/* Active Production Unit Switcher */}
        <div className="p-4 border-b border-white/10">
          <label
            htmlFor="sidebar-unit-select"
            className="block text-[11px] font-medium text-slate-400 mb-1.5"
          >
            Active Production Unit
          </label>
          <select
            id="sidebar-unit-select"
            value={activeUnit?.id ?? ''}
            onChange={(e) => handleSelectUnit(e.target.value, false)}
            className="w-full px-2.5 py-2 rounded-md bg-[#0b1b4d] border border-white/15 text-xs font-medium text-white focus:outline-none focus:border-[#1fd0e8]"
          >
            {db.tournaments.map((trn) => {
              const trnUnits = db.units.filter((u) => u.tournamentId === trn.id);
              if (trnUnits.length === 0) return null;
              return (
                <optgroup key={trn.id} label={trn.name}>
                  {trnUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} (M{u.matchNumber} {u.map})
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'bg-[#0e2466] text-[#1fd0e8]'
                    : 'text-slate-300 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sync Status Footer (Real transport state only) */}
        <div className="p-4 border-t border-white/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            {connection === 'connected' ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                <span>WebSocket Synced</span>
              </>
            ) : connection === 'local' ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-[#1fd0e8]" />
                <span>Local Browser Sync</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                <span>Reconnecting...</span>
              </>
            )}
          </div>
          <span className="font-mono text-[11px] text-slate-400">2K 60</span>
        </div>
      </aside>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#050d2b] border-r border-white/10 flex flex-col z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <span className="font-display font-extrabold text-base text-white">
                XR Production
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isCurrent = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      isCurrent
                        ? 'bg-[#0e2466] text-[#1fd0e8]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Right Main Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Contextual Breadcrumb + 1 Primary Action) */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/10 bg-[#061033] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline truncate">
                {activeTournament?.name ?? 'Workspaces'}
              </span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-bold text-white truncate">
                {currentNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'operator' && activeUnit ? (
              <button
                type="button"
                onClick={() => setActiveTab('operator')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap shrink-0"
              >
                <Radio className="w-3.5 h-3.5" />
                Live Operator Desk
              </button>
            ) : activeUnit ? (
              <button
                type="button"
                onClick={() => setActiveTab('overlay')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#0e2466] hover:bg-[#15348a] border border-[#1fd0e8]/40 text-[#1fd0e8] transition-colors whitespace-nowrap shrink-0"
              >
                <MonitorPlay className="w-3.5 h-3.5" />
                OBS Overlay Studio
              </button>
            ) : null}
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'units' && (
            <UnitsManagerView
              tournaments={db.tournaments}
              units={db.units}
              activeTournamentId={activeTournament?.id ?? ''}
              activeUnitId={activeUnit?.id ?? ''}
              onSelectTournament={handleSelectTournament}
              onSelectUnit={handleSelectUnit}
              actions={actions}
            />
          )}

          {activeTab === 'operator' && activeTournament && activeUnit && derivedMatch && (
            <OperatorDeskView
              tournament={activeTournament}
              unit={activeUnit}
              teams={unitTeams}
              derived={derivedMatch}
              actions={actions}
            />
          )}

          {activeTab === 'overlay' && activeTournament && activeUnit && derivedMatch && (
            <OverlayStudioView
              tournament={activeTournament}
              unit={activeUnit}
              teams={unitTeams}
              derived={derivedMatch}
              actions={actions}
            />
          )}

          {activeTab === 'teams' && activeTournament && (
            <TeamsManagerView
              tournament={activeTournament}
              activeUnit={activeUnit}
              actions={actions}
            />
          )}

          {activeTab === 'standings' && activeTournament && activeUnit && derivedMatch && (
            <StandingsView
              tournament={activeTournament}
              unit={activeUnit}
              teams={unitTeams}
              derived={derivedMatch}
              actions={actions}
            />
          )}

          {activeTab === 'rules' && activeTournament && (
            <RulesAndPacksView
              tournament={activeTournament}
              activeUnit={activeUnit}
              actions={actions}
            />
          )}
        </main>
      </div>
    </div>
  );
}
