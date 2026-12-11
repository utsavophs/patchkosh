// IMPORTANT: Change this password before publishing your site publicly!
// Also set the same value as ADMIN_KEY in Cloudflare Workers Environment Variables.
const ADMIN_PASSWORD = "patchkosh2026";

const DEFAULT_DATA = window.PATCHKOSH_DEFAULT_DATA || {
  settings: {
    siteName: "PATCHKOSH",
    slogan: "The World's Pulse • Every Story • Unfiltered",
    ticker: "Breaking Global Coverage: World Affairs, India, Technology, Business, Sports & Gaming"
  },
  posts: []
};

let adminData = null;

// Sync Light/Dark theme with main site
if (localStorage.getItem("patchkosh_editorial_theme") === "dark") {
  document.documentElement.setAttribute("data-theme", "dark");
}

function escapeHtml(str = "") {
  return String(str).replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function showStatus(msg, isError = false) {
  const el = document.getElementById("statusBanner");
  if (!el) return;
  el.textContent = msg;
  el.style.display = "block";
  el.style.borderColor = isError ? "#dc2626" : "#16a34a";
  el.style.color = isError ? "#dc2626" : "#16a34a";
  clearTimeout(window._statusTimer);
  window._statusTimer = setTimeout(() => { el.style.display = "none"; }, 4000);
}

function initAuth() {
  if (sessionStorage.getItem("pk_admin_auth") === "true") {
    showDashboard();
  }
}

function attemptLogin() {
  const pass = document.getElementById("adminPass").value;
  if (pass === ADMIN_PASSWORD) {
    sessionStorage.setItem("pk_admin_auth", "true");
    document.getElementById("loginErr").style.display = "none";
    showDashboard();
  } else {
    document.getElementById("loginErr").style.display = "block";
  }
}

document.getElementById("loginBtn").addEventListener("click", attemptLogin);
document.getElementById("adminPass").addEventListener("keydown", e => {
  if (e.key === "Enter") attemptLogin();
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  sessionStorage.removeItem("pk_admin_auth");
  location.reload();
});

async function showDashboard() {
  document.getElementById("loginBox").style.display = "none";
  document.getElementById("dashboard").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-flex";

  let loadedFromRemote = false;
  if (location.protocol.startsWith("http")) {
    try {
      const res = await fetch("/api/data");
      if (res.ok) {
        const remote = await res.json();
        if (remote && Array.isArray(remote.posts) && remote.posts.length > 0) {
          adminData = remote;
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
        if (parsed && Array.isArray(parsed.posts)) {
          adminData = parsed;
        }
      }
    } catch {}
  }

  if (!adminData || !Array.isArray(adminData.posts)) {
    adminData = structuredClone(DEFAULT_DATA);
  }

  document.getElementById("sName").value = (adminData.settings && adminData.settings.siteName) || "PATCHKOSH";
  document.getElementById("sSlogan").value = (adminData.settings && adminData.settings.slogan) || "";
  document.getElementById("sTicker").value = (adminData.settings && adminData.settings.ticker) || "";
  document.getElementById("sAutoNews").checked = !(adminData.settings && adminData.settings.autoNewsEnabled === false);
  renderAdminPosts();
}

function renderAdminPosts() {
  const list = document.getElementById("adminPostList");
  document.getElementById("postCount").textContent = adminData.posts.length;
  if (!adminData.posts.length) {
    list.innerHTML = `<p style="color:var(--text-muted);">No stories yet. Publish your first story on the left.</p>`;
    return;
  }
  list.innerHTML = adminData.posts.map(p => `
    <div class="post-row">
      <div>
        <strong style="display:block;font-size:0.94rem;">${p.isLive ? '<span style="color:var(--accent);">[LIVE]</span> ' : ''}${escapeHtml(p.title)}</strong>
        <span style="font-size:0.76rem;color:var(--text-muted);">${escapeHtml(p.category)} &bull; ${escapeHtml(p.region || "Global")} &bull; ${escapeHtml(p.date || "")}</span>
      </div>
      <div style="display:flex;gap:6px;flex-shrink:0;">
        <button class="btn btn-outline" style="padding:5px 9px;font-size:0.74rem;" data-edit-id="${escapeHtml(p.id)}">Edit</button>
        <button class="btn btn-crimson" style="padding:5px 9px;font-size:0.74rem;" data-del-id="${escapeHtml(p.id)}">Del</button>
      </div>
    </div>
  `).join("");
}

document.getElementById("adminPostList").addEventListener("click", e => {
  const editBtn = e.target.closest("[data-edit-id]");
  const delBtn = e.target.closest("[data-del-id]");
  if (editBtn) editPost(editBtn.dataset.editId);
  if (delBtn) deletePost(delBtn.dataset.delId);
});

document.getElementById("addPostBtn").addEventListener("click", () => {
  const id = document.getElementById("editId").value || Date.now().toString();
  const isLive = document.getElementById("pLive").checked;
  const title = document.getElementById("pTitle").value.trim();
  const summary = document.getElementById("pSummary").value.trim();

  if (!title || !summary) {
    showStatus("Please enter both Headline and Summary.", true);
    return;
  }

  if (isLive) adminData.posts.forEach(p => { p.isLive = false; });

  const post = {
    id,
    isLive,
    title,
    category: document.getElementById("pCategory").value,
    region: document.getElementById("pRegion").value.trim() || "Global",
    summary,
    date: isLive ? "LIVE NOW" : new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })
  };

  const idx = adminData.posts.findIndex(p => String(p.id) === String(id));
  if (idx > -1) adminData.posts[idx] = post;
  else adminData.posts.unshift(post);

  resetForm();
  saveLocally();
  renderAdminPosts();
  showStatus("Story saved locally! Click 'Save & Publish' to sync to Cloudflare KV.");
});

