import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { serve, getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { api, init, type Store } from "./api.ts";
import demo from "./demo.ts";
const dev = process.argv.includes("--dev");
const root = process.env.DATA_DIR || ".data/" + (dev ? "demo" : "live");
mkdirSync(root + "/photos", { recursive: true });
const fresh = !existsSync(root + "/book.db");
const conn = new DatabaseSync(root + "/book.db");
const db: Store = {
  query: async (sql, ...args) => conn.prepare(sql).all(...args),
  savePhoto: async (id, data) => {
    writeFileSync(root + "/photos/" + id, Buffer.from(data, "base64"));
  },
  photo: async (id) => readFileSync(root + "/photos/" + id, "base64"),
};
await init(db);
if (dev && fresh) {
  for (const r of demo)
    await db.query(
      "INSERT INTO recipes(id,version,data) VALUES(?,?,?)",
      r.id,
      r.version,
      JSON.stringify(r),
    );
  await db.query(
    "INSERT INTO prefs VALUES (?,?)",
    "Demo",
    JSON.stringify({ favorites: [demo[0].id, demo[3].id] }),
  );
}
const app = api(db, async (req) =>
  dev
    ? "Demo"
    : process.env.PROXY_SECRET &&
        req.headers.get("x-proxy-secret") === process.env.PROXY_SECRET
      ? req.headers.get("x-forwarded-user") || ""
      : "",
);
if (!dev) {
  app.use("*", serveStatic({ root: "./dist" }));
  serve({ fetch: app.fetch, hostname: "0.0.0.0", port: 3000 });
} else {
  const { createServer } = await import("vite");
  const host = "127.0.0.1";
  const port = 5173;
  const url = "http://" + host + ":" + port + "/";
  const handle = getRequestListener(app.fetch);
  const server = await createServer({
    server: { host, port, strictPort: true },
    plugins: [
      {
        name: "recipes-local-api",
        configureServer(vite) {
          vite.middlewares.use((req, res, next) => {
            if (req.url === "/api/dev-status") {
              res.end("recipes-local-v1");
            } else if (
              req.url?.startsWith("/api/") ||
              req.url?.startsWith("/share/")
            ) {
              return handle(req, res);
            } else next();
          });
        },
      },
    ],
  });
  try {
    await server.listen();
    server.printUrls();
  } catch (error) {
    await server.close();
    conn.close();
    if (!(
      error instanceof Error && /already in use|EADDRINUSE/.test(error.message)
    ))
      throw error;
    const running = await fetch(url + "api/dev-status", {
      signal: AbortSignal.timeout(1500),
      redirect: "error",
    })
      .then((res) => res.text())
      .catch(() => "");
    if (running === "recipes-local-v1") {
      console.log("Rezepte läuft bereits unter " + url);
    } else {
      console.error("Port " + port + " ist durch einen anderen Dienst belegt.");
      process.exitCode = 1;
    }
  }
}
