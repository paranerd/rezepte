import { zipSync, strToU8 } from "fflate";
import { blank, lines, tags, type Recipe } from "./model.ts";
export function recipeText(r: Recipe) {
  return [
    r.title,
    r.description,
    r.servings + " " + r.unit,
    "Zutaten\n" + r.ingredients,
    "Zubereitung\n" + r.steps,
    r.notes && "Notizen\n" + r.notes,
    r.source,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function parse(text: string) {
  const r = blank();
  if (text.trim().startsWith("{")) {
    const x = JSON.parse(text);
    for (const key of ["ingredients", "steps", "tags"]) {
      if (!Array.isArray(x[key])) continue;
      if (!x[key].every((line: unknown) => typeof line === "string"))
        throw Error("Ungültige Einträge in " + key + ".");
      x[key] = x[key].join(key === "tags" ? ", " : "\n");
    }
    for (const key of Object.keys(r) as (keyof Recipe)[])
      if (
        typeof x[key] === typeof r[key] &&
        !["id", "version", "deleted", "history", "created"].includes(key)
      )
        Object.assign(r, { [key]: x[key] });
    return r;
  }
  const meta = text.match(/^---\r?\n([^]*?)\r?\n---/);
  if (meta) {
    for (const l of lines(meta[1])) {
      const [k, ...rest] = l.split(":");
      if (
        ![
          "title",
          "category",
          "tags",
          "servings",
          "unit",
          "prep",
          "cook",
          "rest",
          "source",
        ].includes(k)
      )
        continue;
      const val = rest.join(":").trim();
      let parsed;
      try {
        parsed = JSON.parse(val);
      } catch {
        parsed = val;
      }
      Object.assign(r, {
        [k]: Array.isArray(parsed) ? parsed.join(", ") : parsed,
      });
    }
    text = text.slice(meta[0].length);
  }
  let field: "ingredients" | "steps" | "description" | "notes" = meta
    ? "description"
    : "ingredients";
  for (const line of lines(text)) {
    const l = line.replace(/^## /, "").replace(/:$/, "");
    if (/^zutaten$/i.test(l)) field = "ingredients";
    else if (/^(zubereitung|anleitung)$/i.test(l)) field = "steps";
    else if (/^notizen$/i.test(l)) field = "notes";
    else if (line.startsWith("![")) continue;
    else if (!r.title || line.startsWith("# "))
      r.title = line.replace(/^# /, "");
    else
      r[field] +=
        (r[field] ? "\n" : "") +
        line.replace(/^(?:[-*•]|\d+\.)\s+/, "").replace(/^### /, "# ");
  }
  return r;
}
function download(file: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
async function embeddedImage(image: string) {
  if (!image || image.startsWith("data:image/webp;base64,")) return image;
  const res = await fetch(image);
  if (!res.ok || !res.headers.get("content-type")?.includes("image/webp"))
    throw Error("Bild konnte nicht geladen werden.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:image/webp;base64," + btoa(binary);
}

export async function recipeJson(recipe: Recipe & { token?: string }) {
  const { token, ...data } = recipe;
  return JSON.stringify(
    {
      ...data,
      image: await embeddedImage(recipe.image),
      tags: tags(recipe),
      ingredients: lines(recipe.ingredients),
      steps: lines(recipe.steps),
      schemaVersion: 3,
    },
    null,
    2,
  );
}

function fileTitle(recipe: Recipe) {
  return recipe.title.replace(/[^\p{L}\d]+/gu, "-").slice(0, 60);
}

export async function exportRecipe(recipe: Recipe) {
  download(
    fileTitle(recipe) + ".json",
    new Blob([await recipeJson(recipe)], { type: "application/json" }),
  );
}

export async function bookZip(recipes: Recipe[]) {
  const files: Record<string, Uint8Array> = {};
  for (const recipe of recipes) {
    const name = fileTitle(recipe) + "-" + recipe.id + ".json";
    files[name] = strToU8(await recipeJson(recipe));
  }
  return zipSync(files);
}

export async function exportBook(recipes: Recipe[]) {
  download(
    "Rezepte.zip",
    new Blob([new Uint8Array(await bookZip(recipes))], {
      type: "application/zip",
    }),
  );
}

export async function photo(file: File) {
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const url = canvas.toDataURL("image/webp", 0.82);
  if (!url.startsWith("data:image/webp") || url.length > 1600000)
    throw Error("Bitte ein kleineres WebP-fähiges Bild auswählen.");
  return url;
}
