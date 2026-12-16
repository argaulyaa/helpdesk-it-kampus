/* Frontend Helpdesk — Vanilla JS fetch(), tanpa framework. */
const API = "/api";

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
};

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let body = {};
  try { body = await res.json(); } catch (_) { /* respons tanpa body */ }
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return { body, handledBy: res.headers.get("X-Handled-By") };
}

function badge(text) {
  const map = {
    "Open": "open",
    "In Progress": "progress",
    "Resolved": "resolved",
    "Low": "low",
    "Medium": "medium",
    "High": "high",
  };
  const cls = map[text] || "";
  return `<span class="badge ${cls}">${text}</span>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

async function loadHealth() {
  try {
    const { body } = await api("/health");
    els.health.classList.add("ok");
    els.health.classList.remove("bad");
    els.healthText.textContent = `Layanan aktif · container ${body.container_id.slice(0, 12)}`;
  } catch (e) {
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
        <td class="actions">
          <button data-progress="${escapeHtml(t.id)}" ${t.status === "Resolved" ? "disabled" : ""}>
            ${t.status === "Open" ? "Mulai" : "Selesai"}
          </button>
          <button class="danger" data-delete="${escapeHtml(t.id)}">Hapus</button>
        </td>
      </tr>
    `).join("");
  } catch (e) {
    els.rows.innerHTML = `<tr><td colspan="8" class="empty">Gagal memuat tiket: ${escapeHtml(e.message)}</td></tr>`;
  }
}

function showMessage(text, isError = false) {
  els.message.textContent = text;
  els.message.classList.toggle("error", isError);
}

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
    showMessage(`Tiket ${body.id} dibuat (container ${handledBy.slice(0, 12)})`);
    els.form.reset();
    els.priority.value = "Medium";
    await loadTickets();
    await loadHealth();
  } catch (e) {
    showMessage(e.message, true);
  }
});

els.rows.addEventListener("click", async (event) => {
  const progressId = event.target.dataset.progress;
  const deleteId = event.target.dataset.delete;
  try {
    if (progressId) {
      const { body } = await api(`/tickets/${progressId}/progress`, { method: "PUT" });
      showMessage(`${progressId} → ${body.status}`);
    } else if (deleteId) {
      if (!confirm(`Hapus tiket ${deleteId}?`)) return;
      await api(`/tickets/${deleteId}`, { method: "DELETE" });
      showMessage(`${deleteId} dihapus`);
    } else {
      return;
    }
    await loadTickets();
    await loadHealth();
  } catch (e) {
    showMessage(e.message, true);
  }
});

els.statusFilter.addEventListener("change", loadTickets);
els.priorityFilter.addEventListener("change", loadTickets);
els.refresh.addEventListener("click", () => { loadTickets(); loadHealth(); });

loadTickets();
loadHealth();
setInterval(loadHealth, 15000);
