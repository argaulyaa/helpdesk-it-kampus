FROM jenkins/jenkins:lts-jdk17

USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 \
 && rm -rf /var/lib/apt/lists/*

COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt

USER jenkins
ENV JAVA_OPTS=-Djenkins.install.runSetupWizard=false

# Memakai credential helper yang sama dengan host (PAT tidak disimpan di repo).
RUN git config --global credential.helper store
