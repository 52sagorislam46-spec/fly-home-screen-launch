const CACHE_NAME = "fly-cache-v1";
const STATIC_ASSETS = [
  "/",
  "/favicon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/manifest.webmanifest"
];

// ১. ইন্সটল: প্রাথমিক ফাইলগুলো ফোনে ক্যাশ করা
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {});
    })
  );
});

// ২. অ্যাক্টিভেট: পুরানো ক্যাশ পরিষ্কার করা
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// ৩. ফেচ: নেট দুর্বল বা বন্ধ থাকলেও ক্যাশ থেকে দ্রুত অ্যাপ ওপেন করা
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // API বা ব্যাকএন্ড রিকোয়েস্ট ক্যাশ না করে সরাসরি যাবে
  if (req.method !== "GET" || url.pathname.startsWith("/api/")) {
    return;
  }

  // পেজ লোড: নেট স্লো হলে ২.৫ সেকেন্ডের মধ্যে ক্যাশ থেকে পেজ খুলে দেবে (কালো স্ক্রিন রোধ করবে)
  if (req.mode === "navigate") {
    event.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            caches.match(req).then((cached) => {
              if (cached) {
                settled = true;
                resolve(cached);
              }
            });
          }
        }, 2500);

        fetch(req)
          .then((networkResponse) => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              if (networkResponse && networkResponse.ok) {
                const copy = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
              }
              resolve(networkResponse);
            }
          })
          .catch(() => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              caches.match(req).then((cached) => {
                if (cached) {
                  resolve(cached);
                } else {
                  caches.match("/").then((home) => resolve(home || Response.error()));
                }
              });
            }
          });
      })
    );
    return;
  }

  // স্ট্যাটিক ফাইল (জাভাস্ক্রিপ্ট, সিএসএস, আইকন): সরাসরি ক্যাশ থেকে সুপারফাস্ট লোড
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".woff2")
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // ছবি (ক্লাউডিনারি): ক্যাশ ও নেটওয়ার্ক সিঙ্ক
  if (url.hostname.includes("cloudinary.com") || url.pathname.match(/\.(png|jpe?g|webp|gif)$/i)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const fetchPromise = fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkResponse;
        }).catch(() => null);
        return cached || fetchPromise;
      })
    );
    return;
  }
});
