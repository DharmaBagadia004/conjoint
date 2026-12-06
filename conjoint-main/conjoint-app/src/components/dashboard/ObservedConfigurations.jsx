import { useMemo } from "react";
import { rankObservedConfigurations } from "./observedConfigurationUtils";
import ProductMixCoordinates from "./ProductMixCoordinates";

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

export default function ObservedConfigurations({ profiles, attributes = [], groupByPersona = false }) {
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
      return { ...profile, positive: format(most), negative: format(least) };
    });
  }, [profiles, groupByPersona]);

  if (profiles.some((profile) => !profile.observedConfigurations)) return <p role="alert" className="text-sm text-amber-800">Observed configuration frequencies are unavailable for some results.</p>;
  return <ProductMixCoordinates profiles={chartProfiles} attributes={attributes} positiveLabel="Most chosen" negativeLabel="Least chosen" summary="observed choices" />;
}
