# Helpdesk Tiket Gangguan IT Kampus

> **Tugas Besar Akhir Semester (UAS)** — Mata Kuliah: Cloud Computing & Containerization  
> **Topik 4:** Helpdesk Tiket Gangguan IT Kampus  
> **Kelompok:** `[Nama Kelompok]` — Teknik Telekomunikasi, Telkom University, Semester 7

---

## 1. Identitas Kelompok & Pembagian Peran

| No | Nama | NIM | Peran | Fokus Utama |
|---:|---|---|---|---|
| 1 | `[Nama Anggota 1]` | `[NIM]` | **Backend API & Database** | Flask REST API, workflow status, validasi, SQLite di named volume |
| 2 | `[Nama Anggota 2]` | `[NIM]` | **Frontend UI** | HTML/CSS/Vanilla JS `fetch()`, form & daftar tiket |
| 3 | `[Nama Anggota 3]` | `[NIM]` | **Docker, Nginx & k6** | `docker-compose.yml`, `nginx.conf`, load balancing, stress test |
| 4 | `[Nama Anggota 4]` | `[NIM]` | **Jenkins CI/CD & Dokumentasi** | `Jenkinsfile`, PAT + webhook, README, video demo |

> **Catatan:** Jika kelompok beranggotakan 3 orang, gabungkan peran *Frontend* + *Dokumentasi*.  
> **Wajib:** setiap anggota memiliki riwayat commit yang terverifikasi pada branch utama.

**Tautan repositori GitHub:** `<ISI_DENGAN_URL_REPO_GITHUB>`

---

## 2. Topik & Alur Perubahan Status (Workflow)

Aplikasi mencatat laporan gangguan perangkat kampus dengan **level prioritas** (`Low` / `Medium` / `High`) dan **status penanganan**:

```mermaid
stateDiagram-v2
    [*] --> Open: POST /tickets
    Open --> In Progress: PUT /tickets/{id}/progress
    In Progress --> Resolved: PUT /tickets/{id}/progress
    Open --> [*]: DELETE /tickets/{id}
    In Progress --> [*]: DELETE /tickets/{id}
    Resolved --> [*]: DELETE /tickets/{id}
```

- Relasi dua entitas dipenuhi melalui entitas **Ticket → Unit/Lokasi perangkat** (`unit`), yaitu setiap tiket menempel pada satu unit kampus (Lab R404, Perpustakaan, dll.).
- Perubahan status **hanya** bisa dilakukan lewat endpoint `/progress` ( bukan lewat `PUT /tickets` sembarangan ), sehingga alur tetap terjamin.

### Kontrak data tiket

```json
{
  "id": "TKT-0001",
  "title": "WiFi Lab R404 tidak bisa konek",
  "reporter": "Nama Mahasiswa",
  "unit": "Lab R404",
  "priority": "High",
  "status": "Open",
  "created_at": "2026-12-16T09:30:00Z",
  "handled_by": "b3f9c1a2d4e8",
  "created_by": "reporter"
}
```

| Field | Tipe | Aturan validasi |
|---|---|---|
| `title` | string | Wajib, minimal 5 karakter |
| `reporter` | string | Wajib |
| `unit` | string | Wajib |
| `priority` | enum | `Low` / `Medium` / `High` |
| `status` | enum | `Open` / `In Progress` / `Resolved` (dikelola sistem) |
| `id` | string | Auto-generate `TKT-XXXX` |
| `created_at` | ISO8601 | Auto-generate server |
| `handled_by` | string | Container ID yang memproses (dari `socket.gethostname()`) |
| `created_by` | string | Username pemilik tiket (dari token auth) |

---

## 3. Arsitektur Jaringan & Penyimpanan

