<script setup lang="ts">
import FilterSelect from "./FilterSelect.vue";
import { computed, ref, watch, onMounted, nextTick } from "vue";
import {
  BookOpen,
  Heart,
  Tag,
  Plus,
  LayoutGrid,
  Settings,
  Search,
  SlidersHorizontal,
  Clock,
  ChevronLeft,
  Share,
  Ellipsis,
  Check,
  X,
  ChefHat,
  Minus,
  List,
  Trash2,
  Coffee,
  Carrot,
  CookingPot,
  Wheat,
  Soup,
  Salad,
  IceCreamBowl,
  Croissant,
  Cookie,
  GlassWater,
  Milk,
  Notebook,
  FolderMinus,
  History,
  Sparkles,
  Utensils,
  Folder,
  Camera,
  FilePlus,
  Clipboard,
  Download,
  FileInput,
  Printer,
  Copy,
  Pencil,
  Link2,
  RotateCcw,
} from "@lucide/vue";
import { get, set, del } from "idb-keyval";
import { marked } from "marked";
import DOMPurify from "dompurify";
import {
  blank,
  categories,
  lines,
  tags,
  duration,
  ingredient,
  type Recipe,
} from "./model.ts";
import { parse, photo, exportBook, recipeText, exportRecipe } from "./files.ts";
type Item = Recipe & { token?: string };
const { location, localStorage } = window;
const origin = location.origin;
const recipes = ref<Item[]>([]),
  user = ref(""),
  offline = ref(!navigator.onLine),
  loaded = ref(false);
const prefs = ref({
  favorites: [] as string[],
  sort: "Neueste",
  theme: "System",
  custom: [] as string[],
  removedDefaults: [] as string[],
});
const page = ref("Rezepte"),
  search = ref(""),
  favoritesOnly = ref(false),
  historyFilter = ref(""),
  categoryFilters = ref<string[]>([]),
  selected = ref<string[]>([]),
  limit = ref(0);
const collections = [
  "Rezepte",
  "Neu hinzugefügt",
  "Noch nicht gekocht",
  "Zuletzt gekocht",
];
const options = [
  "Alphabetisch",
  "Neueste",
  "Zuletzt bearbeitet",
  "Zuletzt gekocht",
  "Am häufigsten gekocht",
  "Kürzeste Gesamtzeit",
];
const collectionSort = computed(() =>
  historyFilter.value === "Zuletzt gekocht"
    ? options[3]
    : historyFilter.value === "Neu hinzugefügt"
      ? options[1]
      : undefined,
);
const collectionOptions = [
  { value: "", label: "Alle" },
  ...collections.slice(1).map((value) => ({ value, label: value })),
];
const sortOptions = options.map((value) => ({ value, label: value }));
const timeOptions = [0, 15, 30, 45, 60].map((value) => ({
  value,
  label: value ? `Bis ${value} Min.` : "Beliebig",
}));
function changeSort(value: string) {
  if (value === prefs.value.sort) return;
  prefs.value.sort = value;
  savePrefs();
}
const categoryIcons = new Map([
  ["Frühstück", Coffee],
  ["Vorspeisen", Carrot],
  ["Hauptgerichte", CookingPot],
  ["Beilagen", Wheat],
  ["Suppen", Soup],
  ["Salate", Salad],
  ["Desserts", IceCreamBowl],
  ["Backen", Croissant],
  ["Snacks", Cookie],
  ["Getränke", GlassWater],
  ["Saucen & Dips", Milk],
  ["Grundrezepte", Notebook],
  ["", FolderMinus],
]);
const cats = computed(() => [
  ...new Set([
    ...categories.filter((name) => !prefs.value.removedDefaults.includes(name)),
    ...prefs.value.custom,
    ...recipes.value.map((r) => r.category).filter(Boolean),
  ]),
]);
const allTags = computed(() =>
  [...new Set(recipes.value.filter((r) => !r.deleted).flatMap(tags))].sort(),
);
const list = ref(localStorage.list === "true"),
  collapsed = ref(false);
const dialog = ref<HTMLDialogElement>(),
  panel = ref(""),
  message = ref(""),
  busy = ref(false);
const current = ref(""),
  draft = ref<Item>(),
  importText = ref(""),
  conflict = ref(false);
const r = computed(() => recipes.value.find((i) => i.id === current.value));
const cooking = ref(false),
  showHeaderTitle = ref(false);
const progress = ref({ servings: 4, done: [] as string[] });
const ratio = computed(() =>
  r.value ? progress.value.servings / r.value.servings : 1,
);
const ingredients = computed(() =>
  lines(r.value?.ingredients || "").map((l) =>
    l.startsWith("#") ? { name: l, amount: "" } : ingredient(l, ratio.value),
  ),
);
const steps = computed(() => lines(r.value?.steps || ""));
const fav = (id: string) => prefs.value.favorites.includes(id);
const normalize = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("ß", "ss")
    .replace(/[äöü]/g, (c) => (({ ä: "a", ö: "o", ü: "u" })[c] || c) + "e");
