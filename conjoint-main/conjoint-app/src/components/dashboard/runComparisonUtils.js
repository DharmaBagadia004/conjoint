import { getPersonaColor } from "./personaColor";

// Keep each saved run independent; never replace a missing run with pooled results.
export function selectPersonaRuns(runs, personas, modelId, view, selectedRunIds = []) {
  if (view === "combined") return [];
  const selected = new Set(selectedRunIds.map(String));
  return personas.flatMap((persona) => {
    const matching = runs.filter((run) => run.model_id === modelId && String(run.persona_id) === String(persona.id));
    const visible = view === "latest"
      ? [...matching].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 1)
      : view === "run" ? matching.filter((run) => selected.has(String(run.id))) : matching;
    return visible.map((run) => ({ persona, run }));
  });
}

export function getRunColorMap(profiles) {
  return Object.fromEntries(profiles.map((profile) => [profile.id, { stroke: getPersonaColor(profile.sourcePersonaId ?? profile.id) }]));
}
