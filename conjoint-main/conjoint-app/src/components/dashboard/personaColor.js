const PERSONA_PALETTE = ["#d97706", "#8b5cf6", "#0891b2", "#059669", "#db2777", "#4f46e5", "#b45309", "#475569"];

export function getPersonaColor(id) {
  let hash = 0;
  for (const character of String(id ?? "")) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return PERSONA_PALETTE[hash % PERSONA_PALETTE.length];
}
