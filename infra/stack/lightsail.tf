# The server: one Lightsail instance running Docker (app + Caddy + coturn), a
# static IP, and a firewall that matches deploy/firewall.json.

locals {
  domain     = var.domain != "" ? var.domain : "${replace(aws_lightsail_static_ip.app.ip_address, ".", "-")}.sslip.io"
  firewall   = jsondecode(file("${path.module}/../../deploy/firewall.json"))
  known_host = "${aws_lightsail_static_ip.app.ip_address} ${trimspace(tls_private_key.host.public_key_openssh)}"
}

# The key GitHub Actions uses to SSH in. Kept only in the (encrypted) state and the GitHub secret.
resource "tls_private_key" "deploy" {
  algorithm = "ED25519"
}

resource "aws_lightsail_key_pair" "deploy" {
  name       = "${var.name}-deploy"
  public_key = tls_private_key.deploy.public_key_openssh
}

# The server's SSH host key, made here so its fingerprint can be pinned in
# GitHub (DEPLOY_KNOWN_HOSTS) before the server even exists.
resource "tls_private_key" "host" {
  algorithm = "ED25519"
}

# Shared secret between the app and coturn.
resource "random_password" "turn" {
  length  = 48
  special = false
}

resource "aws_lightsail_static_ip" "app" {
  name = "${var.name}-ip"
}

resource "aws_lightsail_instance" "app" {
  name              = var.name
  availability_zone = var.availability_zone
  blueprint_id      = var.blueprint_id
  bundle_id         = var.bundle_id
  key_pair_name     = aws_lightsail_key_pair.deploy.name

  # Runs once, on first boot.
  # Carriage returns are removed in case of a Windows checkout: bash would choke on them.
  user_data = replace(templatefile("${path.module}/user-data.sh.tftpl", {
    domain        = local.domain
    public_ip     = aws_lightsail_static_ip.app.ip_address
    turn_secret   = random_password.turn.result
    host_key      = trimspace(tls_private_key.host.private_key_openssh)
    host_key_pub  = trimspace(tls_private_key.host.public_key_openssh)
    launch_script = file("${path.module}/../../deploy/lightsail-launch.sh")
  }), "\r", "")

  lifecycle {
    # The launch script only runs on first boot: changing it later must not rebuild the server.
    ignore_changes = [user_data]
  }
}

resource "aws_lightsail_static_ip_attachment" "app" {
  static_ip_name = aws_lightsail_static_ip.app.name
  instance_name  = aws_lightsail_instance.app.name

  lifecycle {
    # A rebuilt server keeps its name, so without this the IP would stay detached.
    replace_triggered_by = [aws_lightsail_instance.app.id]
  }
}

resource "aws_lightsail_instance_public_ports" "app" {
  instance_name = aws_lightsail_instance.app.name

  lifecycle {
    replace_triggered_by = [aws_lightsail_instance.app.id]
  }

  dynamic "port_info" {
    for_each = local.firewall
    content {
      from_port  = port_info.value.fromPort
      to_port    = port_info.value.toPort
      protocol   = port_info.value.protocol
      cidrs      = port_info.value.cidrs
      ipv6_cidrs = port_info.value.ipv6Cidrs
    }
  }
}
