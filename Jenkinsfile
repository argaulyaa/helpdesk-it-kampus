/* TODO — Fase 5: Jenkins declarative pipeline (4 stage wajib)
 *
 * pipeline {
 *   agent any
 *   stages {
 *     stage('Checkout SCM') { ... checkout repo via PAT ... }
 *     stage('Syntax & Integrity Test') {
 *       steps { sh 'python3 -m py_compile backend/app.py backend/db.py'
 *               sh 'docker compose config --quiet' }
 *     }
 *     stage('Build & Scale Deploy') {
 *       steps { sh 'docker compose up -d --build --scale backend=2' }
 *     }
 *     stage('Health Check Verification') {
 *       steps { sh 'curl -f http://localhost:8080/health' }
 *     }
 *   }
 * }
 *
 * Pemicu: GitHub Webhook -> <URL_JENKINS>/github-webhook/
 */
