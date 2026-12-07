import ObservedConfigurations from "./ObservedConfigurations";
import { summarizeAttributes } from "./summaryStatistics";
import { getRunColorMap, selectPersonaRuns } from "./runComparisonUtils";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { consolidatePreferences, rankAttributes, rankPersonasByAttribute } from "./rankingUtils";
import UtilityExportButton from "./UtilityExportButton";
import ProductMixCoordinates from "./ProductMixCoordinates";

const percent = (value) => `${(value * 100).toFixed(1)}%`;
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function LevelExtremes({ levels, scoreKey = "utility" }) {
  if (!levels.length) return <p className="text-xs text-slate-500">No levels available</p>;
  const best = levels[0][scoreKey];
  const worst = levels[levels.length - 1][scoreKey];
  if (Math.abs(best - worst) < 1e-10) return <p className="text-xs text-slate-500">All levels equally preferred</p>;
  return (
    <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
      <div className="rounded-lg bg-emerald-50 p-3 text-emerald-900"><span className="block font-medium text-emerald-700">Most preferred</span>{levels.filter((l) => Math.abs(l[scoreKey] - best) < 1e-10).map((l) => l.name).join(" / ")}</div>
      <div className="rounded-lg bg-rose-50 p-3 text-rose-900"><span className="block font-medium text-rose-700">Least preferred</span>{levels.filter((l) => Math.abs(l[scoreKey] - worst) < 1e-10).map((l) => l.name).join(" / ")}</div>
    </div>
  );
}

function ImportanceCard({ attribute, color = "#059669", consolidated = false }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">#{attribute.rank}</span>
        <h3 className="flex-1 text-sm font-semibold text-slate-800">{attribute.name}</h3>
        <span className="text-sm font-semibold tabular-nums text-slate-800">{percent(attribute.importance)}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: percent(attribute.importance), background: color }} /></div>
      <LevelExtremes levels={attribute.rankedLevels} scoreKey={consolidated ? "score" : "utility"} />
    </div>
  );
}

function PersonaHighlights({ personas }) {
  const persona = personas[0];
  if (!persona) return null;
  const attributes = rankAttributes(persona);
  const top = attributes.filter((a) => a.rank <= 3);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-slate-900">What matters to {persona.name}?</h2><p className="mt-1 text-sm text-slate-500">Top three attribute ranks, with the most and least preferred levels. Ties are included.</p></div>
      </div>
      <div className="grid gap-3 xl:grid-cols-3">{top.map((a) => <ImportanceCard key={a.id} attribute={a} />)}</div>
      <div className="rounded-xl bg-slate-50 p-5">
        <h3 className="mb-4 text-sm font-semibold text-slate-800">Full attribute ranking</h3>
        <div className="space-y-4">{attributes.map((a) => (
          <div key={a.id} className="grid grid-cols-[minmax(100px,1fr)_2fr_55px] items-center gap-3 text-sm">
            <span className="text-slate-600">#{a.rank} {a.name}</span>
            <div className="h-5 rounded bg-slate-200"><div className="h-full rounded bg-emerald-600" style={{ width: `${attributes[0].importance ? a.importance / attributes[0].importance * 100 : 0}%` }} /></div>
            <span className="text-right tabular-nums text-slate-700">{percent(a.importance)}</span>
          </div>
        ))}</div>
      </div>
    </div>
  );
}

function ProductView({ personas }) {
  const attributes = consolidatePreferences(personas);
  const bottom = rankItemsAscending(attributes);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-slate-900">Product priorities</h2><p className="mt-1 text-sm text-slate-500">Consolidated across {personas.length} selected {personas.length === 1 ? "persona" : "personas"}, each weighted equally.</p></div>
        <UtilityExportButton label="Export priorities" filename="product-priorities.csv" rows={[["Attribute", "Importance rank", "Mean importance", "Level", "Relative preference (0-100)"], ...attributes.flatMap((a) => a.rankedLevels.map((l) => [a.name, a.rank, a.importance, l.name, l.score]))]} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3"><h3 className="text-sm font-semibold text-emerald-800">Top 3 attribute ranks</h3>{attributes.filter((a) => a.rank <= 3).map((a) => <ImportanceCard key={a.id} attribute={a} consolidated />)}</div>
        <div className="space-y-3"><h3 className="text-sm font-semibold text-slate-600">Bottom 3 attribute ranks</h3>{bottom.filter((a) => a.bottomRank <= 3).map((a) => <ImportanceCard key={a.id} attribute={a} consolidated color="#64748b" />)}</div>
      </div>
      <p className="text-xs leading-5 text-slate-500">Attributes are ranked by mean importance; lower importance does not mean disliked. Level preferences are scaled from 0 (least) to 100 (most) within each attribute and persona, then averaged. A flat preference receives 50. These scores are not purchase probabilities. Ties are included; top and bottom groups can overlap in small studies.</p>
    </div>
  );
}

