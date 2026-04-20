# MealPrep ✦

An Expo / React Native app that generates healthy, batch-cookable meal-prep recipes on demand using the Anthropic Claude API. Each recipe comes with per-portion macros, a short ingredient list, step-by-step instructions, and a meal-prep tip.

> **Note on language:** the user-facing UI is in **German**. The generator prompt, setting labels, and in-app copy are German by design. The codebase, configuration, and this README are in English.

---

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Anthropic API key & security](#anthropic-api-key--security)
- [Project structure](#project-structure)
- [How the generator works](#how-the-generator-works)
- [Data persistence](#data-persistence)
- [Available scripts](#available-scripts)
- [Building & deploying (EAS)](#building--deploying-eas)
- [Contributing](#contributing)
- [License](#license)

---

## Features

- **AI-generated recipes.** Each tap produces a new meal-prep recipe as strict JSON: name, emoji, category, prep time, portions, shelf life, macros (kcal/protein/carbs/fat), 4–6 ingredients, 3–5 steps, and a meal-prep tip.
- **Three modes** accessible via tabs:
  - **Rezepte** — random generation that respects your preferences.
  - **Gespeichert** — saved favourites.
  - **Wunsch** — request a specific dish by name (e.g., *Gyudon*, *Shakshuka*). The requested dish takes priority over cuisine / meal-type filters but still respects hard constraints like diet (vegan, gluten-free) and excluded ingredients.
- **Filters & preferences.** Cuisine (multi-select, 10 options), diet, prep time, meal type, fitness goal, portions (1 / 3 / 5), plus two free-form lists:
  - **Referenzrezepte** — style anchors the AI orients itself around.
  - **Ausgeschlossene Zutaten** — hard exclusions that never appear in generated recipes, even when implied by a specifically requested dish.
- **Favourites as style signal.** Saved favourites are automatically fed into the prompt as implicit style anchors alongside your manual reference dishes (capped at 15 entries total so the prompt stays lean).
- **Recipe history.** Previously generated recipes are kept in memory during the session so you can swipe back and forth between them.
- **Deduplication.** In random mode, already-seen dish names are excluded from the next generation to keep variety high.
- **Retry-aware errors.** If a request fails, *Nochmal versuchen* retries the exact same request (specific dish or random) instead of silently falling back.
- **Dark theme.** GitHub-dark-inspired palette (`#0d1117` background, mint accent).

## Screenshots

<!-- Add screenshots or a short demo GIF here -->
*Screenshots coming soon.*

## Tech stack

| Layer | Technology |
| --- | --- |
| Runtime | Expo SDK **54**, React Native **0.81.5**, React **19.1** |
| Language | TypeScript 5.9 |
| Navigation | `expo-router` 6 (file-based routing) |
| Storage | `@react-native-async-storage/async-storage` |
| AI backend | Anthropic Messages API (`claude-sonnet-4-20250514`) |
| Build & distribution | EAS Build / EAS Submit |
| Experiments enabled | New Architecture, Typed Routes, React Compiler |

## Requirements

- **Node.js** 18.7 or newer (matches the EAS CLI requirement).
- **npm** (or pnpm / yarn — `npm` is what the scripts are written against).
- **Expo Go** on a physical device for the quickest dev loop, or an iOS simulator / Android emulator for a local build.
- An **Anthropic API key** with access to Claude Sonnet — see the next section.

## Getting started

```bash
# 1) Clone & install
git clone <your-fork-url> mealprep-app
cd mealprep-app
npm install

# 2) Configure your Anthropic API key (see security note below)
echo "EXPO_PUBLIC_ANTHROPIC_API_KEY=sk-ant-..." > .env

# 3) Run
npx expo start
```

The start output lets you open the app in:

- Expo Go (scan the QR code)
- an iOS simulator (`i`)
- an Android emulator (`a`)
- the web (`w`)

On first launch you see the welcome screen; tap **Rezept generieren** to make the first API call, or **Präferenzen einstellen** to configure filters beforehand.

## Anthropic API key & security

The app reads the API key from `process.env.EXPO_PUBLIC_ANTHROPIC_API_KEY` (see `app/index.tsx`). Expo inlines any variable prefixed with `EXPO_PUBLIC_` into the client bundle at build time.

⚠️ **Security implications.** An `EXPO_PUBLIC_*` variable is **not a secret** — anyone with the built app (or the web bundle) can extract it. This is fine for local development and personal / internal builds, but if you plan to distribute the app publicly you should:

1. Remove the direct `fetch` to `api.anthropic.com` from the client.
2. Route the request through a small backend (serverless function, Cloudflare Worker, or a dedicated API gateway) that holds the real key and can apply rate-limits / usage caps.
3. Point the client at that backend instead.

### Model

The model is pinned in `app/index.tsx`:

```ts
const MODEL = "claude-sonnet-4-20250514";
```

Change it there if you want to swap models. `max_tokens` is set to `1000`, which comfortably fits the recipe JSON schema.

## Project structure

```
mealprep-app/
├── app/
│   ├── index.tsx           # Main screen: tabs, recipe card, fetch logic, styling
│   ├── SettingsScreen.tsx  # Modal for all preferences (chips, lists, portions)
│   └── preferences.ts      # Types, defaults, options, prompt builders
├── assets/                 # App icon, splash, adaptive icon variants
├── scripts/
│   └── generate_icons.py   # Regenerates the icon set
├── app.json                # Expo config (name, slug, icons, plugins, experiments)
├── eas.json                # EAS Build profiles
├── package.json
└── tsconfig.json
```

A couple of notes:

- The app uses `expo-router` for entry (`"main": "expo-router/entry"`), but the navigation is intentionally flat — there is a single route (`app/index.tsx`) and the settings UI is a `Modal` rendered from the main screen. Keeping it in one place matches the feature surface and avoids boilerplate for a single-screen app.
- All colours live in a single `C` object at the top of each screen (`app/index.tsx`, `SettingsScreen.tsx`). Change the accent there to re-skin the app.

## How the generator works

Every API call is assembled in two layers:

1. **Base system prompt** (`BASE_SYSTEM_PROMPT` in `app/index.tsx`) that fixes the exact JSON schema and the nutritional guardrails ("high protein, low processed, plenty of vegetables, 4–6 ingredients, 3–5 steps").
2. **Prompt additions** derived from the current `Preferences` object via helpers in `app/preferences.ts`:
   - `buildPrefsPrompt(prefs)` — adds filter lines for cuisine, diet, excluded ingredients, prep time, meal type, fitness goal, and portions. Excluded ingredients use intentionally strong wording so they are respected even when the user asks for a dish that traditionally contains them (e.g., *Carbonara* with excluded eggs → adapted version).
   - `buildReferencesPrompt(favorites, manualRefs)` — combines your favourites with any manually entered reference dishes, deduplicated and capped at 15, and passes them as **style anchors** rather than exact templates.

In **specific-dish mode** (Wunsch tab), the prompt changes: cuisine and meal-type filters are intentionally ignored ("the requested dish wins"), while diet and excluded-ingredient constraints continue to apply.

The raw response is JSON parsed directly; markdown fences are stripped defensively.

## Data persistence

Two keys in `AsyncStorage`:

| Key | Contents |
| --- | --- |
| `mealprep_favs` | `Recipe[]` — the user's saved favourites |
| `mealprep_prefs` | `Preferences` — all filter selections plus reference and excluded lists |

On load, saved preferences are merged with `DEFAULT_PREFS` so that newly added preference fields do not come back as `undefined` for users upgrading from older app versions.

## Available scripts

```bash
npm run start     # expo start
npm run android   # expo start --android
npm run ios       # expo start --ios
npm run web       # expo start --web
npm run lint      # expo lint (ESLint via eslint-config-expo)
npm run reset-project  # moves the starter code to app-example/ and creates a blank app/
```

## Building & deploying (EAS)

The project is preconfigured for [EAS Build](https://docs.expo.dev/eas/). Build profiles live in `eas.json`:

| Profile | Distribution | Notes |
| --- | --- | --- |
| `development` | internal | Dev client build — ideal for running custom native modules locally. |
| `preview` | internal | Release-like build for internal testers (e.g., TestFlight-internal or Play Internal App Sharing). |
| `production` | store | `autoIncrement: true` — build number bumps automatically. |

### Identifiers

- **Android package:** `com.monocledorge98.mealprepapp`
- **iOS bundle ID:** not yet set — add an `ios.bundleIdentifier` to `app.json` before your first iOS build.
- **EAS project ID:** configured in `app.json` under `extra.eas.projectId`.

### Typical flow

```bash
npm install -g eas-cli
eas login
eas build --profile preview --platform android    # or ios, or all
eas submit --platform android                     # once you have a store listing
```

If you fork this repo, you will need to:

1. Create your own Expo account and run `eas init` to generate a new `projectId`.
2. Replace the Android package / add an iOS bundle ID to something you own.
3. Set `EXPO_PUBLIC_ANTHROPIC_API_KEY` as an EAS secret (`eas secret:create`) **or** — preferred — front the API with your own backend as described in the security note above.

## Contributing

Contributions are welcome. A couple of practical notes before opening a PR:

- **Keep UI strings German.** This is the intended user experience; English code comments are fine but anything the user reads should stay in German.
- **Keep changes surgical.** The app is in daily use; prefer targeted fixes to the observed symptom over broad refactors, unless the PR is explicitly a refactor.
- **Run the linter** (`npm run lint`) before pushing.
- **No new top-level dependencies** without a short justification in the PR description — keeping the dependency tree small matters for bundle size.

## License

No license has been declared yet. Until one is added, the repository is **all-rights-reserved** by default under copyright law; contact the author before reusing substantial portions. If you intend to open-source this, add a `LICENSE` file (MIT is a reasonable default for an Expo project).
