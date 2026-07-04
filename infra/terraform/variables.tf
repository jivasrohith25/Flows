variable "tenancy_ocid" {
  description = "OCI tenancy OCID"
  type        = string
}

variable "user_ocid" {
  description = "OCI user OCID"
  type        = string
}

variable "compartment_ocid" {
  description = "OCI compartment OCID for Flows resources"
  type        = string
}

variable "fingerprint" {
  description = "Fingerprint for the OCI API signing key"
  type        = string
}

variable "private_key_path" {
  description = "Path to the OCI API private key PEM file"
  type        = string
}

variable "ssh_public_key" {
  description = "Public SSH key allowed to access the provisioned VM"
  type        = string
}

variable "region" {
  description = "OCI region, e.g. ap-hyderabad-1"
  type        = string
}

variable "availability_domain" {
  description = "Optional availability domain name. Leave empty to auto-select the first AD"
  type        = string
  default     = ""
}

variable "project_name" {
  description = "Project tag/name prefix"
  type        = string
  default     = "flows"
}

variable "environment" {
  description = "Deployment environment name"
  type        = string
  default     = "prod"
}

variable "instance_shape" {
  description = "OCI shape for the compute instance"
  type        = string
  default     = "VM.Standard.A1.Flex"
}

variable "ocpus" {
  description = "Number of OCPUs"
  type        = number
  default     = 4
}

variable "memory_gb" {
  description = "Amount of memory in GB"
  type        = number
  default     = 24
}

variable "boot_volume_size_gb" {
  description = "Boot volume size in GB"
  type        = number
  default     = 100
}

variable "vcn_cidr" {
  description = "VCN CIDR block"
  type        = string
  default     = "10.0.0.0/16"
}

variable "subnet_cidr" {
  description = "Public subnet CIDR block"
  type        = string
  default     = "10.0.1.0/24"
}

variable "pod_network_cidr" {
  description = "Pod network CIDR used by k3s/Flannel"
  type        = string
  default     = "10.42.0.0/16"
}

variable "ssh_allowed_cidr" {
  description = "CIDR allowed to reach SSH and Kubernetes API"
  type        = string
  default     = "0.0.0.0/0"
}

variable "vcn_dns_label" {
  description = "DNS label for the VCN"
  type        = string
  default     = "flowsvcn"
}

variable "subnet_dns_label" {
  description = "DNS label for the subnet"
  type        = string
  default     = "publicsubnet"
}

variable "hostname_label" {
  description = "Hostname label for the VM"
  type        = string
  default     = "flows"
}

variable "timezone" {
  description = "Timezone configured on the VM"
  type        = string
  default     = "UTC"
}

variable "k3s_channel" {
  description = "K3s release channel"
  type        = string
  default     = "stable"
}

variable "k3s_disable_traefik" {
  description = "Disable the default Traefik ingress in favor of nginx ingress"
  type        = bool
  default     = true
}

variable "install_metrics_server" {
  description = "Install metrics-server during bootstrap"
  type        = bool
  default     = true
}

variable "freeform_tags" {
  description = "Extra freeform tags to attach to OCI resources"
  type        = map(string)
  default     = {}
}
