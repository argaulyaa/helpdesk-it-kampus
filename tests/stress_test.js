import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:8081';
// Bisa diturunkan lewat MAX_VUS bila VM lab sedang dibebani proses lain.
const MAX = Number(__ENV.MAX_VUS || 50);

// Ramp-up Virtual Users sesuai ketentuan UAS Bagian 2D.
export const options = {
  stages: [
    { duration: '20s', target: 10 },
    { duration: '30s', target: Math.round(MAX * 0.6) },
    { duration: '30s', target: MAX },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
  },
};

// Dominan GET agar mengukur kapasitas baca; POST tidak dipakai sebagai beban
// utama supaya hasil tidak dipengaruhi kontensi penulisan SQLite.
export default function () {
  const list = http.get(`${BASE}/api/tickets`);
  check(list, {
    'GET /tickets status 200': (r) => r.status === 200,
    'X-Handled-By hadir': (r) => r.headers['X-Handled-By'] !== undefined,
  });

  const health = http.get(`${BASE}/health`);
  check(health, { 'GET /health status 200': (r) => r.status === 200 });
}
