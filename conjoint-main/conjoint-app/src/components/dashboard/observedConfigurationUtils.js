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

// Summarize categorical choices as counts and per-result shares, not numeric level codes.
export function summarizeChosenLevels(profiles, attributes) {
  return attributes.flatMap((attribute) => {
    const name = attribute.name;
    const counts = profiles.map((profile) => {
      const levels = new Map();
      let total = 0;
      for (const row of profile.observedConfigurations || []) {
        const level = row.levels?.[name];
        if (level == null || !Number.isFinite(row.chosen) || !Number.isFinite(row.shown) || row.shown <= 0 || row.chosen < 0 || row.chosen > row.shown) continue;
        const key = String(level);
        levels.set(key, (levels.get(key) || 0) + row.chosen);
        total += row.chosen;
      }
      return { levels, total };
    });
    const candidates = attribute.rankedLevels || attribute.levels || [];
    const names = [...new Set([...candidates.map((level) => String(level.name ?? level.value)), ...counts.flatMap(({ levels }) => [...levels.keys()])])];
    const total = counts.reduce((sum, entry) => sum + entry.total, 0);
    return names.map((level) => {
      const values = counts.filter((entry) => entry.total > 0).map((entry) => (entry.levels.get(level) || 0) / entry.total).sort((a, b) => a - b);
      const n = values.length;
      const chosen = counts.reduce((sum, entry) => sum + (entry.levels.get(level) || 0), 0);
      const mean = n ? values.reduce((sum, value) => sum + value, 0) / n : null;
      const median = n ? (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2 : null;
      const sd = n > 1 ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1)) : null;
      return { attribute: name, level, chosen, total, share: total ? chosen / total : null, n, mean, median, sd };
    });
  });
}
