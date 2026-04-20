import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Animated,
    Modal,
    Platform,
    SafeAreaView,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import SettingsScreen from "./SettingsScreen";
import {
    DEFAULT_PREFS,
    Preferences,
    buildPrefsPrompt,
    buildReferencesPrompt,
} from "./preferences";

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const ANTHROPIC_API_KEY = process.env.EXPO_PUBLIC_ANTHROPIC_API_KEY ?? "";
const MODEL = "claude-sonnet-4-20250514";

// ─── TYPES ────────────────────────────────────────────────────────────────────
interface Macro {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface Ingredient {
  name: string;
  amount: string;
}

interface Recipe {
  emoji: string;
  name: string;
  category: string;
  prepTime: string;
  portions: string;
  shelfLife: string;
  macros: Macro;
  ingredients: Ingredient[];
  steps: string[];
  mealPrepTip: string;
}

// ─── PROMPT ───────────────────────────────────────────────────────────────────
const BASE_SYSTEM_PROMPT = `Du bist ein Ernährungsexperte und Profi-Koch, spezialisiert auf gesunde, meal-prep-gerechte Gerichte.
Generiere ein vielfältiges, gesundes und leckeres Rezept. Antworte NUR mit einem JSON-Objekt, ohne Markdown, ohne Erklärung, ohne Backticks.

Das JSON muss exakt dieses Format haben:
{
  "emoji": "🥗",
  "name": "Rezeptname",
  "category": "Frühstück|Mittag|Abend|Snack",
  "prepTime": "15 Min",
  "portions": "4 Portionen",
  "shelfLife": "4 Tage im Kühlschrank",
  "macros": { "kcal": 520, "protein": 38, "carbs": 45, "fat": 18 },
  "ingredients": [
    { "name": "Hähnchenbrust", "amount": "600g" }
  ],
  "steps": [
    "Schritt 1 der Zubereitung.",
    "Schritt 2 der Zubereitung."
  ],
  "mealPrepTip": "Portioniere das Gericht direkt nach dem Kochen in 4 luftdichte Behälter."
}

Wichtig:
- Wähle jedes Mal ein ANDERES Gericht
- Viel Protein, wenig verarbeitete Zutaten, viel Gemüse
- Einfach batch-cookbar
- Macros pro Portion
- 4-6 Zutaten, 3-5 Schritte`;

// ─── API ──────────────────────────────────────────────────────────────────────
// fetchRecipe handles two modes:
//   1) Random generation respecting prefs + references (requestedDish = null)
//   2) Specific dish request (requestedDish set) — user explicitly asked for
//      this dish, so we prioritize it over cuisine/meal-type filters and skip
//      the style-anchor hint (the anchor IS the requested dish itself).
async function fetchRecipe(
  excludeNames: string[],
  prefs: Preferences,
  favoriteNames: string[],
  requestedDish: string | null = null,
): Promise<Recipe> {
  let systemPrompt = BASE_SYSTEM_PROMPT + buildPrefsPrompt(prefs);

  if (requestedDish) {
    // Specific dish mode: the dish wins over filters that would conflict with it.
    systemPrompt += `\n\nDer User möchte konkret das Gericht "${requestedDish}". Generiere GENAU dieses Gericht im oben beschriebenen JSON-Format.

Bei Konflikten mit den Nutzer-Präferenzen:
- Portionen und Zubereitungszeit: unbedingt einhalten.
- Ernährungsweise (z. B. vegan, glutenfrei): Rezept entsprechend anpassen (z. B. vegane Variante), nicht ignorieren.
- Küchen-Filter und Mahlzeit-Typ: IGNORIEREN — das gewünschte Gericht hat Vorrang.
- Fitness-Ziel: als grobe Orientierung, aber das Gericht nicht unkenntlich machen.`;
  } else {
    // Random mode: include style anchors + exclude already-seen dishes.
    systemPrompt += buildReferencesPrompt(
      favoriteNames,
      prefs.referenceRecipes,
    );
    if (excludeNames.length > 0) {
      systemPrompt += `\n\nBitte KEINES dieser Gerichte vorschlagen: ${excludeNames.join(", ")}`;
    }
  }

  const userMessage = requestedDish
    ? `Generiere das Rezept für: ${requestedDish}. Nur JSON!`
    : "Generiere ein neues gesundes Meal-Prep Rezept. Nur JSON!";

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1000,
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: userMessage,
        },
      ],
    }),
  });

  const data = await response.json();
  const text =
    data.content?.find((b: { type: string }) => b.type === "text")?.text || "";
  const cleaned = text.replace(/```json|```/g, "").trim();
  return JSON.parse(cleaned);
}

