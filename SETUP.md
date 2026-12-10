# Setup: tools to install

Install these before the workshop. After each install, run the check command. When everything is installed, run `make preflight` in the repository: it checks all of this and your AWS login in one go.

| Tool | Version | Check |
|---|---|---|
| git | any recent | `git --version` |
| AWS CLI | v2 | `aws --version` |
| Terraform | 1.9 or newer | `terraform version` |
| Docker Desktop (or Docker Engine) | able to build `linux/arm64` | `docker info` |
| Node.js | the latest LTS, currently 26 | `node -v` |
| uv | any recent | `uv --version` |
| TFLint | any recent | `tflint --version` |
| Checkov | any recent | `checkov --version` or `uvx checkov --version` |
| A coding agent | Codex, Claude Code or Cursor | your tool's own check |

**Windows:** the Makefile and the scripts are bash scripts. Use WSL 2 with Ubuntu, and install everything inside WSL, with Docker Desktop's WSL integration switched on.

## Node.js (latest LTS)
Install the LTS from the Node.js download page (https://nodejs.org/en/download), or use a version manager such as nvm (`nvm install --lts`) or Homebrew. The workshop containers use Node 26. Node 22 or 24 on your laptop also works for running the tests, but `make preflight` will warn.

## uv
macOS or Linux:
```
curl -LsSf https://astral.sh/uv/install.sh | sh
```
Windows (PowerShell, outside WSL): `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.
Open a new terminal afterwards so that `uv` is on your PATH.

## TFLint
- macOS: `brew install terraform-linters/tap/tflint`
- Linux (including WSL): `curl -s https://raw.githubusercontent.com/terraform-linters/tflint/master/install_linux.sh | bash`
- Windows without WSL: `choco install tflint` (this package is not maintained by the TFLint authors)
- Anything else: download the binary for your system from https://github.com/terraform-linters/tflint/releases and put it on your PATH.

## Checkov
Easiest, nothing to install permanently: use it through uv, `uvx checkov --version` (step 3 does this).
Or install it: `pip install checkov`, or on macOS `brew install checkov`.

## Terraform
macOS: `brew tap hashicorp/tap` then `brew install hashicorp/tap/terraform`. Other systems: the HashiCorp install page (https://developer.hashicorp.com/terraform/install).

## AWS CLI v2 and Docker
Use the installers from the AWS CLI documentation and from Docker. After installing Docker, start it before you run `make deploy`.

## Shared account (facilitator)

Fellows share one AWS account in `eu-west-1`. Before the room starts:

1. The default VPC should already be deleted so all VPC quota slots are free.
2. Run `make service-roles` once (creates ECS, load balancer, and CloudFront VPC origin service-linked roles).
3. Run `make enable-bedrock-logging` once (shared log group `/bedrock/atlas/invocations` for step 5).

Measured quotas on the workshop account (December 2026): 18 VPCs per Region, 20 gateway VPC endpoints per Region, 25 CloudFront VPC origins per account, 140 Fargate On-Demand vCPU. Fellows use one S3 gateway endpoint each (DynamoDB is an interface endpoint).

Tell fellows to run `make apply`. The first run asks for their fellow id, then creates the platform. `make preflight` still checks tools and the model. If apply fails because a service-linked role is missing, run `make service-roles` again.
