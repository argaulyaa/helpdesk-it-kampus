"""REST API — Helpdesk Tiket Gangguan IT Kampus (dengan auth & role).

Endpoint publik:
  POST /login      -> 200 {token, username, role} / 401
  GET  /health     -> 200 + container ID (dipakai Jenkins)

Endpoint terproteksi (header: Authorization: Bearer <token>):
  GET    /me                  -> 200 info user
  GET    /tickets             -> 200; admin melihat semua, reporter hanya punya sendiri
  GET    /tickets/<id>        -> 200 / 403 / 404
  POST   /tickets             -> 201 / 400 / 401  (reporter & admin)
  PUT    /tickets/<id>/progress -> 200 / 401 / 403 / 404 / 409  (admin only)
  DELETE /tickets/<id>        -> 200 / 401 / 403 / 404  (admin only)

Setiap respons menyertakan X-Handled-By = hostname container untuk
membuktikan Nginx Round Robin membagi traffic ke beberapa replika.
"""
import socket

from flask import Flask, g, jsonify, request

import auth
import db

app = Flask(__name__)
HOSTNAME = socket.gethostname()

db.init_db()
auth.init_users()


@app.after_request
def add_tracking_headers(response):
    response.headers["X-Handled-By"] = HOSTNAME
    response.headers["Access-Control-Allow-Origin"] = "*"
    return response


def error(message, code):
    response = jsonify({"error": message, "handled_by": HOSTNAME})
    response.status_code = code
    return response


@app.post("/login")
def login():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error("Body harus JSON object", 400)
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    user = auth.authenticate(username, password)
    if user is None:
        return error("Username atau password salah", 401)
    return jsonify({
        "token": auth.create_token(user),
        "username": user["username"],
        "role": user["role"],
        "handled_by": HOSTNAME,
    }), 200


@app.get("/me")
@auth.require_auth()
def me():
    return jsonify({"user": g.user, "handled_by": HOSTNAME}), 200


@app.get("/health")
def health():
    return jsonify({
        "status": "ok",
        "container_id": HOSTNAME,
        "handled_by": HOSTNAME,
        "ticket_count": db.count_tickets(),
    }), 200


@app.get("/tickets")
@auth.require_auth()
def list_tickets():
    status = request.args.get("status")
    priority = request.args.get("priority")
    if status is not None and status not in db.VALID_STATUSES:
        return error("status tidak valid", 400)
    if priority is not None and priority not in db.VALID_PRIORITIES:
        return error("priority tidak valid", 400)

    owner = None if g.user["role"] == "admin" else g.user["username"]
    tickets = db.list_tickets(status, priority, owner)
    return jsonify({
        "count": len(tickets),
        "role": g.user["role"],
        "handled_by": HOSTNAME,
        "tickets": tickets,
    }), 200


@app.get("/tickets/<ticket_id>")
@auth.require_auth()
def get_ticket(ticket_id):
    ticket = db.get_ticket(ticket_id)
    if ticket is None:
        return error("Tiket tidak ditemukan", 404)
    if g.user["role"] == "reporter" and ticket.get("created_by") != g.user["username"]:
        return error("Akses ditolak: tiket bukan milik Anda", 403)
    return jsonify(ticket), 200


@app.post("/tickets")
@auth.require_auth()
def create_ticket():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return error("Body harus berupa JSON object", 400)

    # Hanya terima teks; null/angka/objek jangan sampai tersimpan sebagai "None" atau "{}".
    def text(key):
        value = payload.get(key)
        return value.strip() if isinstance(value, str) else ""

    title = text("title")
    reporter = text("reporter") or g.user["username"]
    unit = text("unit")
    priority = payload.get("priority")

    if len(title) < 5:
        return error("title wajib dan minimal 5 karakter", 400)
    if not reporter:
        return error("reporter wajib diisi", 400)
    if not unit:
        return error("unit wajib diisi", 400)
    if priority not in db.VALID_PRIORITIES:
        return error("priority harus Low, Medium, atau High", 400)

    ticket = db.create_ticket({
        "title": title,
        "reporter": reporter,
        "unit": unit,
        "priority": priority,
        "created_by": g.user["username"],
    }, HOSTNAME)
    response = jsonify(ticket)
    response.status_code = 201
    response.headers["Location"] = "/tickets/" + ticket["id"]
    return response


@app.put("/tickets/<ticket_id>/progress")
@auth.require_auth(roles=["admin"])
def progress_ticket(ticket_id):
    new_status, code = db.advance_ticket(ticket_id)
    if code == "missing":
        return error("Tiket tidak ditemukan", 404)
    if code == "done":
        return error("Tiket sudah berstatus Resolved", 409)
    return jsonify({
        "id": ticket_id,
        "status": new_status,
        "handled_by": HOSTNAME,
    }), 200


@app.delete("/tickets/<ticket_id>")
@auth.require_auth(roles=["admin"])
def delete_ticket(ticket_id):
    if not db.delete_ticket(ticket_id):
        return error("Tiket tidak ditemukan", 404)
    return jsonify({"deleted": ticket_id, "handled_by": HOSTNAME}), 200


@app.errorhandler(404)
def not_found(_):
    return error("Endpoint tidak ditemukan", 404)


@app.errorhandler(405)
def method_not_allowed(_):
    return error("Method tidak diizinkan", 405)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, threaded=True)
