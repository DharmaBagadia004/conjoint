import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const ACTIVE_MODEL_IDS = new Set(["openai:gpt-6-luna", "ollama:qwen3:8b"]);

export default function PersonaSimulationPanel({ surveyId, personas, runs = [], onComplete, onDelete }) {
  const [models, setModels] = useState([]);
  const [modelId, setModelId] = useState("");
  const [numTasks, setNumTasks] = useState(8);
  const [reuseRunId, setReuseRunId] = useState("");
  const [runningId, setRunningId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [modelListError, setModelListError] = useState("");

  const loadModels = async ({ preserveSelection = false } = {}) => {
    setLoading(true);
    setModelListError("");
    try {
      const { data } = await axios.get(`${API_URL}/llm-models`);
      const activeModels = data.filter((model) => ACTIVE_MODEL_IDS.has(model.id));
      setModels(activeModels);
      setModelId((current) => preserveSelection && activeModels.some((model) => model.id === current && model.configured)
        ? current
        : (activeModels.find((model) => model.configured)?.id || ""));
    } catch {
      setModelListError("Unable to load models. Check that the backend is running, then retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadModels(); }, []);

  const selectedModel = models.find((model) => model.id === modelId);
  const busy = runningId !== null;
  const reusableRun = runs.find((run) => String(run.id) === reuseRunId);

  const runPersona = async (persona) => {
    if (!selectedModel?.configured || busy) return;
    if (!reusableRun && (!Number.isInteger(Number(numTasks)) || numTasks < 1 || numTasks > 50)) {
      setError("Choose between 1 and 50 tasks.");
      return;
    }
    setRunningId(persona.id);
    setError("");
    setSuccess("");
    let completed = false;
    try {
      const { data } = await axios.post(`${API_URL}/conjoint-surveys/${surveyId}/personas/${persona.id}/run`, {
        model_id: modelId,
        ...(reusableRun ? { reuse_run_id: reusableRun.id } : { num_tasks: Number(numTasks) }),
      });
      completed = true;
      setSuccess(`${persona.name}: saved ${data.tasks} choices using ${selectedModel.label}.`);
      await onComplete?.(data);
    } catch (err) {
      setError(completed ? "The run was saved, but results could not be refreshed. Reload the page to see it." : (err?.response?.data?.error || "The run could not be completed. Check the backend connection."));
    } finally {
      setRunningId(null);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Run persona surveys</h2><p className="mt-1 text-sm text-slate-500">Choose a model, then run the survey for each persona. Each run is saved separately.</p></div>
        <button type="button" onClick={() => loadModels({ preserveSelection: true })} disabled={loading || busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          {loading ? "Checking models…" : "Refresh models"}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px]">
        <label className="text-sm font-medium">Run model
          <select aria-label="Run model" value={modelId} disabled={busy || loading} onChange={(e) => setModelId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60">
            <option value="" disabled>{loading ? "Loading models..." : "Select a configured model"}</option>
            {models.map((model) => <option key={model.id} value={model.id} disabled={!model.configured}>{model.label}{model.configured ? "" : " (API key required)"}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Tasks
          <input aria-label="Number of survey tasks" type="number" min="1" max="50" value={reusableRun ? reusableRun.tasks : numTasks} disabled={busy || Boolean(reusableRun)} onChange={(e) => setNumTasks(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100" />
        </label>
      </div>
      {modelListError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{modelListError}</p>}
      {!loading && !models.some((model) => model.configured) && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-semibold">No run model is configured yet</p>
        <p className="mt-1">After Ollama finishes downloading the model, confirm it appears in `ollama list`. The backend `.env` should contain `OLLAMA_MODELS=qwen3:8b`.</p>
        <p className="mt-2">Restart the backend, then choose <span className="font-medium">Refresh models</span> here. Ollama also needs to be running on this computer.</p>
      </div>}
      <label className="block text-sm font-medium">Survey questions
        <select aria-label="Survey questions" value={reusableRun ? reuseRunId : ""} disabled={busy} onChange={(e) => setReuseRunId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="">Generate new questions</option>
          {runs.filter((run) => run.tasks > 0).map((run) => <option key={run.id} value={run.id}>Reuse run #{run.id}: {personas.find((p) => p.id === run.persona_id)?.name || "Persona"} / {run.model_label} ({run.tasks} tasks)</option>)}
        </select>
      </label>
      <p className="text-xs leading-5 text-slate-500">Reuse a completed run to compare models on identical questions. Ollama must be running with the selected model installed.</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
      {busy && <p role="status" className="text-sm text-slate-600">Running {personas.find((p) => p.id === runningId)?.name} with {selectedModel?.label}. This can take a few minutes; keep this page open.</p>}
      <div className="space-y-3">
        {!personas.length && <p className="text-sm text-slate-500">Create a persona to start a survey run.</p>}
        {personas.map((persona) => <div key={persona.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
          <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{persona.name}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{Object.entries(persona.attributes || {}).map(([key, value]) => `${key}: ${value}`).join(" | ")}</p></div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => runPersona(persona)} disabled={busy || !selectedModel?.configured} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50">{runningId === persona.id ? "Running..." : "Run survey"}</button>
            {onDelete && <button type="button" aria-label={`Delete persona ${persona.name}`} disabled={busy} onClick={() => onDelete(persona)} className="text-xs text-rose-700 disabled:opacity-50">Delete</button>}
          </div>
        </div>)}
      </div>
      {runs.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">Completed runs ({runs.length})</summary><ul className="mt-3 max-h-64 space-y-2 overflow-y-auto">{runs.map((run) => <li key={run.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 p-3"><span>#{run.id} · {personas.find((p) => p.id === run.persona_id)?.name || "Persona"} · {run.model_label} · {run.tasks} tasks</span><Link className="font-medium text-indigo-700 underline" to={`/results/${surveyId}?${new URLSearchParams({ source: "llm", persona_id: String(run.persona_id), model_id: run.model_id, run_id: String(run.id) })}`}>View run results</Link></li>)}</ul></details>}
    </section>
  );
}
