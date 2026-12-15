import React, { useCallback, useEffect, useRef, useState } from 'react';
import CSB from './csb/index';
import { ArenaCanvas } from './components/ArenaCanvas';
import { FighterHudBar } from './components/FighterHudBar';
import { AiInspectorPanel } from './components/AiInspectorPanel';
import { RosterPanel } from './components/RosterPanel';
import { SettingsSavePanel } from './components/SettingsSavePanel';
import { soundEngine } from './utils/sound';

type ViewTab = 'arena' | 'roster' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<ViewTab>('arena');
  const [, setRenderTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [muted, setMuted] = useState(true);
  const [selectedFighterId, setSelectedFighterId] = useState<string | null>(null);

  const simRef = useRef<{ settings: any; mgr: any; arena: any } | null>(null);

  if (!simRef.current) {
    const saved = CSB.Persistence.load();
    const settings = saved ? saved.settings : CSB.U.clone(CSB.defaultSettings);
    const mgr = CSB.Characters.createManager(settings, saved ? saved.characters : null);
    if (saved && !saved.gokuSeeded) {
      mgr.ensureGokuInArena();
      CSB.Persistence.save({
        version: 1,
        gokuSeeded: true,
        settings,
        characters: mgr.serialize(),
      });
    }
    const arena = new CSB.Arena(settings, mgr);
    arena.startFight();
    simRef.current = { settings, mgr, arena };
  }

  const { settings, mgr, arena } = simRef.current;

  const saveState = useCallback(() => {
    return CSB.Persistence.save({
      version: 1,
      gokuSeeded: true,
      settings: simRef.current?.settings,
      characters: simRef.current?.mgr.serialize(),
    });
  }, []);

  useEffect(() => {
    document.body.dataset.state = paused ? 'paused' : 'playing';
  }, [paused]);

  useEffect(() => {
    const unsub = arena.on((ev: any) => {
      if (ev.type === 'hit') soundEngine.playHit(ev.dmg >= 15);
      else if (ev.type === 'evade') soundEngine.playEvade();
      else if (ev.type === 'jump') soundEngine.playJump();
      else if (ev.type === 'burst') soundEngine.playBurst(Boolean(ev.fromHiccup));
      else if (ev.type === 'transform') soundEngine.playTransform();
      else if (ev.type === 'ko') soundEngine.playKO();

      if (ev.type === 'fight_end' || ev.type === 'level_up') {
        saveState();
        setRenderTick((t) => t + 1);
      }
    });

    if (!selectedFighterId && arena.fighters.length) {
      setSelectedFighterId(arena.fighters[0].id);
    }

    const saveTimer = window.setInterval(() => {
      saveState();
    }, 6000);

    return () => {
      unsub();
      window.clearInterval(saveTimer);
      saveState();
    };
  }, [arena, saveState, selectedFighterId]);

  const forceUiRefresh = useCallback(() => {
    setRenderTick((t) => t + 1);
  }, []);

  const togglePause = () => {
    const next = !paused;
    arena.aiPaused = next;
    setPaused(next);
  };

  const handleSpeedChange = (spd: number) => {
    settings.simSpeed = spd;
    saveState();
    forceUiRefresh();
  };

  const handleToggleAutoRematch = () => {
    settings.autoRematch = !settings.autoRematch;
    saveState();
    forceUiRefresh();
  };

  const handleToggleObstacles = () => {
    settings.obstacles = !settings.obstacles;
    arena.makeObstacles();
    saveState();
    forceUiRefresh();
  };

  const handleToggleSound = () => {
    const nextMuted = !muted;
    soundEngine.muted = nextMuted;
    if (!nextMuted) soundEngine.unlock();
    setMuted(nextMuted);
  };

  const handleUpdateSettings = (nextSettings: any) => {
    Object.assign(settings, nextSettings);
    arena.s = settings;
    mgr.settings = settings;
    arena.fighters.forEach((f: any) => {
      CSB.Progression.syncUnlocks(f.c, f.def, settings);
      arena.recalc(f, false);
    });
    saveState();
    forceUiRefresh();
  };

  const handleImportJson = (txt: string) => {
    try {
      const migrated = CSB.Persistence.importText(txt);
      Object.assign(settings, migrated.settings);
      mgr.load(migrated.characters);
      arena.s = settings;
      arena.startFight();
      saveState();
      setSelectedFighterId(arena.fighters[0]?.id || null);
      forceUiRefresh();
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Invalid JSON data' };
    }
  };

  const handleWipeSave = () => {
    CSB.Persistence.wipe();
    Object.assign(settings, CSB.U.clone(CSB.defaultSettings));
    mgr.seedDefaultRoster();
    arena.s = settings;
    arena.startFight();
    saveState();
    setSelectedFighterId(arena.fighters[0]?.id || null);
    forceUiRefresh();
  };

  const effectiveSelectedId =
    arena.fighters.find((f: any) => f.id === selectedFighterId)?.id || arena.fighters[0]?.id || null;

  return (
    <div className="min-h-screen bg-[#0d1117] text-slate-100 flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="border-b border-slate-800/90 bg-[#111620]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 md:py-0 md:h-14 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 md:gap-8">
          <span className="font-display text-2xl font-bold tracking-wide text-slate-100 whitespace-nowrap shrink-0">
            Kinetic Arena
          </span>

          <nav aria-label="Primary Views" className="order-3 md:order-2 w-full md:w-auto flex items-center gap-4 sm:gap-6 text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('arena')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'arena'
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Combat Arena
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'roster'
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Roster &amp; Forms
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'settings'
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Settings &amp; Save
            </button>
          </nav>

          <button
            type="button"
            onClick={togglePause}
            className="order-2 md:order-3 px-3.5 sm:px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {paused ? 'Resume Simulation' : 'Pause Simulation'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-4 sm:py-5">
        {activeTab === 'arena' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Arena Column */}
            <div className="lg:col-span-8">
              <FighterHudBar
                fighters={arena.fighters}
                selectedFighterId={effectiveSelectedId}
                onSelectFighter={setSelectedFighterId}
                csb={CSB}
              />

              <div className="relative">
                <ArenaCanvas
                  arena={arena}
                  selectedFighterId={effectiveSelectedId}
                  showTacticalOverlay={showOverlay}
                  onSelectFighter={setSelectedFighterId}
                  onTickUi={forceUiRefresh}
                />

                {/* Non-blocking Match Outcome Strip */}
                {arena.ended && (
                  <div className="mt-2 px-4 py-2.5 bg-[#131822] border border-amber-500/40 rounded-lg flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-medium text-slate-100">
                      {arena.winnerNames.length
                        ? `Match #${arena.matchCount} Winner: ${arena.winnerNames.join(' & ')}`
                        : `Match #${arena.matchCount}: Draw`}
                      <span className="text-xs text-slate-400 font-mono-num ml-2">
                        {arena.fightTime.toFixed(1)}s
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {settings.autoRematch && (
                        <span className="text-xs font-mono-num text-amber-300">
                          Next rematch in {arena.rematchIn.toFixed(1)}s
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          arena.rematch();
                          forceUiRefresh();
                        }}
                        className="px-3.5 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors"
                      >
                        Rematch Now
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Arena Controls Strip */}
              <div className="mt-3 bg-[#131822] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      arena.rematch();
                      forceUiRefresh();
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded transition-colors whitespace-nowrap"
                  >
                    New Rematch
                  </button>

                  {paused && (
                    <button
                      type="button"
                      onClick={() => {
                        arena.aiPaused = false;
                        arena.step(0.05);
                        arena.aiPaused = true;
                        forceUiRefresh();
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded transition-colors whitespace-nowrap"
                    >
                      Step Frame
                    </button>
                  )}

                  <div className="flex items-center gap-1 bg-[#0d1117] p-0.5 rounded border border-slate-800">
                    {[0.5, 1, 2, 4].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => handleSpeedChange(spd)}
                        className={`px-2 py-1 text-xs font-mono-num rounded transition-colors ${
                          settings.simSpeed === spd
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleToggleAutoRematch}
                    className={`px-2.5 py-1.5 rounded border transition-colors whitespace-nowrap ${
                      settings.autoRematch
                        ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Auto-Rematch: {settings.autoRematch ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleObstacles}
                    className={`px-2.5 py-1.5 rounded border transition-colors whitespace-nowrap ${
                      settings.obstacles
                        ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Obstacles: {settings.obstacles ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOverlay(!showOverlay)}
                    className={`px-2.5 py-1.5 rounded border transition-colors whitespace-nowrap ${
                      showOverlay
                        ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    AI Overlay: {showOverlay ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    className={`px-2.5 py-1.5 rounded border transition-colors whitespace-nowrap ${
                      !muted
                        ? 'bg-emerald-600/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-400'
                    }`}
                  >
                    Audio: {muted ? 'Muted' : 'On'}
                  </button>
                </div>
              </div>
            </div>

            {/* AI Debugger & Memory Column */}
            <div className="lg:col-span-4">
              <AiInspectorPanel
                arena={arena}
                fighters={arena.fighters}
                selectedFighterId={effectiveSelectedId}
                onSelectFighter={setSelectedFighterId}
                csb={CSB}
              />
            </div>
          </div>
        )}

        {activeTab === 'roster' && (
          <RosterPanel
            csb={CSB}
            mgr={mgr}
            arena={arena}
            settings={settings}
            onRosterChange={() => {
              saveState();
              forceUiRefresh();
            }}
            onStartArena={() => setActiveTab('arena')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsSavePanel
            csb={CSB}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onSaveNow={saveState}
            onExportJson={() =>
              CSB.Persistence.exportText({
                version: 1,
                settings,
                characters: mgr.serialize(),
              })
            }
            onImportJson={handleImportJson}
            onWipeSave={handleWipeSave}
          />
        )}
      </main>
    </div>
  );
}