function editPost(id) {
  const p = adminData.posts.find(x => String(x.id) === String(id));
  if (!p) return;
  document.getElementById("editId").value = p.id;
  document.getElementById("pTitle").value = p.title || "";
  document.getElementById("pCategory").value = p.category || "World";
  document.getElementById("pRegion").value = p.region || "";
  document.getElementById("pLive").checked = !!p.isLive;
  document.getElementById("pSummary").value = p.summary || "";
  document.getElementById("formTitle").textContent = "Edit Story";
  document.getElementById("cancelEditBtn").style.display = "inline-flex";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function deletePost(id) {
  if (!confirm("Delete this story?")) return;
  adminData.posts = adminData.posts.filter(p => String(p.id) !== String(id));
  saveLocally();
  renderAdminPosts();
  showStatus("Story deleted.");
}

document.getElementById("cancelEditBtn").addEventListener("click", resetForm);

function resetForm() {
  document.getElementById("editId").value = "";
  ["pTitle", "pRegion", "pSummary"].forEach(id => {
    document.getElementById(id).value = "";
  });
  document.getElementById("pLive").checked = false;
  document.getElementById("formTitle").textContent = "Publish New Story";
  document.getElementById("cancelEditBtn").style.display = "none";
}

function saveLocally() {
  adminData.settings = {
    siteName: document.getElementById("sName").value.trim() || "PATCHKOSH",
    slogan: document.getElementById("sSlogan").value.trim(),
    ticker: document.getElementById("sTicker").value.trim(),
    autoNewsEnabled: document.getElementById("sAutoNews").checked
  };
  localStorage.setItem("patchkosh_global_data", JSON.stringify(adminData));
}

document.getElementById("saveCloudBtn").addEventListener("click", async () => {
  saveLocally();
  if (!location.protocol.startsWith("http")) {
    showStatus("Saved locally! Open index.html to see your updates.");
    return;
  }
  try {
    const res = await fetch("/api/admin/save", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Key": ADMIN_PASSWORD },
      body: JSON.stringify(adminData)
    });
    if (res.ok) {
      showStatus("Published live to Cloudflare KV!");
    } else {
      showStatus("Saved locally! (Bind PATCHKOSH_KV in Cloudflare to sync globally.)");
    }
  } catch {
    showStatus("Saved locally! Open index.html to see your updates.");
  }
});

document.getElementById("exportBtn").addEventListener("click", () => {
  saveLocally();
  const blob = new Blob([JSON.stringify(adminData, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "patchkosh-global-backup.json";
  a.click();
});

initAuth();