const last = (i: Item) => [...i.history].sort().at(-1) || "";
const quickCategories = computed(() => {
  const count = new Map<string, number>();
  for (const recipe of recipes.value) {
    if (!recipe.deleted && recipe.category)
      count.set(recipe.category, (count.get(recipe.category) ?? 0) + 1);
  }
  return [...count.keys()]
    .sort((a, b) => count.get(b)! - count.get(a)!)
    .slice(0, 2);
});
const pills = computed(() => {
  const items = [];
  if (favoritesOnly.value)
    items.push({
      key: "fav",
      label: "Favoriten",
      icon: Heart,
      remove: () => (favoritesOnly.value = false),
    });
  for (const name of categoryFilters.value)
    items.push({
      key: "cat:" + name,
      label: name || "Ohne Kategorie",
      icon: Folder,
      remove: () => toggle(categoryFilters.value, name),
    });
  for (const tag of selected.value)
    items.push({
      key: "tag:" + tag,
      label: tag,
      icon: Tag,
      remove: () => toggle(selected.value, tag),
    });
  if (limit.value)
    items.push({
      key: "time",
      label: "Bis " + limit.value + " Min.",
      icon: Clock,
      remove: () => (limit.value = 0),
    });
  if (historyFilter.value)
    items.push({
      key: "history",
      label: historyFilter.value,
      icon: History,
      remove: () => (historyFilter.value = ""),
    });
  return items;
});
const visible = computed(() => {
  const p = page.value;
  const result = recipes.value.filter((i) => {
    if (!!i.deleted !== (p === "Papierkorb")) return false;
    if (
      (favoritesOnly.value && !fav(i.id)) ||
      (historyFilter.value === "Noch nicht gekocht" && i.history.length) ||
      (historyFilter.value === "Zuletzt gekocht" && !i.history.length) ||
      (categoryFilters.value.length &&
        !categoryFilters.value.includes(i.category))
    )
      return false;

    if (
      !selected.value.every((t) => tags(i).includes(t)) ||
      (limit.value && (!duration(i) || duration(i) > limit.value))
    )
      return false;
    const text = normalize(
      [i.title, i.description, i.ingredients, i.category, i.tags, i.notes].join(
        " ",
      ),
    );
    return normalize(search.value)
      .split(/\s+/)
      .every((w) => text.includes(w));
  });
  const sort = collectionSort.value ?? prefs.value.sort;
  return result.sort((a, b) => {
    const priority =
      Number(normalize(b.title).includes(normalize(search.value))) -
      Number(normalize(a.title).includes(normalize(search.value)));
    if (priority) return priority;
    switch (sort) {
      case options[0]:
        return a.title.localeCompare(b.title, "de");
      case options[2]:
        return b.version - a.version;
      case options[3]:
        return last(b).localeCompare(last(a));
      case options[4]:
        return b.history.length - a.history.length;
      case options[5]:
        return (duration(a) || Infinity) - (duration(b) || Infinity);
      default:
        return b.created - a.created;
    }
  });
});
let timer: number;
function toast(text: string) {
  message.value = text;
  clearTimeout(timer);
  timer = window.setTimeout(() => (message.value = ""), 4000);
}
function error(e: unknown) {
  toast(e instanceof Error ? e.message : "Fehler");
}
async function api(path: string, body?: unknown) {
  const res = await fetch(
    "/api/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: path.startsWith("share") ? "POST" : "PUT",
          headers: { "Content-Type": "application/json", "X-Recipes": "1" },
          body: JSON.stringify(body),
        },
  );
  if (!res.ok) {
    if (res.status === 409) conflict.value = true;
    throw Error((await res.text()).slice(0, 160));
  }
  return res.json();
}
async function load() {
  try {
    let book;
    try {
      book = await api("book");
      offline.value = false;
      await set("book", book);
    } catch (e) {
      if (navigator.onLine) {
        await del("book");
        throw e;
      }
      book = await get("book");
      offline.value = true;
      if (!book) throw Error("Keine Offline-Kopie verfügbar.");
    }
    if (user.value && user.value !== book.user) {
      location.reload();
      return;
    }
    user.value = book.user;
    recipes.value = book.recipes;
    prefs.value = { ...prefs.value, ...book.prefs };
    loaded.value = true;
  } catch (e) {
    error(e);
  }
}
watch(list, (value) => localStorage.setItem("list", String(value)));

