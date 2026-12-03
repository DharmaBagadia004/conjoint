export function rankObservedConfigurations(profiles, ascending = false) {
  const grouped = new Map();
  for (const profile of profiles) {
    for (const row of profile.observedConfigurations || []) {
      const key = JSON.stringify(Object.entries(row.levels).sort(([a], [b]) => a.localeCompare(b)));
      const entry = grouped.get(key) || { key, levels: row.levels, shown: 0, chosen: 0, contributors: [] };
      entry.shown += row.shown;
      entry.chosen += row.chosen;
      entry.contributors.push({ id: profile.id, name: profile.name, description: profile.description, shown: row.shown, chosen: row.chosen });
      grouped.set(key, entry);
    }
  }
  return [...grouped.values()].filter((row) => row.shown > 0 && (ascending || row.chosen > 0))
    .sort((a, b) => (ascending ? a.chosen - b.chosen : b.chosen - a.chosen) || a.key.localeCompare(b.key));
}