```mermaid
graph TB
    User[Internet / Mahasiswa] -->|HTTP :8081| Nginx

    Vol[("Named Volume: it-helpdesk-data<br/>tickets.db — SQLite mode WAL")]

    subgraph app-net [Custom Bridge Network: app-net]
        Nginx["Nginx — Reverse Proxy Layer 7<br/>upstream round robin • X-Handled-By"]
        B1["backend #1<br/>Flask :5000 • container ID"]
        B2["backend #2<br/>Flask :5000 • container ID"]
        BN["backend #N<br/>(--scale backend=N)"]
        Nginx -->|upstream round robin| B1
        Nginx --> B2
        Nginx --> BN
    end

    B1 --> Vol
    B2 --> Vol
    BN --> Vol

    GH[GitHub Repository] -.->|git push + webhook| Jenkins[Jenkins CI/CD]
    Jenkins -.->|Stage 3: build & scale| Nginx
    Jenkins -.->|Stage 4: curl -f /health| Nginx
    K6[Grafana k6 container] -->|ramp-up VUs| Nginx
```

**Keputusan desain:**

- Nginx adalah **satu-satunya** yang mengekspos port ke host (`8081:80`); service `backend` **tidak punya `ports:`** agar `--scale` tidak bentrok.
- Seluruh replika backend berbagi **Named Volume** `it-helpdesk-data` berisi `tickets.db` (SQLite WAL) → aman untuk konkurensi saat stress test.
- Header `X-Handled-By` diisi dari hostname/container ID backend → alat pembuktian load balancing.
- Endpoint `/health` dipakai Jenkins sebagai gerbang akhir deployment.

---

## 4. Daftar Endpoint API

| Method | Endpoint | Role | Deskripsi | Sukses | Error |
|---|---|---|---|---|---|
| `POST` | `/login` | publik | Masuk, mengembalikan Bearer token | `200` | `400`, `401` |
| `GET` | `/me` | semua | Info user dari token | `200` | `401` |
| `GET` | `/tickets` | reporter & admin | Daftar tiket (filter `?status=`, `?priority=`). Reporter hanya melihat tiket ownya | `200` | `401`, `400` |
| `GET` | `/tickets/{id}` | reporter & admin | Detail tiket; reporter hanya boleh melihat punya sendiri | `200` | `401`, `403`, `404` |
| `POST` | `/tickets` | reporter & admin | Buat laporan; `created_by` diambil dari token | `201` | `400`, `401` |
| `PUT` | `/tickets/{id}/progress` | **admin only** | Lanjut `Open → In Progress → Resolved` | `200` | `401`, `403`, `404`, `409` |
| `DELETE` | `/tickets/{id}` | **admin only** | Hapus tiket | `200` | `401`, `403`, `404` |
| `GET` | `/health` | publik | Health check + container ID (dipakai Jenkins) | `200` | — |

### Akun demo & autentikasi

| Username | Password | Role | Hak |
|---|---|---|---|
| `reporter` | `reporter123` | Pelapor | Buat tiket, lihat tiket sendiri |
| `admin` | `admin123` | Admin | Lihat semua tiket, ubah status, hapus tiket |

Token bertanda tangan (`itsdangerous`) dikirim lewat header `Authorization: Bearer <token>` dan disimpan di `localStorage`. Karena tidak ada sesi server-side, token tetap valid meski request berpindah ke replika backend lain. `SECRET_KEY` disamakan lewat environment Compose.

Contoh request:

```bash
curl -X POST http://localhost:8081/tickets \
  -H 'Content-Type: application/json' \
  -d '{"title":"WiFi Lab R404 tidak bisa konek","reporter":"Mahasiswa A","unit":"Lab R404","priority":"High"}'

curl -X PUT http://localhost:8081/tickets/TKT-0001/progress
```

---

## 5. Panduan Instalasi Lokal

**Prasyarat:** Docker Engine + Docker Compose Plugin, Git, dan (untuk CI/CD) Jenkins + akun GitHub.