async function dismiss(el?: HTMLDialogElement) {
  if (!el?.open || el.classList.contains("closing")) return;
  el.classList.add("closing");
  await Promise.allSettled(
    el.getAnimations().map((animation) => animation.finished),
  );
  el.close();
  el.classList.remove("closing");
}
async function close() {
  if (!dialog.value?.open || dialog.value.classList.contains("closing")) return;
  await dismiss(dialog.value);
  panel.value = "";
}
function show(name: string) {
  panel.value = name;
  if (dialog.value && !dialog.value.open) {
    dialog.value.scrollTop = 0;
    dialog.value.showModal();
  }
}
function reset() {
  historyFilter.value = "";
  favoritesOnly.value = false;
  categoryFilters.value = [];
  selected.value = [];
  limit.value = 0;
}
function go(name: string) {
  page.value = name;
  if (name === "Rezepte" || name === "Papierkorb") {
    reset();
    search.value = "";
  }
  close();
  window.scrollTo(0, 0);
}
function toggle(arr: string[], s: string) {
  if (arr.includes(s)) arr.splice(arr.indexOf(s), 1);
  else arr.push(s);
}
async function savePrefs() {
  try {
    await api("prefs", prefs.value);
    await load();
  } catch (e) {
    error(e);
    await load();
  }
}
function favorite() {
  if (!r.value || offline.value) return;
  toggle(prefs.value.favorites, r.value.id);
  savePrefs();
}
function openItem(id: string) {
  location.hash = id;
}
const key = () => user.value + ":" + current.value;
let wake: WakeLockSentinel | undefined;
async function lock() {
  if (!cooking.value) {
    await wake?.release();
    return;
  }
  try {
    wake = await navigator.wakeLock?.request("screen");
  } catch {}
}
watch(cooking, lock);
function cook(value: boolean) {
  cooking.value = value;
  window.scrollTo(0, 0);
}
function hash() {
  close();
  draft.value = undefined;
  current.value = location.hash.slice(1);
  cook(false);
  showHeaderTitle.value = false;
  if (r.value)
    progress.value = JSON.parse(localStorage.getItem(key()) || "null") || {
      servings: r.value.servings,
      done: [],
    };
  window.scrollTo(0, 0);
}
watch(
  progress,
  (p) => {
    if (r.value) localStorage.setItem(key(), JSON.stringify(p));
  },
  { deep: true },
);
onMounted(async () => {
  await load();
  hash();
  window.addEventListener("hashchange", hash);
  window.addEventListener("offline", () => (offline.value = true));
  window.addEventListener("online", load);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      lock();
      if (!draft.value && !cooking.value) load();
    }
  });
  window.addEventListener("scroll", () => {
    showHeaderTitle.value =
      (document.querySelector("#steps")?.getBoundingClientRect().top ?? 1000) <
        139 ||
      (window.scrollY > 5 &&
        window.innerHeight + scrollY >=
          document.documentElement.scrollHeight - 4);
  });
});
async function edit(i: Item = blank()) {
  close();
  conflict.value = false;
  const copy = JSON.parse(JSON.stringify(i));
  const old = await get("draft:" + user.value);
  draft.value = old && confirm("Lokalen Entwurf fortsetzen?") ? old : copy;
  window.scrollTo(0, 0);
}
watch(
  draft,
  (v) => {
    if (v) set("draft:" + user.value, JSON.parse(JSON.stringify(v)));
  },
  { deep: true },
);
function cancel() {
  draft.value = undefined;
  del("draft:" + user.value);
}
function duplicate(i: Item) {
  return {
    ...i,
    id: crypto.randomUUID(),
    title: i.title + " (Kopie)",
    version: 0,
    created: Date.now(),
    history: [],
    token: undefined,
  };
}
async function save(i: Item, action = "") {
  if (busy.value || offline.value) return;
  busy.value = true;
  try {
    const saved = await api("recipe", i);
    close();
    if (action === "edit") {
      cancel();
      localStorage.removeItem(user.value + ":" + saved.id);
    }
    if (action === "finish") {
      cook(false);
      progress.value = { done: [], servings: i.servings };
      toast("In die Kochhistorie eingetragen");
    }
    await load();
    if (i.deleted || action === "restore") location.hash = "";
    else if (action === "edit") {
      openItem(saved.id);
      hash();
    }
  } catch (e) {
    error(e);
  } finally {
    busy.value = false;
  }
}
function finish() {
  if (!r.value) return;
  const day = new Date().toLocaleDateString("sv-SE");
  save({ ...r.value, history: [...r.value.history, day] }, "finish");
}
async function share(enable: boolean) {
  if (!r.value) return;
  try {
    r.value.token = (await api("share/" + r.value.id, { enable })) || undefined;
    await load();
  } catch (e) {
    error(e);
  }
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Kopiert");
  } catch {
    prompt("Kopieren", text);
  }
}
async function upload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    if (draft.value) draft.value.image = await photo(file);
    else edit(parse(await file.text()));
  } catch (e) {
    error(e);
  }
}
const printable = async () => {
  await close();
  window.print();
};
const rich = (line: string) =>
  DOMPurify.sanitize(marked.parseInline(line, { async: false }), {
    ALLOWED_TAGS: ["strong", "em", "a", "code"],
    ALLOWED_ATTR: ["href"],
  });
