import React, { useEffect, useRef, useState } from 'react';
import { FIGHTER_SPRITES } from '../assets/fighterSprites';

interface RosterPanelProps {
  csb: any;
  mgr: any;
  arena: any;
  settings: any;
  onRosterChange: () => void;
  onStartArena: () => void;
}

const PERSONALITY_PRESETS: Record<string, Record<string, number>> = {
  balanced: {},
  aggressive: { aggression: 0.25, confidence: 0.18, riskTolerance: 0.2, patience: -0.2, caution: -0.2 },
  tactician: { patience: 0.25, adaptability: 0.22, caution: 0.16, unpredictability: 0.1, aggression: -0.1 },
  zoner: { caution: 0.28, patience: 0.22, aggression: -0.22, riskTolerance: -0.2 },
  wild: { unpredictability: 0.35, curiosity: 0.25, riskTolerance: 0.2, patience: -0.15 },
};

const SPRITE_SHEETS_BY_DEF: Record<string, Array<{ id: string; label: string }>> = {
  sonic: [
    { id: 'base', label: 'Base Sonic' },
    { id: 'super', label: 'Super Sonic' },
    { id: 'werehog', label: 'Werehog Sonic' },
    { id: 'hyper', label: 'Hyper Sonic' },
  ],
  goku: [
    { id: 'base', label: 'Base Goku' },
    { id: 'kaioken', label: 'Kaioken' },
    { id: 'ssj', label: 'Super Saiyan' },
    { id: 'ssjg', label: 'SSJ God' },
    { id: 'ssb', label: 'SSJ Blue' },
  ],
};

const FighterFormThumb: React.FC<{ defId: string; formId: string; label: string }> = ({
  defId,
  formId,
  label,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const spec = FIGHTER_SPRITES[defId]?.forms[formId];
    if (!canvas || !spec) return;
    const frame = spec.animations.idle[0];
    if (!frame) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      const scale = Math.min((canvas.width - 8) / frame.w, (canvas.height - 8) / frame.h);
      const dw = Math.round(frame.w * scale);
      const dh = Math.round(frame.h * scale);
      ctx.drawImage(
        img,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        Math.round((canvas.width - dw) / 2),
        Math.round((canvas.height - dh) / 2),
        dw,
        dh
      );
    };
    img.src = spec.sheetUrl;
  }, [defId, formId]);

  return (
    <canvas
      ref={ref}
      width={64}
      height={64}
      aria-label={label}
      className="w-16 h-16 mx-auto rounded-sm bg-[#0e131c] mb-1.5"
    />
  );
};

