"""Unit test Fase 1 + auth — jalankan: bash tests/run_unit_tests.sh"""
import os
import tempfile
import unittest

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test_tickets.db")

import db  # noqa: E402

db.DB_PATH = os.environ["DB_PATH"]

import app as api  # noqa: E402


class TestHelpdeskAPI(unittest.TestCase):
    def setUp(self):
        conn = db.connect()
        conn.execute("DELETE FROM tickets")
        conn.commit()
        conn.close()
        self.client = api.app.test_client()

    def login(self, role="reporter"):
        password = "admin123" if role == "admin" else "reporter123"
        res = self.client.post("/login", json={"username": role, "password": password})
        self.assertEqual(res.status_code, 200)
        return {"Authorization": "Bearer " + res.json["token"]}

    def create(self, headers, title="WiFi Lab R404 mati", priority="High"):
        return self.client.post("/tickets", headers=headers, json={
            "title": title,
            "reporter": "Mahasiswa A",
            "unit": "Lab R404",
            "priority": priority,
        })

    def test_health_is_public(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["status"], "ok")
        self.assertIn("X-Handled-By", r.headers)

    def test_login(self):
        r = self.client.post("/login", json={"username": "admin", "password": "salah"})
        self.assertEqual(r.status_code, 401)
        r = self.client.post("/login", json={"username": "admin", "password": "admin123"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["role"], "admin")
        self.assertTrue(r.json["token"])

    def test_protected_endpoints_need_token(self):
        self.assertEqual(self.client.get("/tickets").status_code, 401)
        self.assertEqual(self.client.get("/me").status_code, 401)
        self.assertEqual(self.client.post("/tickets", json={}).status_code, 401)
        self.assertEqual(self.client.put("/tickets/TKT-0001/progress").status_code, 401)
        self.assertEqual(self.client.delete("/tickets/TKT-0001").status_code, 401)

    def test_validation_and_create(self):
        h = self.login("reporter")
        self.assertEqual(self.create(h, title="abc").status_code, 400)
        self.assertEqual(self.create(h, priority="Urgent").status_code, 400)
        r = self.create(h)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json["status"], "Open")
        self.assertEqual(r.json["created_by"], "reporter")

    def test_non_string_fields_rejected(self):
        h = self.login("reporter")
        base = {"title": "Judul valid", "unit": "Lab A", "priority": "Low"}
        for bad in ({"unit": None}, {"unit": {}}, {"title": 12345}):
            r = self.client.post("/tickets", headers=h, json={**base, **bad})
            self.assertEqual(r.status_code, 400, bad)

    def test_role_restrictions(self):
        reporter = self.login("reporter")
        admin = self.login("admin")
        tid = self.create(reporter).json["id"]
        self.assertEqual(self.client.put("/tickets/%s/progress" % tid, headers=reporter).status_code, 403)
        self.assertEqual(self.client.delete("/tickets/" + tid, headers=reporter).status_code, 403)
        self.assertEqual(self.client.put("/tickets/%s/progress" % tid, headers=admin).status_code, 200)
        self.assertEqual(self.client.delete("/tickets/" + tid, headers=admin).status_code, 200)

    def test_workflow_admin(self):
        admin = self.login("admin")
        tid = self.create(admin).json["id"]
        self.assertEqual(self.client.put("/tickets/%s/progress" % tid, headers=admin).json["status"], "In Progress")
        self.assertEqual(self.client.put("/tickets/%s/progress" % tid, headers=admin).json["status"], "Resolved")
        self.assertEqual(self.client.put("/tickets/%s/progress" % tid, headers=admin).status_code, 409)
        self.assertEqual(self.client.get("/tickets/" + tid, headers=admin).status_code, 200)

    def test_reporter_only_sees_own_tickets(self):
        reporter = self.login("reporter")
        admin = self.login("admin")
        own = self.create(reporter).json["id"]
        other = self.create(admin, title="Tiket milik admin").json["id"]
        self.assertEqual(self.client.get("/tickets", headers=reporter).json["count"], 1)
        self.assertEqual(self.client.get("/tickets/" + own, headers=reporter).status_code, 200)
        self.assertEqual(self.client.get("/tickets/" + other, headers=reporter).status_code, 403)
        self.assertEqual(self.client.get("/tickets", headers=admin).json["count"], 2)

    def test_filters(self):
        admin = self.login("admin")
        self.create(admin, priority="High")
        self.create(admin, title="Printer rusak", priority="Low")
        self.assertEqual(self.client.get("/tickets?priority=High", headers=admin).json["count"], 1)
        self.assertEqual(self.client.get("/tickets?status=Invalid", headers=admin).status_code, 400)
        self.assertEqual(self.client.get("/tickets/NOPE", headers=admin).status_code, 404)


if __name__ == "__main__":
    unittest.main()
