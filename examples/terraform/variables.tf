variable "environment" {
  type = string
}

variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "instance_sizes" {
  type = map(string)
  default = {
    dev        = "t3.micro"
    production = "m7i.large"
  }
}

variable "zones" {
  type    = list(string)
  default = ["a", "b", "c"]
}

variable "owner_email" {
  type      = string
  default   = "never-shown@example.com"
  sensitive = true
}
