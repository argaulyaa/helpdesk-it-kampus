/* Frontend Helpdesk — Vanilla JS fetch() + autentikasi Bearer token. */
const API = "/api";
const TOKEN_KEY = "helpdesk-token";

const els = {
  form: document.getElementById("ticket-form"),
  title: document.getElementById("f-title"),
  reporter: document.getElementById("f-reporter"),
  unit: document.getElementById("f-unit"),
  priority: document.getElementById("f-priority"),
  message: document.getElementById("form-message"),
  rows: document.getElementById("ticket-rows"),
  statusFilter: document.getElementById("filter-status"),
  priorityFilter: document.getElementById("filter-priority"),
  refresh: document.getElementById("refresh"),
  loginCard: document.getElementById("login-card"),
  loginForm: document.getElementById("login-form"),
  loginUsername: document.getElementById("login-username"),
  loginPassword: document.getElementById("login-password"),
  loginMessage: document.getElementById("login-message"),
  appContent: document.getElementById("app-content"),
  userPanel: document.getElementById("user-panel"),
  userLabel: document.getElementById("user-label"),
  userAvatar: document.getElementById("user-avatar"),
  logout: document.getElementById("logout"),
  roleNote: document.getElementById("role-note"),
  metrics: document.getElementById("metrics"),
  themeToggle: document.getElementById("theme-toggle"),
};

let token = localStorage.getItem(TOKEN_KEY);
let user = null;

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = "Bearer " + token;
  if (options.headers) Object.assign(headers, options.headers);

  const res = await fetch(API + path, { ...options, headers });
  let body = {};
  try { body = await res.json(); } catch (_) { /* respons tanpa body */ }

  if (res.status === 401) logout();
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return { body, handledBy: res.headers.get("X-Handled-By") };
}

function showLogin() {
  els.loginCard.hidden = false;
  els.appContent.hidden = true;
  els.userPanel.hidden = true;
}

function showApp() {
  els.loginCard.hidden = true;
  els.appContent.hidden = false;
  els.userPanel.hidden = false;
  els.userLabel.textContent = `${user.username} · ${user.role}`;
  els.userAvatar.textContent = user.username.charAt(0).toUpperCase();
  els.roleNote.textContent = user.role === "admin"
    ? "Mode Admin: Anda dapat melihat semua tiket, melanjutkan status (Open → In Progress → Resolved), dan menghapus tiket."
    : "Mode Pelapor: Anda hanya melihat tiket yang Anda buat sendiri. Perubahan status & penghapusan hanya untuk Admin.";
  els.reporter.value = user.username;
}

function logout() {
  token = null;
  user = null;
  localStorage.removeItem(TOKEN_KEY);
  showLogin();
}

