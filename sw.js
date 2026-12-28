/*
The Hollow Archives service worker.

Pages, CSS and JS are network-first, so ordinary edits reach visitors without
touching this file. Bump VERSION only when a font or icon is replaced under the
same name. Add new pages, scripts or styles to SHELL to make them work offline.
*/
const VERSION = "v1";
const PREFIX = "hollow-archives-"; // Caches are shared by the whole origin, so only touch our own.
const SHELL_CACHE = `${PREFIX}shell-${VERSION}`;
const DATA_CACHE = `${PREFIX}data`;
const STORIES_URL = "https://hollow-archives-api.nthntjrn.workers.dev/api/stories"; // Keep in step with js/stories.js.
const NETWORK_TIMEOUT = 4000;

const SHELL = [
  "index.html", "stories.html", "submit.html", "about.html", "guidelines.html", "offline.html",
  "css/style.css",
  "js/main.js", "js/narrator.js", "js/stories.js", "js/submit.js", "js/pwa.js",
  "manifest.webmanifest",
  "fonts/cormorant-garamond-latin-wght-normal.woff2", "fonts/inter-latin-wght-normal.woff2",
  "icons/icon-192.png", "icons/favicon-48.png"
];
const urlFor = path => new URL(path, self.registration.scope).href;
const MATCH = { ignoreVary: true };

// Browsers refuse a redirected response for a page load, and some hosts redirect
// /stories.html to /stories, so store a clean copy.
function unredirected(response) {
  return response.redirected
    ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers })
    : response;
}

async function refreshStories(request) {
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(DATA_CACHE);
    await cache.put(STORIES_URL, response.clone()).catch(() => {}); // e.g. storage full
  }
  return response;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL.map(async path => {
      const response = await fetch(urlFor(path), { cache: "reload" });
      if (!response.ok) throw new Error(`Could not cache ${path}: ${response.status}`);
      await cache.put(urlFor(path), unredirected(response));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, DATA_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(PREFIX) && !keep.includes(n)).map(n => caches.delete(n)));
    await self.clients.claim();
    // The first visit loads stories before this worker is in control, so save them here too.
    await refreshStories(STORIES_URL).catch(() => {});
  })());
});

// "/", "/stories" and "/stories.html?category=…" all share one cached copy per page.
function cacheKey(url) {
  const clean = new URL(url.pathname, url.origin);
  if (clean.pathname.endsWith("/")) clean.pathname += "index.html";
  else if (!/\.[a-z0-9]+$/i.test(clean.pathname)) clean.pathname += ".html";
  return clean.href;
}

// Resolves to the network response, or to the saved copy when the network fails,
// errors or is slow. Without a saved copy, it keeps waiting for the network.
async function networkFirst(network, getSaved) {
  let timer;
  const slow = new Promise(resolve => { timer = setTimeout(resolve, NETWORK_TIMEOUT); });
  try {
    const response = await Promise.race([network, slow]);
    if (response && response.status < 500) return response;
  } catch { /* offline: use the saved copy */ } finally { clearTimeout(timer); }
  return (await getSaved()) || network;
}

async function stories(event) {
  const network = refreshStories(event.request);
  event.waitUntil(network.catch(() => {}));
  return networkFirst(network, async () => {
    const saved = await (await caches.open(DATA_CACHE)).match(STORIES_URL, MATCH);
    if (!saved) return null;
    const headers = new Headers(saved.headers);
    headers.set("X-Saved-Copy", "1"); // lets stories.js tell the reader
    return new Response(saved.body, { status: 200, headers });
  });
}

async function shell(event, key) {
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(event.request).then(async response => {
    if (response.ok && response.type === "basic") await cache.put(key, unredirected(response.clone())).catch(() => {});
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  return networkFirst(network, () => cache.match(key, MATCH));
}

async function asset(request, key) {
  const cache = await caches.open(SHELL_CACHE);
  const saved = await cache.match(key, MATCH);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.status === 200) await cache.put(key, response.clone()).catch(() => {});
  return response;
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return; // submissions always go straight to the network
  const url = new URL(request.url);
  if (url.href === STORIES_URL) return event.respondWith(stories(event));
  if (!url.href.startsWith(self.registration.scope)) return;

  if (request.mode === "navigate") {
    event.respondWith(shell(event, cacheKey(url)).catch(async () =>
      (await (await caches.open(SHELL_CACHE)).match(urlFor("offline.html"), MATCH)) || Response.error()));
  } else if (/\/(fonts|icons)\//.test(url.pathname)) {
    event.respondWith(asset(request, url.href));
  } else if (/\.(css|js|webmanifest)$/.test(url.pathname)) {
    event.respondWith(shell(event, url.href));
  }
});
