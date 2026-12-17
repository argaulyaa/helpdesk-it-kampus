"""Autentikasi token bertanda tangan (stateless).

Token disimpan di sisi klien (localStorage) dan diverifikasi tiap request.
Karena tidak menyimpan sesi di server, skema ini tetap konsisten ketika
backend di-scale menjadi 2–3 replika selama SECRET_KEY identik.
"""
import os
from functools import wraps

from flask import g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

import db

SECRET_KEY = os.environ.get("SECRET_KEY", "uas-helpdesk-secret-change-me")
TOKEN_MAX_AGE = 8 * 60 * 60
serializer = URLSafeTimedSerializer(SECRET_KEY, salt="helpdesk-auth")

DEMO_USERS = {
    "reporter": ("reporter123", "reporter"),
    "admin": ("admin123", "admin"),
}


def init_users():
    conn = db.connect()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                username      TEXT PRIMARY KEY,
                password_hash TEXT NOT NULL,
                role          TEXT NOT NULL CHECK (role IN ('reporter','admin'))
            )
            """
        )
        for username, (password, role) in DEMO_USERS.items():
            row = conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone()
            if row is None:
                conn.execute(
                    "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
                    (username, generate_password_hash(password), role),
                )
        conn.commit()
    finally:
        conn.close()


def authenticate(username, password):
    conn = db.connect()
    try:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    finally:
        conn.close()
    if row is None or not check_password_hash(row["password_hash"], password):
        return None
    return {"username": row["username"], "role": row["role"]}


def create_token(user):
    return serializer.dumps({"username": user["username"], "role": user["role"]})


def verify_token(token):
    try:
        return serializer.loads(token, max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired, ValueError):
        return None


def current_user():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    return verify_token(header[7:].strip())


def require_auth(roles=None):
    """Batasi endpoint: tanpa token -> 401, role salah -> 403."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = current_user()
            if user is None:
                return jsonify({"error": "Autentikasi diperlukan (Bearer token)"}), 401
            if roles and user["role"] not in roles:
                return jsonify({"error": "Akses ditolak: peran tidak diizinkan"}), 403
            g.user = user
            return fn(*args, **kwargs)
        return wrapper
    return decorator
