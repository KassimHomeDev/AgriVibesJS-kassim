#!/usr/bin/env bash

set -Eeuo pipefail

log() {
  printf '[install-docker] %s\n' "$*"
}

fail() {
  printf '[install-docker] ERROR: %s\n' "$*" >&2
  exit 1
}

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || fail "Run this script as root (sudo is not installed)."
  exec sudo -- bash "$0" "$@"
fi

[[ "$(uname -s)" == "Linux" ]] || fail "This installer supports Linux VPS hosts only."
[[ -r /etc/os-release ]] || fail "Cannot identify the Linux distribution (/etc/os-release is missing)."

# shellcheck source=/etc/os-release
source /etc/os-release

install_debian_ubuntu() {
  local docker_os codename architecture

  case "${ID}" in
    ubuntu)
      docker_os="ubuntu"
      codename="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}"
      ;;
    debian)
      docker_os="debian"
      codename="${VERSION_CODENAME:-}"
      ;;
    *)
      fail "Unsupported apt distribution '${ID}'. Use a supported Ubuntu or Debian release."
      ;;
  esac

  [[ -n "$codename" ]] || fail "Could not determine the ${ID} release codename."

  log "Installing Docker Engine from Docker's official ${docker_os} apt repository."
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl

  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${docker_os}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc

  architecture="$(dpkg --print-architecture)"
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/${docker_os}
Suites: ${codename}
Components: stable
Architectures: ${architecture}
Signed-By: /etc/apt/keyrings/docker.asc
EOF

  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin
}

install_rpm_family() {
  local repository

  command -v dnf >/dev/null 2>&1 || fail "This RPM-based system needs dnf; no supported package manager was found."

  if [[ "${ID}" == "fedora" ]]; then
    repository="https://download.docker.com/linux/fedora/docker-ce.repo"
  else
    repository="https://download.docker.com/linux/rhel/docker-ce.repo"
  fi

  log "Installing Docker Engine from Docker's official RPM repository."
  dnf -y install dnf-plugins-core
  dnf config-manager --add-repo "$repository"
  dnf -y install \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin
}

start_and_verify() {
  command -v systemctl >/dev/null 2>&1 || fail "systemctl is required to enable and start Docker on this VPS."

  log "Enabling and starting the Docker service."
  systemctl enable --now docker

  docker info >/dev/null 2>&1 || fail "Docker was installed, but the daemon is not responding. Check: journalctl -u docker"
  docker compose version >/dev/null 2>&1 || fail "Docker is running, but the Compose plugin is unavailable."

  log "Docker installation is ready:"
  docker --version
  docker compose version
  log "Docker will start automatically after a VPS reboot."
  log "The docker group was not changed; use sudo for Docker commands unless your account is already authorized."
}

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  log "Docker Engine and the Compose plugin are already installed; checking the service."
  start_and_verify
  exit 0
fi

case "${ID}" in
  ubuntu|debian)
    install_debian_ubuntu
    ;;
  rhel|rocky|almalinux|centos|fedora)
    install_rpm_family
    ;;
  *)
    fail "Unsupported Linux distribution '${PRETTY_NAME:-${ID}}'. Supported: Ubuntu, Debian, RHEL, Rocky Linux, AlmaLinux, CentOS Stream, and Fedora."
    ;;
esac

start_and_verify
