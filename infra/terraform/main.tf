terraform {
  required_version = ">= 1.5.0"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = ">= 6.0.0"
    }
  }
}

provider "oci" {
  tenancy_ocid     = var.tenancy_ocid
  user_ocid        = var.user_ocid
  fingerprint      = var.fingerprint
  private_key_path = var.private_key_path
  region           = var.region
}

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_images" "ubuntu" {
  compartment_id           = var.compartment_ocid
  operating_system         = "Canonical Ubuntu"
  operating_system_version = "22.04"
  shape                    = var.instance_shape
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

locals {
  availability_domain = var.availability_domain != "" ? var.availability_domain : data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "${var.project_name}-${var.environment}"
  merged_freeform_tags = merge(
    {
      project     = var.project_name
      environment = var.environment
      managed_by  = "terraform"
    },
    var.freeform_tags,
  )
}

resource "oci_core_vcn" "flows" {
  compartment_id = var.compartment_ocid
  display_name   = "${local.display_name}-vcn"
  cidr_block     = var.vcn_cidr
  dns_label      = var.vcn_dns_label
  freeform_tags  = local.merged_freeform_tags
}

resource "oci_core_internet_gateway" "flows" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.flows.id
  display_name   = "${local.display_name}-igw"
  enabled        = true
  freeform_tags  = local.merged_freeform_tags
}

resource "oci_core_route_table" "flows" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.flows.id
  display_name   = "${local.display_name}-rt"
  freeform_tags  = local.merged_freeform_tags

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.flows.id
  }
}

resource "oci_core_security_list" "flows" {
  compartment_id = var.compartment_ocid
  vcn_id         = oci_core_vcn.flows.id
  display_name   = "${local.display_name}-sl"
  freeform_tags  = local.merged_freeform_tags

  egress_security_rules {
    destination      = "0.0.0.0/0"
    destination_type = "CIDR_BLOCK"
    protocol         = "all"
  }

  ingress_security_rules {
    protocol = "6"
    source   = var.ssh_allowed_cidr

    tcp_options {
      min = 22
      max = 22
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 443
      max = 443
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = var.ssh_allowed_cidr

    tcp_options {
      min = 6443
      max = 6443
    }
  }

  ingress_security_rules {
    protocol = "1"
    source   = var.pod_network_cidr

    icmp_options {
      type = 3
      code = 4
    }
  }
}

resource "oci_core_subnet" "flows" {
  compartment_id             = var.compartment_ocid
  vcn_id                     = oci_core_vcn.flows.id
  display_name               = "${local.display_name}-subnet"
  cidr_block                 = var.subnet_cidr
  dns_label                  = var.subnet_dns_label
  route_table_id             = oci_core_route_table.flows.id
  security_list_ids          = [oci_core_security_list.flows.id]
  prohibit_public_ip_on_vnic = false
  freeform_tags              = local.merged_freeform_tags
}

resource "oci_core_instance" "flows" {
  availability_domain = local.availability_domain
  compartment_id      = var.compartment_ocid
  display_name        = local.display_name
  shape               = var.instance_shape
  freeform_tags       = local.merged_freeform_tags

  shape_config {
    ocpus         = var.ocpus
    memory_in_gbs = var.memory_gb
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.flows.id
    display_name     = "${local.display_name}-vnic"
    assign_public_ip = true
    hostname_label   = var.hostname_label
  }

  source_details {
    source_type             = "image"
    source_id               = data.oci_core_images.ubuntu.images[0].id
    boot_volume_size_in_gbs = var.boot_volume_size_gb
  }

  metadata = {
    ssh_authorized_keys = var.ssh_public_key
    user_data = base64encode(templatefile("${path.module}/scripts/cloud-init.tftpl", {
      timezone               = var.timezone
      project_name           = var.project_name
      k3s_channel            = var.k3s_channel
      k3s_disable_traefik    = tostring(var.k3s_disable_traefik)
      install_metrics_server = tostring(var.install_metrics_server)
    }))
  }

  preserve_boot_volume = false
}
