import { createRemoteJWKSet, jwtVerify } from "jose";
import type { D1Database } from "@cloudflare/workers-types";
import { api, init, type Store } from "./api.ts";
let ready: Promise<void> | undefined;
const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export default {
  async fetch(
    req: Request,
    env: { DB: D1Database; TEAM_DOMAIN: string; AUD: string },
  ) {
    const db: Store = {
      query: async (sql, ...args) =>
        (
          await env.DB.prepare(sql)
            .bind(...args)
            .all()
        ).results,
      savePhoto: async (id, data) => {
        await db.query("INSERT INTO photos VALUES(?,?)", id, data);
      },
      photo: async (id) =>
        (await db.query("SELECT data FROM photos WHERE id=?", id))[0]?.data,
    };
    await (ready ??= init(db).catch((e) => {
      ready = undefined;
      throw e;
    }));
    return api(db, async (request) => {
      const issuer = env.TEAM_DOMAIN,
        token = request.headers.get("cf-access-jwt-assertion");
      if (!issuer || !env.AUD || !token) return "";
      if (!keys.has(issuer))
        keys.set(
          issuer,
          createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer)),
        );
      const { payload } = await jwtVerify(token, keys.get(issuer)!, {
        issuer,
        audience: env.AUD,
        algorithms: ["RS256"],
        requiredClaims: ["exp", "sub"],
      });
      return payload.sub || "";
    }).fetch(req);
  },
};