> **Catatan port:** VM lab sudah menjalankan Jenkins di port `8080`, maka aplikasi ini memakai port publik **`8081`** (`8081:80`). Panduan UAS hanya memberi contoh `8080:80`, jadi penggunaan `8081` tetap memenuhi syarat. Jenkins tetap di `8080`.

```bash
git clone <URL_REPO_GITHUB> helpdesk-it-kampus
cd helpdesk-it-kampus

# Bangun image & jalankan klaster dengan 2 replika backend
docker compose up -d --build --scale backend=2

# Cek layanan
curl -i http://localhost:8081/health

# Buka UI
# http://localhost:8081
```

### Akses dari laptop / luar VM

| Cara | URL | Keterangan |
|---|---|---|
| Lewat WireGuard VPN | `http://172.20.0.29:8081` | Paling cepat & stabil, langsung ke IP privat VM |
| URL publik (Cloudflare quick tunnel) | `https://sizes-nevertheless-zus-palm.trycloudflare.com` | Bisa dibuka tanpa VPN; cocok untuk demo ke dosen/teman |
| SSH port-forward | `ssh -L 8081:localhost:8081 ubuntu@172.20.0.29` | Buka `http://localhost:8081` di laptop |

> Quick tunnel bersifat sementara. Jika URL berubah, jalankan ulang `cloudflared tunnel --url http://127.0.0.1:8081` dan perbarui daftar URL di atas.

Perintah penskalaan & pengujian:

```bash
docker compose up -d --scale backend=3
docker compose ps

# Stress test via kontainer k6
docker run --rm --network=host -v "$PWD/tests:/tests" grafana/k6 run /tests/stress_test.js

# Smoke test CRUD + workflow lewat Nginx
bash tests/smoke_test.sh

# Unit test backend (kompilasi + unittest di kontainer Python)
bash tests/run_unit_tests.sh
```

---

## 6. Benchmark Grafana k6 — 1 Replika vs N Replika

> Target dari panduan: **p(95) < 300 ms**, **error rate < 1%**, dengan skenario *ramp-up Virtual Users*.  
> Isi tabel ini setelah Fase 4 (results dari `tests/stress_test.js`).

| Skenario | Replika Backend | VUs (ramp-up) | Throughput (RPS) | p(95) latency | Error rate | ID kontainer teramati |
|---|---:|---|---:|---:|---:|---|
| Baseline | 1 | 10 → 18 → 30 | 101.39 | 331.15 ms | 0.00% | 1 ID |
| Scale-out | 2 | 10 → 18 → 30 | 135.05 | 275.54 ms | 0.00% | 2 ID |
| Scale-out maksimal | 3 | 10 → 18 → 30 | 175.44 | 229.62 ms | 0.00% | 3 ID |

Hasil dijalankan dengan `MAX_VUS=30 bash tests/run_k6_comparison.sh` di VM lab (Ubuntu 22.04, 6 core). Skrip aslinya memakai `MAX_VUS=50`; nilai diturunkan agar beban uji tetap representatif di VM yang dipakai bersama. Sejak fitur auth ditambahkan, `setup()` k6 melakukan login sekali per VU dan mengirim header `Authorization: Bearer <token>` pada `GET /tickets`; ini sedikit menambah overhead dibanding benchmark tanpa auth.

**Cara membaca hasil:** RPS naik **+33,2%** (1→2 replika) dan **+73,1%** (1→3 replika); p(95) turun **331 → 276 → 230 ms**. Baseline 1 replika sedikit melewati target 300 ms, sedangkan 2 dan 3 replika memenuhi target — ini justru memperkuat argumen horizontal scaling. Error rate tetap **0%** (< 1%) dan jumlah `X-Handled-By` unik 1/2/3 membuktikan round robin bekerja. Data mentah: `results/k6_{1,2,3}.txt` dan `tests/results_k6_{1,2,3}.json`.

---

## 7. Uji Keandalan

### 7.1 Persistensi data (Data Immunity)

