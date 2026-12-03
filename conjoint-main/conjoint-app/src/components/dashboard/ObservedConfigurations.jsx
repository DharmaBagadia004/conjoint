import { useState } from "react";
import { rankObservedConfigurations } from "./observedConfigurationUtils";

const colors = ["#047857", "#7c3aed", "#0369a1"];
export default function ObservedConfigurations({ profiles }) {
  const [least, setLeast] = useState(false);
  const [highlightedKey, setHighlightedKey] = useState(null);
  const ranked = rankObservedConfigurations(profiles, least);
  const selected = ranked.slice(0, 3);
  const activeKey = selected.some((row) => row.key === highlightedKey) ? highlightedKey : null;
  const toggleHighlight = (key) => setHighlightedKey((current) => current === key ? null : key);
  const names = [...new Set(ranked.flatMap((row) => Object.keys(row.levels)))].sort();
  const levels = names.map((name) => [...new Set(ranked.map((row) => row.levels[name]).filter((v) => v !== undefined))].sort());
  const width = Math.max(640, names.length * 155);
  const x = (index) => names.length === 1 ? width / 2 : 70 + index * (width - 140) / (names.length - 1);
  const y = (index, value) => levels[index].length <= 1 ? 175 : 55 + levels[index].indexOf(value) * 240 / (levels[index].length - 1);
  const tiedAtCutoff = ranked.length > 3 && ranked[3].chosen === selected[2].chosen;
  return <div className="space-y-4">
    <label className="flex flex-col items-start gap-2 text-sm font-semibold">Configuration frequency
      <select aria-label="Configuration frequency" value={least ? "least" : "most"} onChange={(e) => { setLeast(e.target.value === "least"); setHighlightedKey(null); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="most">3 most often chosen</option><option value="least">3 least often chosen</option></select>
    </label>
    <p className="text-sm text-slate-600">Counts are pooled across the displayed runs/personas. Each line is a complete product that was actually offered. Ranked by number chosen, not estimated utility or selection rate. More exposure can produce more choices; repeated runs contribute additional observations.</p>
    {profiles.some((p) => !p.observedConfigurations) && <p role="alert" className="text-sm text-amber-800">Some frequency data is unavailable. Restart the backend and refresh before interpreting these results.</p>}
    {tiedAtCutoff && <p className="text-xs text-slate-500">Additional configurations tie at the cutoff. Three examples are shown, with ties ordered alphabetically by their attribute/value representation.</p>}
    {selected.length ? <>
      <div role="group" aria-label="Highlight a configuration" className="flex flex-wrap gap-2">
        {selected.map((row, i) => <button key={row.key} type="button" aria-pressed={activeKey === row.key} onClick={() => toggleHighlight(row.key)} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${activeKey === row.key ? "border-slate-800 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
          <svg width="32" height="12" aria-hidden="true"><line x1="0" x2="32" y1="6" y2="6" stroke={colors[i]} strokeWidth={activeKey === row.key ? 5 : 3} strokeDasharray={i ? `${i*4} 3` : undefined} /></svg>
          Configuration {i+1} / chosen {row.chosen}
        </button>)}
        {activeKey && <button type="button" onClick={() => setHighlightedKey(null)} className="px-3 py-2 text-sm text-indigo-700 underline">Show all lines</button>}
      </div>
      <p className="text-xs text-slate-500">Click a legend entry to highlight its line; click again to clear. Lines represent pooled configurations, not individual personas. The cards below identify the contributing personas or runs.</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 p-3">
        <svg viewBox={`0 0 ${width} 360`} style={{ minWidth: width, height: 360 }} className="w-full" role="img" aria-label={`${least ? "Least" : "Most"} often chosen complete configurations`}>
          {names.map((name, i) => <g key={name}><line x1={x(i)} x2={x(i)} y1="55" y2="295" stroke="#cbd5e1" /><text x={x(i)} y="330" textAnchor="middle" fontSize="12">{name}</text>{levels[i].map((level) => <text key={level} x={x(i)-7} y={y(i, level)-7} textAnchor="end" fontSize="10" fill="#475569">{level}</text>)}</g>)}
          {selected.map((row, i) => <g key={row.key} opacity={activeKey && activeKey !== row.key ? 0.15 : 1}><path d={names.map((name, j) => row.levels[name] === undefined ? "" : `${j === 0 || row.levels[names[j-1]] === undefined ? "M" : "L"}${x(j)},${y(j,row.levels[name])}`).join(" ")} fill="none" stroke={colors[i]} strokeWidth={activeKey === row.key ? 5 : 3} strokeDasharray={i ? `${i*4} 3` : undefined} />{names.map((name,j) => row.levels[name] === undefined ? null : <circle key={name} cx={x(j)} cy={y(j,row.levels[name])} r="5" fill={colors[i]}><title>Configuration {i+1}: {name} = {row.levels[name]}; chosen {row.chosen} / shown {row.shown}</title></circle>)}</g>)}
        </svg>
      </div>
      <p className="text-xs text-slate-500">Axes show categorical levels in alphabetical order. Vertical position does not indicate preference or numeric magnitude.</p>
      <div className="grid gap-3 lg:grid-cols-3">{selected.map((row, i) => <section key={row.key} className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold" style={{ color: colors[i] }}><button type="button" aria-pressed={activeKey === row.key} onClick={() => toggleHighlight(row.key)} className="underline underline-offset-4">Configuration {i+1}</button></h3><p className="mt-1 text-sm">Chosen {row.chosen} / shown {row.shown} ({(100*row.chosen/row.shown).toFixed(1)}%)</p><dl className="mt-3 space-y-1 text-xs">{Object.entries(row.levels).map(([name,value]) => <div key={name} className="flex justify-between gap-3"><dt className="text-slate-500">{name}</dt><dd>{value}</dd></div>)}</dl><div className="mt-3 border-t border-slate-100 pt-3"><p className="text-xs font-semibold text-slate-700">Contributing personas / runs</p><ul className="mt-1 space-y-2 text-xs text-slate-600">{row.contributors.map((source, index) => <li key={`${source.id}-${index}`}><span className="font-medium">{source.name}</span>{source.description ? ` (${source.description})` : ""}: chosen {source.chosen} / shown {source.shown}</li>)}</ul></div></section>)}</div>
    </> : <p className="text-sm text-slate-500">No observed configurations available for this selection.</p>}
  </div>;
}
