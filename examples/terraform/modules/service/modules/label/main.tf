variable "name" {
  type = string
}

variable "tags" {
  type = map(string)
}

output "text" {
  value = upper("${var.tags.team}/${var.name}")
}
