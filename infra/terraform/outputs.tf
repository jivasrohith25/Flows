output "instance_id" {
  description = "OCI instance OCID"
  value       = oci_core_instance.flows.id
}

output "public_ip" {
  description = "Public IPv4 address of the Flows VM"
  value       = oci_core_instance.flows.public_ip
}

output "availability_domain" {
  description = "Availability domain where the VM was provisioned"
  value       = oci_core_instance.flows.availability_domain
}

output "ssh_command" {
  description = "SSH command to access the provisioned VM"
  value       = "ssh ubuntu@${oci_core_instance.flows.public_ip}"
}

output "next_steps" {
  description = "Helpful next steps after terraform apply"
  value = {
    ssh             = "ssh ubuntu@${oci_core_instance.flows.public_ip}"
    kubeconfig_hint = "sudo cat /etc/rancher/k3s/k3s.yaml"
    bootstrap_log   = "/var/log/flows-bootstrap.log"
    ingress_check   = "kubectl get pods -n ingress-nginx"
  }
}
