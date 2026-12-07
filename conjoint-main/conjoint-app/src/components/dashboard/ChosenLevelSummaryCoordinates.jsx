import { useMemo, useState } from "react";
import { summarizeChosenLevels } from "./observedConfigurationUtils";
import { getPersonaColor } from "./personaColor";

const percent = (value) => `${(value * 100).toFixed(1)}%`;
const shorten = (value) => value.length > 17 ? `${value.slice(0, 15)}...` : value;

export default function ChosenLevelSummaryCoordinates({ statistics, layers, profiles, attributes }) {
  const [showRuns, setShowRuns] = useState(true);
  const [highlightedId, setHighlightedId] = useState("");
  const runLines = useMemo(() => profiles.map((profile) => {
    const shares = new Map(summarizeChosenLevels([profile], attributes).map((row) => [JSON.stringify([row.attribute, row.level]), row.share]));
    return { id: profile.id, label: `${profile.name}${profile.description ? ` / ${profile.description}` : ""}`, color: getPersonaColor(profile.sourcePersonaId ?? profile.id),
      values: statistics.map((row) => shares.get(JSON.stringify([row.attribute, row.level])) ?? null) };
  }), [profiles, attributes, statistics]);
  const activeId = runLines.some((line) => line.id === highlightedId) ? highlightedId : "";
  const width = Math.max(280, 152 + Math.max(0, statistics.length - 1) * 120);
  const height = 370;
  const top = 44, bottom = 270;
  const x = (index) => statistics.length <= 1 ? width / 2 : 76 + index * 120;
  const y = (value) => bottom - value * (bottom - top);
  const band = (row) => ({ low: Math.max(0, row.mean - row.sd), high: Math.min(1, row.mean + row.sd) });
  return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
    <h3 className="text-sm font-semibold text-slate-900">Individual runs and chosen-level statistics</h3>
    <p className="text-xs text-slate-500">Each colored line is one selected result. Each axis is an attribute and level; height shows its share of chosen products (0-100%). Mean is black, median is purple dashed, and shading shows mean plus/minus one sample SD, clipped to 0-100%. Results receive equal weight. These lines summarize selection frequencies, not a complete product configuration.</p>
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={showRuns} onChange={(event) => setShowRuns(event.target.checked)} />Individual run lines</label>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Highlight individual run shares">
      {runLines.map((line) => <button key={line.id} type="button" aria-pressed={activeId === line.id} onClick={() => setHighlightedId(activeId === line.id ? "" : line.id)} className={`rounded-full border px-3 py-1 text-xs ${activeId === line.id ? "border-slate-900 bg-slate-100" : "border-slate-300"}`}><span style={{ color: line.color }}>&#9679;</span> {line.label}</button>)}
    </div>
    {!statistics.some((row) => row.n > 0) ? <p className="text-sm text-slate-600">Choose results with recorded choices to display summary statistics.</p> : <>
      {layers.sd && !statistics.some((row) => row.sd !== null) && <p role="status" className="text-sm text-slate-600">Standard deviation requires at least two results with choices for an attribute.</p>}
      <div className="overflow-x-auto" role="region" tabIndex={0} aria-label="Chosen-level summary parallel coordinates">
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width, minWidth: width, height, maxWidth: "none" }} role="img" aria-label="Individual runs with mean, median and standard deviation of chosen-level shares">
          {layers.sd && statistics.map((row, index) => {
            if (row.sd === null) return null;
            const current = band(row), next = statistics[index + 1];
            return <g key={JSON.stringify([row.attribute, row.level])}>
              {next?.sd != null && <polygon data-statistic="sd-band" fill="#64748b" fillOpacity="0.2" points={`${x(index)},${y(current.high)} ${x(index+1)},${y(band(next).high)} ${x(index+1)},${y(band(next).low)} ${x(index)},${y(current.low)}`} />}
              <line data-statistic="sd" x1={x(index)} x2={x(index)} y1={y(current.high)} y2={y(current.low)} stroke="#64748b" strokeWidth="9" strokeOpacity="0.4"><title>{row.attribute} / {row.level}: SD {(row.sd * 100).toFixed(2)} percentage points; n={row.n}</title></line>
            </g>;
          })}
          {statistics.map((row, index) => <g key={JSON.stringify([row.attribute, row.level])}>
            <line x1={x(index)} x2={x(index)} y1={top} y2={bottom} stroke="#94a3b8" />
            {[0, 0.25, 0.5, 0.75, 1].map((value) => <text key={value} x={x(index)-7} y={y(value)+4} textAnchor="end" fontSize="10" fill="#475569">{percent(value)}</text>)}
            <text x={x(index)} y={bottom+25} textAnchor="middle" fontSize="11" fontWeight="600"><title>{row.attribute}</title>{shorten(row.attribute)}</text>
            <text x={x(index)} y={bottom+43} textAnchor="middle" fontSize="11"><title>{row.level}</title>{shorten(row.level)}</text>
            <text x={x(index)} y={bottom+60} textAnchor="middle" fontSize="10" fill="#64748b">n={row.n}</text>
          </g>)}
          {showRuns && [...runLines].sort((a, b) => Number(a.id === activeId) - Number(b.id === activeId)).map((line) => <g key={line.id} opacity={activeId && activeId !== line.id ? 0.1 : activeId ? 1 : 0.45}>
            <path data-run-id={line.id} d={line.values.map((value, index) => value === null ? "" : `${index === 0 || line.values[index-1] === null ? "M" : "L"}${x(index)},${y(value)}`).join(" ")} fill="none" stroke={line.color} strokeWidth={activeId === line.id ? 3 : 1.5}><title>{line.label}</title></path>
            {line.values.map((value, index) => value === null ? null : <circle key={index} cx={x(index)} cy={y(value)} r={activeId === line.id ? 4 : 2} fill={line.color}><title>{line.label}: {statistics[index].attribute} / {statistics[index].level}: {percent(value)}</title></circle>)}
          </g>)}
          {["mean", "median"].filter((key) => layers[key]).map((key) => <g key={key}>
            <path data-statistic={key} d={statistics.map((row, index) => row[key] === null ? "" : `${index === 0 || statistics[index-1][key] === null ? "M" : "L"}${x(index)},${y(row[key])}`).join(" ")} fill="none" stroke={key === "mean" ? "#0f172a" : "#7e22ce"} strokeWidth="3" strokeDasharray={key === "median" ? "6 4" : undefined} />
            {statistics.map((row, index) => row[key] === null ? null : <circle key={JSON.stringify([row.attribute,row.level])} cx={x(index)} cy={y(row[key])} r="4" fill={key === "mean" ? "#0f172a" : "#7e22ce"} stroke="white"><title>{key}: {row.attribute} / {row.level} {percent(row[key])}; n={row.n}</title></circle>)}
          </g>)}
        </svg>
      </div>
    </>}
  </section>;
}
