const name = "recipes-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      const html = await fetch("/");
      if (!html.ok || html.redirected) throw Error("Anmeldung erforderlich");
      const assets = [
        ...(await html.clone().text()).matchAll(/"(\/assets\/[^"]+)"/g),
      ].map((m) => m[1]);
      if (!assets.length) throw Error("App fehlt");
      await cache.addAll(assets);
      await cache.put("/", html);
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    url.origin !== location.origin ||
    e.request.method !== "GET" ||
    !/^\/(?:$|assets\/|demo\/)/.test(url.pathname)
  )
    return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(name);
      try {
        const response = await fetch(e.request);
        if (response.ok && !response.redirected)
          await cache.put(e.request, response.clone());
        return response;
      } catch {
        return (await cache.match(e.request)) || Response.error();
      }
    })(),
  );
});
