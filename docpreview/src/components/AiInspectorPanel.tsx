import React, { useState } from 'react';

interface AiInspectorPanelProps {
  arena: any;
  fighters: any[];
  selectedFighterId: string | null;
  onSelectFighter: (id: string) => void;
  csb: any;
}

export const AiInspectorPanel: React.FC<AiInspectorPanelProps> = ({
  arena,
  fighters,
  selectedFighterId,
  onSelectFighter,
  csb,
}) => {
  const [logFilter, setLogFilter] = useState<'all' | 'ai' | 'learning' | 'combat'>('all');
  const fighter = fighters.find((f) => f.id === selectedFighterId) || fighters[0] || null;

  if (!fighter) {
    return (
      <div className="bg-[#131822] border border-slate-800 rounded-lg p-5 text-sm text-slate-400">
        No active fighters in the arena. Add combatants from the Roster view.
      </div>
    );
  }

  const dbg = fighter.ai ? fighter.ai.debug : null;
  const opp = dbg && dbg.oppSummary;
  const knowledgePct = Math.round(((dbg && dbg.knowledge) || 0) * 100);
  const threatPct = Math.round(((dbg && dbg.threat?.level) || 0) * 100);
  const hitProbPct = Math.round(((dbg && dbg.threat?.hitProb) || 0) * 100);
  const persDesc = csb.Personality.describe(fighter.c.personality);
  const baseStats = csb.Progression.computeBaseStats(fighter.c, fighter.def, arena.s);
  const activeStats = fighter.stats || baseStats;
  const maxScore = dbg && dbg.scores && dbg.scores.length ? Math.max(40, ...dbg.scores.map((s: any) => s.score)) : 100;

  const filteredLogs = (arena.log || [])
    .slice()
    .reverse()
    .filter((entry: any) => logFilter === 'all' || entry.cat === logFilter)
    .slice(0, 26);

  return (
    <aside className="bg-[#131822] border border-slate-800 rounded-lg flex flex-col overflow-hidden">
      {/* Fighter Selector Strip */}
      <div className="flex items-center gap-1.5 p-2.5 border-b border-slate-800 overflow-x-auto">
        {fighters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onSelectFighter(f.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
              f.id === fighter.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {f.name} · Lv.{f.c.level}
          </button>
        ))}
      </div>

      <div className="p-4 space-y-5 overflow-y-auto max-h-[760px] arena-scroll">
        {/* 1. Live Decision & Threat State */}
        <section>
          <div className="flex items-baseline justify-between gap-2 mb-2">
            <h2 className="text-sm font-semibold text-slate-100">Tactical Decision State</h2>
            <span className="text-xs font-mono-num text-slate-400">
              Form: {fighter.form ? fighter.form.name : 'Base'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Intention</div>
              <div className="font-semibold text-slate-100 truncate">
                {dbg ? dbg.intention : 'Hold'}
              </div>
            </div>
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Strategy</div>
              <div className="font-semibold text-blue-300 truncate">
                {dbg ? dbg.strategy : 'Skirmish'}
              </div>
            </div>
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Target</div>
              <div className="font-medium text-slate-200 truncate">
                {dbg ? dbg.targetName : 'None'}
                {dbg?.threat?.oppState ? ` (${dbg.threat.oppState})` : ''}
              </div>
            </div>
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Selected Move</div>
              <div className="font-medium text-amber-300 truncate">
                {dbg && dbg.selectedMoveName ? dbg.selectedMoveName : 'Movement / Defense'}
              </div>
            </div>
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Combo / Elevation</div>
              <div className="font-medium font-mono-num text-slate-200 truncate">
                {fighter.comboCount >= 2 ? `${fighter.comboCount}x Hit` : 'Neutral'} · {fighter.grounded ? 'Grounded' : 'Airborne'}
              </div>
            </div>
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="text-slate-400 mb-0.5">Burst / Reversal</div>
              <div className="font-medium font-mono-num text-cyan-300 truncate">
                {Math.round(fighter.burst || 0)}%{fighter.hiccupWindow > 0 ? ' · HICCUP!' : (fighter.burst || 0) >= 80 ? ' · Ready' : ''}
              </div>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="flex justify-between text-slate-400 mb-1">
                <span>Threat Assessment</span>
                <span className="font-mono-num text-slate-200">{threatPct}%</span>
              </div>
              <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-100"
                  style={{ width: `${threatPct}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-slate-400 truncate">
                {dbg?.threat?.incomingTell
                  ? `Tell: ${dbg.threat.incomingTell} (${hitProbPct}% hit)`
                  : dbg?.threat?.oppVuln
                  ? 'Opponent vulnerable'
                  : 'No immediate strike'}
              </div>
            </div>

            <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5">
              <div className="flex justify-between text-slate-400 mb-1">
                <span>Memory Confidence</span>
                <span className="font-mono-num text-slate-200">{knowledgePct}%</span>
              </div>
              <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${knowledgePct}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-slate-400 truncate">
                Foresight {Math.round((fighter.c.intel?.foresight || 0.5) * 100)}% · {opp ? `${opp.encounters} enc.` : 'New foe'}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Utility Decision Scores */}
        <section className="pt-3 border-t border-slate-800/80">
          <h3 className="text-xs font-semibold text-slate-300 mb-2">Evaluated Action Scores</h3>
          <div className="space-y-1.5">
            {(dbg?.scores || []).map((item: any, idx: number) => {
              const w = Math.max(4, Math.min(100, (item.score / maxScore) * 100));
              return (
                <div key={item.action + idx} className="text-xs">
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span className={idx === 0 ? 'font-semibold text-white' : 'text-slate-400'}>
                      {item.label}
                    </span>
                    <span className="font-mono-num text-slate-300">{item.score.toFixed(1)}</span>
                  </div>
                  <div className="h-1.5 bg-slate-900 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${idx === 0 ? 'bg-blue-500' : 'bg-slate-600'}`}
                      style={{ width: `${w}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {(!dbg || !dbg.scores.length) && (
              <div className="text-xs text-slate-500">Awaiting tactical evaluation tick...</div>
            )}
          </div>
        </section>

        {/* 3. Opponent Knowledge & Learned Adaptation */}
        <section className="pt-3 border-t border-slate-800/80">
          <div className="flex items-baseline justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-300">Opponent Memory & Learning</h3>
            {opp && (
              <span className="text-[11px] font-mono-num text-slate-400">
                Range: {opp.preferredRange} · {opp.wins}W-{opp.losses}L
              </span>
            )}
          </div>

          {opp && opp.topTells.length > 0 ? (
            <div className="space-y-2">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] font-mono-num text-left">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-1 font-medium">Tell</th>
                      <th className="py-1 font-medium text-right">Conf</th>
                      <th className="py-1 font-medium text-right">Hit</th>
                      <th className="py-1 font-medium text-right">Evd</th>
                      <th className="py-1 font-medium text-right">Blk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opp.topTells.map((t: any) => (
                      <tr key={t.tell} className="border-b border-slate-800/50 text-slate-300">
                        <td className="py-1 font-sans text-slate-200">{t.tell}</td>
                        <td className="py-1 text-right">{Math.round(t.conf * 100)}%</td>
                        <td className="py-1 text-right text-rose-400">{t.hitMe}</td>
                        <td className="py-1 text-right text-emerald-400">{t.dodged}</td>
                        <td className="py-1 text-right text-sky-400">{t.blocked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {(opp.bestMoves.length > 0 || opp.avoidedMoves.length > 0) && (
                <div className="text-[11px] space-y-1 text-slate-400">
                  {opp.bestMoves.length > 0 && (
                    <div>
                      <span className="text-emerald-400 font-medium">Effective moves:</span>{' '}
                      {opp.bestMoves.map((m: any) => `${m.id} (${Math.round(m.rate * 100)}%)`).join(', ')}
                    </div>
                  )}
                  {opp.avoidedMoves.length > 0 && (
                    <div>
                      <span className="text-amber-400 font-medium">Penalized / evaded:</span>{' '}
                      {opp.avoidedMoves.map((m: any) => `${m.id} (${Math.round(m.evadeRate * 100)}% evd)`).join(', ')}
                    </div>
                  )}
                </div>
              )}

              {opp.notes && opp.notes.length > 0 && (
                <div className="text-[11px] text-slate-400 bg-[#0d1117] border border-slate-800/70 rounded p-2">
                  <div className="text-slate-300 font-medium mb-1">Recent Learned Notes</div>
                  <ul className="space-y-0.5">
                    {opp.notes.slice(0, 3).map((n: any, i: number) => (
                      <li key={i} className="truncate">
                        {n.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              Observing opponent tells and move outcomes... Confidence builds across repeated encounters.
            </div>
          )}
        </section>

        {/* 4. Personality & Base vs Form Stats */}
        <section className="pt-3 border-t border-slate-800/80">
          <div className="flex items-baseline justify-between mb-1.5">
            <h3 className="text-xs font-semibold text-slate-300">Personality & Permanent Growth</h3>
            <span className="text-[11px] text-slate-400">Lv.{fighter.c.level}</span>
          </div>
          <p className="text-xs text-slate-400 mb-2">Traits: {persDesc}</p>
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
            {['speed', 'proficiency', 'evasion', 'reaction', 'endurance', 'technique'].map((k) => (
              <div key={k} className="bg-[#0d1117] border border-slate-800/70 rounded px-2 py-1">
                <div className="text-slate-400 capitalize truncate">{k}</div>
                <div className="text-slate-100">
                  {activeStats[k]}
                  {fighter.formId !== 'base' && (
                    <span className="text-slate-500"> ({baseStats[k]})</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Reasoning & Combat Event Log */}
        <section className="pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-slate-300">AI Reasoning & Combat Log</h3>
            <div className="flex items-center gap-1 bg-[#0d1117] p-0.5 rounded border border-slate-800">
              {(['all', 'ai', 'learning', 'combat'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLogFilter(tab)}
                  className={`px-2 py-0.5 text-[11px] rounded capitalize transition-colors ${
                    logFilter === tab ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#0d1117] border border-slate-800/80 rounded-md p-2.5 max-h-48 overflow-y-auto arena-scroll space-y-1.5">
            {filteredLogs.map((entry: any, i: number) => (
              <div key={i} className="text-xs leading-snug text-slate-300 flex gap-2">
                <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                  {entry.t.toFixed(1)}s
                </span>
                <span>{entry.msg}</span>
              </div>
            ))}
            {filteredLogs.length === 0 && (
              <div className="text-xs text-slate-500">No events logged for this filter yet.</div>
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
