#!/bin/bash
# Lightsail launch script (runs once, as root, on first boot of an Ubuntu 24.04 instance).
# Lightsail pastes this into its own /bin/sh script, so the line above is ignored:
# keep everything POSIX sh (no pipefail, no [[ ]], no arrays).
set -eux
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get -y upgrade
apt-get install -y ca-certificates curl unattended-upgrades

# Docker Engine + compose plugin
curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
sh /tmp/get-docker.sh
rm -f /tmp/get-docker.sh
usermod -aG docker ubuntu
systemctl enable --now docker

# 1 GB swap: the instance has 1 GB of RAM
if [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# App directory, owned by the deploy user
mkdir -p /opt/peekaboo/incoming /opt/peekaboo/deploy
chown -R ubuntu:ubuntu /opt/peekaboo
chmod 750 /opt/peekaboo

# SSH: keys only, no root login
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl reload ssh || systemctl reload sshd || true

# Automatic security updates, with reboots at 04:00 when needed
cat > /etc/apt/apt.conf.d/52peekaboo-upgrades <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF
systemctl enable --now unattended-upgrades

touch /var/lib/peekaboo-bootstrap-done
