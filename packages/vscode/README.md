# 👀 Terraform Variables Resolution

See the value of every Terraform variable, local and module output right next to it, no matter which file it is written in.

```hcl
resource "aws_instance" "web" {
  instance_type = var.instance_type → "t3.micro" | "t3.large"
  subnet_id     = var.subnet_id → aws_subnet.main.id
  tags          = local.tags → { env = "dev", team = "core" }
}
```

A hint lists every value that a reference can have. Hover it to see where each value is written, or <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + click it to jump there.

[How values are found](https://github.com/trueberryless/terraform-variables-resolution#where-values-come-from) is explained in the repository.

## Commands and settings

- **Terraform: Toggle Terraform Values** shows or hides all hints. The `TF` item in the status bar does the same.
- **Terraform: Refresh Terraform Values** reads all files again.
- `terraformResolver.enabled` turns the hints on or off. The default is `true`.