const categoryDialog = ref<HTMLDialogElement>();
const categoryName = ref("");
const savingCategory = ref(false);
const categoryError = ref("");
const duplicateCategory = computed(() =>
  [
    ...cats.value,
    ...collections,
    "Favoriten",
    "Papierkorb",
    "Ohne Kategorie",
  ].some(
    (name) =>
      name.toLocaleLowerCase("de") ===
      categoryName.value.trim().toLocaleLowerCase("de"),
  ),
);
const removingCategory = ref("");
const assignedRecipes = computed(() =>
  recipes.value.filter((recipe) => recipe.category === removingCategory.value),
);
async function openCategory(remove = "") {
  removingCategory.value = remove;
  categoryName.value = "";
  categoryError.value = "";
  await nextTick();
  categoryDialog.value?.showModal();
}
function cancelCategory() {
  if (!savingCategory.value) return dismiss(categoryDialog.value);
}
async function deleteCategory() {
  const name = removingCategory.value;
  if (!name || offline.value || savingCategory.value) return;
  savingCategory.value = true;
  categoryError.value = "";
  try {
    for (const recipe of assignedRecipes.value) {
      await api("recipe", { ...recipe, category: "" });
    }
    const updated = {
      ...prefs.value,
      custom: prefs.value.custom.filter((c) => c !== name),
      removedDefaults: categories.includes(name)
        ? [...new Set([...prefs.value.removedDefaults, name])]
        : prefs.value.removedDefaults,
    };
    await api("prefs", updated);
    prefs.value = updated;
    categoryFilters.value = categoryFilters.value.filter((c) => c !== name);
    await dismiss(categoryDialog.value);
    await load();
  } catch {
    await load();
    categoryError.value =
      "Löschen nicht abgeschlossen. Bitte prüfe die verbleibenden Zuordnungen und versuche es erneut.";
  } finally {
    savingCategory.value = false;
  }
}
async function addCategory() {
  const name = categoryName.value.trim();
  if (!name || duplicateCategory.value || offline.value || savingCategory.value)
    return;
  savingCategory.value = true;
  try {
    const updated = {
      ...prefs.value,
      custom: categories.includes(name)
        ? prefs.value.custom
        : [...prefs.value.custom, name],
      removedDefaults: prefs.value.removedDefaults.filter((c) => c !== name),
    };
    await api("prefs", updated);
    prefs.value = updated;
    await dismiss(categoryDialog.value);
    await load();
  } catch {
    categoryError.value = "Speichern fehlgeschlagen. Bitte versuche es erneut.";
  } finally {
    savingCategory.value = false;
  }
}
function importRecipe() {
  try {
    edit(parse(importText.value));
    importText.value = "";
  } catch (e) {
    error(e);
  }
}
</script>
<template>
  <div class="app" :data-theme="prefs.theme">
    <div v-if="offline" class="offline">Offline · Gespeicherte Rezepte</div>
    <main v-if="draft" class="editor">
      <form @submit.prevent="save(draft, 'edit')">
        <button
          type="button"
          v-if="conflict"
          @click="
            draft = duplicate(draft);
            conflict = false;
          "
        >
          Als Kopie weiterbearbeiten
        </button>
        <label class="upload"
          ><img v-if="draft.image" :src="draft.image" /><span
            class="upload-label"
            ><Camera /> Bild auswählen</span
          ><input type="file" accept="image/*" hidden @change="upload"
        /></label>
        <button v-if="draft.image" type="button" @click="draft.image = ''">
          Bild entfernen
        </button>
        <input
          class="title"
          v-model="draft.title"
          required
          placeholder="Rezepttitel"
          maxlength="160"
        />
        <div class="row">
          <input
            aria-label="Menge"
            type="number"
            min="0.1"
            step="any"
            required
            v-model.number="draft.servings"
          /><input aria-label="Einheit" v-model="draft.unit" />
        </div>
        <label
          >Zutaten<textarea
            rows="6"
            placeholder="Eine Zutat pro Zeile, Gruppen mit # beginnen"
            v-model="draft.ingredients"
          />
        </label>
        <label
          >Zubereitung<textarea
            rows="6"
            placeholder="Ein Schritt pro Zeile"
            v-model="draft.steps"
          />
        </label>
        <div class="row">
          <select aria-label="Kategorie" v-model="draft.category">
            <option value="">Ohne Kategorie</option>
            <option v-for="c in cats">{{ c }}</option>
          </select>
        </div>
        <label
          >Tags<input v-model="draft.tags" placeholder="Pasta, Italienisch"
        /></label>
        <details>
          <summary>Weitere Angaben</summary>
          <label>Beschreibung<textarea v-model="draft.description" /></label>
          <div class="row">
            <label
              v-for="(label, k) in {
                prep: 'Vorbereitung',
                cook: 'Zubereitung',
                rest: 'Ruhezeit',
              }"
              >{{ label }} (Min.)<input
                type="number"
                min="0"
                v-model.number="draft[k]"
                @blur="draft[k] = +draft[k] || 0"
            /></label>
          </div>
          <label>Notizen<textarea v-model="draft.notes" /></label
          ><label>Quelle<input v-model="draft.source" /></label>
        </details>
        <footer>
          <div class="editor-actions">
            <button type="button" :disabled="busy" @click="cancel">
              Abbrechen</button
            ><button
              class="primary"
              :disabled="busy || offline || !draft.title.trim()"
            >
              Speichern
            </button>
          </div>
        </footer>
      </form>
    </main>
    <main v-else-if="r" class="detail" :class="{ cooking }">
      <header v-if="cooking || showHeaderTitle">
        <button
          v-if="cooking"
          aria-label="Kochmodus verlassen"
          @click="cook(false)"
        >
          <X />
        </button>
        <b>{{ r.title }}</b>
      </header>
      <section v-if="!cooking" class="intro">
        <div class="tile hero" :class="{ plain: !r.image }">
          <img v-if="r.image" :src="r.image" alt="" />
          <button
            class="hero-favorite"
            :aria-label="fav(r.id) ? 'Favorit entfernen' : 'Favorisieren'"
            :disabled="offline"
            @click="favorite"
          >
            <Heart :fill="fav(r.id) ? 'currentColor' : 'none'" />
          </button>
          <div>
            <h1>{{ r.title }}</h1>
            <small v-if="duration(r)"><Clock /> {{ duration(r) }} Min.</small>
            <small v-if="tags(r).length" class="hero-tags">{{
              tags(r).join(" · ")
            }}</small>
          </div>
        </div>
        <div v-if="r.description" class="caption">
          <p>{{ r.description }}</p>
        </div>
      </section>
      <div class="columns">
        <section id="ingredients">
          <h2>Zutaten</h2>
          <div class="serving">
            <span>{{ progress.servings }} {{ r.unit }}</span
            ><button
              aria-label="Zurücksetzen"
              v-if="ratio !== 1"
              @click="progress.servings = r.servings"
            >
              <RotateCcw />
            </button>
            <div class="row">
              <button
                aria-label="Weniger"
                @click="progress.servings = Math.max(1, progress.servings - 1)"
              >
                <Minus /></button
              ><button aria-label="Mehr Portionen" @click="progress.servings++">
                <Plus />
              </button>
            </div>
          </div>
          <template v-for="(item, n) in ingredients">
            <h3 v-if="item.name.startsWith('#')">{{ item.name.slice(1) }}</h3>
            <button
              v-else
              class="line"
              :class="{ done: progress.done.includes('i' + n) }"
              @click="toggle(progress.done, 'i' + n)"
            >
              <i><Check /></i><span>{{ item.name }}</span
              ><span>{{ item.amount }}</span>
            </button>
          </template>
          <button
            class="copy"
            @click="
              copy(
                ingredients
                  .map((i) => (i.amount + ' ' + i.name).trim())
                  .join('\n'),
              )
            "
            v-if="!cooking"
          >
            <Copy /> Zutaten kopieren
          </button>
        </section>
        <section id="steps">
          <h2>Zubereitung</h2>
          <small v-if="ratio !== 1"
            >Die Mengen im Anleitungstext gelten für {{ r.servings }}
            {{ r.unit }}.</small
          >
          <template v-for="(s, n) in steps">
            <h3 v-if="s.startsWith('#')">{{ s.slice(1) }}</h3>
            <button
              v-else
              :disabled="!cooking"
              class="step"
              :class="{ done: cooking && progress.done.includes('s' + n) }"
              @click="toggle(progress.done, 's' + n)"
            >
              <i
                ><Check
                  v-if="cooking && progress.done.includes('s' + n)"
                /><template v-else
                  >{{
                    steps.slice(0, n + 1).filter((x) => !x.startsWith("#"))
                      .length
                  }}{{ cooking ? "" : "." }}</template
                ></i
              ><span v-html="rich(s)" />
            </button>
          </template>
          <div v-if="r.notes" class="notes">
            <h2>Notizen</h2>
            <p>{{ r.notes }}</p>
          </div>
          <small v-if="!cooking && r.history.length" class="last-cooked">
            Zuletzt gekocht am {{ last(r).split("-").reverse().join(".") }}
          </small>
          <p v-if="r.source && !cooking">Quelle · {{ r.source }}</p>
        </section>
      </div>
      <footer>
        <a v-if="!cooking" href="#" aria-label="Zurück zu den Rezepten">
          <ChevronLeft />
        </a>
        <button v-if="!cooking" aria-label="Mehr" @click="show('Optionen')">
          <Ellipsis />
        </button>
        <button
          v-if="r.deleted"
          class="primary"
          :disabled="offline"
          @click="save({ ...r, deleted: 0 }, 'restore')"
        >
          Wiederherstellen
        </button>
        <button v-else-if="!cooking" class="primary" @click="cook(true)">
          <ChefHat /> Zubereiten
        </button>
        <button
          v-else
          class="primary"
          :disabled="busy"
          @click="offline ? cook(false) : finish()"
        >
          <Check />
          {{ offline ? "Fortschritt behalten" : "Fertig" }}
        </button>
      </footer>
    </main>
    <div v-else class="overview" :class="{ collapsed }">
      <aside>
        <div class="brand"><BookOpen /><span>Rezepte</span></div>
        <button
          class="sidebar-toggle"
          :aria-expanded="!collapsed"
          :aria-label="
            collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'
          "
          @click="collapsed = !collapsed"
        >
          <ChevronLeft />
        </button>
        <nav aria-label="Rezepte">
          <button
            :title="collapsed ? 'Alle Rezepte' : undefined"
            :class="{ chosen: page === 'Rezepte' && !pills.length }"
            @click="go('Rezepte')"
          >
            <BookOpen /><span>Alle Rezepte</span>
          </button>
          <button
            :title="collapsed ? 'Favoriten' : undefined"
            :aria-pressed="favoritesOnly"
            :class="{ chosen: favoritesOnly }"
            @click="favoritesOnly = !favoritesOnly"
          >
            <Heart :fill="favoritesOnly ? 'currentColor' : 'none'" /><span
              >Favoriten</span
            >
          </button>
          <button
            v-for="(name, n) in collections.slice(1)"
            :key="name"
            :title="collapsed ? name : undefined"
            :class="{ chosen: historyFilter === name }"
            :aria-pressed="historyFilter === name"
            @click="historyFilter = historyFilter === name ? '' : name"
          >
            <component :is="[Sparkles, Utensils, History][n]" /><span>{{
              name
            }}</span>
          </button>
          <h4>Kategorien</h4>
          <button
            v-for="name in [...cats, '']"
            :key="name"
            :title="name || 'Ohne Kategorie'"
            :aria-pressed="categoryFilters.includes(name)"
            :class="{ chosen: categoryFilters.includes(name) }"
            @click="toggle(categoryFilters, name)"
          >
            <component :is="categoryIcons.get(name) || Folder" /><span>{{
              name || "Ohne Kategorie"
            }}</span>
          </button>
        </nav>
        <div class="sidebar-bottom">
          <button
            :title="collapsed ? 'Papierkorb' : undefined"
            :class="{ chosen: page === 'Papierkorb' }"
            @click="go('Papierkorb')"
          >
            <Trash2 /><span>Papierkorb</span>
          </button>
          <button
            :title="collapsed ? 'Einstellungen' : undefined"
            @click="show('Einstellungen')"
          >
            <Settings /><span>Einstellungen</span>
          </button>
        </div>
      </aside>
      <main class="library" :aria-label="page">
        <div class="heading">
          <button
            v-if="page === 'Papierkorb'"
            aria-label="Zurück zu den Rezepten"
            @click="go('Rezepte')"
          >
            <ChevronLeft />
          </button>
          <h1>{{ page }}</h1>
          <button
            class="mobile-settings"
            aria-label="Einstellungen"
            @click="show('Einstellungen')"
          >
            <Settings />
          </button>
        </div>
        <div class="toolbar">
          <div class="search">
            <Search /><input
              placeholder="Suchen"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              type="search"
              v-model="search"
            />
          </div>
          <button
            aria-label="Filter"
            :class="{ chosen: pills.length }"
            @click="show('Filter')"
          >
            <SlidersHorizontal />
          </button>
          <button
            v-if="page !== 'Papierkorb'"
            class="primary desktop"
            title="Rezept hinzufügen"
            aria-label="Rezept hinzufügen"
            :disabled="offline"
            @click="show('Hinzufügen')"
          >
            <Plus />
          </button>
        </div>
        <div class="pills" :class="{ 'has-active': pills.length }">
          <button
            v-if="pills.length"
            class="clear-filters"
            aria-label="Alle Filter entfernen"
            title="Alle Filter entfernen"
            @click="reset"
          >
            <RotateCcw />
          </button>
          <div class="pill-track">
            <div
              v-if="pills.length"
              class="active-pills"
              role="group"
              aria-label="Aktive Filter"
            >
              <button
                v-for="pill in pills"
                :key="pill.key"
                :aria-label="pill.label + ' entfernen'"
                @click="pill.remove()"
              >
                <component :is="pill.icon" />{{ pill.label }}<X />
              </button>
            </div>
            <div
              class="quick"
              role="group"
              aria-label="Schnellfilter"
              @mousedown.prevent
            >
              <button v-if="!favoritesOnly" @click="favoritesOnly = true">
                <Heart />Favoriten
              </button>
              <button
                v-for="name in quickCategories.filter(
                  (c) => !categoryFilters.includes(c),
                )"
                :key="name"
                @click="toggle(categoryFilters, name)"
              >
                <Folder />{{ name }}
              </button>
              <button v-if="!limit" @click="limit = 30">
                <Clock />Bis 30 Min.
              </button>
            </div>
          </div>
        </div>
        <div class="grid" :class="{ list }">
          <button
            v-for="item in visible"
            :key="item.id"
            class="tile"
            @click="openItem(item.id)"
          >
            <img
              v-if="item.image"
              :src="item.image"
              loading="lazy"
              alt=""
            /><BookOpen v-else class="placeholder" />
            <div>
              <b>{{ item.title }}</b><small v-if="duration(item)"
                ><Clock /> {{ duration(item) }} Min.</small
              >
            </div>
            <Heart v-if="fav(item.id)" class="heart" fill="currentColor" />
          </button>
        </div>
        <div v-if="!visible.length" class="empty">
          <BookOpen />
          <h2>
            {{
              !loaded
                ? "Kochbuch laden …"
                : recipes.length
                  ? "Keine passenden Rezepte"
                  : "Dein Kochbuch ist noch leer"
            }}
          </h2>
          <button v-if="!loaded" @click="load">Erneut versuchen</button
          ><button v-else-if="!recipes.length" @click="edit()">
            Erstes Rezept anlegen</button
          ><button v-else @click="go('Rezepte')">Alle Rezepte</button>
        </div>
      </main>
      <button
        v-if="page !== 'Papierkorb'"
        class="plus"
        aria-label="Hinzufügen"
        :disabled="offline"
        @click="show('Hinzufügen')"
      >
        <Plus />
      </button>
    </div>
    <dialog
      ref="dialog"
      @click.self="close"
      @cancel.prevent="close"
      aria-labelledby="overlay-title"
    >
      <section
        :class="{
          'filter-panel': panel === 'Filter',
          'settings-panel': panel === 'Einstellungen',
        }"
      >
        <header>
          <h2 id="overlay-title">{{ panel }}</h2>
          <div class="overlay-actions">
            <button
              v-if="panel === 'Filter'"
              title="Filter zurücksetzen"
              aria-label="Filter zurücksetzen"
              :disabled="!pills.length"
              @click="reset"
            >
              <RotateCcw />
            </button>
            <button aria-label="Schließen" @click="close"><X /></button>
          </div>
        </header>
        <template v-if="panel === 'Hinzufügen'">
          <button @click="edit()"><FilePlus /> Neues Rezept</button
          ><button @click="show('Text einfügen')">
            <Clipboard /> Text einfügen</button
          ><label class="file"
            ><FileInput /> Importieren<input
              hidden
              type="file"
              accept=".md,.json,.txt"
              @change="upload" /></label
        ></template>
        <template v-if="panel === 'Text einfügen'">
          <textarea
            rows="9"
            placeholder="Titel, Zutaten und Zubereitung"
            v-model="importText"
          /><button @click="importRecipe">Übernehmen</button></template
        >
        <template v-if="panel === 'Filter'">
          <label class="filter-option"
            >Nur Favoriten<input type="checkbox" v-model="favoritesOnly"
          /></label>
          <fieldset class="filter-options">
            <legend>
              Kategorien<span v-if="categoryFilters.length">
                ({{ categoryFilters.length }})</span
              >
            </legend>
            <div class="option-scroll">
              <label v-for="c in [...cats, '']" :key="c" class="filter-option">
                {{ c || "Ohne Kategorie"
                }}<input type="checkbox" :value="c" v-model="categoryFilters" />
              </label>
            </div>
          </fieldset>
          <fieldset v-if="allTags.length" class="filter-options">
            <legend>
              Tags<span v-if="selected.length"> ({{ selected.length }})</span>
            </legend>
            <div class="option-scroll">
              <label v-for="tag in allTags" :key="tag" class="filter-option">
                {{ tag
                }}<input type="checkbox" :value="tag" v-model="selected" />
              </label>
            </div>
          </fieldset>
          <FilterSelect
            label="Sammlung"
            v-model="historyFilter"
            :options="collectionOptions"
          />
          <FilterSelect
            label="Sortierung"
            :disabled="!!collectionSort"
            :model-value="collectionSort ?? prefs.sort"
            :options="sortOptions"
            @update:model-value="changeSort"
          />
          <FilterSelect
            label="Gesamtzeit"
            v-model="limit"
            :options="timeOptions"
          />
          <div class="filter-apply">
            <button class="primary" @click="close">
              {{ visible.length }}
              {{ visible.length === 1 ? "Rezept" : "Rezepte" }} anzeigen
            </button>
          </div>
        </template>
        <template v-if="panel === 'Einstellungen'">
          <div class="settings-body">
            <fieldset class="view-setting">
              <legend>Rezeptansicht</legend>
              <div>
                <label
                  ><input
                    type="radio"
                    name="view"
                    v-model="list"
                    :value="false"
                  /><LayoutGrid /> Kacheln</label
                >
                <label
                  ><input
                    type="radio"
                    name="view"
                    v-model="list"
                    :value="true"
                  /><List /> Liste</label
                >
              </div>
            </fieldset>
            <label
              >Darstellung<select v-model="prefs.theme" @change="savePrefs">
                <option>System</option>
                <option>Hell</option>
                <option>Dunkel</option>
              </select></label
            >
            <details class="category-settings">
              <summary><Folder /> Kategorien verwalten</summary>
              <button :disabled="offline" @click="openCategory()">
                <Plus />Neue Kategorie
              </button>
              <ul>
                <li v-for="name in cats" :key="name">
                  <span>{{ name }}</span>
                  <button
                    :disabled="offline"
                    :aria-label="`Kategorie ${name} löschen`"
                    @click="openCategory(name)"
                  >
                    <Trash2 />
                  </button>
                </li>
              </ul>
            </details>
          </div>
          <button @click="go('Papierkorb')"><Trash2 /> Papierkorb</button
          ><button
            @click="exportBook(recipes.filter((i) => !i.deleted)).catch(error)"
          >
            <Download /> Exportieren
          </button>
        </template>
        <template v-if="panel === 'Optionen' && r">
          <button @click="show('Teilen')"><Share /> Teilen</button>
          <button :disabled="offline" @click="edit(r)">
            <Pencil /> Bearbeiten</button
          ><button :disabled="offline" @click="edit(duplicate(r))">
            <Copy /> Duplizieren
          </button>
          <button
            :disabled="offline"
            @click="save({ ...r, deleted: Date.now() })"
          >
            <Trash2 /> In den Papierkorb
          </button>
        </template>
        <template v-if="panel === 'Teilen' && r">
          <button
            v-if="!r.token"
            :disabled="offline || !!r.deleted"
            @click="share(true)"
          >
            <Link2 /> Öffentlichen Link erstellen
          </button>
          <template v-else
            ><button @click="copy('' + origin + '/share/' + r.token)">
              <Link2 /> Link kopieren</button
            ><button :disabled="offline" @click="share(false)">
              Freigabe beenden
            </button></template
          >
          <button @click="printable"><Printer /> Drucken / PDF sichern</button>
          <button @click="copy(recipeText(r))">
            <Clipboard /> Text kopieren
          </button>
          <button @click="exportRecipe(r).catch(error)">
            <Download /> Rezept als JSON herunterladen
          </button>
        </template>
        <div v-if="message" role="status">{{ message }}</div>
      </section>
    </dialog>
    <dialog
      ref="categoryDialog"
      @click.self="cancelCategory"
      @cancel.prevent="cancelCategory"
      aria-labelledby="category-title"
    >
      <section>
        <header>
          <h2 id="category-title">
            {{ removingCategory ? "Kategorie löschen?" : "Neue Kategorie" }}
          </h2>
          <button
            aria-label="Schließen"
            :disabled="savingCategory"
            @click="cancelCategory"
          >
            <X />
          </button>
        </header>
        <div v-if="removingCategory" class="category-confirm">
          <p>„{{ removingCategory }}“ aus deinen Kategorien löschen?</p>
          <p v-if="assignedRecipes.length">
            {{
              assignedRecipes.length === 1
                ? "Ein Rezept wechselt"
                : assignedRecipes.length + " Rezepte wechseln"
            }}
            für alle zu „Ohne Kategorie“. Alle Rezepte bleiben erhalten.
          </p>
          <p v-if="categoryError" role="alert">{{ categoryError }}</p>
          <div class="category-actions">
            <button
              autofocus
              :disabled="savingCategory"
              @click="cancelCategory"
            >
              Abbrechen
            </button>
            <button
              class="primary"
              :disabled="offline || savingCategory"
              @click="deleteCategory"
            >
              Löschen
            </button>
          </div>
        </div>
        <form v-else @submit.prevent="addCategory">
          <label
            >Name<input
              autofocus
              required
              autocomplete="off"
              placeholder="z. B. Grillen"
              v-model="categoryName"
              :disabled="savingCategory"
              @input="categoryError = ''"
          /></label>
          <p v-if="duplicateCategory || categoryError" role="alert">
            {{
              duplicateCategory
                ? "Dieser Name ist bereits vergeben."
                : categoryError
            }}
          </p>
          <div class="category-actions">
            <button
              type="button"
              :disabled="savingCategory"
              @click="cancelCategory"
            >
              Abbrechen
            </button>
            <button
              class="primary"
              :disabled="
                !categoryName.trim() ||
                duplicateCategory ||
                offline ||
                savingCategory
              "
            >
              Hinzufügen
            </button>
          </div>
        </form>
      </section>
    </dialog>
    <div class="toast" v-if="message && !panel">{{ message }}</div>
  </div>
</template>
