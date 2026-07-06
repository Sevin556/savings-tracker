# main.tf
# ---------------------------------------------------------------------------
# The actual infrastructure. Two kinds of blocks here:
#   * `data`     = read-only lookups of things that already exist in AWS.
#   * `resource` = things Terraform creates, updates, and destroys for you.
# Terraform figures out the order automatically from the references between them
# (e.g. the instance depends on the security group because it mentions its id).
# ---------------------------------------------------------------------------

# --- Lookups (data sources) ------------------------------------------------

# The newest official Amazon Linux 2023 image (x86_64). Using a data source
# instead of a hard-coded AMI id means you always get the current, patched image
# and it works in whatever region you set.
data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# Every AWS account comes with a "default VPC" (a ready-made private network) in
# each region. We reuse it instead of building networking from scratch.
data "aws_vpc" "default" {
  default = true
}

# The default subnets inside that VPC — we'll drop the instance in the first one.
data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

# Your EXISTING Route 53 hosted zone (e.g. example.com). We only read it here so
# we can add records into it below; we never create or change the zone itself.
data "aws_route53_zone" "primary" {
  name         = var.route53_zone_name
  private_zone = false
}

# --- SSH key ---------------------------------------------------------------

# Uploads your PUBLIC key to AWS and names it. EC2 installs it on the instance so
# you can SSH in with the matching PRIVATE key. `pathexpand` turns ~/ into a real
# path; `file(...)` reads the key contents.
resource "aws_key_pair" "deployer" {
  key_name   = "${var.project_name}-key"
  public_key = file(pathexpand(var.ssh_public_key_path))
}

# --- Firewall (security group) ---------------------------------------------

# A security group is a stateful firewall attached to the instance. Inbound is
# denied by default; we open exactly what we need.
resource "aws_security_group" "web" {
  name        = "${var.project_name}-sg"
  description = "savings-tracker: SSH (restricted) + HTTP/HTTPS to the world"
  vpc_id      = data.aws_vpc.default.id

  # SSH — restricted to your IP (see var.ssh_allowed_cidr).
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_allowed_cidr]
  }

  # HTTP — open to everyone. Caddy needs port 80 for the Let's Encrypt HTTP-01
  # challenge and to redirect visitors to HTTPS.
  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # HTTPS — open to everyone; this is how you actually reach the app.
  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Allow all outbound (pull Docker images, fetch prices/FX, reach Keycloak, etc).
  egress {
    description = "All outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${var.project_name}-sg" }
}

# --- The server (EC2 instance) ---------------------------------------------

resource "aws_instance" "server" {
  ami                         = data.aws_ami.al2023.id
  instance_type               = var.instance_type
  subnet_id                   = data.aws_subnets.default.ids[0]
  vpc_security_group_ids      = [aws_security_group.web.id]
  key_name                    = aws_key_pair.deployer.key_name
  associate_public_ip_address = true

  # Root disk. gp3 is the current-gen SSD; encrypted at rest for good hygiene.
  root_block_device {
    volume_size = var.root_volume_gb
    volume_type = "gp3"
    encrypted   = true
  }

  # The bootstrap script. `templatefile` renders user_data.sh.tftpl, substituting
  # the ${...} placeholders with these values, and hands the result to cloud-init,
  # which runs it as root the first time the instance boots.
  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    git_repo_url  = var.git_repo_url
    git_branch    = var.git_branch
    app_hostname  = var.app_hostname
    auth_hostname = var.auth_hostname
    acme_email    = var.acme_email
  })

  # NOTE: cloud-init only runs on FIRST boot. Editing the script later will not
  # re-run it on this instance, and we deliberately do NOT set
  # `user_data_replace_on_change` — flipping that would let Terraform destroy and
  # recreate the box, wiping the SQLite + Postgres data volumes. To re-bootstrap,
  # back up first, then `terraform taint aws_instance.server` intentionally.

  tags = { Name = "${var.project_name}-server" }
}

# --- Static IP (Elastic IP) ------------------------------------------------

# A fixed public IP that survives stop/start. The DNS records below point here,
# so the address people use never changes as long as this EIP exists.
resource "aws_eip" "server" {
  domain   = "vpc"
  instance = aws_instance.server.id
  tags     = { Name = "${var.project_name}-eip" }
}

# --- DNS records (Route 53) ------------------------------------------------

# Two A records inside your existing zone, both pointing at the Elastic IP:
#   app.<domain>  -> the Next.js app (via Caddy)
#   auth.<domain> -> Keycloak       (via Caddy)
# Caddy then obtains HTTPS certificates for these names automatically.
resource "aws_route53_record" "app" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = var.app_hostname
  type    = "A"
  ttl     = 300
  records = [aws_eip.server.public_ip]
}

resource "aws_route53_record" "auth" {
  zone_id = data.aws_route53_zone.primary.zone_id
  name    = var.auth_hostname
  type    = "A"
  ttl     = 300
  records = [aws_eip.server.public_ip]
}
