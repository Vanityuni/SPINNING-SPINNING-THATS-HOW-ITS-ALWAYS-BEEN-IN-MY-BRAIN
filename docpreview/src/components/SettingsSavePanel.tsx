import React, { useState } from 'react';

interface SettingsSavePanelProps {
  csb: any;
  settings: any;
  onUpdateSettings: (next: any) => void;
  onSaveNow: () => boolean;
  onExportJson: () => string;
  onImportJson: (txt: string) => { ok: boolean; error?: string };
  onWipeSave: () => void;
}

export const SettingsSavePanel: React.FC<SettingsSavePanelProps> = ({
  csb,
  settings,
  onUpdateSettings,
  onSaveNow,
  onExportJson,
  onImportJson,
  onWipeSave,
}) => {
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const setNum = (key: string, val: number) => {
    onUpdateSettings({ ...settings, [key]: val });
  };

  const setReward = (key: string, val: number) => {
    onUpdateSettings({
      ...settings,
      expRewards: { ...settings.expRewards, [key]: val },
    });
  };

  const handleExport = () => {
    const json = onExportJson();
    setImportText(json);
    setErrorMsg(null);
    setStatusMsg('Exported current save JSON below.');
  };

  const handleImport = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!importText.trim()) {
      setErrorMsg('Paste a valid save JSON payload before importing.');
      return;
    }
    const res = onImportJson(importText);
    if (res.ok) {
      setStatusMsg('Save data imported and restored cleanly.');
    } else {
      setErrorMsg(res.error || 'Import failed.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Simulation & Progression Settings */}
      <section className="lg:col-span-7 bg-[#131822] border border-slate-800 rounded-lg p-5 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Simulation &amp; Progression Rules</h2>
            <p className="text-xs text-slate-400">
              Adjust AI evaluation cadence, learning speed, EXP scaling, and transformation milestones.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateSettings(csb.U.clone(csb.defaultSettings));
              setStatusMsg('Restored default simulation settings.');
            }}
            className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md transition-colors"
          >
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <label className="block">
            <span className="text-slate-400 block mb-1">AI Interval (s)</span>
            <input
              type="number"
              step="0.01"
              min="0.05"
              max="0.5"
              value={settings.aiInterval}
              onChange={(e) => setNum('aiInterval', Number(e.target.value) || 0.15)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Learning Speed</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="5"
              value={settings.learningSpeed}
              onChange={(e) => setNum('learningSpeed', Number(e.target.value) || 1)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Sim Speed (×)</span>
            <input
              type="number"
              step="0.25"
              min="0.25"
              max="4"
              value={settings.simSpeed}
              onChange={(e) => setNum('simSpeed', Number(e.target.value) || 1)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">EXP Base</span>
            <input
              type="number"
              min="20"
              value={settings.expBase}
              onChange={(e) => setNum('expBase', Number(e.target.value) || 100)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">EXP Growth</span>
            <input
              type="number"
              step="0.05"
              min="1.05"
              max="2.5"
              value={settings.expGrowth}
              onChange={(e) => setNum('expGrowth', Number(e.target.value) || 1.25)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Form Every (Lv)</span>
            <input
              type="number"
              min="1"
              max="10"
              value={settings.formEvery}
              onChange={(e) => setNum('formEvery', Math.max(1, Number(e.target.value) || 2))}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Growth Mult</span>
            <input
              type="number"
              step="0.1"
              min="0.2"
              max="5"
              value={settings.growthMult}
              onChange={(e) => setNum('growthMult', Number(e.target.value) || 1)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-slate-400 block mb-1">Max Level</span>
            <input
              type="number"
              min="2"
              max="200"
              value={settings.maxLevel}
              onChange={(e) => setNum('maxLevel', Number(e.target.value) || 50)}
              className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1.5 font-mono-num text-slate-100"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-slate-800">
          <h3 className="text-xs font-semibold text-slate-300 mb-2.5">EXP Rewards</h3>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            {Object.entries(settings.expRewards || {}).map(([k, v]: any) => (
              <label key={k} className="block">
                <span className="text-slate-400 block mb-1 capitalize">{k}</span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={v}
                  onChange={(e) => setReward(k, Number(e.target.value) || 0)}
                  className="w-full bg-[#0d1117] border border-slate-700 rounded px-2.5 py-1 font-mono-num text-slate-100"
                />
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Persistence & Backup */}
      <section className="lg:col-span-5 bg-[#131822] border border-slate-800 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Browser Persistence</h2>
          <p className="text-xs text-slate-400">
            Saves character levels, permanent base stats, unlocked forms, personality, and opponent memories in local storage.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              const ok = onSaveNow();
              setStatusMsg(ok ? 'Saved current roster, progression, and AI memory.' : 'Save failed.');
            }}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-md transition-colors"
          >
            Save Now
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-md transition-colors"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleImport}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-md transition-colors"
          >
            Import JSON
          </button>
        </div>

        <textarea
          aria-label="Save JSON data"
          rows={9}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder="Click Export JSON to inspect your save state, or paste exported JSON here to restore."
          className="w-full bg-[#0d1117] border border-slate-700 rounded-md p-3 text-xs font-mono-num text-slate-200 arena-scroll"
        />

        {statusMsg && <div className="text-xs text-emerald-400">{statusMsg}</div>}
        {errorMsg && <div className="text-xs text-rose-400">{errorMsg}</div>}

        <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="px-3 py-1.5 text-xs font-medium text-rose-400 border border-rose-500/40 hover:bg-rose-500/10 rounded-md transition-colors"
            >
              Wipe Saved Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-300">Reset all levels &amp; memory?</span>
              <button
                type="button"
                onClick={() => {
                  onWipeSave();
                  setConfirmWipe(false);
                  setImportText('');
                  setStatusMsg('Saved data wiped and default roster restored.');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-md"
              >
                Confirm Wipe
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="px-3 py-1.5 text-xs bg-slate-800 text-slate-300 rounded-md"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
