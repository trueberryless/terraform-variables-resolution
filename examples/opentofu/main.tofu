variable "language" {
  type    = string
  default = "de"
}

locals {
  greetings = {
    de = "Servus"
    en = "Hello"
  }
}

module "greeting" {
  source   = "./modules/greeting"
  for_each = toset(["Ada", "Linus"])

  greeting = local.greetings[var.language]
  name     = each.key
}

output "greeting" {
  value = local.greetings[var.language]
}

output "punctuation" {
  value = module.greeting["Ada"].punctuation
}
