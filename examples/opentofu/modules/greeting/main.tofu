variable "greeting" {
  type = string
}

variable "name" {
  type = string
}

locals {
  punctuation = "!"
}

output "punctuation" {
  value = local.punctuation
}

output "text" {
  value = "${var.greeting}, ${var.name}${local.punctuation}"
}
