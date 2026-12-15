import React from 'react';

interface FighterHudBarProps {
  fighters: any[];
  selectedFighterId: string | null;
  onSelectFighter: (id: string) => void;
  csb: any;
}

export const FighterHudBar: React.FC<FighterHudBarProps> = ({
  fighters,
  selectedFighterId,
  onSelectFighter,
  csb,
}) => {
  if (!fighters.length) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
      {fighters.map((f) => {
        const hpPct = Math.max(0, Math.min(100, (f.hp / Math.max(1, f.maxHp)) * 100));
        const stamPct = Math.max(0, Math.min(100, (f.stamina / Math.max(1, f.st.maxStamina)) * 100));
        const energyPct = Math.max(0, Math.min(100, f.energy || 0));
        const burstPct = Math.max(0, Math.min(100, f.burst || 0));
        const nextExp = csb.Progression.expForLevel(f.c.level, csb.defaultSettings);
        const expPct = Math.max(0, Math.min(100, ((f.c.exp || 0) / Math.max(1, nextExp)) * 100));
        const isSelected = f.id === selectedFighterId;
        const formColor = (f.form && f.form.color) || f.def.color;
        const comboActive = f.comboCount >= 2;
        const hiccupLive = f.hiccupWindow > 0;

        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onSelectFighter(f.id)}
            aria-label={`Inspect ${f.name}`}
            className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
              isSelected
                ? 'bg-[#171d29] border-blue-500/70'
                : 'bg-[#131822] border-slate-800 hover:border-slate-700'
            } ${f.dead ? 'opacity-55' : ''}`}
          >
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: formColor }}
                />
                <span className="font-display text-lg font-bold tracking-wide text-slate-100 truncate">
                  {f.name}
                </span>
                <span className="text-xs text-slate-400 truncate">
                  {f.form ? f.form.name : 'Base'}
                </span>
                {comboActive && (
                  <span className="text-[11px] font-mono-num font-bold text-amber-300 whitespace-nowrap">
                    {f.comboCount}x{!f.grounded ? ' AIR' : ''}
                  </span>
                )}
                {hiccupLive && (
                  <span className="text-[11px] font-mono-num font-bold text-cyan-300 whitespace-nowrap">
                    HICCUP!
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-num shrink-0">
                <span>Team {f.c.team.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-200 font-medium">Lv.{f.c.level}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {f.c.wins}W-{f.c.losses}L
                </span>
              </div>
            </div>

            {/* HP Bar */}
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-medium text-slate-400 w-7 shrink-0">HP</span>
              <div className="flex-1 h-2.5 bg-slate-900 rounded-sm overflow-hidden border border-slate-800">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor: hpPct > 50 ? '#22c55e' : hpPct > 25 ? '#f59e0b' : '#ef4444',
                  }}
                />
              </div>
              <span className="text-xs font-mono-num text-slate-200 w-16 text-right shrink-0">
                {Math.ceil(f.hp)}/{f.maxHp}
              </span>
            </div>

            {/* Stamina + Energy + Burst + EXP micro meters */}
            <div className="grid grid-cols-4 gap-2 text-[11px] font-mono-num text-slate-400">
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>STA</span>
                  <span>{Math.round(f.stamina)}</span>
                </div>
                <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${stamPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>ENG</span>
                  <span>{Math.round(energyPct)}</span>
                </div>
                <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${energyPct}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span className={burstPct >= 80 ? 'text-cyan-300 font-semibold' : ''}>BRS</span>
                  <span>{Math.round(burstPct)}</span>
                </div>
                <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                  <div
                    className={`h-full ${burstPct >= 80 ? 'bg-cyan-400' : 'bg-cyan-600/80'}`}
                    style={{ width: `${burstPct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between mb-0.5">
                  <span>EXP</span>
                  <span>{Math.round(expPct)}%</span>
                </div>
                <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                  <div className="h-full bg-indigo-400" style={{ width: `${expPct}%` }} />
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
