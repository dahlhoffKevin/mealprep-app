import React, { useState } from "react";
import {
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import {
    CUISINE_OPTIONS,
    DEFAULT_PREFS,
    DIET_OPTIONS,
    FITNESS_GOAL_OPTIONS,
    MEAL_TYPE_OPTIONS,
    PORTIONS_OPTIONS,
    Preferences,
    PREP_TIME_OPTIONS,
} from "./preferences";

const C = {
  bg: "#0d1117",
  surface: "#161b22",
  surface2: "#1c2330",
  accent: "#4ade80",
  text: "#e6edf3",
  muted: "#7d8590",
  border: "#30363d",
  gold: "#fbbf24",
  danger: "#f85149",
};

interface Props {
  prefs: Preferences;
  onChange: (prefs: Preferences) => void;
  onClose: () => void;
}

export default function SettingsScreen({ prefs, onChange, onClose }: Props) {
  const toggleCuisine = (id: string) => {
    const next = prefs.cuisines.includes(id)
      ? prefs.cuisines.filter((c) => c !== id)
      : [...prefs.cuisines, id];
    onChange({ ...prefs, cuisines: next });
  };

  const resetAll = () => onChange({ ...DEFAULT_PREFS });

  const activeCount = [
    prefs.cuisines.length > 0,
    prefs.diet !== "alles",
    prefs.prepTime !== "egal",
    prefs.mealType !== "alle",
    prefs.fitnessGoal !== "ausgewogen",
    prefs.portions !== 4,
    prefs.referenceRecipes.length > 0,
    prefs.excludedIngredients.length > 0,
  ].filter(Boolean).length;

  return (
    <View style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={onClose} style={s.closeBtn}>
          <Text style={s.closeBtnText}>← Zurück</Text>
        </TouchableOpacity>
        <Text style={s.title}>Einstellungen</Text>
        <TouchableOpacity onPress={resetAll} style={s.resetBtn}>
          <Text style={s.resetBtnText}>Reset</Text>
        </TouchableOpacity>
      </View>

      {activeCount > 0 && (
        <View style={s.activeBar}>
          <Text style={s.activeBarText}>
            ✦ {activeCount} Filter aktiv — nächstes Rezept berücksichtigt diese
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={s.scroll}>
        {/* Cuisines */}
        <Section title="🌍 Küche / Cuisine" subtitle="Mehrfachauswahl möglich">
          <View style={s.chipGrid}>
            {CUISINE_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                active={prefs.cuisines.includes(o.id)}
                onPress={() => toggleCuisine(o.id)}
                multi
              />
            ))}
          </View>
          {prefs.cuisines.length === 0 && (
            <Text style={s.hint}>Nichts ausgewählt = alle Küchen</Text>
          )}
        </Section>

        {/* Diet */}
        <Section title="🥗 Ernährungsweise">
          <View style={s.chipRow}>
            {DIET_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                active={prefs.diet === o.id}
                onPress={() => onChange({ ...prefs, diet: o.id })}
              />
            ))}
          </View>
        </Section>

        {/* Excluded Ingredients */}
        <Section
          title="🚫 Ausgeschlossene Zutaten"
          subtitle="Zutaten, die NIE in einem generierten Rezept auftauchen sollen — Dislikes, Allergien oder sonstige No-Gos. Wird auch bei der Direktanfrage respektiert (Rezept wird entsprechend angepasst)."
        >
          <StringListInput
            items={prefs.excludedIngredients}
            onAdd={(name) =>
              onChange({
                ...prefs,
                excludedIngredients: [...prefs.excludedIngredients, name],
              })
            }
            onRemove={(name) =>
              onChange({
                ...prefs,
                excludedIngredients: prefs.excludedIngredients.filter(
                  (i) => i !== name,
                ),
              })
            }
            placeholder="z. B. Pilze, Senf, Koriander…"
            emptyHint="Noch keine ausgeschlossenen Zutaten. Tippe eine Zutat ein und drücke +."
            chipStyle="danger"
          />
        </Section>

        {/* Prep Time */}
        <Section title="⏱ Zubereitungszeit">
          <View style={s.chipRow}>
            {PREP_TIME_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                active={prefs.prepTime === o.id}
                onPress={() => onChange({ ...prefs, prepTime: o.id })}
              />
            ))}
          </View>
        </Section>

        {/* Meal Type */}
        <Section title="🍽 Mahlzeit-Typ">
          <View style={s.chipRow}>
            {MEAL_TYPE_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                active={prefs.mealType === o.id}
                onPress={() => onChange({ ...prefs, mealType: o.id })}
              />
            ))}
          </View>
        </Section>

        {/* Fitness Goal */}
        <Section title="💪 Fitness-Ziel">
          <View style={s.chipRow}>
            {FITNESS_GOAL_OPTIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                active={prefs.fitnessGoal === o.id}
                onPress={() => onChange({ ...prefs, fitnessGoal: o.id })}
              />
            ))}
          </View>
        </Section>

        {/* Reference Recipes */}
        <Section
          title="🎯 Referenzrezepte"
          subtitle="Stil-Anker für die KI. Sie orientiert sich an diesen Gerichten in Sachen Komplexität und Zutaten-Stil. Deine Favoriten fließen automatisch mit ein."
        >
          <StringListInput
            items={prefs.referenceRecipes}
            onAdd={(name) =>
              onChange({
                ...prefs,
                referenceRecipes: [...prefs.referenceRecipes, name],
              })
            }
            onRemove={(name) =>
              onChange({
                ...prefs,
                referenceRecipes: prefs.referenceRecipes.filter(
                  (r) => r !== name,
                ),
              })
            }
            placeholder="z. B. Gyudon, Shakshuka, Ratatouille…"
            emptyHint="Noch keine Referenzen. Tippe ein Gericht ein und drücke +."
            chipStyle="accent"
          />
        </Section>

        {/* Portions */}
        <Section title="👥 Portionen">
          <View style={s.portionsRow}>
            {PORTIONS_OPTIONS.map((o) => (
              <TouchableOpacity
                key={o.id}
                style={[
                  s.portionBtn,
                  prefs.portions === o.id && s.portionBtnActive,
                ]}
                onPress={() => onChange({ ...prefs, portions: o.id })}
              >
                <Text
                  style={[
                    s.portionNum,
                    prefs.portions === o.id && s.portionNumActive,
                  ]}
                >
                  {o.id}
                </Text>
                <Text
                  style={[
                    s.portionLabel,
                    prefs.portions === o.id && s.portionLabelActive,
                  ]}
                >
                  Portionen
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </Section>

        <View style={{ height: 32 }} />
      </ScrollView>

      {/* Apply Button */}
      <View style={s.footer}>
        <TouchableOpacity style={s.applyBtn} onPress={onClose}>
          <Text style={s.applyBtnText}>
            ✓ Anwenden & Rezepte neu generieren
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── SUB COMPONENTS ───────────────────────────────────────────────────────────
function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {subtitle && <Text style={s.sectionSubtitle}>{subtitle}</Text>}
      {children}
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
  multi,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  multi?: boolean;
}) {
  const textColor = active ? (multi ? C.accent : "#000") : C.text;

  // Split emoji from text to avoid Android emoji rendering bug
  const match = label.match(/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\s*/u);
  const emoji = match ? match[0].trim() : "";
  const text = match ? label.slice(match[0].length) : label;

  return (
    <TouchableOpacity
      style={[s.chip, active && (multi ? s.chipActiveMulti : s.chipActive)]}
      onPress={onPress}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {emoji ? <Text style={{ fontSize: 13 }}>{emoji}</Text> : null}
        <Text style={[s.chipText, { color: textColor }]}>{text}</Text>
      </View>
    </TouchableOpacity>
  );
}

// Generic text-list input: used for both reference recipes (style anchors)
// and excluded ingredients (dietary hard-excludes). Same visual pattern, just
// different copy — factored out to avoid duplication and make future list
// inputs trivial.
function StringListInput({
  items,
  onAdd,
  onRemove,
  placeholder,
  emptyHint,
  chipStyle = "accent",
}: {
  items: string[];
  onAdd: (value: string) => void;
  onRemove: (value: string) => void;
  placeholder: string;
  emptyHint: string;
  // Optional visual differentiation between list types — accent (green) for
  // positive signals like references, danger (red-ish) for exclusions.
  chipStyle?: "accent" | "danger";
}) {
  const [input, setInput] = useState("");

  const submit = () => {
    const value = input.trim();
    if (!value) return;
    // Case-insensitive duplicate check
    if (items.some((i) => i.toLowerCase() === value.toLowerCase())) {
      setInput("");
      return;
    }
    onAdd(value);
    setInput("");
  };

  const chipStyles =
    chipStyle === "danger"
      ? [s.listChip, s.listChipDanger]
      : [s.listChip, s.listChipAccent];
  const chipTextStyles =
    chipStyle === "danger"
      ? [s.listChipText, s.listChipTextDanger]
      : [s.listChipText, s.listChipTextAccent];

  return (
    <>
      <View style={s.listInputRow}>
        <TextInput
          style={s.listInput}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={submit}
          returnKeyType="done"
          autoCorrect={false}
        />
        <TouchableOpacity
          style={[s.listAddBtn, !input.trim() && s.listAddBtnDisabled]}
          onPress={submit}
          disabled={!input.trim()}
        >
          <Text style={s.listAddBtnText}>+</Text>
        </TouchableOpacity>
      </View>
      {items.length > 0 ? (
        <View style={s.listChipRow}>
          {items.map((item) => (
            <TouchableOpacity
              key={item}
              style={chipStyles}
              onPress={() => onRemove(item)}
            >
              <Text style={chipTextStyles}>{item}</Text>
              <Text style={chipTextStyles}>×</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        <Text style={s.hint}>{emptyHint}</Text>
      )}
    </>
  );
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop:
      Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) + 12 : 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
    backgroundColor: C.bg,
  },
  closeBtn: { padding: 4 },
  closeBtnText: { color: C.accent, fontSize: 15, fontWeight: "600" },
  title: { fontSize: 17, fontWeight: "800", color: C.text },
  resetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
  },
  resetBtnText: { color: C.muted, fontSize: 13 },

  activeBar: {
    backgroundColor: "rgba(74,222,128,0.08)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(74,222,128,0.2)",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  activeBarText: { color: C.accent, fontSize: 12, fontWeight: "500" },

  scroll: { padding: 16 },

  section: {
    marginBottom: 24,
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: C.text,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 11,
    color: C.muted,
    marginBottom: 12,
  },
  hint: { fontSize: 11, color: C.muted, marginTop: 8, fontStyle: "italic" },

  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  chipActive: {
    backgroundColor: C.accent,
    borderColor: C.accent,
  },
  chipActiveMulti: {
    backgroundColor: "rgba(74,222,128,0.15)",
    borderColor: C.accent,
  },
  chipText: { fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: "#000", fontWeight: "700" },
  chipTextActiveMulti: { color: C.accent, fontWeight: "700" },

  portionsRow: { flexDirection: "row", gap: 10, marginTop: 10 },
  portionBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  portionBtnActive: { backgroundColor: C.accent, borderColor: C.accent },
  portionNum: { fontSize: 24, fontWeight: "800", color: C.muted },
  portionNumActive: { color: "#000" },
  portionLabel: { fontSize: 11, color: C.muted, marginTop: 2 },
  portionLabelActive: { color: "#000" },

  footer: {
    padding: 16,
    paddingBottom: Platform.OS === "android" ? 28 : 20,
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.bg,
  },
  applyBtn: {
    backgroundColor: C.accent,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  applyBtnText: { color: "#000", fontSize: 15, fontWeight: "800" },

  // Generic string-list input (used by references + exclusions)
  listInputRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    alignItems: "center",
  },
  listInput: {
    flex: 1,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 10 : 6,
    fontSize: 14,
    color: C.text,
  },
  listAddBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: C.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  listAddBtnDisabled: { opacity: 0.35 },
  listAddBtnText: {
    color: "#000",
    fontSize: 22,
    fontWeight: "800",
    lineHeight: 24,
  },
  listChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
  },
  listChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  listChipAccent: {
    borderColor: "rgba(74,222,128,0.3)",
    backgroundColor: "rgba(74,222,128,0.1)",
  },
  listChipDanger: {
    borderColor: "rgba(248,81,73,0.35)",
    backgroundColor: "rgba(248,81,73,0.1)",
  },
  listChipText: { fontSize: 13, fontWeight: "500" },
  listChipTextAccent: { color: C.accent },
  listChipTextDanger: { color: "#fca5a5" },
});
