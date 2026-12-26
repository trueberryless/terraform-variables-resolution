# These hints show the values of both callers in `../../main.tf`, for each environment.
module "label" {
  source = "./modules/label"

  name = var.name
  tags = var.tags
}

resource "terraform_data" "service" {
  input = {
    label    = module.label.text
    port     = var.port
    replicas = var.replicas
    size     = var.size
    team     = var.tags.team
  }
}
