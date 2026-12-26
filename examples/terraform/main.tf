locals {
  is_production = var.environment == "production"
  name          = "shop-${var.environment}"
  replicas      = local.is_production ? 3 : 1

  tags = merge({ team = "platform" }, {
    environment = var.environment
    region      = var.region
  })
}

module "api" {
  source = "./modules/service"

  name     = "${local.name}-api"
  port     = 8080
  replicas = local.replicas
  size     = var.instance_sizes[var.environment]
  tags     = local.tags
}

module "worker" {
  source = "./modules/service"

  name = "${local.name}-worker"
  size = var.instance_sizes["dev"]
  tags = merge(local.tags, { team = "data" })
}

resource "terraform_data" "summary" {
  input = {
    api_url  = module.api.url
    label    = module.worker.label
    password = var.database_password
    team     = local.tags.team
    zone     = "${var.region}${var.zones[0]}"

    # Only known when Terraform runs, so this output has no hint.
    api_id = module.api.id
  }
}

resource "terraform_data" "zone" {
  count = length(var.zones)

  # The index differs per resource, so the hint shows the whole list.
  input = var.zones[count.index]
}
