pipeline {
    agent any

    environment {
        // Jenkins berjalan di container, jadi host VM diakses lepas alias
        // host-gateway (ditambahkan saat `docker run --add-host`).
        HEALTH_URL = 'http://host.docker.internal:8081/health'
        // Workspace Jenkins bernama "helpdesk-uas". Tanpa ini Compose membuat
        // stack/volume baru dan bentrok port 8081 dengan stack yang sudah ada.
        COMPOSE_PROJECT_NAME = 'helpdesk-it-kampus'
    }

    stages {
        stage('Checkout SCM') {
            steps {
                echo "Branch: ${env.GIT_BRANCH}"
                checkout scm
            }
        }

        stage('Syntax & Integrity Test') {
            steps {
                sh 'python3 -m py_compile backend/app.py backend/auth.py backend/db.py backend/test_app.py'
                sh 'docker compose config --quiet'
            }
        }

        stage('Build & Scale Deploy') {
            steps {
                // Build dulu: kalau gagal, pipeline berhenti dan aplikasi lama tetap jalan.
                sh 'docker compose build'
                sh 'docker compose down --remove-orphans'
                sh 'docker compose up -d --build --scale backend=2'
            }
        }

        stage('Health Check Verification') {
            steps {
                sh 'curl -fsS --retry 10 --retry-delay 2 --retry-connrefused "$HEALTH_URL"'
            }
        }
    }

    post {
        success { echo 'PIPELINE_SUCCESS: 4 stage selesai' }
        failure { echo 'PIPELINE_FAILED: periksa console output' }
    }
}