// ─── COLORS ───────────────────────────────────────────────────────────────────
const C = {
  bg: "#0d1117",
  surface: "#161b22",
  surface2: "#1c2330",
  accent: "#4ade80",
  accent2: "#86efac",
  text: "#e6edf3",
  muted: "#7d8590",
  border: "#30363d",
  gold: "#fbbf24",
  danger: "#f85149",
};

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"recipes" | "favorites" | "search">(
    "recipes",
  );
  const [favorites, setFavorites] = useState<Recipe[]>([]);
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [showSettings, setShowSettings] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  // Tracks the last dish the user explicitly requested so that "Nochmal
  // versuchen" after an error retries the same request instead of silently
  // falling back to a random recipe.
  const [lastRequestedDish, setLastRequestedDish] = useState<string | null>(
    null,
  );
  const fadeAnim = useState(new Animated.Value(1))[0];

  const currentRecipe = recipes[currentIdx] || null;
  const isSaved = currentRecipe
    ? favorites.some((f) => f.name === currentRecipe.name)
    : false;

  const activeFilters = [
    prefs.cuisines.length > 0,
    prefs.diet !== "alles",
    prefs.prepTime !== "egal",
    prefs.mealType !== "alle",
    prefs.fitnessGoal !== "ausgewogen",
    prefs.portions !== 4,
    prefs.referenceRecipes.length > 0,
    prefs.excludedIngredients.length > 0,
  ].filter(Boolean).length;

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("mealprep_favs"),
      AsyncStorage.getItem("mealprep_prefs"),
    ]).then(([favs, savedPrefs]) => {
      if (favs) setFavorites(JSON.parse(favs));
      if (savedPrefs) {
        // Merge with defaults so newly added pref fields (e.g., referenceRecipes)
        // aren't undefined when loading prefs saved by an older app version.
        setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(savedPrefs) });
      }
    });
  }, []);

  const saveFavs = (favs: Recipe[]) => {
    setFavorites(favs);
    AsyncStorage.setItem("mealprep_favs", JSON.stringify(favs));
  };

  const savePrefs = (p: Preferences) => {
    setPrefs(p);
    AsyncStorage.setItem("mealprep_prefs", JSON.stringify(p));
  };

  const animateIn = () => {
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  const loadRecipe = useCallback(
    async (
      currentPrefs: Preferences = prefs,
      requestedDish: string | null = null,
    ) => {
      // Ensure the welcome screen is dismissed regardless of which entry point
      // triggered the load (handleStart vs. goNext before any recipe exists).
      setHasStarted(true);
      setLoading(true);
      setError(null);
      setLastRequestedDish(requestedDish);
      try {
        const names = recipes.map((r) => r.name);
        const favNames = favorites.map((f) => f.name);
        const recipe = await fetchRecipe(
          names,
          currentPrefs,
          favNames,
          requestedDish,
        );
        setRecipes((prev) => {
          const next = [...prev, recipe];
          setCurrentIdx(next.length - 1);
          return next;
        });
        animateIn();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Unbekannter Fehler");
      } finally {
        setLoading(false);
      }
    },
    [recipes, prefs, favorites],
  );

  const retryLoad = () => loadRecipe(prefs, lastRequestedDish);

  const handleSearchSubmit = async () => {
    const dish = searchQuery.trim();
    if (!dish) return;
    // Switch view immediately so loading/error state renders in the main view
    // (consistent with how other loads look), then clear the input.
    setView("recipes");
    setSearchQuery("");
    await loadRecipe(prefs, dish);
  };

  const handleStart = async () => {
    setHasStarted(true);
    await loadRecipe();
  };

  const handleSettingsClose = (newPrefs: Preferences) => {
    savePrefs(newPrefs);
    setShowSettings(false);
    if (hasStarted) {
      setRecipes([]);
      setCurrentIdx(0);
      setTimeout(() => loadRecipe(newPrefs), 100);
    }
  };

  const goNext = async () => {
    if (currentIdx < recipes.length - 1) {
      setCurrentIdx((i) => i + 1);
      animateIn();
    } else {
      await loadRecipe();
    }
  };

  const goPrev = () => {
    if (currentIdx > 0) {
      setCurrentIdx((i) => i - 1);
      animateIn();
    }
  };

  const toggleSave = () => {
    if (!currentRecipe) return;
    if (isSaved) {
      saveFavs(favorites.filter((f) => f.name !== currentRecipe.name));
    } else {
      saveFavs([currentRecipe, ...favorites]);
    }
  };

  const openFav = (recipe: Recipe) => {
    const idx = recipes.findIndex((r) => r.name === recipe.name);
    if (idx >= 0) {
      setCurrentIdx(idx);
    } else {
      setRecipes((prev) => {
        setCurrentIdx(prev.length);
        return [...prev, recipe];
      });
    }
    setView("recipes");
    animateIn();
  };

  const removeFav = (name: string) => {
    Alert.alert("Favorit entfernen", "Wirklich aus Favoriten entfernen?", [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Entfernen",
        style: "destructive",
        onPress: () => saveFavs(favorites.filter((f) => f.name !== name)),
      },
    ]);
  };

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* Settings Modal */}
      <Modal visible={showSettings} animationType="slide">
        <SettingsScreen
          prefs={prefs}
          onChange={(p) => setPrefs(p)}
          onClose={() => handleSettingsClose(prefs)}
        />
      </Modal>

      {/* Header */}
      <View style={s.header}>
        <View style={s.headerTop}>
          <Text style={s.logo}>
            meal<Text style={s.logoWhite}>prep</Text> ✦
          </Text>
          <TouchableOpacity
            style={s.settingsBtn}
            onPress={() => setShowSettings(true)}
          >
            <Text style={s.settingsBtnText}>⚙ Filter</Text>
            {activeFilters > 0 && (
              <View style={s.filterBadge}>
                <Text style={s.filterBadgeText}>{activeFilters}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
        <View style={s.tabs}>
          <TouchableOpacity
            style={[s.tab, view === "recipes" && s.tabActive]}
            onPress={() => setView("recipes")}
          >
            <Text style={[s.tabText, view === "recipes" && s.tabTextActive]}>
              🍽 Rezepte
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.tab, view === "favorites" && s.tabActive]}
            onPress={() => setView("favorites")}
          >
            <Text style={[s.tabText, view === "favorites" && s.tabTextActive]}>
              ★ Gespeichert{" "}
              {favorites.length > 0 ? `(${favorites.length})` : ""}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.tab, view === "search" && s.tabActive]}
            onPress={() => setView("search")}
          >
            <Text style={[s.tabText, view === "search" && s.tabTextActive]}>
              🎯 Wunsch
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active filter hint */}
      {activeFilters > 0 && view === "recipes" && (
        <View style={s.filterHint}>
          <Text style={s.filterHintText}>
            ✦ {activeFilters} Filter aktiv
            {prefs.cuisines.length > 0 ? ` · ${prefs.cuisines.join(", ")}` : ""}
            {prefs.diet !== "alles" ? ` · ${prefs.diet}` : ""}
            {prefs.fitnessGoal !== "ausgewogen"
              ? ` · ${prefs.fitnessGoal}`
              : ""}
            {prefs.referenceRecipes.length > 0
              ? ` · ${prefs.referenceRecipes.length} Referenz${prefs.referenceRecipes.length === 1 ? "" : "en"}`
              : ""}
            {prefs.excludedIngredients.length > 0
              ? ` · ${prefs.excludedIngredients.length} ausgeschlossen`
              : ""}
          </Text>
        </View>
      )}

      {/* Content */}
      <ScrollView style={s.scroll} contentContainerStyle={s.scrollContent}>
        {view === "recipes" && (
          <>
            {!hasStarted && !loading && (
              <View style={s.welcomeBox}>
                <Text style={s.welcomeEmoji}>🥗</Text>
                <Text style={s.welcomeTitle}>
                  Bereit für dein{"\n"}nächstes Meal Prep?
                </Text>
                <Text style={s.welcomeSubtitle}>
                  Stelle vorher deine Präferenzen ein oder starte direkt.
                </Text>
                <TouchableOpacity style={s.startBtn} onPress={handleStart}>
                  <Text style={s.startBtnText}>✦ Rezept generieren</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.settingsLinkBtn}
                  onPress={() => setShowSettings(true)}
                >
                  <Text style={s.settingsLinkText}>
                    ⚙ Präferenzen einstellen
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            {loading && (
              <View style={s.loadingBox}>
                <ActivityIndicator size="large" color={C.accent} />
                <Text style={s.loadingText}>
                  KI kocht für dich...{"\n"}Ein neues Rezept wird generiert 🌿
                </Text>
              </View>
            )}
            {error && !loading && (
              <View style={s.errorBox}>
                <Text style={s.errorText}>Fehler: {error}</Text>
                <TouchableOpacity style={s.retryBtn} onPress={retryLoad}>
                  <Text style={s.retryText}>Nochmal versuchen</Text>
                </TouchableOpacity>
              </View>
            )}
            {!loading && !error && currentRecipe && (
              <Animated.View style={{ opacity: fadeAnim }}>
                <RecipeCard recipe={currentRecipe} />
              </Animated.View>
            )}
          </>
        )}
        {view === "favorites" && (
          <FavoritesView
            favorites={favorites}
            onOpen={openFav}
            onRemove={removeFav}
          />
        )}
        {view === "search" && (
          <SearchView
            query={searchQuery}
            onChangeQuery={setSearchQuery}
            onSubmit={handleSearchSubmit}
            loading={loading}
          />
        )}
      </ScrollView>

      {/* Nav Bar — erst nach dem Start anzeigen, damit die Zurück/Nächstes-
          Buttons auf dem Welcome Screen nicht verwirren. */}
      {view === "recipes" && hasStarted && (
        <View style={s.navBar}>
          {recipes.length > 0 && (
            <Text style={s.counter}>
              Rezept {currentIdx + 1} von {recipes.length}
            </Text>
          )}
          <View style={s.navRow}>
            <TouchableOpacity
              style={[s.navBtn, currentIdx === 0 && s.navBtnDisabled]}
              onPress={goPrev}
              disabled={currentIdx === 0 || loading}
            >
              <Text style={s.navBtnText}>← Zurück</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.saveBtn, isSaved && s.saveBtnActive]}
              onPress={toggleSave}
            >
              <Text style={[s.saveBtnText, isSaved && s.saveBtnTextActive]}>
                {isSaved ? "★" : "☆"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.navBtn, s.navBtnPrimary]}
              onPress={goNext}
              disabled={loading}
            >
              <Text style={[s.navBtnText, s.navBtnPrimaryText]}>
                {loading ? "..." : "Nächstes →"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

// ─── RECIPE CARD ──────────────────────────────────────────────────────────────
function RecipeCard({ recipe }: { recipe: Recipe }) {
  return (
    <View style={s.card}>
      <View style={s.hero}>
        <Text style={s.heroEmoji}>{recipe.emoji}</Text>
        <Text style={s.heroTitle}>{recipe.name}</Text>
        <View style={s.badges}>
          <Badge text={`🌿 ${recipe.category}`} color="green" />
          <Badge text={`⏱ ${recipe.prepTime}`} color="blue" />
          <Badge text={`📦 ${recipe.portions}`} color="orange" />
          {recipe.shelfLife && (
            <Badge text={`❄️ ${recipe.shelfLife}`} color="green" />
          )}
        </View>
      </View>
      <View style={s.cardBody}>
        <SectionTitle>Makros pro Portion</SectionTitle>
        <View style={s.macros}>
          {[
            { v: String(recipe.macros?.kcal), l: "kcal" },
            { v: `${recipe.macros?.protein}g`, l: "Protein" },
            { v: `${recipe.macros?.carbs}g`, l: "Carbs" },
            { v: `${recipe.macros?.fat}g`, l: "Fett" },
          ].map((m) => (
            <View style={s.macro} key={m.l}>
              <Text style={s.macroValue}>{m.v}</Text>
              <Text style={s.macroLabel}>{m.l}</Text>
            </View>
          ))}
        </View>
        <SectionTitle>Zutaten</SectionTitle>
        {recipe.ingredients?.map((ing, i) => (
          <View style={s.ingredient} key={i}>
            <View style={s.ingredientDot} />
            <Text style={s.ingredientName}>{ing.name}</Text>
            <Text style={s.ingredientAmount}>{ing.amount}</Text>
          </View>
        ))}
        <SectionTitle>Zubereitung</SectionTitle>
        {recipe.steps?.map((step, i) => (
          <View style={s.step} key={i}>
            <View style={s.stepNum}>
              <Text style={s.stepNumText}>{i + 1}</Text>
            </View>
            <Text style={s.stepText}>{step}</Text>
          </View>
        ))}
        {recipe.mealPrepTip && (
          <>
            <SectionTitle>Meal Prep Tipp</SectionTitle>
            <View style={s.tipBox}>
              <Text style={s.tipText}>💡 {recipe.mealPrepTip}</Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

// ─── FAVORITES VIEW ───────────────────────────────────────────────────────────
function FavoritesView({
  favorites,
  onOpen,
  onRemove,
}: {
  favorites: Recipe[];
  onOpen: (r: Recipe) => void;
  onRemove: (name: string) => void;
}) {
  if (favorites.length === 0) {
    return (
      <View style={s.emptyState}>
        <Text style={s.emptyIcon}>☆</Text>
        <Text style={s.emptyText}>
          Noch keine Favoriten gespeichert.{"\n"}Drück das ☆ bei einem Rezept!
        </Text>
      </View>
    );
  }
  return (
    <View>
      {favorites.map((fav, i) => (
        <TouchableOpacity key={i} style={s.favItem} onPress={() => onOpen(fav)}>
          <Text style={s.favEmoji}>{fav.emoji}</Text>
          <View style={s.favInfo}>
            <Text style={s.favName}>{fav.name}</Text>
            <Text style={s.favMeta}>
              {fav.category} · {fav.prepTime} · {fav.macros?.protein}g Protein
            </Text>
          </View>
          <TouchableOpacity onPress={() => onRemove(fav.name)}>
            <Text style={s.favDel}>✕</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      ))}
    </View>
  );
}

// ─── SEARCH VIEW ──────────────────────────────────────────────────────────────
const SEARCH_EXAMPLES = [
  "Gyudon",
  "Chicken Teriyaki",
  "Shakshuka",
  "Linsen-Dal",
  "Chili sin Carne",
  "Poke Bowl",
];

function SearchView({
  query,
  onChangeQuery,
  onSubmit,
  loading,
}: {
  query: string;
  onChangeQuery: (v: string) => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  const canSubmit = query.trim().length > 0 && !loading;
  return (
    <View style={s.searchBox}>
      <Text style={s.searchEmoji}>🎯</Text>
      <Text style={s.searchTitle}>Was möchtest du kochen?</Text>
      <Text style={s.searchSubtitle}>
        Tippe ein Gericht — die KI erstellt das Rezept inkl. Macros, Zutaten und
        Meal-Prep-Tipp.
      </Text>
      <TextInput
        style={s.searchInput}
        placeholder="z. B. Gyudon, Spaghetti Carbonara, Chicken Tikka…"
        placeholderTextColor={C.muted}
        value={query}
        onChangeText={onChangeQuery}
        onSubmitEditing={onSubmit}
        returnKeyType="send"
        editable={!loading}
        autoCorrect={false}
      />
      <TouchableOpacity
        style={[s.searchBtn, !canSubmit && s.searchBtnDisabled]}
        onPress={onSubmit}
        disabled={!canSubmit}
      >
        <Text style={s.searchBtnText}>
          {loading ? "KI kocht…" : "✦ Rezept generieren"}
        </Text>
      </TouchableOpacity>
      <Text style={s.searchExamplesLabel}>Oder direkt eins probieren:</Text>
      <View style={s.searchExamples}>
        {SEARCH_EXAMPLES.map((ex) => (
          <TouchableOpacity
            key={ex}
            style={s.searchChip}
            onPress={() => onChangeQuery(ex)}
            disabled={loading}
          >
            <Text style={s.searchChipText}>{ex}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

// ─── SMALL COMPONENTS ─────────────────────────────────────────────────────────
function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Text style={s.sectionTitle}>{children}</Text>;
}

function Badge({
  text,
  color,
}: {
  text: string;
  color: "green" | "blue" | "orange";
}) {
  const colors = {
    green: {
      bg: "rgba(74,222,128,0.1)",
      text: "#86efac",
      border: "rgba(74,222,128,0.3)",
    },
    blue: {
      bg: "rgba(96,165,250,0.1)",
      text: "#93c5fd",
      border: "rgba(96,165,250,0.3)",
    },
    orange: {
      bg: "rgba(251,191,36,0.1)",
      text: "#fbbf24",
      border: "rgba(251,191,36,0.3)",
    },
  };
  const c = colors[color];
  return (
    <View style={[s.badge, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Text style={[s.badgeText, { color: c.text }]}>{text}</Text>
    </View>
  );
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: {
    paddingHorizontal: 16,
    paddingTop:
      Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) + 12 : 12,
    paddingBottom: 12,
    backgroundColor: C.bg,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  headerTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  logo: { fontSize: 22, fontWeight: "900", color: C.accent },
  logoWhite: { color: C.text },
  settingsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  settingsBtnText: { color: C.text, fontSize: 13, fontWeight: "500" },
  filterBadge: {
    backgroundColor: C.accent,
    borderRadius: 10,
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: { color: "#000", fontSize: 10, fontWeight: "800" },
  filterHint: {
    backgroundColor: "rgba(74,222,128,0.06)",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(74,222,128,0.15)",
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  filterHintText: { color: C.accent, fontSize: 11, fontWeight: "500" },
  tabs: { flexDirection: "row", gap: 8 },
  tab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
  },
  tabActive: { backgroundColor: C.accent, borderColor: C.accent },
  tabText: { color: C.muted, fontSize: 13, fontWeight: "500" },
  tabTextActive: { color: "#000", fontWeight: "700" },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  loadingBox: { alignItems: "center", paddingVertical: 80, gap: 16 },
  loadingText: {
    color: C.muted,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
  },
  errorBox: {
    backgroundColor: "rgba(248,81,73,0.1)",
    borderWidth: 1,
    borderColor: "rgba(248,81,73,0.3)",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    marginVertical: 20,
  },
  errorText: { color: "#fca5a5", fontSize: 14, textAlign: "center" },
  retryBtn: {
    marginTop: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: C.accent,
    borderRadius: 10,
  },
  retryText: { color: "#000", fontWeight: "700", fontSize: 14 },
  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    overflow: "hidden",
  },
  hero: { backgroundColor: "#0d2a1a", padding: 24 },
  heroEmoji: { fontSize: 52, marginBottom: 12 },
  heroTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: C.text,
    lineHeight: 30,
    marginBottom: 10,
  },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  badgeText: { fontSize: 11, fontWeight: "500" },
  cardBody: { padding: 20 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: C.muted,
    marginBottom: 12,
    marginTop: 20,
  },
  macros: { flexDirection: "row", gap: 8 },
  macro: {
    flex: 1,
    backgroundColor: C.surface2,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
  },
  macroValue: { fontSize: 17, fontWeight: "700", color: C.accent },
  macroLabel: { fontSize: 10, color: C.muted, marginTop: 2 },
  ingredient: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  ingredientDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: C.accent,
  },
  ingredientName: { flex: 1, fontSize: 14, color: C.text },
  ingredientAmount: { fontSize: 13, color: C.muted },
  step: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 14,
    alignItems: "flex-start",
  },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: C.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  stepNumText: { color: "#000", fontSize: 12, fontWeight: "700" },
  stepText: { flex: 1, fontSize: 14, color: "#c9d1d9", lineHeight: 22 },
  tipBox: {
    backgroundColor: "rgba(74,222,128,0.06)",
    borderWidth: 1,
    borderColor: "rgba(74,222,128,0.2)",
    borderRadius: 12,
    padding: 14,
  },
  tipText: { fontSize: 13, color: C.accent2, lineHeight: 20 },
  navBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === "android" ? 24 : 16,
    backgroundColor: C.bg,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  counter: {
    textAlign: "center",
    fontSize: 12,
    color: C.muted,
    marginBottom: 8,
  },
  navRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  navBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: "center",
  },
  navBtnDisabled: { opacity: 0.3 },
  navBtnPrimary: { backgroundColor: C.accent, borderColor: C.accent },
  navBtnText: { color: C.text, fontSize: 15, fontWeight: "500" },
  navBtnPrimaryText: { color: "#000", fontWeight: "700" },
  saveBtn: {
    width: 50,
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnActive: {
    backgroundColor: "rgba(251,191,36,0.1)",
    borderColor: C.gold,
  },
  saveBtnText: { fontSize: 22, color: C.muted },
  saveBtnTextActive: { color: C.gold },
  emptyState: { alignItems: "center", paddingVertical: 60 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyText: {
    fontSize: 15,
    color: C.muted,
    textAlign: "center",
    lineHeight: 24,
  },
  favItem: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 12,
  },
  favEmoji: { fontSize: 32 },
  favInfo: { flex: 1 },
  favName: { fontSize: 16, fontWeight: "700", color: C.text, marginBottom: 4 },
  favMeta: { fontSize: 12, color: C.muted },
  favDel: { fontSize: 18, color: C.muted, padding: 4 },

  // Welcome
  welcomeBox: {
    alignItems: "center",
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  welcomeEmoji: { fontSize: 72, marginBottom: 24 },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: C.text,
    textAlign: "center",
    lineHeight: 36,
    marginBottom: 12,
  },
  welcomeSubtitle: {
    fontSize: 15,
    color: C.muted,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 36,
  },
  startBtn: {
    backgroundColor: C.accent,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 40,
    marginBottom: 14,
    width: "100%",
    alignItems: "center",
  },
  startBtnText: { color: "#000", fontSize: 17, fontWeight: "800" },
  settingsLinkBtn: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 40,
    width: "100%",
    alignItems: "center",
    backgroundColor: C.surface,
  },
  settingsLinkText: { color: C.text, fontSize: 15, fontWeight: "500" },

  // Search View
  searchBox: {
    alignItems: "center",
    paddingTop: 40,
    paddingHorizontal: 8,
  },
  searchEmoji: { fontSize: 56, marginBottom: 18 },
  searchTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: C.text,
    textAlign: "center",
    marginBottom: 10,
  },
  searchSubtitle: {
    fontSize: 14,
    color: C.muted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  searchInput: {
    width: "100%",
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === "ios" ? 14 : 10,
    fontSize: 15,
    color: C.text,
    marginBottom: 12,
  },
  searchBtn: {
    width: "100%",
    backgroundColor: C.accent,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 24,
  },
  searchBtnDisabled: { opacity: 0.4 },
  searchBtnText: { color: "#000", fontSize: 16, fontWeight: "800" },
  searchExamplesLabel: {
    alignSelf: "flex-start",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: C.muted,
    marginBottom: 10,
  },
  searchExamples: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignSelf: "flex-start",
  },
  searchChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface2,
  },
  searchChipText: { fontSize: 13, color: C.text, fontWeight: "500" },
});
