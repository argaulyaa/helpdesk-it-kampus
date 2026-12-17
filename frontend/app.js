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
  health: document.getElementById("health"),
  healthText: document.getElementById("health-text"),
  loginCard: document.getElementById("login-card"),
  loginForm: document.getElementById("login-form"),
  loginUsername: document.getElementById("login-username"),
  loginPassword: document.getElementById("login-password"),
  loginMessage: document.getElementById("login-message"),
  appContent: document.getElementById("app-content"),
  userPanel: document.getElementById("user-panel"),
  userLabel: document.getElementById("user-label"),
  logout: document.getElementById("logout"),
  roleNote: document.getElementById("role-note"),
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

function renderActions(t) {
  if (!user || user.role !== "admin") return '<span class="muted">—</span>';
  return `
    <button data-progress="${escapeHtml(t.id)}" ${t.status === "Resolved" ? "disabled" : ""}>
      ${t.status === "Open" ? "Mulai" : "Selesai"}
    </button>
    <button class="danger" data-delete="${escapeHtml(t.id)}">Hapus</button>`;
}

async function loadHealth() {
  try {
    const res = await fetch(API + "/health");
    const body = await res.json();
    els.health.classList.add("ok");
    els.health.classList.remove("bad");
    els.healthText.textContent = `Layanan aktif · container ${body.container_id.slice(0, 12)}`;
  } catch (_) {
    els.health.classList.add("bad");
    els.health.classList.remove("ok");
    els.healthText.textContent = "Layanan tidak tersedia";
  }
}

async function loadTickets() {
  const params = new URLSearchParams();
  if (els.statusFilter.value) params.set("status", els.statusFilter.value);
  if (els.priorityFilter.value) params.set("priority", els.priorityFilter.value);

  try {
    const { body } = await api("/tickets?" + params.toString());
    if (!body.tickets.length) {
      els.rows.innerHTML = '<tr><td colspan="8" class="empty">Belum ada tiket.</td></tr>';
      return;
    }
    els.rows.innerHTML = body.tickets.map((t) => `
      <tr>
        <td><strong>${escapeHtml(t.id)}</strong></td>
        <td>${escapeHtml(t.title)}</td>
        <td>${escapeHtml(t.reporter)}</td>
        <td>${escapeHtml(t.unit)}</td>
        <td>${badge(t.priority)}</td>
        <td>${badge(t.status)}</td>
        <td class="host">${escapeHtml((t.handled_by || "").slice(0, 12))}</td>
        <td class="actions">${renderActions(t)}</td>
      </tr>
    `).join("");
  } catch (e) {
    els.rows.innerHTML = `<tr><td colspan="8" class="empty">${escapeHtml(e.message)}</td></tr>`;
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

async function init() {
  loadHealth();
  setInterval(loadHealth, 15000);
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
