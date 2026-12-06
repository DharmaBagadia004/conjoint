import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import DashboardLayout from "../components/dashboard/DashboardLayout";
import DatasetPanel from "../components/dashboard/DatasetPanel";
import PersonaPanel from "../components/dashboard/PersonaPanel";
import ViewModeToggle from "../components/dashboard/ViewModeToggle";
import AttributeFilter from "../components/dashboard/AttributeFilter";
import AttributeLevels from "../components/dashboard/AttributeLevels";
import AttributeLevelsComparison from "../components/dashboard/AttributeLevelsComparison";
import PreferenceInsights from "../components/dashboard/PreferenceInsights";
import PlotNavigation from "../components/dashboard/PlotNavigation";
import EmptyState from "../components/dashboard/EmptyState";
import PersonaSimulationPanel from "../components/PersonaSimulationPanel";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const ACTIVE_MODEL_IDS = new Set(["openai:gpt-6-luna", "ollama:qwen3:8b"]);

const MAX_COMPARISON_PERSONAS = 5;

const SINGLE_SECTIONS = [
  { id: "highlights", label: "Persona highlights", description: "Top attributes & preferred levels" },
  { id: "parallel", label: "Compare runs", description: "One persona across saved runs" },
  { id: "levels", label: "Level preferences", description: "One attribute at a time" },
];

const COMPARISON_SECTIONS = [
  { id: "product", label: "Product priorities", description: "Consolidated top & bottom three" },
  { id: "levels", label: "Level comparison", description: "Compare utilities across personas" },
  { id: "parallel", label: "Parallel coordinates", description: "Compare persona patterns" },
  { id: "ranks", label: "Persona rank comparison", description: "Who ranks highest for each attribute" },
];

function getDefaultPersonaSelection(dataset, mode) {
  if (!dataset?.personas?.length) {
    return [];
  }

  if (mode === "comparison") {
    return dataset.personas.slice(0, 3).map((persona) => persona.id);
  }

  return [dataset.personas[0].id];
}

function toDashboardPersona(id, name, description, survey, analysis) {
  return {
    id,
    sourcePersonaId: id.replace(/^persona-/, ""),
    name,
    description,
    respondents: analysis.respondents,
    tasksAnalyzed: analysis.tasks_analyzed,
    configurations: analysis.configurations,
    observedConfigurations: analysis.observed_configurations,
    attributes: survey.attributes.map((attribute) => ({
      id: String(attribute.id),
      name: attribute.name,
      importance: Number(analysis.importance?.[attribute.name] || 0) / 100,
      levels: attribute.levels.map((level) => ({
        id: String(level.id),
        name: level.value,
        utility: Number(analysis.utilities?.[`${attribute.name}: ${level.value}`] || 0)
      }))
    }))
  };
}

async function getEstimate(surveyId, params) {
  try {
    const response = await axios.get(`${API_URL}/conjoint-surveys/${surveyId}/estimate`, { params });
    return response.data;
  } catch (error) {
    if (error?.response?.status === 400 && error?.response?.data?.error === "No responses available for analysis") {
      return null;
    }
    throw error;
  }
}