function rankItemsAscending(attributes) {
  const sorted = [...attributes].sort((a, b) => a.importance - b.importance || a.name.localeCompare(b.name));
  return sorted.map((a) => ({ ...a, bottomRank: sorted.findIndex((b) => Math.abs(a.importance - b.importance) < 1e-10) + 1 }));
}

function ParallelCoordinates({ personas, personasByModel = {}, surveyId, runs = [], personaDefinitions = [], modelOptions = [], initialModelId = "" }) {
  const [highlightedId, setHighlightedId] = useState("");
  const [featureView, setFeatureView] = useState("observed");
  const [importanceDisplay, setImportanceDisplay] = useState("percentage");
  const [summaryLayers, setSummaryLayers] = useState({ mean: false, median: false, sd: false });
  const [chartScalePercent, setChartScalePercent] = useState(45);
  const [selectedAttributeIds, setSelectedAttributeIds] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [comparisonMode, setComparisonMode] = useState("personas");
  const [personaRunView, setPersonaRunView] = useState("combined");
  const [selectedPersonaRunIds, setSelectedPersonaRunIds] = useState([]);
  const [runPickerOpen, setRunPickerOpen] = useState(false);
  const runPickerRef = useRef(null);
  const [comparisonModelId, setComparisonModelId] = useState("");
  const [comparisonPersonaId, setComparisonPersonaId] = useState("");
  const [runResult, setRunResult] = useState(null);
  const [personaRunResult, setPersonaRunResult] = useState(null);

  const personaOptions = useMemo(() => personas.map((persona) => ({ id: persona.sourcePersonaId, name: persona.name })), [personas]);
  const effectiveModelId = comparisonModelId && comparisonModelId !== "__all__"
    ? comparisonModelId : (initialModelId && initialModelId !== "synthetic" ? initialModelId : modelOptions.find((model) => model.id !== "synthetic")?.id || "");
  const modelPersonas = personasByModel[effectiveModelId] || personas;
  const attributePersonas = modelPersonas.length ? modelPersonas : personas;
  const allAttributes = useMemo(() => consolidatePreferences(attributePersonas), [attributePersonas]);
  const includeAllModels = comparisonMode === "runs" && comparisonModelId === "__all__";
  const eligibleRuns = includeAllModels ? runs : runs.filter((run) => run.model_id === effectiveModelId);
  const selectedPersonaIds = new Set(personas.map((persona) => String(persona.sourcePersonaId)));
  const selectablePersonaRuns = eligibleRuns.filter((run) => selectedPersonaIds.has(String(run.persona_id)));
  const effectivePersonaId = personaOptions.some((persona) => String(persona.id) === comparisonPersonaId)
    ? comparisonPersonaId : String(personaOptions[0]?.id || "");
  const runRequestKey = JSON.stringify([surveyId, effectivePersonaId, eligibleRuns.map((run) => run.id), allAttributes.map((a) => a.id)]);
  const runProfilesLoading = comparisonMode === "runs" && runResult?.key !== runRequestKey;
  const runProfiles = !runProfilesLoading && runResult?.key === runRequestKey ? runResult.profiles : [];
  const failedRunIds = !runProfilesLoading && runResult?.key === runRequestKey ? runResult.failedIds : [];
  useEffect(() => {
    if (!runPickerOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!runPickerRef.current?.contains(event.target)) setRunPickerOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setRunPickerOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [runPickerOpen]);
  const visibleAttributeIds = selectedAttributeIds ?? allAttributes.map((attribute) => attribute.id);
  const attributes = allAttributes.filter((attribute) => visibleAttributeIds.includes(attribute.id));
  const width = Math.max(280, 152 + Math.max(0, attributes.length - 1) * 120);
  const height = 420;
  const plotTop = 48;
  const plotBottom = height - 92;
  const x = (index) => attributes.length === 1 ? width / 2 : 76 + index * (width - 152) / (attributes.length - 1);

  useEffect(() => {
    if (comparisonMode !== "runs" || !surveyId || !effectivePersonaId) return undefined;
    let active = true;
    const personaRuns = runs.filter((run) => String(run.persona_id) === effectivePersonaId && (includeAllModels || run.model_id === effectiveModelId));
    Promise.allSettled(personaRuns.map(async (run) => {
      const { data } = await axios.get(`${API_URL}/conjoint-surveys/${surveyId}/estimate`, {
        params: { source: "llm", persona_id: run.persona_id, model_id: run.model_id, run_id: run.id },
      });
      return { observedConfigurations: data.observed_configurations, configurations: data.configurations, sourcePersonaId: run.persona_id, modelId: run.model_id, id: `run-${run.id}`, name: `Run #${run.id}`,
        description: `${run.model_label || run.model_id} / ${data.tasks_analyzed} tasks`,
        attributes: allAttributes.filter((attribute) => Number.isFinite(data.importance?.[attribute.name]))
          .map((attribute) => ({ ...attribute, importance: data.importance[attribute.name] / 100 })) };
    })).then((results) => {
      if (active) setRunResult({ key: runRequestKey,
        profiles: results.filter((result) => result.status === "fulfilled").map((result) => result.value),
        failedIds: results.flatMap((result, index) => result.status === "rejected" ? [personaRuns[index].id] : []),
      });
    });
    return () => { active = false; };
  }, [comparisonMode, surveyId, effectivePersonaId, runs, includeAllModels, effectiveModelId, allAttributes, runRequestKey]);

  const personaRuns = selectPersonaRuns(runs, personaOptions, effectiveModelId, personaRunView, selectedPersonaRunIds);
  const personaRunKey = JSON.stringify([surveyId, effectiveModelId, personaRunView, personaRuns.map(({ run }) => run.id), allAttributes.map((attribute) => attribute.id)]);
  const personaProfilesLoading = comparisonMode === "personas" && personaRunView !== "combined" && personaRunResult?.key !== personaRunKey;
  const personaProfiles = personaRunResult?.key === personaRunKey ? personaRunResult.profiles : [];
  const failedPersonaRunIds = personaRunResult?.key === personaRunKey ? personaRunResult.failedIds : [];

  useEffect(() => {
    if (comparisonMode !== "personas" || personaRunView === "combined" || !surveyId) return undefined;
    let active = true;
    const selectedRuns = selectPersonaRuns(runs, personaOptions, effectiveModelId, personaRunView, selectedPersonaRunIds);
    Promise.allSettled(selectedRuns.map(async ({ persona, run }) => {
      const { data } = await axios.get(`${API_URL}/conjoint-surveys/${surveyId}/estimate`, {
        params: { source: "llm", persona_id: run.persona_id, model_id: run.model_id, run_id: run.id },
      });
      return { observedConfigurations: data.observed_configurations, configurations: data.configurations, sourcePersonaId: run.persona_id, modelId: run.model_id, id: `run-${run.id}`, name: persona.name, description: `Run #${run.id}`,
        attributes: allAttributes.filter((attribute) => Number.isFinite(data.importance?.[attribute.name]))
          .map((attribute) => ({ ...attribute, importance: data.importance[attribute.name] / 100 })) };
    })).then((results) => {
      if (active) setPersonaRunResult({ key: personaRunKey,
        profiles: results.filter((result) => result.status === "fulfilled").map((result) => result.value),
        failedIds: results.flatMap((result, index) => result.status === "rejected" ? [selectedRuns[index].run.id] : []),
      });
    });
    return () => { active = false; };
  }, [comparisonMode, personaRunView, selectedPersonaRunIds, surveyId, effectiveModelId, runs, allAttributes, personaOptions, personaRunKey]);

  const [anchorRunId, setAnchorRunId] = useState("");
  const [questionResult, setQuestionResult] = useState(null);
  const anchorRun = runs.find((run) => String(run.id) === anchorRunId && run.model_id === effectiveModelId);
  const matchingRuns = (() => {
    if (!anchorRun?.question_set_id) return [];
    return personaDefinitions.flatMap((persona) => {
      const candidates = runs.filter((run) => run.persona_id === persona.id && run.model_id === effectiveModelId && run.question_set_id === anchorRun.question_set_id);
      const run = persona.id === anchorRun.persona_id ? anchorRun : candidates.sort((a, b) => b.id - a.id)[0];
      return run ? [{ run, persona }] : [];
    });
  })();
  const matchingRunsJson = JSON.stringify(matchingRuns);
  const questionKey = JSON.stringify([surveyId, effectiveModelId, anchorRunId, matchingRuns.map(({ run }) => run.id)]);
  useEffect(() => {
    if (comparisonMode !== "questions") return undefined;
    let active = true;
    Promise.allSettled(JSON.parse(matchingRunsJson).map(async ({ run, persona }) => {
      const { data } = await axios.get(`${API_URL}/conjoint-surveys/${surveyId}/estimate`, { params: { source: "llm", persona_id: persona.id, model_id: run.model_id, run_id: run.id } });
      return { observedConfigurations: data.observed_configurations, configurations: data.configurations, sourcePersonaId: run.persona_id, modelId: run.model_id, id: `run-${run.id}`, name: persona.name, description: `Run #${run.id}`,
        attributes: allAttributes.filter((a) => Number.isFinite(data.importance?.[a.name])).map((a) => ({ ...a, importance: data.importance[a.name] / 100 })) };
    })).then((results) => { if (active) setQuestionResult({ key: questionKey, profiles: results.filter((r) => r.status === "fulfilled").map((r) => r.value), failed: results.filter((r) => r.status === "rejected").length }); });
    return () => { active = false; };
  }, [comparisonMode, matchingRunsJson, surveyId, allAttributes, questionKey]);
  const chartPersonas = comparisonMode === "questions" ? (questionResult?.key === questionKey ? questionResult.profiles : []) : comparisonMode === "personas"
    ? (personaRunView === "combined" ? modelPersonas.filter((persona) => personas.some((selected) => selected.id === persona.id)) : personaProfiles)
    : runProfiles;
  const colorProfiles = chartPersonas.map((profile) => ({ ...profile, modelId: profile.modelId ?? effectiveModelId }));
  const colors = getRunColorMap(colorProfiles, runs.map((run) => ({ sourcePersonaId: run.persona_id, modelId: run.model_id })));
  const statistics = summarizeAttributes(attributes, chartPersonas);
  const renderedChartPersonas = chartPersonas.slice(0, 150);
  const bandMax = summaryLayers.sd ? Math.max(0, ...statistics.filter((s) => s.sd !== null).map((s) => Math.min(1, s.mean + s.sd))) : 0;
  const chartMax = Math.max(bandMax, 0, ...chartPersonas.flatMap((profile) => profile.attributes.map((attribute) => attribute.importance || 0)));
  const chartScale = Math.max(chartScalePercent / 100, Math.ceil(chartMax * 20) / 20);
  const chartStep = chartScale <= 0.2 ? 0.05 : chartScale <= 0.5 ? 0.1 : 0.25;
  const chartTicks = Array.from({ length: Math.ceil(chartScale / chartStep) + 1 }, (_, index) => index * chartStep)
    .filter((value) => value < chartScale - 1e-9).concat(chartScale);
  const chartY = (value) => plotBottom - (value / chartScale) * (plotBottom - plotTop);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-slate-900">Parallel coordinates</h2><p className="mt-1 text-sm text-slate-600">Compare persona feature importance and identify each profile’s strongest and weakest attributes. Scale: 0–{percent(chartScale)}.</p></div>
        <div className="relative">
          <button type="button" aria-expanded={settingsOpen} aria-controls="parallel-chart-settings" onClick={() => setSettingsOpen((open) => !open)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <span aria-hidden="true">⚙</span> Chart settings <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{attributes.length}/{allAttributes.length}</span>
          </button>
          {settingsOpen && <div id="parallel-chart-settings" className="absolute right-0 z-20 mt-2 w-[min(22rem,calc(100vw-3rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">Chart settings</h3><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close chart settings" className="rounded p-1 text-slate-500 hover:bg-slate-100">×</button></div>
            <label className="mt-4 block text-xs font-semibold text-slate-700">Percentage scale <span className="font-normal text-slate-500">0–{chartScalePercent}%</span>
              <input aria-label="Parallel coordinates percentage scale" type="range" min="5" max="100" step="5" value={chartScalePercent} onChange={(event) => setChartScalePercent(Number(event.target.value))} className="mt-3 w-full accent-indigo-600" />
              <span className="mt-1 flex justify-between text-[11px] font-normal text-slate-500"><span>5%</span><span>100%</span></span>
            </label>
            <fieldset className="mt-4 border-t border-slate-100 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2"><legend className="text-xs font-semibold text-slate-700">Attributes to compare</legend><button type="button" className="text-xs font-medium text-indigo-700 hover:underline" onClick={() => setSelectedAttributeIds(allAttributes.map((attribute) => attribute.id))}>Select all</button></div>
              <div className="max-h-52 space-y-1 overflow-y-auto">{allAttributes.map((attribute) => <label key={attribute.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={visibleAttributeIds.includes(attribute.id)} onChange={(event) => setSelectedAttributeIds((current) => { const selected = current ?? allAttributes.map((item) => item.id); if (!event.target.checked && selected.length <= 1) return selected; return event.target.checked ? [...selected, attribute.id] : selected.filter((id) => id !== attribute.id); })} className="rounded border-slate-400 text-indigo-600 focus:ring-indigo-500" />{attribute.name}</label>)}</div>
            </fieldset>
          </div>}
        </div>
      </div>
      <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 sm:grid-cols-2 xl:grid-cols-4">
        {<label className="text-xs font-semibold text-slate-700">Compare
          <select aria-label="Parallel comparison type" value={comparisonMode} onChange={(event) => { setComparisonMode(event.target.value); setHighlightedId(""); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="personas">Across selected personas</option><option value="questions">Same question set across personas</option><option value="runs">One persona across runs</option></select>
        </label>}
        <label className="text-xs font-semibold text-slate-700">Model
          <select aria-label="Model for parallel comparison" value={comparisonModelId || effectiveModelId} onChange={(event) => setComparisonModelId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{comparisonMode === "runs" ? <option value="__all__">All models</option> : null}{modelOptions.filter((model) => model.id !== "synthetic").map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}</select>
        </label>
        {comparisonMode === "questions" ? <label className="text-xs font-semibold text-slate-700">Reference run
          <select aria-label="Reference run for all personas" value={anchorRun ? anchorRunId : ""} onChange={(event) => setAnchorRunId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">Select a saved run</option>
            {runs.filter((run) => run.model_id === effectiveModelId).map((run) => <option key={run.id} value={run.id}>Run #{run.id} / {personaDefinitions.find((p) => p.id === run.persona_id)?.name} / {run.tasks} tasks</option>)}
          </select></label> : comparisonMode === "runs" ? <label className="text-xs font-semibold text-slate-700">Persona
          <select aria-label="Persona for run comparison" value={effectivePersonaId} onChange={(event) => setComparisonPersonaId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{personaOptions.map((persona) => <option key={persona.id} value={persona.id}>{persona.name}</option>)}</select>
        </label> : <div className="min-w-0">
          <label className="block text-xs font-semibold text-slate-700">Run set
            <select aria-label="Run set for persona comparison" value={personaRunView === "all" ? "combined" : personaRunView} onChange={(event) => setPersonaRunView(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="combined">Combined results per persona</option><option value="latest">Latest saved run per persona</option><option value="run">Select saved runs</option></select>
          </label>
          <label className="mt-1 flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={comparisonMode === "personas" && personaRunView === "all"} onChange={(event) => { setComparisonMode("personas"); setPersonaRunView(event.target.checked ? "all" : "combined"); }} />Individual runs</label>
        </div>}
        <label className="text-xs font-semibold text-slate-700">Feature
          <select aria-label="Comparison feature" value={featureView} onChange={(event) => setFeatureView(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="observed">Observed product mixes</option><option value="importance">Feature importance</option><option value="estimated">Estimated best / least preferred mixes</option>
          </select>
        </label>
      </div>
      {comparisonMode === "personas" && personaRunView === "run" && <div ref={runPickerRef} className="relative max-w-xl">
        <span className="text-xs font-semibold text-slate-700">Saved runs</span>
        <button type="button" aria-haspopup="listbox" aria-expanded={runPickerOpen} onClick={() => setRunPickerOpen((open) => !open)} className="mt-1 flex w-full items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm text-slate-700 shadow-sm hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500">
          <span className="truncate">{selectedPersonaRunIds.length ? `${selectedPersonaRunIds.length} run${selectedPersonaRunIds.length === 1 ? "" : "s"} selected` : "Select runs to compare"}</span>
          <span aria-hidden="true" className={`shrink-0 text-slate-500 transition-transform ${runPickerOpen ? "rotate-180" : ""}`}>▾</span>
        </button>
        {runPickerOpen && <div role="listbox" aria-label="Saved runs to compare" aria-multiselectable="true" className="absolute left-0 top-full z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {selectablePersonaRuns.map((run) => {
            const selected = selectedPersonaRunIds.includes(String(run.id));
            return <button key={run.id} type="button" role="option" aria-selected={selected} onClick={() => setSelectedPersonaRunIds((current) => selected ? current.filter((id) => id !== String(run.id)) : [...current, String(run.id)])} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${selected ? "bg-emerald-50 text-emerald-900" : "text-slate-700 hover:bg-slate-50"}`}>
              <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white"}`}>{selected ? "✓" : ""}</span>
              <span className="truncate">Run #{run.id} · {personaOptions.find((persona) => String(persona.id) === String(run.persona_id))?.name || "Persona"} · {run.tasks} tasks</span>
            </button>;
          })}
          {!selectablePersonaRuns.length && <p className="p-3 text-sm text-slate-500">No saved runs are available for the selected personas and model.</p>}
        </div>}
      </div>}
      {comparisonMode === "personas" && personaRunView !== "combined" && <div className="space-y-2 text-sm text-slate-600">
        <p>Each line is one saved run for the selected personas and model. Runs are not combined. Different question sets can affect the comparison.</p>
        {personaProfilesLoading ? <p role="status">Loading saved runs...</p> : <>
          <p>{personaProfiles.length} saved runs displayed.</p>
          {failedPersonaRunIds.length > 0 && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">Could not load runs {failedPersonaRunIds.map((id) => `#${id}`).join(", ")}. These runs are excluded; reload to retry. No combined results are substituted.</p>}
          {!personaRuns.length && <p>{personaRunView === "run" ? "Select saved runs above to compare." : "No saved runs found for the selected personas and model."}</p>}
        </>}
      </div>}
      {comparisonMode === "questions" && <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
        <p>The reference run fixes the questions, their order, and A/B positions. All study personas are included when they have a matching run for this model. For repeated matches, the newest run is used; the reference run itself is kept.</p>
        {anchorRun && <p className="mt-2">No matching run: {personaDefinitions.filter((p) => !matchingRuns.some(({ persona }) => persona.id === p.id)).map((p) => p.name).join(", ") || "None"}. Use Reuse run in the survey runner to collect matching responses.</p>}
        {anchorRun && questionResult?.key !== questionKey && <p role="status">Loading matching runs...</p>}
        {questionResult?.key === questionKey && questionResult.failed > 0 && <p role="alert">{questionResult.failed} matching runs could not be loaded. Reload to retry; no combined results are substituted.</p>}
      </div>}
      {comparisonMode === "runs" && <p className="text-sm text-slate-600">Each line is one saved run for the selected persona. Runs are not combined. Different question sets can affect the comparison.</p>}
      {comparisonMode === "runs" && failedRunIds.length > 0 && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Could not load runs {failedRunIds.map((id) => `#${id}`).join(", ")}. These runs are excluded; change the selection or reload to retry.</p>}
      {comparisonMode === "runs" && !runProfilesLoading && runProfiles.length === 1 && <p className="text-sm text-slate-600">Only one run is available. Save another run to compare changes.</p>}
      {comparisonMode === "runs" && runProfilesLoading ? <p role="status" className="text-sm text-slate-500">Loading saved runs…</p> : null}
      {comparisonMode === "runs" && !runProfilesLoading && runProfiles.length === 0 && failedRunIds.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">No saved runs found for this persona and model. Run the persona with this model first.</p> : null}
      {featureView === "importance" && <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <legend className="px-1 text-sm font-semibold text-slate-800">Feature importance display</legend>
        <label className="mb-3 block max-w-sm text-xs font-semibold text-slate-700">Results for both displays
          <select aria-label="Results for feature importance" value={comparisonMode === "personas" ? personaRunView : "scope"} onChange={(event) => {
            setComparisonMode("personas"); setPersonaRunView(event.target.value); setHighlightedId("");
          }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {comparisonMode !== "personas" && <option value="scope" disabled>Current comparison selection</option>}
            <option value="combined">Combined runs per persona</option><option value="all">All individual runs</option><option value="latest">Latest run per persona</option><option value="run">Choose individual runs</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Feature importance display">
          {[["percentage", "Percentage (attribute importance)"], ["levels", "Level chosen"]].map(([value, label]) => <button
            key={value} type="button" aria-pressed={importanceDisplay === value} onClick={() => {
              setImportanceDisplay(value);
              if (value === "levels" && comparisonMode === "personas" && personaRunView === "combined") setPersonaRunView("all");
            }}
            className={`rounded-lg border px-3 py-2 text-sm font-medium ${importanceDisplay === value ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}
          >{label}</button>)}
        </div>
        <p className="mt-2 text-xs text-slate-500">{importanceDisplay === "percentage" ? "Compare attribute importance percentages for the selected results." : "Compare chosen product configurations from each selected run. Most and least chosen remain available as optional layers."}</p>
      </fieldset>}
      {featureView === "importance" && importanceDisplay === "levels" ? <ObservedConfigurations profiles={chartPersonas} attributes={attributes} compact includeChosen showStatistics summaryLayers={summaryLayers} onSummaryLayersChange={setSummaryLayers} /> : featureView === "observed" ? <ObservedConfigurations profiles={chartPersonas} attributes={attributes} /> : featureView !== "importance" ? <>
        {!chartPersonas.length && <p className="text-sm text-slate-500">Select available results above to view configurations.</p>}
        <ProductMixCoordinates
          positiveLabel="Best estimated"
          negativeLabel="Least preferred estimated"
          attributes={attributes}
          summary="utility estimates · not choice probabilities"
          profiles={chartPersonas.map((profile) => {
            const result = profile.configurations;
            return {
              ...profile,
              positive: result?.best ? { levels: result.best.levels, stat: `Utility ${Number(result.best.score).toFixed(4)} · ${result.best_ties || 1} tied profile(s)` } : null,
              negative: result?.worst ? { levels: result.worst.levels, stat: `Utility ${Number(result.worst.score).toFixed(4)} · ${result.worst_ties || 1} tied profile(s)` } : null,
            };
          })}
        />
      </> : <>
      <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <legend className="px-1 text-sm font-semibold text-slate-800">Summary statistics</legend>
        <div className="flex flex-wrap gap-4">{[["mean", "Mean (black solid)"], ["median", "Median (purple dashed)"], ["sd", "Mean \u00b11 standard deviation (shaded)"]].map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={summaryLayers[key]} onChange={(event) => setSummaryLayers((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div>
        <p className="mt-2 text-xs leading-5 text-slate-500">Calculated per attribute across all displayed lines, equally weighted. Highlighting a line does not change the summary. Sample standard deviation uses n \u2212 1 and requires two values. Missing values are excluded. The band shows spread, not a confidence interval; its drawing is clipped to 0\u2013100%.</p>
      </fieldset>
      <p className="text-xs text-slate-500">Runs with the same persona and model share a color. Different personas or models use different colors.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={comparisonMode === "runs" ? "Highlight a run" : "Highlight a persona"}>
        {renderedChartPersonas.map((p) => <button key={p.id} type="button" aria-pressed={highlightedId === p.id} onClick={() => setHighlightedId(highlightedId === p.id ? "" : p.id)} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${highlightedId === p.id ? "border-slate-800 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"}`}><span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/20" style={{ background: colors[p.id]?.stroke }} />{p.name}{comparisonMode === "runs" || (comparisonMode === "personas" && personaRunView !== "combined") ? ` · ${p.description}` : ""}</button>)}
        {chartPersonas.length > renderedChartPersonas.length && <span className="text-xs text-slate-500">Showing 150 of {chartPersonas.length} run lines; summary statistics include all loaded runs.</span>}
      </div>
      {attributes.length && chartPersonas.length ? <div className="overflow-x-auto rounded-xl border border-slate-300 bg-white p-3" tabIndex={0} role="region" aria-label="Parallel coordinates plot, scroll horizontally to see all attributes">
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width, minWidth: width, height, maxWidth: "none" }} role="img" aria-label="Parallel coordinate chart of attribute importance by persona">
          {summaryLayers.sd && statistics.map((stat, i) => {
            if (stat.sd === null) return null;
            const lo = chartY(Math.max(0, stat.mean - stat.sd)), hi = chartY(Math.min(1, stat.mean + stat.sd));
            const next = statistics[i + 1];
            return <g key={stat.id}>
              {next?.sd != null && <polygon fill="#64748b" fillOpacity="0.16" points={`${x(i)},${hi} ${x(i+1)},${chartY(Math.min(1,next.mean+next.sd))} ${x(i+1)},${chartY(Math.max(0,next.mean-next.sd))} ${x(i)},${lo}`} />}
              <line x1={x(i)} x2={x(i)} y1={lo} y2={hi} stroke="#64748b" strokeWidth="8" strokeOpacity="0.3"><title>{stat.name}: SD {(stat.sd * 100).toFixed(2)} percentage points; n={stat.n}</title></line>
            </g>;
          })}
          {attributes.map((a, index) => <g key={a.id}>
            <line x1={x(index)} x2={x(index)} y1={plotTop} y2={plotBottom} stroke="#64748b" strokeWidth="1.5" />
            {chartTicks.map((value) => <g key={value}><line x1={x(index) - 5} x2={x(index) + 5} y1={chartY(value)} y2={chartY(value)} stroke="#475569" strokeWidth="1.5" /><text x={x(index) - 10} y={chartY(value) + 4} textAnchor="end" fontSize="11" fontWeight="600" fill="#334155">{percent(value)}</text></g>)}
            <text x={x(index)} y={plotBottom + 30} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">{a.name}</text>
          </g>)}
          {renderedChartPersonas.map((p, index) => {
            const points = attributes.map((a, i) => { const entry = p.attributes.find((item) => item.id === a.id); return entry ? { x: x(i), y: chartY(entry.importance), attribute: entry } : null; });
            const emphasized = !highlightedId || highlightedId === p.id;
            return <g key={p.id} opacity={emphasized ? (chartPersonas.length > 25 ? 0.16 : 1) : 0.08}>
              <path d={points.map((point, i) => point ? `${i === 0 || !points[i - 1] ? "M" : "L"}${point.x},${point.y}` : "").join(" ")} fill="none" stroke={colors[p.id].stroke} strokeWidth={highlightedId === p.id ? 5 : 3.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={index % 2 ? "9 5" : undefined} vectorEffect="non-scaling-stroke" />
              {points.filter(Boolean).map((point) => <circle key={point.attribute.id} cx={point.x} cy={point.y} r={highlightedId === p.id ? 7 : 5.5} fill={colors[p.id].stroke} stroke="white" strokeWidth="2.5"><title>{p.name}{p.description ? ` / ${p.description}` : ""}: {point.attribute.name} {percent(point.attribute.importance)}</title></circle>)}
            </g>;
          })}
          {["mean", "median"].filter((key) => summaryLayers[key]).map((key) => <g key={key}>
            <path d={statistics.map((stat, i) => stat[key] === null ? "" : `${i === 0 || statistics[i-1][key] === null ? "M" : "L"}${x(i)},${chartY(stat[key])}`).join(" ")} fill="none" stroke={key === "mean" ? "#0f172a" : "#7e22ce"} strokeWidth="3" strokeDasharray={key === "median" ? "5 4" : undefined} />
            {statistics.filter((stat) => stat[key] !== null).map((stat) => <circle key={stat.id} cx={x(statistics.indexOf(stat))} cy={chartY(stat[key])} r="4" fill={key === "mean" ? "#0f172a" : "#7e22ce"} stroke="white"><title>{key}: {stat.name} {percent(stat[key])}; n={stat.n}</title></circle>)}
          </g>)}
        </svg>
      </div> : chartPersonas.length > 0 && !attributes.length ? <p className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">Select at least one attribute to display the comparison.</p> : null}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{renderedChartPersonas.map((profile) => {
        const ranked = attributes.map((attribute) => ({ name: attribute.name, importance: profile.attributes.find((item) => item.id === attribute.id)?.importance ?? 0 })).sort((a, b) => b.importance - a.importance);
        return <div key={profile.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs"><p className="font-semibold text-slate-900">{profile.name}{profile.description ? ` · ${profile.description}` : ""}</p><p className="mt-1 text-slate-600"><span className="font-medium text-emerald-800">Most important:</span> {ranked[0]?.name || "—"} {ranked[0] ? `(${percent(ranked[0].importance)})` : ""}</p><p className="mt-1 text-slate-600"><span className="font-medium text-rose-800">Least important:</span> {ranked.at(-1)?.name || "—"} {ranked.length ? `(${percent(ranked.at(-1).importance)})` : ""}</p></div>;
      })}</div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="pb-2 text-left font-semibold text-slate-800">Summary of displayed lines</caption><thead><tr>{["Attribute", "n", "Mean", "Median", "SD (percentage points)"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead><tbody>{statistics.map((stat) => <tr key={stat.id} className="border-t border-slate-100"><th scope="row" className="p-2 font-medium">{stat.name}</th><td className="p-2">{stat.n}</td><td className="p-2">{stat.mean === null ? "N/A" : percent(stat.mean)}</td><td className="p-2">{stat.median === null ? "N/A" : percent(stat.median)}</td><td className="p-2">{stat.sd === null ? "N/A" : (stat.sd * 100).toFixed(2)}</td></tr>)}</tbody></table></div>
      <details className="text-sm text-slate-600"><summary className="cursor-pointer font-medium">View exact values</summary><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><caption className="sr-only">Attribute importance by persona or run</caption><thead><tr><th className="p-2">Attribute</th>{chartPersonas.map((p) => <th key={p.id} className="p-2">{p.name}{p.description ? ` · ${p.description}` : ""}</th>)}</tr></thead><tbody>{attributes.map((a) => <tr key={a.id}><th className="p-2">{a.name}</th>{chartPersonas.map((p) => { const entry = p.attributes.find((item) => item.id === a.id); return <td key={p.id} className="p-2">{entry ? percent(entry.importance) : "Not available"}</td>; })}</tr>)}</tbody></table></div></details>
      <section className="space-y-3 rounded-xl border border-slate-200 p-3">
        <h3 className="text-sm font-semibold text-slate-900">Product mix for the selected results</h3>
        <ObservedConfigurations profiles={chartPersonas} attributes={attributes} compact includeChosen showStatistics summaryLayers={summaryLayers} onSummaryLayersChange={setSummaryLayers} />
      </section>
      </>}
    </div>
  );
}

function RankComparisonPlot({ personas }) {
  const rows = rankPersonasByAttribute(personas);
  const rankColors = ["#115e59", "#0f766e", "#99f6e4", "#ccfbf1", "#f0fdfa"];
  const colorIndex = (rank) => personas.length <= 1 ? 0
    : Math.round((rank - 1) / (personas.length - 1) * (rankColors.length - 1));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Persona rank comparison</h2>
        <p className="mt-1 text-sm text-slate-500">Compare personas across each attribute. Each cell shows rank and attribute importance.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600" aria-label="Rank color scale">
        <span className="mr-1 font-medium">Highest rank</span>
        {personas.map((persona, index) => (
          <span key={persona.id} className="rounded-md px-2.5 py-1 font-semibold" style={{ backgroundColor: rankColors[colorIndex(index + 1)], color: colorIndex(index + 1) < 2 ? "white" : "#134e4a" }}>#{index + 1}</span>
        ))}
        <span className="ml-1">Lowest rank</span>
      </div>
      {rows.length ? (
        <div className="max-w-full overflow-x-auto rounded-xl border border-slate-200 p-2" tabIndex={0} role="region" aria-label="Persona rank heatmap, scroll horizontally to see all personas">
          <table className="table-fixed border-separate border-spacing-1 text-sm" style={{ width: 160 + personas.length * 116 }}>
            <caption className="sr-only">Personas ranked by importance within each attribute. Darker cells indicate higher ranks; percentages show importance.</caption>
            <colgroup><col style={{ width: 160 }} />{personas.map((persona) => <col key={persona.id} style={{ width: 116 }} />)}</colgroup>
            <thead><tr>
              <th scope="col" className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-xs font-medium text-slate-500">Attribute</th>
              {personas.map((persona) => <th key={persona.id} scope="col" className="break-words px-2 py-2 text-center text-xs font-semibold text-slate-700">{persona.name}</th>)}
            </tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="sticky left-0 z-10 break-words bg-white px-3 py-2 text-left text-sm font-medium text-slate-700">{row.name}</th>
                {personas.map((persona) => {
                  const entry = row.personaRanks.find((item) => item.personaId === persona.id);
                  const shade = entry ? colorIndex(entry.rank) : 0;
                  return <td key={persona.id} className="rounded-lg px-2 py-2 text-center tabular-nums" style={{ backgroundColor: entry ? rankColors[shade] : "#f1f5f9", color: entry && shade < 2 ? "white" : "#134e4a" }}>
                    {entry ? <><span className="block text-lg font-bold leading-6">#{entry.rank}</span><span className="block text-xs">{percent(entry.importance)}</span></> : <span className="text-xs text-slate-500">Not available</span>}
                  </td>;
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No attribute importance scores are available for these personas.</p>}
      <p className="max-w-3xl text-xs leading-5 text-slate-500">Read across a row: #1 is the persona with the highest importance for that attribute. Darker cells mean a higher rank, not a larger percentage difference. Equal scores share a rank (1, 1, 3); missing scores are excluded. Ranks update when you change the selected personas.</p>
    </div>
  );
}

export default function PreferenceInsights({ view, personas, ...parallelProps }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      {view === "highlights" && <PersonaHighlights personas={personas} />}
      {view === "product" && <ProductView personas={personas} />}
      {view === "parallel" && <ParallelCoordinates personas={personas} {...parallelProps} />}
      {view === "ranks" && <RankComparisonPlot personas={personas} />}
    </section>
  );
}
