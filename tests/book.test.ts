import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { api, init, type Store } from "../server/api.ts";
import { ingredient, blank } from "../src/model.ts";
test("Mengen", () => {
  for (const [text, amount] of [
    ["½ TL Salz", "1 TL"],
    ["200 g Mehl", "400 g"],
    ["1–2 Eier", "2–4"],
    ["500 ml Milch", "1 l"],
    ["1 ½ kg Äpfel", "3 kg"],
    ["Salz nach Geschmack", ""],
  ])
    assert.equal(ingredient(text, 2).amount, amount);
});
test("Zugang, Versionen, Freigabe und Papierkorb", async () => {
  const sql = new DatabaseSync(":memory:");
  const db: Store = {
    query: async (s, ...args) => sql.prepare(s).all(...args),
    photo: async () => "",
    savePhoto: async () => {},
  };
  await init(db);
  const app = api(db, async (req) => req.headers.get("user") || "");
  const req = (path: string, data?: unknown, user = "A") =>
    app.request("/api/" + path, {
      method: data ? (path.startsWith("share") ? "POST" : "PUT") : "GET",
      headers: { user, "X-Recipes": "1", "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.equal((await req("book", undefined, "")).status, 401);
  const input = { ...blank(), title: "Apfel", notes: "Privat" };
  const item = (await (await req("recipe", input)).json()) as any;
  assert.equal((await req("recipe", input)).status, 409);
  await req("prefs", { favorites: [item.id] });
  assert.deepEqual(
    ((await (await req("book", undefined, "B")).json()) as any).prefs,
    {},
  );
  const path = "share/" + item.id;
  const link = "/share/" + (await (await req(path, { enable: true })).json());
  const html = await (await app.request(link)).text();
  assert.match(html, /Apfel/);
  assert.doesNotMatch(html, /Privat/);
  await req(path, { enable: false });
  assert.equal((await app.request(link)).status, 404);
  const other = "/share/" + (await (await req(path, { enable: true })).json());
  await req("recipe", { ...item, deleted: Date.now() });
  assert.equal((await app.request(other)).status, 404);
});