async function loadDashboardDataset(surveySummary, configuredModels) {
  const [surveyResponse, personasResponse, runsResponse] = await Promise.all([
    axios.get(`${API_URL}/conjoint-surveys/${surveySummary.id}`),
    axios.get(`${API_URL}/conjoint-surveys/${surveySummary.id}/personas`),
    axios.get(`${API_URL}/conjoint-surveys/${surveySummary.id}/persona-runs`)
  ]);
  const survey = surveyResponse.data;
  const runs = runsResponse.data.filter((run) => ACTIVE_MODEL_IDS.has(run.model_id));
  const options = new Map(configuredModels.filter((model) => ACTIVE_MODEL_IDS.has(model.id)).map((model) => [model.id, { id: model.id, label: model.label }]));
  runs.forEach((run) => {
    if (!options.has(run.model_id)) options.set(run.model_id, { id: run.model_id, label: run.model_label });
  });
  options.set("synthetic", { id: "synthetic", label: "Synthetic test data" });
  const personasByModel = {};
  await Promise.all([...options.values()].map(async (option) => {
    const eligiblePersonas = option.id === "synthetic" ? personasResponse.data : personasResponse.data.filter((persona) => runs.some((run) => run.persona_id === persona.id && run.model_id === option.id));
    const groups = await Promise.all(eligiblePersonas.map(async (persona) => {
      const analysis = await getEstimate(survey.id, option.id === "synthetic"
        ? { source: "synthetic", persona_id: persona.id }
        : { source: "llm", persona_id: persona.id, model_id: option.id });
      if (!analysis) return null;
      return toDashboardPersona(`persona-${persona.id}`, persona.name,
        `${analysis.respondents} runs / ${option.label}`, survey, analysis);
    }));
    personasByModel[option.id] = groups.filter(Boolean);
  }));
  const defaultModelId = [...options.keys()].find((id) => id !== "synthetic" && personasByModel[id]?.length)
    || (personasByModel.synthetic?.length ? "synthetic" : configuredModels.find((model) => model.configured)?.id)
    || [...options.keys()][0];
  return {
    id: `survey-${survey.id}`, surveyId: survey.id, name: survey.title,
    description: `${survey.attributes.length} attributes / ${personasResponse.data.length} personas`,
    attributes: survey.attributes.map((attribute) => ({ id: String(attribute.id), name: attribute.name, levels: attribute.levels })),
    priceFormula: survey.price_formula, priceFormulaDisabledReason: survey.price_formula_disabled_reason,
    personas: personasByModel[defaultModelId] || [], personasByModel, defaultModelId,
    modelOptions: [...options.values()], personaDefinitions: personasResponse.data, runs,
  };
}

