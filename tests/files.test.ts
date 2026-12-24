import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { bookZip, parse, recipeJson } from "../src/files.ts";
import { blank } from "../src/model.ts";

test("JSON und ZIP enthalten je Rezept ein eingebettetes Bild und Listen", async (t) => {
  const photo = readFileSync(new URL("../public/demo/0.webp", import.meta.url));
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, "/demo/0.webp");
    return new Response(photo, { headers: { "Content-Type": "image/webp" } });
  });
  const recipe = {
    ...blank(),
    title: "Äpfel / Birnen",
    image: "/demo/0.webp",
    token: "secret",
    tags: "Obst, ,  Süß",
    ingredients: "# Obst\n1 Apfel\n\n2 Birnen",
    steps: "Waschen\nSchneiden",
  };
  const json = await recipeJson(recipe);
  const data = JSON.parse(json);
  assert.equal(
    data.image,
    "data:image/webp;base64," + photo.toString("base64"),
  );
  assert.deepEqual(data.tags, ["Obst", "Süß"]);
  assert.deepEqual(data.ingredients, ["# Obst", "1 Apfel", "2 Birnen"]);
  assert.deepEqual(data.steps, ["Waschen", "Schneiden"]);
  assert.ok(!("token" in data));
  const imported = parse(json);
  assert.equal(imported.tags, "Obst, Süß");
  assert.equal(imported.image, data.image);
  assert.equal(imported.ingredients, "# Obst\n1 Apfel\n2 Birnen");
  assert.equal(imported.steps, recipe.steps);
  assert.notEqual(imported.id, recipe.id);
  const other = { ...blank(), title: recipe.title };
  const files = unzipSync(await bookZip([recipe, other]));
  assert.equal(Object.keys(files).length, 2);
  assert.ok(Object.keys(files).every((name) => /^[^/]+\.json$/.test(name)));
  const entries = Object.values(files).map((bytes) => strFromU8(bytes));
  assert.ok(entries.includes(json));
  const empty = JSON.parse(entries.find((text) => text !== json)!);
  assert.equal(empty.image, "");
  assert.deepEqual(empty.ingredients, []);
  assert.deepEqual(empty.tags, []);
  assert.deepEqual(empty.steps, []);
});

test("Alte JSON-Dateien mit Textfeldern bleiben importierbar", () => {
  const recipe = parse(
    JSON.stringify({
      ingredients: "Apfel\nBirne",
      steps: "Waschen",
      tags: "Obst, Süß",
    }),
  );
  assert.equal(recipe.ingredients, "Apfel\nBirne");
  assert.equal(recipe.tags, "Obst, Süß");
  assert.equal(recipe.steps, "Waschen");
});