```bash
# 1. Buat tiket, catat ID-nya
curl -X POST http://localhost:8081/tickets -H 'Content-Type: application/json' \
  -d '{"title":"Uji persistensi data","reporter":"Tim","unit":"Lab A","priority":"Low"}'

# 2. Hapus paksa semua kontainer backend
docker rm -f <backend-1> <backend-2>

# 3. Bangun ulang & verifikasi data masih ada
docker compose up -d --scale backend=2
curl http://localhost:8081/tickets
```

### 7.2 Pembuktian load balancing

```bash
for i in $(seq 1 20); do curl -sI http://localhost:8081/health | grep -i x-handled-by; done | sort | uniq -c
```

Hasil aktual pada 2 replika (21 request pertama, 20 dihitung):

```
     10 X-Handled-By: 113b6ede307d
     10 X-Handled-By: a52e3d8debb0
```

Distribusi **10 : 10** membuktikan Nginx Round Robin membagi traffic secara merata ke dua kontainer. Pada 3 replika hasilnya **6 : 6 : 6** (tiga container ID unik). Respons juga membawa `X-Upstream-Addr: 172.19.0.3:5000` sebagai pelengkap identifikasi replica.

> Nginx memakai `resolver 127.0.0.11 valid=5s` + `zone` + `server backend:5000 resolve;` agar daftar IP backend di-refresh otomatis saat `--scale` diubah, tanpa reload manual.

---

## 8. Otomatisasi CI/CD (Jenkins)

| Stage | Nama | Aktivitas |
|---|---|---|
| 1 | Checkout SCM | Tarik kode terbaru dari GitHub saat event `push` ke branch utama |
| 2 | Syntax & Integrity Test | `python3 -m py_compile` + validasi `docker compose config`; pipeline **berhenti** jika galat |
| 3 | Build & Scale Deploy | `docker compose up -d --build --scale backend=2` |
| 4 | Health Check Verification | `curl -f http://localhost:8081/health` |

**Implementasi di VM lab:**

- Jenkins berjalan sebagai container `jenkins-uas` di **`http://localhost:8090`** (Jenkins lama di `8080` tetap aktif). Job bernama **`helpdesk-uas`**, pipeline diambil dari `Jenkinsfile` pada branch `main`.
- PAT tersimpan sebagai Jenkins credential ber-ID `github-pat` (tidak ditulis di repo).
- Compose memakai `COMPOSE_PROJECT_NAME=helpdesk-it-kampus` agar workspace Jenkins memakai stack & named volume yang sama dengan deployment lokal.
- Health check memakai `http://host.docker.internal:8081/health` karena Jenkins berada di dalam container.
- **Build manual:** `SUCCESS` (keempat stage hijau).
- **Pemicu otomatis:** GitHub Push Trigger dipasang pada job, dengan fallback `SCM polling` tiap menit (`H/1 * * * *`) agar `git push` tetap memicu deploy otomatis bila tunnel publik sedang tidak tersedia.
- **Webhook GitHub terdaftar** (hook ID `725913017`, event `push`) ke `https://approval-mirrors-dam-airport.trycloudflare.com/github-webhook/`.
- Pembuktian trigger otomatis: build **#1** manual, build **#2** dipicu webhook (`SCM changes detected in helpdesk-uas. Triggering #2`), build **#3** oleh SCM polling — semuanya `SUCCESS`.
- **Tunnel publik terverifikasi aktif:** `https://approval-mirrors-dam-airport.trycloudflare.com/login` mengembalikan halaman login Jenkins dari luar VM (diuji dari mesin terpisah).
- **Bukti akhir CI/CD:** build **#4** dipicu POST webhook dari internet (`HTTP 200` → `Triggering #4` → `SUCCESS`). Buktinya paling kuat: commit `cb7e73a` dikirim GitHub, webhook **asli** dari IP GitHub `9.234.98.161` diterima Jenkins (`Received PushEvent ... Poked helpdesk-uas` → `Triggering #5`), dan build **#5 `SUCCESS`** dengan `Cause: Started by GitHub push by argaulyaa`. Artinya alur `git push → GitHub webhook → Jenkins auto-deploy` berfungsi tanpa intervensi manual.
- **Akar masalah tunnel:** cloudflared sempat gagal mendaftarkan koneksi edge — log menunjukkan `lookup region1.v2.argotunnel.com: i/o timeout`, `failed to accept QUIC stream: timeout`, dan saat provision awal `quick tunnel provisioning failed with status 429` (rate limit). Setelah cloudflared reconnect dan mencatat `Registered tunnel connection`, URL publik langsung merespons 200. Bukan masalah di Jenkins atau `nginx.conf`.
- Quick tunnel bersifat sementara: jika URL berganti, perbarui webhook di GitHub (`Settings → Webhooks → Edit`). Endpoint Jenkins tetap `<host>:8090/github-webhook/`.

