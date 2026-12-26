variable "region" {}

module "app" {
  source = "./modules/app/nested"
  region = var.region
}
