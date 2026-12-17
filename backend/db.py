"""Lapisan database SQLite untuk Helpdesk Tiket Gangguan IT Kampus.

Database disimpan di DB_PATH (default /data/tickets.db) yang merupakan Docker
Named Volume `it-helpdesk-data`. Mode WAL + busy_timeout dipakai agar aman
ketika beberapa replika backend menulis secara konkuren saat stress test k6.
"""
import os
import sqlite3
from datetime import datetime, timezone

DB_PATH = os.environ.get("DB_PATH", "/data/tickets.db")
VALID_PRIORITIES = ("Low", "Medium", "High")
VALID_STATUSES = ("Open", "In Progress", "Resolved")
NEXT_STATUS = {"Open": "In Progress", "In Progress": "Resolved"}


def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def connect():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


def init_db():
    parent = os.path.dirname(DB_PATH) or "."
    os.makedirs(parent, exist_ok=True)
    conn = connect()
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS tickets (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL,
                reporter    TEXT NOT NULL,
                unit        TEXT NOT NULL,
                priority    TEXT NOT NULL CHECK (priority IN ('Low','Medium','High')),
                status      TEXT NOT NULL CHECK (status IN ('Open','In Progress','Resolved')),
                created_at  TEXT NOT NULL,
                handled_by  TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_tickets_priority ON tickets(priority)")

        # Migrasi ringan untuk database yang sudah ada sebelum fitur auth.
        columns = {row[1] for row in conn.execute("PRAGMA table_info(tickets)").fetchall()}
        if "created_by" not in columns:
            conn.execute("ALTER TABLE tickets ADD COLUMN created_by TEXT NOT NULL DEFAULT ''")

        conn.commit()
    finally:
        conn.close()


def _dict(row):
    return dict(row) if row is not None else None


def list_tickets(status=None, priority=None, created_by=None):
    conn = connect()
    try:
        sql = "SELECT * FROM tickets"
        clauses, params = [], []
        if status:
            clauses.append("status = ?")
            params.append(status)
        if priority:
            clauses.append("priority = ?")
            params.append(priority)
        if created_by:
            clauses.append("created_by = ?")
            params.append(created_by)
        if clauses:
            sql += " WHERE " + " AND ".join(clauses)
        sql += " ORDER BY created_at DESC, id DESC"
        return [_dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


def get_ticket(ticket_id):
    conn = connect()
    try:
        return _dict(conn.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,)).fetchone())
    finally:
        conn.close()


def count_tickets():
    conn = connect()
    try:
        return conn.execute("SELECT COUNT(*) FROM tickets").fetchone()[0]
    finally:
        conn.close()


def _next_id(conn):
    row = conn.execute("SELECT id FROM tickets ORDER BY id DESC LIMIT 1").fetchone()
    if row is None:
        return "TKT-0001"
    return "TKT-%04d" % (int(row["id"].split("-")[-1]) + 1)


def create_ticket(data, handled_by):
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        ticket_id = _next_id(conn)
        conn.execute(
            "INSERT INTO tickets "
            "(id, title, reporter, unit, priority, status, created_at, handled_by, created_by) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                ticket_id,
                data["title"],
                data["reporter"],
                data["unit"],
                data["priority"],
                "Open",
                utcnow(),
                handled_by,
                data["created_by"],
            ),
        )
        conn.commit()
        return get_ticket(ticket_id)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def advance_ticket(ticket_id):
    """Return (new_status, code); code = 'ok' | 'missing' | 'done'."""
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT status FROM tickets WHERE id = ?", (ticket_id,)).fetchone()
        if row is None:
            conn.rollback()
            return None, "missing"
        current = row["status"]
        if current not in NEXT_STATUS:
            conn.rollback()
            return None, "done"
        new_status = NEXT_STATUS[current]
        conn.execute("UPDATE tickets SET status = ? WHERE id = ?", (new_status, ticket_id))
        conn.commit()
        return new_status, "ok"
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def delete_ticket(ticket_id):
    conn = connect()
    try:
        cur = conn.execute("DELETE FROM tickets WHERE id = ?", (ticket_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()