function ConjointDashboard() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedSurveyId = searchParams.get("surveyId");
  const [datasets, setDatasets] = useState([]);
  const [configuredModels, setConfiguredModels] = useState([]);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedRunId, setSelectedRunId] = useState("");
  const [runResult, setRunResult] = useState(null);
  const [selectedDatasetId, setSelectedDatasetId] = useState("");
  const selectedDatasetIdRef = useRef("");
  const [mode, setMode] = useState("comparison");
  const [chartView, setChartView] = useState("chart");
  const [selectedPersonaIds, setSelectedPersonaIds] = useState(
    []
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [priceSettingsOpen, setPriceSettingsOpen] = useState(false);
  const [priceComponents, setPriceComponents] = useState([]);
  const [isSavingPriceSettings, setIsSavingPriceSettings] = useState(false);
  const [priceSettingsError, setPriceSettingsError] = useState("");
  const [priceSettingsSaved, setPriceSettingsSaved] = useState(false);
  const [selectedAttributeId, setSelectedAttributeId] = useState("all");
  const [searchValue, setSearchValue] = useState("");
  const [utilityFilter, setUtilityFilter] = useState("all");
  const [selectionWarning, setSelectionWarning] = useState("");
  const [activeSectionId, setActiveSectionId] = useState("parallel");
  const [isRunningPersonaTests, setIsRunningPersonaTests] = useState(false);
  const [personaTestMessage, setPersonaTestMessage] = useState("");

  useEffect(() => {
    selectedDatasetIdRef.current = selectedDatasetId;
  }, [selectedDatasetId]);

  useEffect(() => {
    let isMounted = true;
    const loadDatasets = async () => {
      try {
        setIsLoading(true);
        setLoadError("");
        const [response, modelsResponse] = await Promise.all([
          axios.get(`${API_URL}/conjoint-surveys`), axios.get(`${API_URL}/llm-models`)
        ]);
        const loadedDatasets = await Promise.all(response.data.map((survey) => loadDashboardDataset(survey, modelsResponse.data)));
        if (!isMounted) return;
        setConfiguredModels(modelsResponse.data);
        setDatasets(loadedDatasets);
        const requestedDataset = loadedDatasets.find((dataset) => String(dataset.surveyId) === requestedSurveyId);
        const initialDataset = requestedDataset || loadedDatasets[0];
        const initialMode = initialDataset?.personas.length >= 2 ? "comparison" : "single";
        setSelectedDatasetId(initialDataset?.id || "");
        setMode(initialMode);
        setSelectedPersonaIds(getDefaultPersonaSelection(initialDataset, initialMode));
      } catch (error) {
        console.error(error);
        if (isMounted) setLoadError("Unable to load surveys from the backend. Check that the backend server is running.");
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    loadDatasets();
    return () => { isMounted = false; };
  }, [requestedSurveyId]);

  const baseDataset = useMemo(
    () => datasets.find((dataset) => dataset.id === selectedDatasetId) ?? datasets[0] ?? null,
    [datasets, selectedDatasetId]
  );

  const activeModelId = baseDataset?.modelOptions.some((model) => model.id === selectedModelId)
    ? selectedModelId : baseDataset?.defaultModelId;
  const selectedDataset = useMemo(() => baseDataset ? {
    ...baseDataset, personas: baseDataset.personasByModel[activeModelId] || [],
  } : null, [baseDataset, activeModelId]);

  useEffect(() => {
    setPriceComponents(selectedDataset?.priceFormula?.components || []);
    setPriceSettingsError("");
    setPriceSettingsSaved(false);
    setPriceSettingsOpen(false);
  }, [selectedDataset?.id, selectedDataset?.priceFormula?.components]);

  useEffect(() => {
    if (!priceSettingsOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPriceSettingsOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [priceSettingsOpen]);

  const selectedPersonas = useMemo(() => {
    if (!selectedDataset) {
      return [];
    }

    const selectedIdSet = new Set(selectedPersonaIds);
    return selectedDataset.personas.filter((persona) => selectedIdSet.has(persona.id));
  }, [selectedDataset, selectedPersonaIds]);

  const pooledPersona = selectedPersonas[0] ?? selectedDataset?.personas?.[0];
  const availableRuns = (baseDataset?.runs || []).filter((run) =>
    run.model_id === activeModelId && String(run.persona_id) === pooledPersona?.sourcePersonaId
  );
  const activeRun = mode === "single" ? availableRuns.find((run) => String(run.id) === selectedRunId) : null;
  const runKey = activeRun ? `${baseDataset.id}:${activeModelId}:${activeRun.id}` : "";
  const runLoading = Boolean(runKey && runResult?.key !== runKey);
  const runError = runKey && runResult?.key === runKey ? runResult.error : "";
  const activePersona = activeRun ? (runResult?.key === runKey ? runResult.persona : null) : pooledPersona;

  useEffect(() => {
    if (!activeRun || !baseDataset || !pooledPersona) return undefined;
    let active = true;
    getEstimate(baseDataset.surveyId, {
      source: "llm", model_id: activeModelId, persona_id: activeRun.persona_id, run_id: activeRun.id,
    }).then((analysis) => {
      if (!active) return;
      setRunResult({ key: runKey, persona: analysis ? toDashboardPersona(
        pooledPersona.id, pooledPersona.name, `Run #${activeRun.id} / ${analysis.tasks_analyzed} tasks`, baseDataset, analysis
      ) : null, error: analysis ? "" : "No responses are available for this run." });
    }).catch(() => {
      if (active) setRunResult({ key: runKey, persona: null, error: "Unable to load this run. Select it again to retry, or choose combined results." });
    });
    return () => { active = false; };
  }, [activeRun, baseDataset, pooledPersona, activeModelId, runKey]);
  const attributeOptions = selectedDataset?.personas?.[0]?.attributes ?? selectedDataset?.attributes ?? [];
  const sections = mode === "single" ? SINGLE_SECTIONS : COMPARISON_SECTIONS;
  const sectionIndex = sections.findIndex((section) => section.id === activeSectionId);
  const onPreviousView = sectionIndex > 0 ? () => setActiveSectionId(sections[sectionIndex - 1].id) : undefined;
  const onNextView = sectionIndex < sections.length - 1 ? () => setActiveSectionId(sections[sectionIndex + 1].id) : undefined;
  const insightPersonas = mode === "single" ? [activeSectionId === "parallel" ? pooledPersona : activePersona].filter(Boolean) : selectedPersonas;
  const resetView = (dataset, nextMode) => {
    setSelectedRunId("");
    setRunResult(null);
    setSelectedPersonaIds(getDefaultPersonaSelection(dataset, nextMode));
    setSelectedAttributeId("all");
    setSearchValue("");
    setUtilityFilter("all");
    setSelectionWarning("");
    setActiveSectionId(nextMode === "single" ? SINGLE_SECTIONS[0].id : COMPARISON_SECTIONS[0].id);
  };

  const handleDatasetChange = (datasetId) => {
    setSelectedDatasetId(datasetId);
    const dataset = datasets.find((item) => item.id === datasetId);
    setSelectedModelId(dataset?.defaultModelId || "");
    resetView(dataset, mode);
  };

  const handleModelChange = (modelId) => {
    setSelectedModelId(modelId);
    resetView({ ...baseDataset, personas: baseDataset.personasByModel[modelId] || [] }, mode);
  };

  const handleSimulationComplete = async (run) => {
    const dataset = await loadDashboardDataset({ id: run.survey_id }, configuredModels);
    setDatasets((current) => current.map((item) => item.id === dataset.id ? dataset : item));
    if (selectedDatasetIdRef.current !== dataset.id) return;
    setSelectedModelId(run.model_id);
    resetView({ ...dataset, personas: dataset.personasByModel[run.model_id] || [] }, mode);
  };

  const updatePriceComponent = (attribute, update) => {
    setPriceSettingsSaved(false);
    setPriceComponents((current) => current.map((component) =>
      component.attribute === attribute ? { ...component, ...update } : component
    ));
  };

  const savePriceSettings = async () => {
    const included = priceComponents.filter((component) => component.included);
    if (!selectedDataset || included.length === 0) {
      setPriceSettingsError("Include at least one attribute in the price calculation.");
      return;
    }

    const weightTotal = included.reduce((total, component) => total + Math.max(Number(component.weight) || 0, 0), 0);
    const normalizedComponents = priceComponents.map((component) => ({
      ...component,
      weight: component.included
        ? (weightTotal > 0 ? Math.max(Number(component.weight) || 0, 0) / weightTotal : 1 / included.length)
        : 0
    }));

    try {
      setIsSavingPriceSettings(true);
      setPriceSettingsError("");
      const response = await axios.patch(
        `${API_URL}/conjoint-surveys/${selectedDataset.surveyId}/price-config`,
        { components: normalizedComponents.map(({ attribute, weight, included: isIncluded }) => ({ attribute, weight, included: isIncluded })) }
      );
      setDatasets((current) => current.map((dataset) => dataset.id === selectedDataset.id
        ? { ...dataset, priceFormula: response.data.price_formula }
        : dataset
      ));
      setPriceComponents(response.data.price_formula?.components || []);
      setPriceSettingsSaved(true);
    } catch (error) {
      console.error(error);
      setPriceSettingsError(error?.response?.data?.error || "Unable to save price settings.");
    } finally {
      setIsSavingPriceSettings(false);
    }
  };

  const runSelectedPersonaTests = async () => {
    if (!selectedDataset || selectedPersonas.length === 0 || isRunningPersonaTests) return;
    const runModel = configuredModels.find((model) => model.id === activeModelId && model.configured);
    if (!runModel) {
      setPersonaTestMessage("Choose a configured LLM in Results model, or use the model selector under Run surveys with an LLM.");
      return;
    }

    try {
      setIsRunningPersonaTests(true);
      setPersonaTestMessage("");
      for (const persona of selectedPersonas) {
        await axios.post(
          `${API_URL}/conjoint-surveys/${selectedDataset.surveyId}/personas/${persona.sourcePersonaId}/run`,
          { num_tasks: 8, model_id: runModel.id }
        );
      }

      const refreshedDataset = await loadDashboardDataset({
        id: selectedDataset.surveyId,
        title: selectedDataset.name
      }, configuredModels);
      setDatasets((current) => current.map((dataset) =>
        dataset.id === refreshedDataset.id ? refreshedDataset : dataset
      ));
      setPersonaTestMessage(`Test completed for ${selectedPersonas.length} ${selectedPersonas.length === 1 ? "persona" : "personas"}.`);
    } catch (error) {
      console.error(error);
      setPersonaTestMessage(error?.response?.data?.error || "Unable to run the selected persona test(s).");
    } finally {
      setIsRunningPersonaTests(false);
    }
  };

  const handleModeChange = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    resetView(selectedDataset, nextMode);
  };

  const handleTogglePersona = (personaId) => {
    setSelectedRunId("");
    setRunResult(null);
    setSelectionWarning("");

    if (mode === "single") {
      setSelectedPersonaIds([personaId]);
      return;
    }

    if (selectedPersonaIds.includes(personaId)) {
      setSelectedPersonaIds(selectedPersonaIds.filter((id) => id !== personaId));
    } else if (selectedPersonaIds.length >= MAX_COMPARISON_PERSONAS) {
      setSelectionWarning(`Select up to ${MAX_COMPARISON_PERSONAS} personas at a time for a clean comparison.`);
    } else {
      setSelectedPersonaIds([...selectedPersonaIds, personaId]);
    }
  };

  const datasetPanel = (
    <DatasetPanel
      datasets={datasets}
      selectedDatasetId={selectedDataset?.id || ""}
      onSelect={handleDatasetChange}
    />
  );

  const personaPanel = (
    <PersonaPanel
      personas={selectedDataset?.personas || []}
      mode={mode}
      selectedPersonaIds={selectedPersonaIds}
      onModeChange={handleModeChange}
      onTogglePersona={handleTogglePersona}
      maxComparisonCount={MAX_COMPARISON_PERSONAS}
      warning={selectionWarning}
    />
  );

  const mainPanel = (
    <div className={activeSectionId === "parallel" ? "analysis-parallel-main" : "space-y-5"}>
      {isLoading ? <EmptyState title="Loading surveys" message="Loading created surveys and their response analysis." /> : null}
      {!isLoading && loadError ? <EmptyState title="Unable to load dashboard" message={loadError} /> : null}
      {!isLoading && !loadError && !selectedDataset ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">No surveys yet</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">Create or import a survey to see it in this dashboard.</p>
          <button type="button" onClick={() => navigate("/create")} className="mt-5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Create a survey</button>
        </div>
      ) : null}
      {!isLoading && !loadError && selectedDataset ? <>
      <header className="analysis-header rounded-2xl bg-slate-900 p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Analysis dashboard</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{selectedDataset.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">{selectedDataset.description}</p>
            <p className="mt-2 text-xs text-slate-400">{attributeOptions.length} attributes &middot; {attributeOptions.reduce((sum, a) => sum + a.levels.length, 0)} levels &middot; {selectedDataset.personas.length} response groups available</p>
            <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              {mode === "single" ? activePersona?.name : `${selectedPersonas.length} personas selected`}
              <span className="text-slate-500">/</span>
              {mode === "single" ? "Individual analysis" : "Persona comparison"}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate(`/personas/${selectedDataset.surveyId}`)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15">
              Create persona
            </button>
            <button type="button" onClick={runSelectedPersonaTests} disabled={!selectedPersonas.length || isRunningPersonaTests} className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50">
              {isRunningPersonaTests ? "Running persona test(s)..." : mode === "comparison" ? "Run selected persona tests" : "Run persona test"}
            </button>
            {selectedDataset.priceFormula || selectedDataset.priceFormulaDisabledReason ? (
              <button type="button" onClick={() => setPriceSettingsOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/15">
                Study settings
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {priceSettingsOpen && (selectedDataset.priceFormula || selectedDataset.priceFormulaDisabledReason) ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setPriceSettingsOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="price-settings-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 p-5">
            <div>
              <h2 id="price-settings-title" className="text-lg font-semibold text-slate-900">Study settings</h2>
              <p className="mt-1 text-sm text-slate-500">Price weights for {selectedDataset.name}</p>
            </div>
            <button type="button" onClick={() => setPriceSettingsOpen(false)} aria-label="Close study settings" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
              Close
            </button>
          </div>
          <div className="p-5">
          {selectedDataset.priceFormula ? (
            <>
              <div className="mb-5 rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current price model</p>
                <p className="mt-2 break-words text-sm text-slate-700">{selectedDataset.priceFormula.display_equation}</p>
              </div>
              <p className="mb-4 text-sm text-slate-600">Choose which attributes influence generated prices. Included weights are normalized to total 100% when saved.</p>
              <div className="space-y-3">
                {priceComponents.map((component) => (
                  <div key={component.attribute} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[minmax(0,1fr)_auto_130px] sm:items-center">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{component.attribute}</p>
                      <p className="mt-1 text-xs text-slate-500">{component.direction === "descending" ? "Higher levels lower the generated price" : "Higher levels raise the generated price"}</p>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={component.included} onChange={(event) => updatePriceComponent(component.attribute, { included: event.target.checked, weight: event.target.checked && Number(component.weight) === 0 ? 1 : component.weight })} />
                      Include
                    </label>
                    <label className="text-xs font-medium text-slate-600">Weight (%)
                      <input type="number" min="0" max="100" step="1" value={Math.round((Number(component.weight) || 0) * 100)} disabled={!component.included} onChange={(event) => updatePriceComponent(component.attribute, { weight: Math.max(0, Math.min(100, Number(event.target.value) || 0)) / 100 })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100" />
                    </label>
                  </div>
                ))}
              </div>
              {priceSettingsError ? <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{priceSettingsError}</p> : null}
              {priceSettingsSaved ? <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Price settings saved.</p> : null}
              <button type="button" onClick={savePriceSettings} disabled={isSavingPriceSettings} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">
                {isSavingPriceSettings ? "Saving..." : "Save price settings"}
              </button>
            </>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{selectedDataset.priceFormulaDisabledReason}</p>
          )}
          </div>
        </section>
        </div>
      ) : null}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="text-sm font-semibold text-slate-800">Results model
            <select aria-label="Results model" value={activeModelId || ""} onChange={(event) => handleModelChange(event.target.value)} className="mt-1 block max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {selectedDataset.modelOptions.map((model) => <option key={model.id} value={model.id}>{model.label} ({selectedDataset.personasByModel[model.id]?.length || 0} personas with results)</option>)}
            </select>
          </label>
          <button type="button" onClick={() => navigate(`/personas/${selectedDataset.surveyId}`)} className="text-sm font-medium text-indigo-700 underline">Manage personas</button>
        </div>
        {mode === "single" && activeSectionId !== "parallel" && activeModelId !== "synthetic" && pooledPersona ? (
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold text-slate-800">Results run
              <select aria-label="Results run" value={activeRun ? String(activeRun.id) : ""}
                onChange={(event) => { setRunResult(null); setSelectedRunId(event.target.value); }}
                className="mt-1 block max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">All runs combined ({availableRuns.length})</option>
                {availableRuns.map((run) => <option key={run.id} value={run.id}>Run #{run.id} / {run.tasks} tasks</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-500">{pooledPersona.name}: {activeRun ? `showing only run #${activeRun.id}` : "showing all completed runs for this model"}.</p>
          </div>
        ) : null}
        <p className="text-xs text-slate-500">Charts use only the selected model. In individual analysis, select a saved run or combine all runs. Persona comparison combines each persona's runs. Synthetic and legacy results remain separate.</p>
        <details>
          <summary className="cursor-pointer py-2 text-sm font-semibold text-emerald-800">Run surveys with an LLM</summary>
          <PersonaSimulationPanel key={selectedDataset.id} surveyId={selectedDataset.surveyId} personas={selectedDataset.personaDefinitions} runs={selectedDataset.runs} onComplete={handleSimulationComplete} />
        </details>
      </section>

      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_190px]">
        <nav aria-label="Analysis charts" className="flex flex-wrap gap-2 2xl:col-start-2 2xl:row-start-1 2xl:flex-col">
          {sections.map((section, index) => (
            <button key={section.id} type="button" aria-current={activeSectionId === section.id ? "page" : undefined}
              onClick={() => setActiveSectionId(section.id)}
              className={`rounded-xl border px-3 py-3 text-left transition ${activeSectionId === section.id ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-transparent text-slate-500 hover:bg-slate-100"}`}>
              <span className="text-sm font-semibold"><span className="mr-2 text-xs opacity-60">0{index + 1}</span>{section.label}</span>
              <span className="mt-1 hidden text-xs 2xl:block">{section.description}</span>
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-4 2xl:col-start-1 2xl:row-start-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500" aria-live="polite">View {sectionIndex + 1} of {sections.length} &middot; {sections[sectionIndex].label}</p>
          </div>
          {personaTestMessage ? <p role="status" className={`rounded-lg px-3 py-2 text-sm ${personaTestMessage.startsWith("Test completed") ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{personaTestMessage}</p> : null}
          {runLoading && activeSectionId !== "parallel" ? <EmptyState title="Loading run" message={`Loading run #${activeRun.id}.`} />
          : runError && activeSectionId !== "parallel" ? <div role="alert"><EmptyState title="Run unavailable" message={runError} /></div>
          : selectedDataset.personas.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center shadow-sm">
              <h3 className="text-lg font-semibold text-slate-900">No response analysis yet</h3>
              <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">Run the survey to collect responses, or create a persona to run a simulated test. Analysis charts appear after responses are available.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={() => navigate(`/run/${selectedDataset.surveyId}`)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">Run this survey</button>
                <button type="button" onClick={() => navigate(`/personas/${selectedDataset.surveyId}`)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Create a persona</button>
              </div>
            </div>
          ) : mode === "comparison" && selectedPersonas.length < 2 ? (
            <EmptyState title="Select at least two personas" message="Choose two to five personas in the sidebar to compare preferences and rankings." />
          ) : !insightPersonas.length ? (
            <EmptyState title="No persona selected" message="Choose a persona to explore preferences." />
          ) : activeSectionId === "levels" ? (
            <>
              <AttributeFilter attributes={attributeOptions} searchValue={searchValue} onSearchChange={setSearchValue}
                selectedAttributeId={selectedAttributeId} onAttributeChange={setSelectedAttributeId}
                utilityFilter={utilityFilter} onUtilityFilterChange={setUtilityFilter} />
              {mode === "comparison" ? (
                <>
                  <ViewModeToggle value={chartView} onChange={setChartView} options={[{ value: "chart", label: "Chart view" }, { value: "table", label: "Table view" }]} />
                  <AttributeLevelsComparison key={selectedDataset.id} personas={selectedPersonas} chartView={chartView} searchValue={searchValue} selectedAttributeId={selectedAttributeId} utilityFilter={utilityFilter} onPreviousView={onPreviousView} onNextView={onNextView} />
                </>
              ) : (
                <AttributeLevels key={activePersona.id} persona={activePersona} searchValue={searchValue} selectedAttributeId={selectedAttributeId} utilityFilter={utilityFilter} onPreviousView={onPreviousView} onNextView={onNextView} />
              )}
            </>
          ) : (
            <PlotNavigation onPrevious={onPreviousView} onNext={onNextView}>
              <PreferenceInsights key={selectedDataset.id} view={activeSectionId} personas={insightPersonas}
                surveyId={selectedDataset.surveyId} runs={selectedDataset.runs}
                personaDefinitions={selectedDataset.personaDefinitions} modelOptions={selectedDataset.modelOptions}
                personasByModel={selectedDataset.personasByModel} initialModelId={activeModelId} singlePersonaMode={mode === "single"} />
            </PlotNavigation>
          )}
        </div>
      </div>
      </> : null}
    </div>
  );

  return (
    <div className={`analysis-dashboard mx-auto ${activeSectionId === "parallel" ? "analysis-dashboard-workspace" : "max-w-[1600px]"}`}>
      <DashboardLayout
        datasetPanel={datasetPanel}
        personaPanel={personaPanel}
        mainPanel={mainPanel}
        visualizationMode={activeSectionId === "parallel"}
      />
    </div>
  );
}

export default ConjointDashboard;
