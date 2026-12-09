import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Layers, MonitorPlay } from 'lucide-react';
import type {
  BroadcastBanner,
  DerivedMatchState,
  OverlayScene,
  ProductionUnit,
  Team,
  Tournament,
} from '../engine/types';
import type { StudioActions } from '../hooks/useStudioRealtime';
import { BroadcastOverlay } from './BroadcastOverlay';

interface OverlayStudioViewProps {
  tournament: Tournament;
  unit: ProductionUnit;
  teams: Team[];
  derived: DerivedMatchState;
  actions: StudioActions;
}

const SCENE_LINKS: { scene: OverlayScene; title: string; desc: string }[] = [
  {
    scene: 'HUD',
    title: 'Primary In-Game HUD',
    desc: 'Alive Stats rail, First Pick, Domination, Elimination, Recall, Match Bug & Elite Kill Feed.',
  },
  {
    scene: 'STANDINGS',
    title: 'Overall Standings Scene',
    desc: 'Full-screen 16-team tournament standings graphic for intermissions.',
  },
  {
    scene: 'WWCD',
    title: 'WWCD Winner Card',
    desc: 'Full-screen Chicken Dinner showcase with finishes, placement pts & total pts.',
  },
  {
    scene: 'FORECAST',
    title: 'Win Forecast Graphic',
    desc: 'Full-screen live WWCD win probability breakdown (Forecast v1).',
  },
];

type PreviewBannerKey = 'AUTO' | 'FIRST_PICK' | 'DOMINATION' | 'ELIMINATION' | 'RECALL' | 'NONE';

