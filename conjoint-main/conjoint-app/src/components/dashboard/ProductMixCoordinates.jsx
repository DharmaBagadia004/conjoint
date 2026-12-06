import { useMemo, useState } from "react";
import { getPersonaColor } from "./personaColor";
const normalize = (value) => String(value ?? "");

export default function ProductMixCoordinates({ profiles, attributes, positiveLabel, negativeLabel, summary = "" }) {
  const [showPositive, setShowPositive] = useState(true);
  const [showNegative, setShowNegative] = useState(true);
  const [perPersona, setPerPersona] = useState(false);
  const [contrast, setContrast] = useState(false);
  const [activePersonaId, setActivePersonaId] = useState("");
  const [pinnedPersonaId, setPinnedPersonaId] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [isolated, setIsolated] = useState("");
  const [query, setQuery] = useState("");
  const [layerOverrides, setLayerOverrides] = useState({});

  const personaEntries = useMemo(() => profiles.map((profile) => ({
    profile,
    color: getPersonaColor(profile.sourcePersonaId ?? profile.id),
  })), [profiles]);
  const hasProfile = (id) => profiles.some((profile) => profile.id === id);
  const activeId = (hasProfile(pinnedPersonaId) && pinnedPersonaId) || (hasProfile(activePersonaId) && activePersonaId) || "";
  const isolationId = hasProfile(isolated) ? isolated : "";
  const contrastProfile = profiles.find((profile) => profile.id === activeId);
  const rows = personaEntries.flatMap(({ profile, color }) => [
    ...(showPositive && (isolationId ? isolationId === profile.id : layerOverrides[profile.id]?.positive ?? true) && profile.positive ? [{ ...profile.positive, key: `${profile.id}-positive`, profile, color, type: positiveLabel, dashed: false }] : []),
    ...(showNegative && (isolationId ? isolationId === profile.id : layerOverrides[profile.id]?.negative ?? true) && profile.negative ? [{ ...profile.negative, key: `${profile.id}-negative`, profile, color, type: negativeLabel, dashed: true }] : []),
  ]);
  const matchingRows = rows.filter((row) => !query || `${row.profile.name} ${Object.entries(row.levels || {}).flat().join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const visibleRows = matchingRows.slice(0, 300);
  const names = attributes.map((attribute) => attribute.name);
  const domains = attributes.map((attribute) => {
    const candidates = attribute.rankedLevels?.map((level) => level.name) || attribute.levels?.map((level) => level.name ?? level.value) || [];
    const historicalLevels = profiles.flatMap((profile) => [profile.positive?.levels?.[attribute.name], profile.negative?.levels?.[attribute.name]].filter((level) => level !== undefined));
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return [...new Set([...candidates, ...historicalLevels].map(normalize))].sort(collator.compare);
  });
  const width = Math.max(700, Math.min(1400, names.length * 145));
  const height = 390;
  const top = 34, bottom = 303, left = 92, right = width - 30;
  const x = (index) => names.length <= 1 ? width / 2 : left + index * (right - left) / (names.length - 1);
  const y = (index, value) => domains[index].length <= 1 ? (top + bottom) / 2 : top + domains[index].indexOf(normalize(value)) * (bottom - top) / (domains[index].length - 1);
  const resetView = () => {
    setShowPositive(true);
    setShowNegative(true);
    setPerPersona(false);
    setContrast(false);
    setIsolated("");
    setPinnedPersonaId("");
    setActivePersonaId("");
    setLayerOverrides({});
    setQuery("");
    setDetailsOpen(false);
  };
  const download = () => {
    const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = ["Persona,Profile type,Attribute,Level,Statistic", ...visibleRows.flatMap((row) => Object.entries(row.levels || {}).map(([attribute, level]) => [row.profile.name, row.type, attribute, level, row.stat || ""].map(quote).join(",")))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "product-mix-profiles.csv"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!attributes.length) return <p className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">No compatible attribute levels are available for these profiles.</p>;

  return <div className="analysis-mix-workspace">
    <div className="analysis-mix-toolbar">
      <div className="analysis-mix-title"><strong>PRODUCT MIX</strong><span>{profiles.length} personas · {visibleRows.length} profiles{summary ? ` · ${summary}` : ""}</span></div>
      <label className="analysis-layer"><input type="checkbox" checked={showPositive} onChange={(event) => setShowPositive(event.target.checked)} /><span className="mix-line-swatch" />{positiveLabel}</label>
      <label className="analysis-layer"><input type="checkbox" checked={showNegative} onChange={(event) => setShowNegative(event.target.checked)} /><span className="mix-line-swatch dashed" />{negativeLabel}</label>
      <button type="button" className="analysis-compact-button" aria-expanded={perPersona} aria-controls={perPersona ? "analysis-persona-layers" : undefined} onClick={() => setPerPersona((value) => !value)}>Persona layers</button>
      <label className="analysis-layer"><input type="checkbox" checked={contrast} onChange={(event) => setContrast(event.target.checked)} />Contrast</label>
      <input className="analysis-mix-search" aria-label="Filter personas or product levels" placeholder="Filter profiles" value={query} onChange={(event) => setQuery(event.target.value)} />
      <button type="button" className="analysis-compact-button" onClick={download}>Export CSV</button>
      <button type="button" className="analysis-compact-button" aria-expanded={detailsOpen} aria-controls={detailsOpen ? "analysis-mix-details" : undefined} onClick={() => setDetailsOpen((value) => !value)}>{detailsOpen ? "Hide details" : "Details"}</button>
      <button type="button" className="analysis-compact-button" onClick={resetView}>Reset view</button>
    </div>

    {perPersona && <div id="analysis-persona-layers" className="analysis-persona-layers">{personaEntries.map(({ profile, color }) => <div className="analysis-persona-layer-row" key={profile.id} onMouseEnter={() => setActivePersonaId(profile.id)} onMouseLeave={() => setActivePersonaId("")}>
      <button type="button" className="analysis-persona-name" onClick={() => setPinnedPersonaId(pinnedPersonaId === profile.id ? "" : profile.id)} onDoubleClick={() => setIsolated(isolated === profile.id ? "" : profile.id)}><span className="persona-dot" style={{ backgroundColor: color }} />{profile.name}<span className="text-slate-400">{isolated === profile.id ? "· isolated" : "· click to highlight, double-click to isolate"}</span></button>
      <label><input type="checkbox" checked={layerOverrides[profile.id]?.positive ?? true} onChange={(event) => setLayerOverrides((current) => ({ ...current, [profile.id]: { ...current[profile.id], positive: event.target.checked } }))} /> {positiveLabel}</label>
      <label><input type="checkbox" checked={layerOverrides[profile.id]?.negative ?? true} onChange={(event) => setLayerOverrides((current) => ({ ...current, [profile.id]: { ...current[profile.id], negative: event.target.checked } }))} /> {negativeLabel}</label>
    </div>)}</div>}

    <div className="analysis-mix-legend" aria-label="Chart legend">
      {personaEntries.map(({ profile, color }) => <button key={profile.id} type="button" aria-pressed={pinnedPersonaId === profile.id} onMouseEnter={() => setActivePersonaId(profile.id)} onMouseLeave={() => setActivePersonaId("")} onClick={() => setPinnedPersonaId(pinnedPersonaId === profile.id ? "" : profile.id)}><span className="persona-dot" style={{ backgroundColor: color }} />{profile.name}</button>)}
      <span className="analysis-line-key"><i />{positiveLabel}</span><span className="analysis-line-key"><i className="dashed" />{negativeLabel}</span>
      <span className="analysis-mix-hint">Hover to highlight; click a persona to pin it.</span>
    </div>

    {visibleRows.length ? <div className="analysis-mix-chart" tabIndex={0} role="region" aria-label="Parallel coordinates product mix chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${positiveLabel} and ${negativeLabel} product configurations by persona`}>
        {names.map((name, index) => <g key={`${name}-${index}`}>
          <line x1={x(index)} x2={x(index)} y1={top} y2={bottom} stroke="#cbd5e1" />
          {domains[index].map((level) => <text key={level} x={x(index) - 8} y={y(index, level) + 3} textAnchor="end" fontSize="10" fill="#475569"><title>{name}: {level}</title>{level.length > 22 ? `${level.slice(0, 19)}…` : level}</text>)}
          <text x={x(index)} y="330" textAnchor="middle" fontSize="12" fontWeight="700" fill="#0f172a">{name.length > 21 ? `${name.slice(0, 18)}…` : name}</text>
        </g>)}
        {[...visibleRows].sort((leftRow, rightRow) => Number(Boolean(activeId) && activeId === leftRow.profile.id) - Number(Boolean(activeId) && activeId === rightRow.profile.id)).map((row) => {
          const signature = JSON.stringify(names.map((name) => row.levels?.[name] ?? null));
          const matches = visibleRows.filter((candidate) => JSON.stringify(names.map((name) => candidate.levels?.[name] ?? null)) === signature);
          const points = names.map((name, index) => row.levels?.[name] === undefined ? null : { x: x(index), y: y(index, row.levels[name]), name, value: row.levels[name] });
          const focused = !activeId || activeId === row.profile.id;
          return <g key={row.key} opacity={focused ? 0.9 : 0.1} onMouseEnter={() => setActivePersonaId(row.profile.id)} onMouseLeave={() => setActivePersonaId("")} onClick={() => setPinnedPersonaId(pinnedPersonaId === row.profile.id ? "" : row.profile.id)} style={{ cursor: "pointer" }}>
            <path d={points.map((point, index) => point ? `${index === 0 || !points[index - 1] ? "M" : "L"}${point.x},${point.y}` : "").join(" ")} fill="none" stroke={row.color} strokeWidth={focused && activeId ? 4 : 2.4} strokeDasharray={row.dashed ? "7 5" : undefined} strokeLinecap="round"><title>{matches.map((candidate) => `${candidate.profile.name} · ${candidate.type}`).join("; ")}{row.stat ? ` · ${row.stat}` : ""}</title></path>
              {points.filter(Boolean).map((point) => <circle key={point.name} cx={point.x} cy={point.y} r={activeId === row.profile.id ? 3 : 1.8} fill={row.color}><title>{row.profile.name} · {row.type}: {point.name} = {point.value}{row.stat ? ` · ${row.stat}` : ""}</title></circle>)}
          </g>;
        })}
      </svg>
    </div> : <p className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-600">No profiles match. Turn a layer back on, reset the view, or change the filter.</p>}
    <div className="analysis-mix-footer"><span>Categories are evenly spaced; spacing does not imply preference. Least chosen is selected from configurations that were shown.{matchingRows.length > visibleRows.length ? ` Showing 300 of ${matchingRows.length} matching lines.` : ""}</span>{isolationId && <button type="button" onClick={() => setIsolated("")}>Show all personas</button>}</div>

    {contrast && contrastProfile && <div className="analysis-contrast-table"><strong>{contrastProfile.name} · {positiveLabel} vs {negativeLabel}</strong>
      {contrastProfile.positive?.stat && <p>{positiveLabel}: {contrastProfile.positive.stat}{contrastProfile.negative?.stat ? ` · ${negativeLabel}: ${contrastProfile.negative.stat}` : ""}{Number.isFinite(contrastProfile.positive.choiceRate) && Number.isFinite(contrastProfile.negative?.choiceRate) ? ` · choice-rate difference: ${(contrastProfile.positive.choiceRate - contrastProfile.negative.choiceRate).toFixed(1)} percentage points` : ""}</p>}
      <div className="overflow-x-auto"><table><thead><tr><th>Attribute</th><th>{positiveLabel}</th><th>{negativeLabel}</th><th>Difference</th></tr></thead><tbody>{names.map((name) => {
      const preferred = contrastProfile.positive?.levels?.[name], disliked = contrastProfile.negative?.levels?.[name];
      return <tr key={name}><th>{name}</th><td>{preferred ?? "—"}</td><td>{disliked ?? "—"}</td><td>{preferred === disliked ? "Same" : "Different"}</td></tr>;
    })}</tbody></table></div></div>}

    {detailsOpen && <div id="analysis-mix-details" className="analysis-mix-details">{visibleRows.map((row) => <article key={row.key}><header><span className="persona-dot" style={{ backgroundColor: row.color }} />{row.profile.name} · {row.type}</header><dl>{names.map((name) => <div key={name}><dt>{name}</dt><dd>{row.levels?.[name] ?? "—"}</dd></div>)}</dl>{row.stat && <p>{row.stat}</p>}</article>)}</div>}
  </div>;
}