function badge(text) {
  const map = {
    "Open": "open", "In Progress": "progress", "Resolved": "resolved",
    "Low": "low", "Medium": "medium", "High": "high",
  };
  return `<span class="badge ${map[text] || ""}">${text}</span>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeToggle.textContent = theme === "light" ? "☀ Terang" : "☾ Gelap";
  localStorage.setItem("helpdesk-theme", theme);
}

function renderMetrics(tickets) {
  const total = (status) => tickets.filter((t) => t.status === status).length;
  const items = [
    { label: "Total tiket", value: tickets.length, hint: "Tiket yang terlihat", dot: "" },
    { label: "Open", value: total("Open"), hint: "Menunggu ditangani", dot: "open" },
    { label: "In Progress", value: total("In Progress"), hint: "Sedang ditangani", dot: "progress" },
    { label: "Resolved", value: total("Resolved"), hint: "Selesai ditangani", dot: "resolved" },
  ];
  els.metrics.innerHTML = items.map((i) => `
    <div class="metric">
      <div class="metric-label"><span class="metric-dot ${i.dot}"></span>${i.label}</div>
      <div class="metric-value">${i.value}</div>
      <div class="metric-hint">${i.hint}</div>
    </div>`).join("");
}

function renderSkeleton() {
  els.rows.innerHTML = `
    <tr><td colspan="8">
      <div class="skeleton narrow"></div><div style="height:12px"></div>
      <div class="skeleton short"></div><div style="height:12px"></div>
      <div class="skeleton wide"></div>
    </td></tr>`;
}

function renderEmpty() {
  els.rows.innerHTML = `
    <tr><td colspan="8">
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 5h14l1 8v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5z"/><path d="M4 13h4l2 3h4l2-3h4"/>
        </svg>
        <strong>Belum ada tiket</strong>
        <span>Laporan pertama Anda akan muncul di sini.</span>
        <button type="button" class="btn secondary" data-focus-form>Buat laporan</button>
      </div>
    </td></tr>`;
}

function renderActions(t) {
  if (!user || user.role !== "admin") return '<span class="muted">—</span>';
  return `
    <button class="btn secondary" data-progress="${escapeHtml(t.id)}" ${t.status === "Resolved" ? "disabled" : ""}>
      ${t.status === "Open" ? "Mulai" : "Selesai"}
    </button>
    <button class="btn danger" data-delete="${escapeHtml(t.id)}">Hapus</button>`;
}

async function loadTickets() {
  const params = new URLSearchParams();
  if (els.statusFilter.value) params.set("status", els.statusFilter.value);
  if (els.priorityFilter.value) params.set("priority", els.priorityFilter.value);

  renderSkeleton();
  try {
    const { body } = await api("/tickets?" + params.toString());
    renderMetrics(body.tickets || []);
    if (!body.tickets || !body.tickets.length) {
      renderEmpty();
      return;
    }
    els.rows.innerHTML = body.tickets.map((t) => `
      <tr>
        <td data-label="ID"><strong>${escapeHtml(t.id)}</strong></td>
        <td data-label="Kendala">${escapeHtml(t.title)}</td>
        <td data-label="Pelapor">${escapeHtml(t.reporter)}</td>
        <td data-label="Unit">${escapeHtml(t.unit)}</td>
        <td data-label="Prioritas">${badge(t.priority)}</td>
        <td data-label="Status">${badge(t.status)}</td>
        <td class="host" data-label="Ditangani">${escapeHtml((t.handled_by || "").slice(0, 12))}</td>
        <td class="actions" data-label="Aksi">${renderActions(t)}</td>
      </tr>
    `).join("");
  } catch (e) {
    els.rows.innerHTML = `<tr><td colspan="8" class="error-state">Gagal memuat tiket: ${escapeHtml(e.message)}</td></tr>`;
  }
}

els.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  els.loginMessage.textContent = "Memeriksa…";
  els.loginMessage.classList.remove("error");
  try {
    const res = await fetch(API + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: els.loginUsername.value.trim(),
        password: els.loginPassword.value,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    token = body.token;
    user = { username: body.username, role: body.role };
    localStorage.setItem(TOKEN_KEY, token);
    els.loginPassword.value = "";
    els.loginMessage.textContent = "";
    showApp();
    await loadTickets();
  } catch (e) {
    els.loginMessage.textContent = e.message;
    els.loginMessage.classList.add("error");
  }
});

els.logout.addEventListener("click", () => {
  logout();
  els.loginMessage.textContent = "";
});

els.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    title: els.title.value.trim(),
    reporter: els.reporter.value.trim(),
    unit: els.unit.value.trim(),
    priority: els.priority.value,
  };
  try {
    const { body, handledBy } = await api("/tickets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    els.message.textContent = `Tiket ${body.id} dibuat (container ${handledBy.slice(0, 12)})`;
    els.form.reset();
    els.priority.value = "Medium";
    els.reporter.value = user.username;
    await loadTickets();
  } catch (e) {
    els.message.textContent = e.message;
    els.message.classList.add("error");
  }
});

els.rows.addEventListener("click", async (event) => {
  if (event.target.dataset.focusForm !== undefined) {
    els.title.focus();
    document.getElementById("create-panel").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const progressId = event.target.dataset.progress;
  const deleteId = event.target.dataset.delete;
  try {
    if (progressId) {
      const { body } = await api(`/tickets/${progressId}/progress`, { method: "PUT" });
      els.message.textContent = `${progressId} → ${body.status}`;
    } else if (deleteId) {
      if (!confirm(`Hapus tiket ${deleteId}?`)) return;
      await api(`/tickets/${deleteId}`, { method: "DELETE" });
      els.message.textContent = `${deleteId} dihapus`;
    } else {
      return;
    }
    els.message.classList.remove("error");
    await loadTickets();
  } catch (e) {
    els.message.textContent = e.message;
    els.message.classList.add("error");
  }
});

els.statusFilter.addEventListener("change", loadTickets);
els.priorityFilter.addEventListener("change", loadTickets);
els.refresh.addEventListener("click", loadTickets);
els.themeToggle.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
});

async function init() {
  applyTheme(localStorage.getItem("helpdesk-theme") === "light" ? "light" : "dark");
  if (!token) { showLogin(); return; }
  try {
    const { body } = await api("/me");
    user = body.user;
    showApp();
    await loadTickets();
  } catch (_) {
    showLogin();
  }
}

init();