export const RosterPanel: React.FC<RosterPanelProps> = ({
  csb,
  mgr,
  arena,
  settings,
  onRosterChange,
  onStartArena,
}) => {
  const [defId, setDefId] = useState('goku');
  const [name, setName] = useState('Goku #2');
  const [team, setTeam] = useState('B');
  const [preset, setPreset] = useState('aggressive');
  const [startLevel, setStartLevel] = useState(1);
  const [inspectId, setInspectId] = useState<string | null>(mgr.all()[0]?.id || null);

  const chars = mgr.all();
  const defs = Object.values(csb.Characters.defs) as any[];
  const inspected = chars.find((c: any) => c.id === inspectId) || chars[0] || null;

  const handleSpawn = (e: React.FormEvent) => {
    e.preventDefault();
    const def = csb.Characters.defs[defId];
    const cleanName = name.trim() || (def ? def.name : 'Fighter');
    const created = mgr.add(defId, {
      name: cleanName,
      team,
      level: Math.max(1, Math.min(settings.maxLevel || 50, startLevel)),
      personalityBias: PERSONALITY_PRESETS[preset],
      active: true,
      settings,
    });
    setInspectId(created.id);
    arena.syncFighters();
    onRosterChange();
  };

  const applyMatchup = (mode: 'goku' | 'titan' | 'volt' | 'shade' | '2v2' | 'ffa') => {
    const all = mgr.all();
    const sonic = all.find((c: any) => c.id === 'char_sonic_prime') || all.find((c: any) => c.defId === 'sonic');
    const goku = all.find((c: any) => c.id === 'char_goku_prime') || all.find((c: any) => c.defId === 'goku');
    const titan = all.find((c: any) => c.id === 'char_titan_prime') || all.find((c: any) => c.defId === 'titan');
    const volt = all.find((c: any) => c.id === 'char_volt_prime') || all.find((c: any) => c.defId === 'volt');
    const shade = all.find((c: any) => c.id === 'char_shade_prime') || all.find((c: any) => c.defId === 'shade');

    all.forEach((c: any) => (c.active = false));

    if (mode === 'goku' && sonic && goku) {
      sonic.active = true; sonic.team = 'A';
      goku.active = true; goku.team = 'B';
    } else if (mode === 'titan' && sonic && titan) {
      sonic.active = true; sonic.team = 'A';
      titan.active = true; titan.team = 'B';
    } else if (mode === 'volt' && sonic && volt) {
      sonic.active = true; sonic.team = 'A';
      volt.active = true; volt.team = 'B';
    } else if (mode === 'shade' && sonic && shade) {
      sonic.active = true; sonic.team = 'A';
      shade.active = true; shade.team = 'B';
    } else if (mode === '2v2' && sonic && goku && titan && shade) {
      sonic.active = true; sonic.team = 'A';
      goku.active = true; goku.team = 'A';
      titan.active = true; titan.team = 'B';
      shade.active = true; shade.team = 'B';
    } else if (mode === 'ffa') {
      [sonic, goku, titan, shade].filter(Boolean).forEach((c: any) => {
        c.active = true;
        c.team = 'ffa';
      });
    }
    arena.startFight();
    onRosterChange();
    onStartArena();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Roster List & Quick Matchups */}
      <div className="lg:col-span-7 space-y-5">
        <section className="bg-[#131822] border border-slate-800 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Quick Matchups</h2>
              <p className="text-xs text-slate-400">
                Launch 1v1, 2v2 team battles, or 4-way Free-For-All while keeping all earned progression and memory.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => applyMatchup('goku')} className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-md transition-colors">
              1v1 · Sonic vs Goku
            </button>
            <button type="button" onClick={() => applyMatchup('titan')} className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors">
              1v1 · Sonic vs Titan
            </button>
            <button type="button" onClick={() => applyMatchup('volt')} className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors">
              1v1 · Sonic vs Volt
            </button>
            <button type="button" onClick={() => applyMatchup('shade')} className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors">
              1v1 · Sonic vs Shade
            </button>
            <button type="button" onClick={() => applyMatchup('2v2')} className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors">
              2v2 · Sonic &amp; Goku vs Titan &amp; Shade
            </button>
            <button type="button" onClick={() => applyMatchup('ffa')} className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md transition-colors">
              4-Way Free-For-All
            </button>
          </div>
        </section>

        <section className="bg-[#131822] border border-slate-800 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-100 mb-3">Saved Fighter Roster</h2>
          <div className="space-y-2.5">
            {chars.map((c: any) => {
              const def = csb.Characters.defs[c.defId];
              const nextExp = csb.Progression.expForLevel(c.level, settings);
              return (
                <div
                  key={c.id}
                  className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border ${
                    inspectId === c.id ? 'bg-[#182030] border-blue-500/60' : 'bg-[#0d1117] border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setInspectId(c.id)}
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: def?.color || '#2f6bff' }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100 truncate">
                        {c.name} <span className="text-xs font-normal text-slate-400">({def?.name})</span>
                      </div>
                      <div className="text-xs text-slate-400 font-mono-num">
                        Lv.{c.level} · EXP {Math.round(c.exp)}/{nextExp} · {c.wins}W-{c.losses}L · Forms {c.unlockedForms.length}/{def?.forms?.length || 1}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Team for ${c.name}`}
                      value={c.team}
                      onChange={(e) => {
                        mgr.setTeam(c.id, e.target.value);
                        arena.syncFighters();
                        onRosterChange();
                      }}
                      className="bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded px-2 py-1.5"
                    >
                      <option value="A">Team A</option>
                      <option value="B">Team B</option>
                      <option value="ffa">FFA</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        mgr.setActive(c.id, !c.active);
                        arena.syncFighters();
                        onRosterChange();
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                        c.active
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {c.active ? 'In Arena' : 'Bench'}
                    </button>

                    {chars.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          mgr.remove(c.id);
                          arena.syncFighters();
                          onRosterChange();
                        }}
                        aria-label={`Remove ${c.name}`}
                        className="px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Spawn New Fighter */}
        <section className="bg-[#131822] border border-slate-800 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-100 mb-3">Create Fighter Instance</h2>
          <form onSubmit={handleSpawn} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label htmlFor="spawn-arch" className="block text-xs text-slate-400 mb-1">
                Character
              </label>
              <select
                id="spawn-arch"
                value={defId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDefId(nextId);
                  setName(csb.Characters.defs[nextId]?.name + ' #2');
                }}
                className="w-full bg-[#0d1117] border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
              >
                {defs.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="spawn-name" className="block text-xs text-slate-400 mb-1">
                Name
              </label>
              <input
                id="spawn-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#0d1117] border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="spawn-preset" className="block text-xs text-slate-400 mb-1">
                Personality Bias
              </label>
              <select
                id="spawn-preset"
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
                className="w-full bg-[#0d1117] border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
              >
                <option value="balanced">Balanced</option>
                <option value="aggressive">Aggressive Rushdown</option>
                <option value="tactician">Patient Tactician</option>
                <option value="zoner">Cautious Zoner</option>
                <option value="wild">Unpredictable</option>
              </select>
            </div>

            <div>
              <label htmlFor="spawn-team" className="block text-xs text-slate-400 mb-1">
                Team &amp; Level
              </label>
              <div className="flex gap-1.5">
                <select
                  id="spawn-team"
                  value={team}
                  onChange={(e) => setTeam(e.target.value)}
                  className="flex-1 bg-[#0d1117] border border-slate-700 rounded-md px-2 py-2 text-xs text-slate-100"
                >
                  <option value="A">Team A</option>
                  <option value="B">Team B</option>
                  <option value="ffa">FFA</option>
                </select>
                <input
                  aria-label="Starting Level"
                  type="number"
                  min={1}
                  max={settings.maxLevel || 50}
                  value={startLevel}
                  onChange={(e) => setStartLevel(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 bg-[#0d1117] border border-slate-700 rounded-md px-2 py-2 text-xs text-slate-100 font-mono-num"
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-md transition-colors whitespace-nowrap"
            >
              Add to Arena
            </button>
          </form>
        </section>
      </div>

      {/* Right: Character Progression & Transformations */}
      <div className="lg:col-span-5 space-y-5">
        {inspected && (() => {
          const def = csb.Characters.defs[inspected.defId];
          const baseStats = csb.Progression.computeBaseStats(inspected, def, settings);
          return (
            <section className="bg-[#131822] border border-slate-800 rounded-lg p-5 space-y-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    {inspected.name} · Progression &amp; Forms
                  </h2>
                  <p className="text-xs text-slate-400">
                    Base form grows permanently every level; transformations multiply on top.
                  </p>
                </div>
                <span className="font-mono-num text-sm font-semibold text-amber-300">
                  Lv.{inspected.level}
                </span>
              </div>

              {/* Permanent Base Stats */}
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">
                  Permanent Base Stats (Lv.{inspected.level})
                </h3>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                  {csb.Progression.STAT_KEYS.map((k: string) => (
                    <div key={k} className="bg-[#0d1117] border border-slate-800 rounded px-2.5 py-1.5">
                      <div className="text-[11px] text-slate-400 capitalize">{k}</div>
                      <div className="text-slate-100 font-medium">{baseStats[k]}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Forms & Unlock Milestones */}
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2">
                  Transformations (every {settings.formEvery} levels)
                </h3>
                <div className="space-y-2">
                  {(def?.forms || []).map((fm: any, idx: number) => {
                    const reqLvl = csb.Progression.formUnlockLevel(idx, fm, settings);
                    const unlocked = inspected.unlockedForms.includes(fm.id);
                    const multList = Object.entries(fm.statMult || {})
                      .slice(0, 4)
                      .map(([k, v]: any) => `${k} ×${v}`)
                      .join(' · ');

                    return (
                      <div
                        key={fm.id}
                        className={`p-3 rounded-md border ${
                          unlocked ? 'bg-[#0d1117] border-slate-700' : 'bg-[#0d1117]/50 border-slate-800/60 opacity-65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-sm"
                              style={{ backgroundColor: fm.color }}
                            />
                            <span className="text-xs font-semibold text-slate-100">{fm.name}</span>
                          </div>
                          <span className="text-[11px] font-mono-num text-slate-400">
                            {unlocked ? 'Unlocked' : `Unlocks Lv.${reqLvl}`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          HP ×{fm.hpMult} · Enter {fm.enterEnergy} ENG · Drain {fm.drain}/s
                          {multList ? ` · ${multList}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-300 mt-1">
                          Moves: {(fm.moves || []).map((id: string) => def.moves[id]?.name || id).join(', ')}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {SPRITE_SHEETS_BY_DEF[inspected.defId] && (
                <div className="pt-2 border-t border-slate-800/80">
                  <h3 className="text-xs font-semibold text-slate-300 mb-2">
                    {def?.name} Form Sprite Reference
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                    {SPRITE_SHEETS_BY_DEF[inspected.defId].map((sheet) => (
                      <div key={sheet.id} className="bg-[#0d1117] border border-slate-800 rounded p-2 text-center">
                        <FighterFormThumb defId={inspected.defId} formId={sheet.id} label={sheet.label} />
                        <div className="text-[11px] text-slate-300 truncate">{sheet.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          );
        })()}
      </div>
    </div>
  );
};