export function OverlayStudioView({
  tournament,
  unit,
  teams,
  derived,
  actions,
}: OverlayStudioViewProps) {
  const [backdrop, setBackdrop] = useState<'dark' | 'chroma' | 'transparent'>('dark');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewBannerKey, setPreviewBannerKey] = useState<PreviewBannerKey>('AUTO');

  const previewBannerOverride: BroadcastBanner | null = useMemo(() => {
    if (previewBannerKey === 'AUTO' || previewBannerKey === 'NONE') return null;
    const sampleTeam = derived.rankedTeams[0];
    const sampleElim =
      derived.eliminatedTeams[0] ?? derived.rankedTeams[derived.rankedTeams.length - 1];
    if (!sampleTeam) return null;

    if (previewBannerKey === 'FIRST_PICK') {
      return {
        id: 'preview-fp',
        eventId: 'preview',
        type: 'FIRST_PICK',
        teamId: sampleTeam.teamId,
        teamName: sampleTeam.name,
        teamTag: sampleTeam.tag,
        teamColor: sampleTeam.color,
        teamLogoUrl: sampleTeam.logoUrl,
        headline: 'FIRST PICK',
        subline: sampleTeam.name,
        ts: Date.now(),
      };
    }
    if (previewBannerKey === 'DOMINATION') {
      return {
        id: 'preview-dom',
        eventId: 'preview',
        type: 'DOMINATION',
        teamId: sampleTeam.teamId,
        teamName: sampleTeam.name,
        teamTag: sampleTeam.tag,
        teamColor: sampleTeam.color,
        teamLogoUrl: sampleTeam.logoUrl,
        headline: '10 FINISHES',
        subline: `${sampleTeam.name} · DOMINATION`,
        metricValue: 10,
        metricLabel: 'DOMINATION',
        ts: Date.now(),
      };
    }
    if (previewBannerKey === 'ELIMINATION' && sampleElim) {
      return {
        id: 'preview-elim',
        eventId: 'preview',
        type: 'ELIMINATION',
        teamId: sampleElim.teamId,
        teamName: sampleElim.name,
        teamTag: sampleElim.tag,
        teamColor: sampleElim.color,
        teamLogoUrl: sampleElim.logoUrl,
        headline: sampleElim.name,
        subline: `ELIMINATED · #${sampleElim.placement ?? teams.length}`,
        metricValue: sampleElim.finishes,
        metricLabel: `FINISHES: ${sampleElim.finishes}`,
        ts: Date.now(),
      };
    }
    return {
      id: 'preview-rec',
      eventId: 'preview',
      type: 'RECALL',
      teamId: sampleTeam.teamId,
      teamName: sampleTeam.name,
      teamTag: sampleTeam.tag,
      teamColor: sampleTeam.color,
      teamLogoUrl: sampleTeam.logoUrl,
      headline: 'RECALL',
      subline: `${sampleTeam.name} · RECALLED: 1`,
      metricValue: 1,
      metricLabel: 'RECALLED: 1',
      ts: Date.now(),
    };
  }, [previewBannerKey, derived.rankedTeams, derived.eliminatedTeams, teams]);

  function getSourceUrl(scene: OverlayScene, bg: 'transparent' | 'dark' = 'transparent') {
    return `${window.location.origin}/?mode=overlay&unit=${encodeURIComponent(
      unit.id,
    )}&scene=${scene}&bg=${bg}`;
  }

  async function copyUrl(key: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard block
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-white">
            OBS Overlay Studio — {unit.name}
          </h2>
          <p className="text-sm text-slate-400">
            Exact live broadcast graphics synced via WebSocket to your OBS Browser Source (1920×1080).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0b1b4d] border border-white/10 text-xs">
            {(
              [
                ['dark', 'Dark Arena'],
                ['chroma', 'Chroma Green'],
                ['transparent', 'Checker'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBackdrop(key)}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  backdrop === key
                    ? 'bg-[#1fd0e8] text-[#071238]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <a
            href={getSourceUrl(unit.overlay.activeScene, 'dark')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1fd0e8] hover:bg-[#3adbf0] text-[#071238] transition-colors whitespace-nowrap"
          >
            <MonitorPlay className="w-3.5 h-3.5" />
            Open Fullscreen Overlay
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* 16:9 Live Preview Frame */}
      <div
        className="relative w-full aspect-video rounded-lg overflow-hidden border border-[#1fd0e8]/30 shadow-2xl"
        style={
          backdrop === 'transparent'
            ? {
                backgroundImage:
                  'linear-gradient(45deg, #101d42 25%, transparent 25%), linear-gradient(-45deg, #101d42 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #101d42 75%), linear-gradient(-45deg, transparent 75%, #101d42 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                backgroundColor: '#071238',
              }
            : undefined
        }
      >
        <BroadcastOverlay
          tournament={tournament}
          unit={unit}
          teams={teams}
          derived={derived}
          bannerOverride={previewBannerKey === 'NONE' ? null : previewBannerOverride}
          backdropMode={backdrop}
        />
      </div>

      {/* Graphic Check Bar + Live Banner Queue */}
      <div className="bg-[#0b1b4d]/90 border border-white/10 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-display font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#1fd0e8]" />
            Inspect Broadcast Banners (Local Preview)
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['AUTO', 'Live Auto'],
                ['FIRST_PICK', 'First Pick'],
                ['DOMINATION', 'Domination (10 Fin)'],
                ['ELIMINATION', 'Team Elimination'],
                ['RECALL', 'Rondo Recall'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreviewBannerKey(key)}
                className={`px-3 py-1.5 rounded text-xs font-semibold border transition-colors ${
                  previewBannerKey === key
                    ? 'bg-[#1fd0e8] border-[#1fd0e8] text-[#071238]'
                    : 'bg-[#071238] border-white/15 text-slate-200 hover:border-[#1fd0e8]/50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {derived.banners.length > 0 && (
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-400">
              Pin Live Match Banner on Air (Broadcasts to OBS):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[...derived.banners].reverse().slice(0, 6).map((b) => {
                const isPinned = unit.overlay.pinnedBannerId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setPreviewBannerKey('AUTO');
                      actions.updateUnit(unit.id, {
                        overlay: {
                          activeScene: 'HUD',
                          showBanners: true,
                          dismissedBannerId: null,
                          pinnedBannerId: isPinned ? null : b.id,
                        },
                      });
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                      isPinned
                        ? 'bg-emerald-400 border-emerald-400 text-[#071238] font-semibold'
                        : 'bg-[#071238] border-white/15 text-slate-200 hover:border-[#1fd0e8]/50'
                    }`}
                  >
                    {b.type} · {b.teamTag}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* OBS Browser Source URLs Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {SCENE_LINKS.map((item) => {
          const url = getSourceUrl(item.scene, 'transparent');
          const isCurrent = unit.overlay.activeScene === item.scene;
          return (
            <div
              key={item.scene}
              className={`p-4 rounded-lg border space-y-2.5 ${
                isCurrent
                  ? 'bg-[#0e2363] border-[#1fd0e8]'
                  : 'bg-[#0b1b4d]/80 border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-white">
                  {item.title}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    actions.updateUnit(unit.id, {
                      overlay: { activeScene: item.scene },
                    })
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    isCurrent
                      ? 'bg-[#1fd0e8] text-[#071238]'
                      : 'bg-[#071238] text-slate-300 hover:text-white border border-white/15'
                  }`}
                >
                  {isCurrent ? 'Active on Air' : 'Switch Live'}
                </button>
              </div>
              <p className="text-xs text-slate-400">{item.desc}</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-[#071238] border border-white/10 text-[11px] font-mono text-slate-300 truncate">
                  {url}
                </code>
                <button
                  type="button"
                  onClick={() => copyUrl(item.scene, url)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#071238] hover:bg-[#10225c] border border-white/15 text-xs text-slate-100 whitespace-nowrap shrink-0"
                >
                  {copiedKey === item.scene ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#1fd0e8]" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
