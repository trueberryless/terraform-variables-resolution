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

variable "database_password" {
  type      = string
  default   = "never-shown-in-a-hint"
  sensitive = true
}
