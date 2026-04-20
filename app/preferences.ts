// ─── PREFERENCES TYPES & DEFAULTS ────────────────────────────────────────────

export interface Preferences {
  cuisines: string[]; // [] = alle
  diet: string; // "alles" | "vegetarisch" | ...
  prepTime: string; // "egal" | "schnell" | "mittel"
  mealType: string; // "alle" | "frühstück" | ...
  fitnessGoal: string; // "ausgewogen" | "muskelaufbau" | ...
  portions: number; // 2 | 4 | 6
  referenceRecipes: string[]; // manual style-anchor dish names; favorites are added implicitly at prompt time
  excludedIngredients: string[]; // hard-exclude ingredients (dislikes / allergies) — must never appear in a generated recipe
}

export const DEFAULT_PREFS: Preferences = {
  cuisines: [],
  diet: "alles",
  prepTime: "egal",
  mealType: "alle",
  fitnessGoal: "ausgewogen",
  portions: 4,
  referenceRecipes: [],
  excludedIngredients: [],
};

export const CUISINE_OPTIONS = [
  { id: "italienisch", label: "🇮🇹 Italienisch" },
  { id: "asiatisch", label: "🥢 Asiatisch" },
  { id: "mexikanisch", label: "🌮 Mexikanisch" },
  { id: "mediterran", label: "🫒 Mediterran" },
  { id: "deutsch", label: "🥨 Deutsch" },
  { id: "indisch", label: "🍛 Indisch" },
  { id: "japanisch", label: "🍱 Japanisch" },
  { id: "nahöstlich", label: "🧆 Nahöstlich" },
  { id: "amerikanisch", label: "🍔 Amerikanisch" },
  { id: "griechisch", label: "🫙 Griechisch" },
];

export const DIET_OPTIONS = [
  { id: "alles", label: "🍽 Alles" },
  { id: "vegetarisch", label: "🥦 Vegetarisch" },
  { id: "vegan", label: "🌱 Vegan" },
  { id: "kein schwein", label: "🚫🐷 Kein Schwein" },
  { id: "glutenfrei", label: "🌾 Glutenfrei" },
  { id: "low carb", label: "📉 Low Carb" },
  { id: "high protein", label: "💪 High Protein" },
];

export const PREP_TIME_OPTIONS = [
  { id: "egal", label: "⏱ Egal" },
  { id: "schnell", label: "⚡ Schnell (< 20 Min)" },
  { id: "mittel", label: "🕐 Mittel (bis 45 Min)" },
];

export const MEAL_TYPE_OPTIONS = [
  { id: "alle", label: "🍽 Alle" },
  { id: "frühstück", label: "☀️ Frühstück" },
  { id: "mittagessen", label: "🥗 Mittagessen" },
  { id: "abendessen", label: "🌙 Abendessen" },
  { id: "snack", label: "🥜 Snack" },
];

export const FITNESS_GOAL_OPTIONS = [
  { id: "ausgewogen", label: "⚖️ Ausgewogen" },
  { id: "muskelaufbau", label: "💪 Muskelaufbau (High Protein)" },
  { id: "abnehmen", label: "🔥 Abnehmen (Low Kcal)" },
  { id: "ausdauer", label: "🚴 Ausdauer (High Carb)" },
];

export const PORTIONS_OPTIONS = [
  { id: 1, label: "1 Portion" },
  { id: 3, label: "3 Portionen" },
  { id: 5, label: "5 Portionen" },
];

// ─── BUILD PROMPT ADDITIONS FROM PREFS ───────────────────────────────────────
export function buildPrefsPrompt(prefs: Preferences): string {
  const lines: string[] = [];

  if (prefs.cuisines.length > 0) {
    lines.push(
      `- Cuisine: NUR aus diesen Küchen wählen: ${prefs.cuisines.join(", ")}`,
    );
  }
  if (prefs.diet !== "alles") {
    lines.push(`- Ernährungsweise: ${prefs.diet}`);
  }
  if (prefs.excludedIngredients.length > 0) {
    // Strong wording: excluded ingredients must be respected in BOTH random
    // and specific-dish modes. Even when the user requests a named dish that
    // traditionally contains one of these (e.g. Carbonara + excluded eggs),
    // the recipe must be adapted to omit or substitute the ingredient.
    lines.push(
      `- Ausgeschlossene Zutaten (darf NIE im Rezept vorkommen — nicht als Hauptzutat, nicht als Topping, nicht als Beilage, nicht als Option): ${prefs.excludedIngredients.join(", ")}. Passe Rezepte bei Bedarf an oder ersetze durch geeignete Alternativen.`,
    );
  }
  if (prefs.prepTime === "schnell") {
    lines.push(`- Zubereitungszeit: maximal 20 Minuten`);
  } else if (prefs.prepTime === "mittel") {
    lines.push(`- Zubereitungszeit: maximal 45 Minuten`);
  }
  if (prefs.mealType !== "alle") {
    lines.push(`- Mahlzeit-Typ: ${prefs.mealType}`);
  }
  if (prefs.fitnessGoal === "muskelaufbau") {
    lines.push(
      `- Fitness-Ziel: Muskelaufbau — mindestens 40g Protein pro Portion, proteinreiche Zutaten bevorzugen`,
    );
  } else if (prefs.fitnessGoal === "abnehmen") {
    lines.push(
      `- Fitness-Ziel: Abnehmen — maximal 450 kcal pro Portion, viel Volumen durch Gemüse`,
    );
  } else if (prefs.fitnessGoal === "ausdauer") {
    lines.push(
      `- Fitness-Ziel: Ausdauer/Cycling — komplexe Kohlenhydrate bevorzugen, mindestens 50g Carbs pro Portion`,
    );
  }
  lines.push(`- Portionen: Rezept für ${prefs.portions} Portionen berechnen`);

  return lines.length > 0
    ? `\n\nNutzer-Präferenzen (unbedingt einhalten):\n${lines.join("\n")}`
    : "";
}

// ─── BUILD REFERENCE RECIPES HINT ────────────────────────────────────────────
// Combines favorites (implicit) with manually entered reference recipes and
// turns them into a style-anchor prompt snippet. Caps the combined list so
// large favorite collections don't blow up the prompt.
const MAX_REFERENCES = 15;

export function buildReferencesPrompt(
  favoriteNames: string[],
  manualRefs: string[],
): string {
  // Deduplicate while preserving order: manual entries first (explicit intent),
  // then favorites (implicit signal).
  const seen = new Set<string>();
  const combined: string[] = [];
  for (const name of [...manualRefs, ...favoriteNames]) {
    const trimmed = name?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(trimmed);
    if (combined.length >= MAX_REFERENCES) break;
  }

  if (combined.length === 0) return "";

  return `\n\nStil-Anker (Gerichte, die dem User gefallen): ${combined.join(", ")}.\nOrientiere dich an deren Komplexität, Zutatenauswahl und Stil — aber kopiere sie NICHT 1:1, sondern generiere ein neues Rezept in ähnlicher Richtung.`;
}
