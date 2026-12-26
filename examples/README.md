# Examples

Open one of these directories in VS Code or Zed. Everything uses the built-in `terraform_data` resource, so no cloud account or provider is needed.

## [`terraform`](terraform)

A root module with two environments that calls the same module twice. Things to try:

- Open `main.tf` and hover `var.environment` to see which file each value comes from. <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + click the hint to jump there.
- Open `modules/service/main.tf` to see the values that both callers pass in.
- Open `terraform.tfvars` next to `main.tf` and change the region. The hints follow while you type.
- Add `environments/staging.tfvars` with `environment = "staging"`. A third value shows up everywhere.

## [`opentofu`](opentofu)

The same idea with `.tofu` files and a module that uses `for_each`.

## `large`

A generated project with 2,000 services in 100 teams, which is about 16,000 files. Create it with:

```bash
pnpm example:large
```

Pass a number to change the number of services, such as `pnpm example:large 10000`. The directory is ignored by this repository and gets a Git repository of its own, because Zed shows no hints in ignored files. Running the command again replaces it. These files are the hardest ones:

- `modules/label/main.tf` is used by every service, in every environment.
- `monolith/main.tf` has 18,000 lines and 6,000 references.
- `teams/team-000/service-00000/variables.tf` sets defaults that reach two modules further down.
