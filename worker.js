// PatchKosh Global v5 — Cloudflare Worker (Hybrid Admin KV + Auto-News RSS Engine)

const RSS_FEEDS = {
  World: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-IN&gl=IN&ceid=IN:en",
  India: "https://news.google.com/rss/headlines/section/topic/NATION?hl=en-IN&gl=IN&ceid=IN:en",
  Tech: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=en-IN&gl=IN&ceid=IN:en",
  Business: "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-IN&gl=IN&ceid=IN:en",
  Sports: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=en-IN&gl=IN&ceid=IN:en",
  Gaming: "https://news.google.com/rss/search?q=gaming+OR+esports+OR+patch+notes&hl=en-IN&gl=IN&ceid=IN:en",
  Science: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=en-IN&gl=IN&ceid=IN:en"
};

function decodeXml(str = "") {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xml, category, limit = 5) {
  const items = [];
  const matches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];
  for (let i = 0; i < Math.min(matches.length, limit); i++) {
    const block = matches[i];
    const titleRaw = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "";
    const linkRaw = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || "";
    const descRaw = (block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || "";
    const pubDateRaw = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || "";
    const sourceRaw = (block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || "";

    let title = decodeXml(titleRaw);
    const source = decodeXml(sourceRaw) || "Global Wire";
    // Strip trailing " - Source Name" from Google News titles if present
    if (source && title.endsWith(" - " + source)) {
      title = title.slice(0, -(source.length + 3)).trim();
    }
    let summary = decodeXml(descRaw);
    if (!summary || summary.length < 25 || summary === title) {
      summary = `Latest ${category.toLowerCase()} update reported by ${source}. Tap Read Full for complete coverage.`;
    } else if (summary.length > 220) {
      summary = summary.slice(0, 217) + "...";
    }

    let formattedDate = "Just now";
    if (pubDateRaw) {
      const d = new Date(pubDateRaw);
      if (!isNaN(d.getTime())) {
        formattedDate = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      }
    }

    if (title) {
      items.push({
        id: `rss-${category.toLowerCase()}-${i}-${title.slice(0, 12).replace(/\W/g, "")}`,
        isLive: false,
        isAuto: true,
        title,
        category,
        region: source,
        date: formattedDate,
        summary,
        sourceUrl: decodeXml(linkRaw)
      });
    }
  }
  return items;
}

async function fetchAllAutoNews() {
  const entries = Object.entries(RSS_FEEDS);
  const results = await Promise.allSettled(
    entries.map(async ([category, feedUrl]) => {
      const res = await fetch(feedUrl, {
        headers: { "User-Agent": "PatchKoshBot/1.0 (+https://patchkosh.sevaportal.workers.dev)" }
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseRssItems(xml, category, 4);
    })
  );

  const combined = [];
  for (const r of results) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      combined.push(...r.value);
    }
  }
  return {
    updatedAt: new Date().toISOString(),
    posts: combined
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. Auto-News Live RSS Endpoint (Edge Cached for 15 minutes)
    if (url.pathname === "/api/auto-news" && request.method === "GET") {
      const cache = caches.default;
      const cacheKey = new Request(url.toString(), request);
      const forceRefresh = url.searchParams.get("refresh") === "1";

      if (!forceRefresh) {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
      }

      // If KV has cron-cached news and not force-refreshing, serve instantly
      if (!forceRefresh && env.PATCHKOSH_KV) {
        const kvNews = await env.PATCHKOSH_KV.get("auto_news_cache");
        if (kvNews) {
          return new Response(kvNews, {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=900"
            }
          });
        }
      }

      const payload = await fetchAllAutoNews();
      const jsonStr = JSON.stringify(payload);
      const response = new Response(jsonStr, {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=900"
        }
      });

      ctx.waitUntil(cache.put(cacheKey, response.clone()));
      if (env.PATCHKOSH_KV && payload.posts.length > 0) {
        ctx.waitUntil(env.PATCHKOSH_KV.put("auto_news_cache", jsonStr, { expirationTtl: 1800 }));
      }
      return response;
    }

    // 2. Public API: Get Admin Website Data from Cloudflare KV
    if (url.pathname === "/api/data" && request.method === "GET") {
      if (!env.PATCHKOSH_KV) {
        return new Response("{}", {
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
        });
      }
      const data = await env.PATCHKOSH_KV.get("site_data");
      return new Response(data || "{}", {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=30" }
      });
    }

    // 3. Admin API: Save Website Data to Cloudflare KV
    if (url.pathname === "/api/admin/save" && request.method === "POST") {
      const key = request.headers.get("X-Admin-Key");
      if (key !== (env.ADMIN_KEY || "patchkosh2026")) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" }
        });
      }
      if (!env.PATCHKOSH_KV) {
        return new Response(JSON.stringify({ error: "KV not bound" }), {
          status: 500,
          headers: { "Content-Type": "application/json" }
        });
      }
      const body = await request.text();
      try {
        const parsed = JSON.parse(body);
        if (!parsed || !Array.isArray(parsed.posts)) {
          return new Response(JSON.stringify({ error: "Invalid payload" }), {
            status: 400,
            headers: { "Content-Type": "application/json" }
          });
        }
      } catch {
        return new Response(JSON.stringify({ error: "Invalid JSON" }), {
          status: 400,
          headers: { "Content-Type": "application/json" }
        });
      }
      await env.PATCHKOSH_KV.put("site_data", body);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    // 4. Serve Static Assets with clean 404 fallback
    if (env.ASSETS) {
      const res = await env.ASSETS.fetch(request);
      if (res.status === 404) {
        return env.ASSETS.fetch(new Request(new URL("/404.html", request.url), request));
      }
      return res;
    }

    return new Response("Not Found", { status: 404 });
  },

  // 5. Cron Trigger: Auto-refresh news every 30 minutes in background
  async scheduled(event, env, ctx) {
    if (!env.PATCHKOSH_KV) return;
    ctx.waitUntil(
      fetchAllAutoNews().then(payload => {
        if (payload.posts.length > 0) {
          return env.PATCHKOSH_KV.put("auto_news_cache", JSON.stringify(payload), { expirationTtl: 3600 });
        }
      })
    );
  }
};
