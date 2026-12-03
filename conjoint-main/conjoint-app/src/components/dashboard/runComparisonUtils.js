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

const runPalette = ["#1d4ed8", "#ea580c", "#059669", "#7c3aed", "#e11d48", "#0891b2", "#a16207", "#be185d", "#4d7c0f", "#475569"];
const colorGroupKey = (profile) => JSON.stringify([String(profile.sourcePersonaId ?? profile.id), String(profile.modelId ?? "")]);

export function getRunColorMap(profiles, allGroups = profiles) {
  // Use the whole survey's groups so filtering or reordering runs keeps colors stable.
  const keys = [...new Set([...allGroups, ...profiles].map(colorGroupKey))].sort();
  const groupColors = new Map(keys.map((key, index) => [key,
    runPalette[index] ?? `hsl(${((index - runPalette.length) * 137.508 + 25) % 360} 65% 38%)`,
  ]));
  return Object.fromEntries(profiles.map((profile) => [profile.id, { stroke: groupColors.get(colorGroupKey(profile)) }]));
}
