variable "name" {
  type = string
}

variable "port" {
  type    = number
  default = 80
}

variable "replicas" {
  type    = number
  default = 1
}

variable "size" {
  type = string
}

variable "tags" {
  type = map(string)
}
