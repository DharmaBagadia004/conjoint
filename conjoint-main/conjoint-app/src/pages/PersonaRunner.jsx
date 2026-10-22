import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import PersonaSimulationPanel from "../components/PersonaSimulationPanel";
import { v4 as uuidv4 } from "uuid";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function PersonaRunner() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [survey, setSurvey] = useState(null);
  const [personas, setPersonas] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [personaName, setPersonaName] = useState("");
  const [runs, setRuns] = useState([]);
  const [isSavingPersona, setIsSavingPersona] = useState(false);

  const [rows, setRows] = useState([
    { id: uuidv4(), key: "", value: "" }
  ]);

  const loadData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setIsLoading(true);
      const [surveyRes, personasRes, runsRes] = await Promise.all([
        axios.get(`${API_URL}/conjoint-surveys/${id}`),
        axios.get(`${API_URL}/conjoint-surveys/${id}/personas`),
        axios.get(`${API_URL}/conjoint-surveys/${id}/persona-runs`)
      ]);
      setSurvey(surveyRes.data);
      setPersonas(personasRes.data);
      setRuns(runsRes.data);
    } catch (error) {
      console.error(error);
      alert("Unable to load survey/personas.");
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addRow = () => {
    setRows((prev) => [...prev, { id: uuidv4(), key: "", value: "" }]);
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, [field]: value } : row
      )
    );
  };

  const deleteRow = (rowId) => {
    setRows((prev) => prev.filter((row) => row.id !== rowId));
  };

  const buildAttributesObject = () => {
    const out = {};
    rows.forEach((row) => {
      const key = row.key.trim();
      const value = row.value.trim();
      if (key && value) {
        out[key] = value;
      }
    });
    return out;
  };

  const createPersona = async () => {
    const attributes = buildAttributesObject();

    if (!personaName.trim()) {
      alert("Persona name is required.");
      return;
    }
    if (Object.keys(attributes).length === 0) {
      alert("Add at least one persona attribute.");
      return;
    }

    try {
      setIsSavingPersona(true);
      await axios.post(
        `${API_URL}/conjoint-surveys/${id}/personas`,
        {
          name: personaName.trim(),
          attributes
        }
      );

      setPersonaName("");
      setRows([{ id: uuidv4(), key: "", value: "" }]);
      await loadData(false);
    } catch (error) {
      console.error(error);
      alert(error?.response?.data?.error || "Unable to create persona.");
    } finally {
      setIsSavingPersona(false);
    }
  };

  const refreshRuns = async () => {
    const { data } = await axios.get(`${API_URL}/conjoint-surveys/${id}/persona-runs`);
    setRuns(data);
  };

  const deletePersona = async (persona) => {
    const confirmed = window.confirm(
      `Delete persona "${persona.name}"?`
    );
    if (!confirmed) {
      return;
    }

    try {
      await axios.delete(
        `${API_URL}/conjoint-surveys/${id}/personas/${persona.id}`
      );
      await loadData(false);
    } catch (error) {
      console.error(error);
      alert(error?.response?.data?.error || "Unable to delete persona.");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-sm text-gray-500">Loading persona workspace...</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-gray-900">Create a Persona</h1>
            <p className="mt-2 text-sm text-gray-500">Create a persona for {survey?.title}, then run an optional simulation or continue to analysis.</p>
          </div>
          {personas.length > 0 ? (
            <button
              type="button"
              onClick={() => navigate(`/analysis-dashboard?surveyId=${id}`)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Skip simulation and view analysis
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">
            Define Persona
          </h2>

          <label className="block text-sm font-medium text-gray-700 mb-2">
            Persona Name
          </label>
          <input
            type="text"
            value={personaName}
            onChange={(e) => setPersonaName(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm mb-5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="e.g. Budget-conscious student"
          />

          <label className="block text-sm font-medium text-gray-700 mb-3">
            Persona Attributes
          </label>
          <div className="space-y-3 mb-4">
            {rows.map((row) => (
              <div key={row.id} className="flex gap-3">
                <input
                  type="text"
                  value={row.key}
                  onChange={(e) => updateRow(row.id, "key", e.target.value)}
                  className="w-1/2 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Attribute (e.g. Age)"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => updateRow(row.id, "value", e.target.value)}
                  className="w-1/2 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Value (e.g. 29)"
                />
                <button
                  onClick={() => deleteRow(row.id)}
                  className="text-sm text-red-500 hover:underline"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-4">
            <button
              onClick={addRow}
              className="text-sm text-indigo-600 font-medium hover:underline"
            >
              + Add Attribute
            </button>

            <button
              onClick={createPersona}
              disabled={isSavingPersona}
              className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 transition disabled:opacity-60"
            >
              {isSavingPersona ? "Saving..." : "Save Persona"}
            </button>
          </div>
        </div>

        <PersonaSimulationPanel
          surveyId={id}
          personas={personas}
          runs={runs}
          onComplete={refreshRuns}
          onDelete={deletePersona}
        />
      </div>
    </div>
  );
}

export default PersonaRunner;
