import { Hono } from "hono";
import { blank, lines, duration, type Recipe } from "../src/model.ts";
export type Store = {
  query: (sql: string, ...args: (string | number)[]) => Promise<any[]>;
  savePhoto: (id: string, data: string) => Promise<void>;
  photo: (id: string) => Promise<string>;
};
export const schema = [
  "CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY, version INTEGER, data TEXT, token TEXT UNIQUE, deleted INTEGER DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS prefs(user TEXT PRIMARY KEY, data TEXT)",
  "CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, data TEXT)",
];
export async function init(db: Store) {
  for (const sql of schema) await db.query(sql);
}
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const validImage = (s: string) =>
  /^\/(demo\/[0-5]\.webp|api\/photo\/[a-f0-9-]{36})$/.test(s);
export function api(db: Store, identity: (req: Request) => Promise<string>) {
  const app = new Hono<{ Variables: { user: string } }>();
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Robots-Tag", "noindex, nofollow");
    if (!c.req.path.startsWith("/share/")) {
      if (c.req.method !== "GET" && c.req.header("X-Recipes") !== "1")
        return c.text("Zugriff verweigert", 403);
      const user = await identity(c.req.raw).catch(() => "");
      if (!user) return c.text("Anmeldung erforderlich", 401);
      c.set("user", user);
    }
    await next();
  });
  app.get("/api/book", async (c) => {
    const user = c.get("user");
    const [prefs] = await db.query("SELECT data FROM prefs WHERE user=?", user);
    const rows = await db.query(
      "SELECT data, token FROM recipes WHERE deleted=0 OR deleted>? ORDER BY version DESC",
      Date.now() - 30 * 86400000,
    );
    return c.json({
      user,
      prefs: JSON.parse(prefs?.data || "{}"),
      recipes: rows.map((r) => ({ ...JSON.parse(r.data), token: r.token })),
    });
  });
  app.put("/api/prefs", async (c) => {
    const data = await c.req.text();
    if (data.length > 100000) return c.text("Zu groß", 413);
    JSON.parse(data);
    await db.query(
      "INSERT OR REPLACE INTO prefs VALUES (?,?)",
      c.get("user"),
      data,
    );
    return c.json(true);
  });
  app.get("/api/photo/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[a-f0-9-]{36}$/.test(id)) return c.notFound();
    const data = await db.photo(id);
    if (!data) return c.notFound();
    return c.body(
      Uint8Array.from(atob(data), (x) => x.charCodeAt(0)),
      200,
      { "Content-Type": "image/webp" },
    );
  });
  app.put("/api/recipe", async (c) => {
    const input = await c.req.json();
    const r = blank();
    for (const k of Object.keys(r) as (keyof Recipe)[]) {
      if (typeof input[k] !== typeof r[k])
        return c.text("Ungültiges Feld: " + k, 400);
      Object.assign(r, { [k]: input[k] });
    }
    if (
      !r.title.trim() ||
      r.servings <= 0 ||
      !Array.isArray(r.history) ||
      r.history.some((x) => typeof x !== "string") ||
      !/^[-a-f0-9]{36}$/.test(r.id)
    )
      return c.text("Ungültiges Rezept", 400);
    if (r.image.startsWith("data:image/webp;base64,")) {
      const id = crypto.randomUUID(),
        data = r.image.split(",")[1];
      if (data.length > 1600000) return c.text("Foto zu groß", 413);
      await db.savePhoto(id, data);
      r.image = "/api/photo/" + id;
    }
    if (r.image && !validImage(r.image)) return c.text("Ungültiges Bild", 400);
    const version = r.version;
    r.version = Math.max(Date.now(), version + 1);
    const json = JSON.stringify(r);
    if (json.length > 150000) return c.text("Rezept zu groß", 413);
    const rows = version
      ? await db.query(
          "UPDATE recipes SET version=?, data=?, deleted=?, token=CASE WHEN ?=0 THEN token ELSE NULL END WHERE id=? AND version=? RETURNING id",
          r.version,
          json,
          r.deleted,
          r.deleted,
          r.id,
          version,
        )
      : await db.query(
          "INSERT OR IGNORE INTO recipes (id,version,data,deleted) VALUES(?,?,?,?) RETURNING id",
          r.id,
          r.version,
          json,
          r.deleted,
        );
    return rows.length
      ? c.json(r)
      : c.text(
          "Zwischenzeitlich geändert. Bitte neu laden oder als Kopie speichern.",
          409,
        );
  });
  app.post("/api/share/:id", async (c) => {
    const enable = (await c.req.json()).enable;
    const [row] = await db.query(
      "UPDATE recipes SET token=CASE WHEN ? THEN coalesce(token,?) ELSE NULL END WHERE id=? AND deleted=0 RETURNING token",
      enable ? 1 : 0,
      crypto.randomUUID(),
      c.req.param("id"),
    );
    return row ? c.json(row.token) : c.notFound();
  });
  app.get("/share/:token", async (c) => {
    const [row] = await db.query(
      "SELECT data FROM recipes WHERE token=? AND deleted=0",
      c.req.param("token"),
    );
    if (!row) return c.notFound();
    const r: Recipe = JSON.parse(row.data);
    const photo = r.image.startsWith("/api/photo/")
      ? "data:image/webp;base64," + (await db.photo(r.image.split("/").pop()!))
      : r.image;
    const structured = {
      "@context": "https://schema.org",
      "@type": "Recipe",
      name: r.title,
      recipeIngredient: lines(r.ingredients),
      recipeInstructions: lines(r.steps),
      recipeYield: r.servings + " " + r.unit,
    };
    const list = (text: string) =>
      lines(text)
        .map((l) =>
          l.startsWith("#")
            ? "<h3>" + escape(l.slice(1)) + "</h3>"
            : "<li>" + escape(l) + "</li>",
        )
        .join("");
    return c.html(
      `<!doctype html><html lang="de"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(r.title)}</title><script type="application/ld+json">${JSON.stringify(structured).replaceAll("<", "\\u003c")}</script><style>body{max-width:660px;margin:2em auto;padding:0 6%;font:18px/1.6 system-ui}h1,h2{font-family:Georgia;color:#215533}img{width:100%;max-height:320px;object-fit:cover;border-radius:20px}button{padding:1em;border:0;border-radius:12px;background:#215533;color:white}@media print{button{display:none}}</style>${photo ? '<img alt="" src="' + photo + '">' : ""}<h1>${escape(r.title)}</h1>${escape(r.description)}<p>${r.servings} ${escape(r.unit)} · ${duration(r)} Min.</p><h2>Zutaten</h2><ul>${list(r.ingredients)}</ul><h2>Zubereitung</h2><ol>${list(r.steps)}</ol><button onclick="print()">Drucken / PDF</button></html>`,
    );
  });
  return app;
}