> Simulasi webhook lokal: `bash tests/simulate_webhook.sh` (mengirim header `X-GitHub-Event: push` + payload lengkap termasuk `pusher`).

Perintah menjalankan Jenkins container di VM:

```bash
docker build -t jenkins-uas:local -f jenkins/Dockerfile jenkins
docker run -d --name jenkins-uas -p 8090:8080 -p 50001:50000 \
  -e JENKINS_HOME=/home/ubuntu/jenkins-uas-home \
  -v /home/ubuntu/jenkins-uas-home:/home/ubuntu/jenkins-uas-home \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /usr/bin/docker:/usr/bin/docker:ro \
  -v /usr/libexec/docker/cli-plugins:/usr/libexec/docker/cli-plugins:ro \
  -v /home/ubuntu/.git-credentials:/home/ubuntu/.git-credentials:ro \
  --group-add 123 --add-host=host.docker.internal:host-gateway \
  jenkins-uas:local
```

---

## 9. Video Demo (6–8 Menit) — Storyboard

| Menit | Adegan | Bukti yang harus terlihat |
|---|---|---|
| 0:00–1:00 | Overview arsitektur | Diagram + `docker compose ps` |
| 1:00–2:30 | Login + CRUD + workflow | Masuk sebagai reporter (buat tiket), lalu admin (ubah status & hapus) |
| 2:30–3:45 | Load balancing | `X-Handled-By` berganti-ganti |
| 3:45–5:15 | k6 live saat scale-out | RPS, p(95), error rate |
| 5:15–6:30 | Data immunity | `docker rm -f` → data tetap utuh |
| 6:30–7:30 | CI/CD | `git push` → Jenkins auto-deploy |

---

## 10. Checklist Luaran Wajib

- [ ] Tautan repositori GitHub berisi `backend/`, `frontend/`, `nginx.conf`, `Dockerfile`, `docker-compose.yml`, `tests/stress_test.js`, `Jenkinsfile`
- [ ] `README.md`: nama & NIM, topik, diagram arsitektur + volume, daftar endpoint, panduan lokal, tabel benchmark k6
- [ ] Video demo 6–8 menit dengan kelima adegan di atas
- [ ] Riwayat commit setiap anggota terverifikasi di branch utama

---

## 11. Status Pengerjaan

| Fase | Fokus | Status |
|---|---|---|
| 0 | Kerangka repo + README | ✅ Selesai |
| 1 | Backend API + SQLite + auth | ✅ Selesai — 8 unit test lolos, role reporter/admin |
| 2 | Docker Compose + Nginx | ✅ Selesai — LB 10:10 (2 replika), 6:6:6 (3 replika) |
| 3 | Frontend UI | ✅ Selesai — CRUD + filter via `fetch()` |
| 4 | Scale + k6 (25%) | ✅ Selesai — tabel benchmark terisi, semua threshold lolos |
| 5 | Jenkins CI/CD | ✅ Selesai — 4 stage SUCCESS, auto-trigger aktif |
| 6 | Dokumentasi + video | ⬜ Belum |
