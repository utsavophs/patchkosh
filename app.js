const DEFAULT_DATA = window.PATCHKOSH_DEFAULT_DATA || {
  settings: {
    siteName: "PATCHKOSH",
    slogan: "The World's Pulse • Every Story • Unfiltered",
    ticker: "Breaking Global Coverage: World Affairs, India, Technology, Business, Sports & Gaming",
    autoNewsEnabled: true
  },
  posts: []
};

let adminData = structuredClone(DEFAULT_DATA);
let autoPosts = [];
let allPosts = [];
let activeCategory = "All";
let savedIds = new Set(JSON.parse(localStorage.getItem("patchkosh_saved_ids") || "[]"));
let speakingId = null;

function mergePosts() {
  // Hybrid Mode: Admin Panel stories stay pinned at top, Auto-News RSS fills below
  const manual = Array.isArray(adminData.posts) ? adminData.posts : [];
  const autoEnabled = !(adminData.settings && adminData.settings.autoNewsEnabled === false);
  allPosts = autoEnabled ? [...manual, ...autoPosts] : [...manual];
  updateSavedCount();
}

async function loadAutoNews(force = false) {
  const statusEl = document.getElementById("autoStatusText");
  const autoEnabled = !(adminData.settings && adminData.settings.autoNewsEnabled === false);
  if (!autoEnabled) {
    autoPosts = [];
    if (statusEl) statusEl.textContent = "Auto-News Paused (Admin Mode)";
    mergePosts();
    renderPage();
    return;
  }

  if (!location.protocol.startsWith("http")) {
    if (statusEl) statusEl.textContent = "Local Preview Mode (Deploy on Cloudflare for Live Auto-RSS)";
    return;
  }

  if (statusEl) statusEl.textContent = "Syncing live global RSS feeds...";
  try {
    const res = await fetch(force ? "/api/auto-news?refresh=1" : "/api/auto-news");
    if (res.ok) {
      const payload = await res.json();
      if (payload && Array.isArray(payload.posts) && payload.posts.length > 0) {
        autoPosts = payload.posts;
        const timeStr = payload.updatedAt
          ? new Date(payload.updatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
          : "Just now";
        if (statusEl) statusEl.textContent = `Auto-News Live • ${autoPosts.length} fresh stories synced (${timeStr})`;
        mergePosts();
        renderPage();
        return;
      }
    }
    if (statusEl) statusEl.textContent = "Showing editorial desk stories";
  } catch {
    if (statusEl) statusEl.textContent = "Offline Mode • Showing cached stories";
  }
}

async function loadData() {
  let loadedFromRemote = false;
  if (location.protocol.startsWith("http")) {
    try {
      const res = await fetch("/api/data");
      if (res.ok) {
        const remote = await res.json();
        if (remote && Array.isArray(remote.posts) && remote.posts.length > 0) {
          adminData = remote;
          localStorage.setItem("patchkosh_global_data", JSON.stringify(adminData));
          loadedFromRemote = true;
        }
      }
    } catch {}
  }

  if (!loadedFromRemote) {
    try {
      const saved = localStorage.getItem("patchkosh_global_data");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.posts)) adminData = parsed;
      }
    } catch {
      adminData = structuredClone(DEFAULT_DATA);
    }
  }

  applySettings();
  mergePosts();
  renderPage();
  loadAutoNews(false);
}

function applySettings() {
  const s = adminData.settings || DEFAULT_DATA.settings;
  document.getElementById("siteTitleNav").textContent = s.siteName || "PATCHKOSH";
  document.getElementById("siteSlogan").textContent = s.slogan || "";
  document.getElementById("liveTicker").textContent = s.ticker || "";
  document.getElementById("footerBrand").textContent = s.siteName || "PATCHKOSH";
  document.getElementById("footerSlogan").textContent = s.slogan || "";
  document.getElementById("year").textContent = new Date().getFullYear();

  const opts = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
  document.getElementById("todayDate").textContent =
    new Date().toLocaleDateString("en-IN", opts) + " • Global Edition";

  const savedTheme = localStorage.getItem("patchkosh_editorial_theme") || "light";
  setTheme(savedTheme);
}

function setTheme(mode) {
  const btn = document.getElementById("themeToggle");
  if (mode === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
    if (btn) btn.textContent = "Light Mode";
  } else {
    document.documentElement.removeAttribute("data-theme");
    if (btn) btn.textContent = "Dark Mode";
  }
  localStorage.setItem("patchkosh_editorial_theme", mode);
}

document.getElementById("themeToggle").addEventListener("click", () => {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  setTheme(isDark ? "light" : "dark");
});

function updateSavedCount() {
  const el = document.getElementById("savedCount");
  if (el) el.textContent = savedIds.size;
}

