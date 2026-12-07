import { useMemo, useState } from "react";
import { rankObservedConfigurations, summarizeChosenLevels } from "./observedConfigurationUtils";
import ProductMixCoordinates from "./ProductMixCoordinates";
import ChosenLevelSummaryCoordinates from "./ChosenLevelSummaryCoordinates";

function poolPersonaRuns(profiles) {
  const groups = new Map();
  profiles.forEach((profile) => {
    const id = String(profile.sourcePersonaId ?? profile.id);
    const group = groups.get(id) ?? { ...profile, id: `persona-${id}`, sourcePersonaId: id, observedConfigurations: [], runCount: 0 };
    group.runCount += 1;
    const byKey = new Map(group.observedConfigurations.map((row) => [JSON.stringify(Object.entries(row.levels).sort(([a], [b]) => a.localeCompare(b))), row]));
    (profile.observedConfigurations || []).forEach((row) => {
      const key = JSON.stringify(Object.entries(row.levels).sort(([a], [b]) => a.localeCompare(b)));
      const existing = byKey.get(key);
      if (existing) { existing.chosen += row.chosen; existing.shown += row.shown; }
      else { const combined = { ...row }; group.observedConfigurations.push(combined); byKey.set(key, combined); }
    });
    groups.set(id, group);
  });
  return [...groups.values()].map((profile) => ({ ...profile, description: `${profile.runCount} runs pooled` }));
}

export default function ObservedConfigurations({ profiles, attributes = [], groupByPersona = false, compact = false, showStatistics = false, includeChosen = false, summaryLayers, onSummaryLayersChange }) {
  const [localLayers, setLocalLayers] = useState({ mean: false, median: false, sd: false });
  const layers = summaryLayers ?? localLayers;
  const updateLayers = onSummaryLayersChange ?? setLocalLayers;
  const statistics = useMemo(() => summarizeChosenLevels(profiles, attributes), [profiles, attributes]);
  const statColumns = [["mean", "Mean share"], ["median", "Median share"], ["sd", "SD (percentage points)"]].filter(([key]) => layers[key]);
  const chartProfiles = useMemo(() => {
    const source = groupByPersona ? poolPersonaRuns(profiles) : profiles;
    return source.map((profile) => {
      const most = rankObservedConfigurations([profile]).slice(0, 1)[0];
      const least = rankObservedConfigurations([profile], true).slice(0, 1)[0];
      const format = (row) => row ? ({
        levels: row.levels,
        stat: `Chosen ${row.chosen} of ${row.shown} shown (${row.shown ? (100 * row.chosen / row.shown).toFixed(1) : "0.0"}%)`,
        choiceRate: row.shown ? (100 * row.chosen / row.shown) : 0,
      }) : null;
      return { ...profile, name: String(profile.id).startsWith("run-") && profile.description ? `${profile.name} / ${profile.description}` : profile.name, positive: format(most), negative: format(least), chosenConfigurations: rankObservedConfigurations([profile]).map(format) };
    });
  }, [profiles, groupByPersona]);

  if (profiles.some((profile) => !profile.observedConfigurations)) return <p role="alert" className="text-sm text-amber-800">Observed configuration frequencies are unavailable for some results.</p>;
  return <>
    {showStatistics && <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <legend className="px-1 text-sm font-semibold text-slate-800">Summary statistics</legend>
      <div className="flex flex-wrap gap-4">{[["mean", "Mean"], ["median", "Median"], ["sd", "Standard deviation"]].map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={layers[key]} onChange={(event) => updateLayers((current) => ({ ...current, [key]: event.target.checked }))} />{label}
      </label>)}</div>
      <p className="mt-2 text-xs text-slate-500">Select statistics to draw in the summary parallel-coordinates chart and show in the table below. These summarize each level's selection share across the selected results; categorical levels themselves are not averaged. Selections are retained when switching between percentage and level chosen.</p>
    </fieldset>}
    {showStatistics && <ChosenLevelSummaryCoordinates statistics={statistics} layers={layers} profiles={profiles} attributes={attributes} />}
    <ProductMixCoordinates includeChosen={includeChosen} compact={compact} profiles={chartProfiles} attributes={attributes} positiveLabel="Most chosen" negativeLabel="Least chosen" summary="observed choices" />
    {showStatistics && <section className="rounded-xl border border-slate-200 bg-white p-3">
      <h3 className="text-sm font-semibold text-slate-900">Chosen-level descriptive statistics</h3>
      <p className="mt-1 text-xs text-slate-500">Counts include all chosen configurations in the selected results, including those outside the most/least chosen lines. Overall share weights by number of choices. Mean, median, and sample SD summarize per-result shares with each result weighted equally; SD requires two results. Results with no choices for an attribute are excluded. Combined mode describes pooled results, not individual runs.</p>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs">
        <thead><tr>{["Attribute", "Level", "Chosen count", "Overall share", "Results (n)", ...statColumns.map(([, label]) => label)].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
        <tbody>{statistics.map((row) => <tr key={JSON.stringify([row.attribute, row.level])} className="border-t border-slate-100">
          <th scope="row" className="p-2 font-medium">{row.attribute}</th><td className="p-2">{row.level}</td><td className="p-2">{row.chosen}</td>
          <td className="p-2">{row.share === null ? "N/A" : `${(row.share * 100).toFixed(2)}%`}</td><td className="p-2">{row.n}</td>
          {statColumns.map(([key]) => <td key={key} className="p-2">{row[key] === null ? "N/A" : `${(row[key] * 100).toFixed(2)}${key === "sd" ? "" : "%"}`}</td>)}
        </tr>)}</tbody>
      </table></div>
      {!profiles.length && <p className="mt-2 text-sm text-slate-500">Choose results above to see chosen-level statistics.</p>}
    </section>}
  </>;
}
