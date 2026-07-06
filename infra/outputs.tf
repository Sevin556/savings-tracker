# outputs.tf
# ---------------------------------------------------------------------------
# Values Terraform prints after `apply` (and that `terraform output` can show
# again later). Great for the handful of things you need after deploying.
# ---------------------------------------------------------------------------

output "elastic_ip" {
  description = "Static public IP of the server (the app/auth A records point here)."
  value       = aws_eip.server.public_ip
}

output "dns_records" {
  description = "The DNS names Terraform created in Route 53 (resolve automatically)."
  value       = [aws_route53_record.app.fqdn, aws_route53_record.auth.fqdn]
}

output "app_url" {
  description = "Where to reach the app once DNS + certificates are ready."
  value       = "https://${var.app_hostname}"
}

output "auth_url" {
  description = "Keycloak URL (admin console + login)."
  value       = "https://${var.auth_hostname}"
}

output "ssh_command" {
  description = "SSH into the box (use the private key matching ssh_public_key_path)."
  value       = "ssh ec2-user@${aws_eip.server.public_ip}"
}

output "next_steps" {
  description = "What to do after apply."
  value       = <<-EOT
    1. Give it a few minutes: cloud-init installs Docker, builds the app, and
       starts the stack. Watch it with:
         ssh ec2-user@${aws_eip.server.public_ip} 'sudo tail -f /var/log/cloud-init-output.log'
    2. Read the generated Keycloak admin password:
         ssh ec2-user@${aws_eip.server.public_ip} 'sudo cat /root/DEPLOY_INFO.txt'
    3. Open https://${var.auth_hostname} , sign in to the admin console, switch to
       the 'savings' realm, and create your user (set a password).
    4. Open https://${var.app_hostname} and sign in.
  EOT
}
