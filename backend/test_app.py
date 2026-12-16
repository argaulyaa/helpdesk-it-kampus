"""Unit test Fase 1 — dijalankan dengan: python3 -m unittest discover -s backend"""
import os
import tempfile
import unittest

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test_tickets.db")

import db  # noqa: E402

db.DB_PATH = os.environ["DB_PATH"]
db.init_db()

import app as api  # noqa: E402


class TestHelpdeskAPI(unittest.TestCase):
    def setUp(self):
        conn = db.connect()
        conn.execute("DELETE FROM tickets")
        conn.commit()
        conn.close()
        self.client = api.app.test_client()

    def _create(self, title="WiFi Lab R404 mati", priority="High"):
        return self.client.post(
            "/tickets",
            json={
                "title": title,
                "reporter": "Mahasiswa A",
                "unit": "Lab R404",
                "priority": priority,
            },
        )

    def test_health(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["status"], "ok")
        self.assertIn("X-Handled-By", r.headers)
        self.assertEqual(r.headers["X-Handled-By"], r.json["container_id"])

    def test_validation(self):
        r = self._create(title="abc")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/tickets", json={"title": "WiFi mati", "priority": "High"})
        self.assertEqual(r.status_code, 400)
        r = self._create(priority="Urgent")
        self.assertEqual(r.status_code, 400)

    def test_create_and_get(self):
        r = self._create()
        self.assertEqual(r.status_code, 201)
        tid = r.json["id"]
        self.assertTrue(tid.startswith("TKT-"))
        self.assertEqual(r.json["status"], "Open")
        self.assertIn("/tickets/" + tid, r.headers["Location"])
        self.assertEqual(self.client.get("/tickets/" + tid).json["id"], tid)
        self.assertEqual(self.client.get("/tickets/NOPE").status_code, 404)

    def test_workflow_status(self):
        tid = self._create().json["id"]
        r = self.client.put("/tickets/%s/progress" % tid)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["status"], "In Progress")
        r = self.client.put("/tickets/%s/progress" % tid)
        self.assertEqual(r.json["status"], "Resolved")
        r = self.client.put("/tickets/%s/progress" % tid)
        self.assertEqual(r.status_code, 409)
        r = self.client.delete("/tickets/" + tid)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.get("/tickets/" + tid).status_code, 404)

    def test_filters_and_delete_missing(self):
        self._create(priority="High")
        self._create(title="Printer rusak", priority="Low")
        self.assertEqual(self.client.get("/tickets?priority=High").json["count"], 1)
        self.assertEqual(self.client.get("/tickets?status=Invalid").status_code, 400)
        self.assertEqual(self.client.delete("/tickets/NOPE").status_code, 404)


if __name__ == "__main__":
    unittest.main()
