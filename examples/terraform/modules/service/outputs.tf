output "id" {
  value = terraform_data.service.id
}

output "label" {
  value = module.label.text
}

output "url" {
  value = "https://${var.name}.example.com:${var.port}"
}