function toggleSave(id) {
  if (savedIds.has(id)) savedIds.delete(id);
  else savedIds.add(id);
  localStorage.setItem("patchkosh_saved_ids", JSON.stringify([...savedIds]));
  updateSavedCount();
  renderPage();
}

// Audio News Reader (Text-to-Speech)
function toggleAudio(id) {
  if (!("speechSynthesis" in window)) {
    alert("Audio reader is not supported in this browser.");
    return;
  }
  if (speakingId === id) {
    stopAudio();
    return;
  }
  const post = allPosts.find(p => String(p.id) === String(id));
  if (!post) return;

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(`${post.category} news. ${post.title}. ${post.summary}`);
  utter.lang = "en-IN";
  utter.rate = 1.0;
  utter.onend = () => stopAudio();
  utter.onerror = () => stopAudio();

  speakingId = id;
  document.getElementById("stopAudioBtn").style.display = "inline-flex";
  window.speechSynthesis.speak(utter);
  renderPage();
}

function stopAudio() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  speakingId = null;
  const stopBtn = document.getElementById("stopAudioBtn");
  if (stopBtn) stopBtn.style.display = "none";
  renderPage();
}

// 1-Click Share & WhatsApp
async function shareStory(id) {
  const post = allPosts.find(p => String(p.id) === String(id));
  if (!post) return;
  const shareUrl = post.sourceUrl || window.location.href;
  const shareText = `${post.title} — Read on ${adminData.settings.siteName || "PatchKosh"}`;

  if (navigator.share) {
    try {
      await navigator.share({ title: post.title, text: shareText, url: shareUrl });
      return;
    } catch {}
  }
  const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText + " " + shareUrl)}`;
  window.open(waUrl, "_blank", "noopener");
}

function renderPage() {
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const headingMap = {
    All: "World & Global News",
    World: "World News",
    India: "India News",
    Tech: "Technology",
    Business: "Business & Economy",
    Sports: "Sports",
    Gaming: "Gaming & Esports",
    Science: "Science & Space",
    Saved: "Your Saved Reading List"
  };
  document.getElementById("activeSectionHeading").textContent =
    headingMap[activeCategory] || activeCategory;

  const filtered = allPosts.filter(p => {
    const matchCat =
      activeCategory === "All"
        ? true
        : activeCategory === "Saved"
        ? savedIds.has(String(p.id))
        : p.category === activeCategory;
    const matchQ =
      !query ||
      (p.title || "").toLowerCase().includes(query) ||
      (p.summary || "").toLowerCase().includes(query) ||
      (p.region || "").toLowerCase().includes(query) ||
      (p.category || "").toLowerCase().includes(query);
    return matchCat && matchQ;
  });

  const leadEl = document.getElementById("leadStory");
  const gridEl = document.getElementById("newsGrid");

  if (filtered.length === 0) {
    leadEl.style.display = "none";
    gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:40px;">${
      activeCategory === "Saved"
        ? "No saved stories yet. Tap the Bookmark button on any story to save it here."
        : "No stories found for this topic."
    }</div>`;
    return;
  }

  const lead = filtered.find(p => p.isLive) || filtered[0];
  const rest = filtered.filter(p => p.id !== lead.id);
  const topBriefs = rest.slice(0, 3);
  const leadSaved = savedIds.has(String(lead.id));
  const leadSpeaking = speakingId === String(lead.id);

  leadEl.style.display = "grid";
  leadEl.innerHTML = `
    <div>
      <div class="live-badge">
        <span class="live-dot"></span>
        <span>${lead.isLive ? "LIVE" : escapeHtml(lead.category)} &bull; ${escapeHtml(lead.region || "Global")}</span>
        ${lead.isAuto ? '<span class="auto-tag">AUTO WIRE</span>' : ""}
      </div>
      <h2 class="lead-headline">${escapeHtml(lead.title)}</h2>
      <p class="lead-summary">${escapeHtml(lead.summary)}</p>
      <div class="card-actions">
        <button class="btn btn-crimson ${leadSpeaking ? "active" : ""}" data-audio-id="${escapeHtml(lead.id)}">${leadSpeaking ? "&#9209; Stop Audio" : "&#128266; Listen"}</button>
        <button class="icon-btn ${leadSaved ? "active" : ""}" data-save-id="${escapeHtml(lead.id)}">${leadSaved ? "&#128278; Saved" : "&#128278; Save"}</button>
        <button class="icon-btn" data-share-id="${escapeHtml(lead.id)}">&#128279; Share</button>
        ${lead.sourceUrl ? `<a class="icon-btn" href="${escapeHtml(lead.sourceUrl)}" target="_blank" rel="noopener">Read Full &rarr;</a>` : ""}
      </div>
    </div>
    <aside class="lead-visual">
      <div>
        <div style="font-size:0.75rem; font-weight:800; text-transform:uppercase; letter-spacing:1px; color:var(--accent);">Top Global Briefs</div>
        <ul class="brief-list">
          ${topBriefs.length ? topBriefs.map(b => `
            <li>
              <strong style="color:var(--accent); font-size:0.74rem; text-transform:uppercase;">${escapeHtml(b.category)}</strong>
              ${b.isAuto ? '<span class="auto-tag">LIVE</span>' : ""}<br/>
              <span style="font-family:var(--font-serif); font-weight:700; color:var(--text-main);">${escapeHtml(b.title)}</span>
            </li>
          `).join("") : `<li>More global updates can be published anytime from your Admin Panel.</li>`}
        </ul>
      </div>
    </aside>
  `;

  gridEl.innerHTML = rest.map(post => {
    const isSaved = savedIds.has(String(post.id));
    const isSpeaking = speakingId === String(post.id);
    return `
      <article class="news-card">
        <div>
          <div class="card-kicker">
            <span class="kicker-cat">${escapeHtml(post.category)}${post.isAuto ? '<span class="auto-tag">AUTO</span>' : ""}</span>
            <span class="kicker-region">${escapeHtml(post.region || "Global")}</span>
          </div>
          <h3 style="margin: 10px 0 8px;">${escapeHtml(post.title)}</h3>
          <p>${escapeHtml(post.summary)}</p>
        </div>
        <div class="card-footer" style="flex-direction:column; align-items:stretch; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span>${escapeHtml(post.date || "")}</span>
            ${post.sourceUrl ? `<a href="${escapeHtml(post.sourceUrl)}" target="_blank" rel="noopener" style="color:var(--accent); font-weight:700; text-decoration:none; font-size:0.76rem;">Read Full &rarr;</a>` : ""}
          </div>
          <div class="card-actions">
            <button class="icon-btn ${isSpeaking ? "active" : ""}" data-audio-id="${escapeHtml(post.id)}">${isSpeaking ? "&#9209; Stop" : "&#128266; Listen"}</button>
            <button class="icon-btn ${isSaved ? "active" : ""}" data-save-id="${escapeHtml(post.id)}">${isSaved ? "&#128278; Saved" : "&#128278; Save"}</button>
            <button class="icon-btn" data-share-id="${escapeHtml(post.id)}">&#128279; Share</button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

// Event Delegation
document.addEventListener("click", e => {
  const audioBtn = e.target.closest("[data-audio-id]");
  if (audioBtn) toggleAudio(audioBtn.dataset.audioId);

  const saveBtn = e.target.closest("[data-save-id]");
  if (saveBtn) toggleSave(saveBtn.dataset.saveId);

  const shareBtn = e.target.closest("[data-share-id]");
  if (shareBtn) shareStory(shareBtn.dataset.shareId);
});

function escapeHtml(str = "") {
  return String(str).replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

// Reading Progress Bar Listener
window.addEventListener("scroll", () => {
  const doc = document.documentElement;
  const scrolled = doc.scrollTop / (doc.scrollHeight - doc.clientHeight || 1);
  const bar = document.getElementById("readingProgress");
  if (bar) bar.style.width = `${Math.min(100, Math.max(0, scrolled * 100))}%`;
});

document.getElementById("searchInput").addEventListener("input", renderPage);
document.getElementById("refreshAutoBtn").addEventListener("click", () => loadAutoNews(true));
document.getElementById("stopAudioBtn").addEventListener("click", stopAudio);

document.getElementById("catLinks").addEventListener("click", e => {
  const btn = e.target.closest(".cat-btn");
  if (!btn) return;
  document.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  activeCategory = btn.dataset.cat;
  renderPage();
});

loadData();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}


// Secret Admin Access (Hidden from public UI)
// 1. Keyboard shortcut: Ctrl + Shift + A
document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
    window.location.href = "admin.html";
  }
});

// 2. Mobile / Touch secret: Tap "PatchKosh" in the footer 5 times quickly
let _pkTapCount = 0;
let _pkTapTimer = null;
const _footerBrandEl = document.getElementById("footerBrand");
if (_footerBrandEl) {
  _footerBrandEl.style.cursor = "default";
  _footerBrandEl.addEventListener("click", () => {
    _pkTapCount++;
    clearTimeout(_pkTapTimer);
    if (_pkTapCount >= 5) {
      _pkTapCount = 0;
      window.location.href = "admin.html";
    } else {
      _pkTapTimer = setTimeout(() => { _pkTapCount = 0; }, 1500);
    }
  });
}
