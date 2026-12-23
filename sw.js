// 法規查詢離線版 Service Worker
// 頁面外殼：有網路時取最新、離線時用快取；法規資料：先用快取（由頁面「下載全部」或瀏覽時存入）。
const SHELL = "lawsearch-shell-d722f35a5a";
const DATA_VERSION = "b5bf5168ffe5"; // 資料版本變了 Service Worker 就會更新
const DATA = "lawsearch-data";
const FONTS = "lawsearch-fonts";
const SHELL_FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("lawsearch-shell-") && k !== SHELL) await caches.delete(k);
    // 沒按「下載離線版」的使用者，資料快取只是瀏覽時順手存的，新版上線就清掉，避免一直看到舊條文；
    // 已下載完整離線資料者保留（由頁面提示「有更新」後整批更新，確保資料一致）
    const data = await caches.open(DATA);
    if (!(await data.match("__installed__"))) await caches.delete(DATA);
    await self.clients.claim();
  })());
});

async function networkFirst(req, cacheName, fallbackUrl) {
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok) (await caches.open(cacheName)).put(fallbackUrl || req, res.clone());
    return res;
  } catch (err) {
    const hit = await caches.match(fallbackUrl || req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req, { cache: "no-cache" }); // 向網站確認是否最新，不用瀏覽器 HTTP 快取的舊檔
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const update = fetch(req).then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || update;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.searchParams.has("fresh")) {
      // 頁面下載／更新離線資料時用：直接取網路，由頁面自行存入快取
      return;
    } else if (url.pathname.includes("/data/")) {
      // 版本檔要取最新以檢查更新；其餘資料檔先用快取
      e.respondWith(url.pathname.endsWith("version.json") ? networkFirst(req, DATA) : cacheFirst(req, DATA));
    } else if (req.mode === "navigate") {
      e.respondWith(networkFirst(req, SHELL, "index.html"));
    } else {
      e.respondWith(networkFirst(req, SHELL));
    }
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(staleWhileRevalidate(req, FONTS));
  }
});
