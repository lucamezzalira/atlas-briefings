# Atlas Briefings

This repository is a one-day workshop. You deploy a small travel site into the shared workshop AWS account (your own VPC and resource names), then change it with your coding agent. A visitor browses five trips and can ask an assistant for a short briefing.

## Architecture

```mermaid
flowchart LR
  user(["Visitor browser"]) -->|HTTPS| cf["CloudFront"]
  cf -->|"static files"| s3[("S3 bucket: frontend")]
  cf -->|"/api/* and /ws/* via VPC origin"| alb

  subgraph vpc["VPC in eu-west-1, private subnets in 2 zones"]
    alb["Internal load balancer"]
    alb -->|"/api/*"| cat["Fargate: catalogue-api :3000"]
    alb -->|"/ws/*"| chat["Fargate: chat-service :3001"]
    ep{{"VPC endpoints: ECR, Logs, Bedrock Runtime, S3, DynamoDB"}}
    cat --> ep
    chat --> ep
  end

  ep --> ddb[("DynamoDB: catalogue")]
  ep --> br["Amazon Bedrock: the active model profile"]

  cat -. "logs" .-> cw["CloudWatch: logs, metrics, dashboard, alarms"]
  chat -. "logs" .-> cw
  alb -. "metrics" .-> cw
  br -. "invocation logs" .-> cw
```

The visitor's browser talks only to CloudFront, the public HTTPS address.
CloudFront serves the pages from a private S3 bucket, a file store that is not open to the internet.
Calls to `/api/*` and `/ws/*` go to a private load balancer, which sends each one to the right container.
The catalogue container reads trips from DynamoDB, a database table. The chat container asks Amazon Bedrock, the model service, for a briefing.
The containers run in private subnets and reach AWS through VPC endpoints, so they have no public address and no path to the open internet.
Logs, metrics, a dashboard and alarms land in CloudWatch, so you can see what the system is doing.

The reasons for this shape are in `docs/adr/`.

The assistant runs on the profile selected by `model_profile` (see `infra/model-profiles.json`).

## Before you start

Install the tools listed in `SETUP.md`. Check each one:

- AWS CLI v2: `aws --version`
- Terraform 1.9 or newer: `terraform version`
- Docker (or Podman): `docker info`
- Node.js 26, the latest LTS: `node -v`
- git: `git --version`
- uv: `uv --version`
- TFLint, needed for step 3: `tflint --version` (install the release for your system, see `SETUP.md`)
- Checkov, needed for step 3: `uv tool install checkov` then `checkov --version`
- A coding agent: Codex, Claude Code, Cursor, or similar

## Sign in to AWS

Use `aws login`, or the credentials method you are given on the day. Then confirm:

```
aws sts get-caller-identity
```

The Region is eu-west-1.

Everyone in this cohort shares one AWS account. Each fellow gets their own VPC and their own resource names. `make apply` asks for your fellow id the first time. Do not copy `terraform.tfstate` from someone else and do not change your `name_prefix` after apply.

## Deploy the base

```
make apply
```

The first run asks for your fellow id and model, downloads the Terraform providers, then creates the platform. Later runs keep the saved id.

The first apply takes about 15 to 20 minutes because CloudFront needs time to create the private connection. This is a good moment to listen to the talk.

`make apply` creates the platform. The services exist, but they have no running tasks until you deploy an image.

## Deploy the hello world

```
make deploy SERVICE=catalogue-api
make deploy-frontend
make outputs
```

Open the site URL that `make outputs` prints.

## Exercises

Follow `PROMPTS.md`.

| Step | What you do |
|---|---|
| A | Deploy the hello world and open the site |
| 0 | Install the skill and write AGENTS.md |
| 1 | Build the catalogue API |
| 2 | Build the chat service |
| 3 | Add ESLint, TFLint and Checkov |
| 4 | Debug a failure with the AWS tools |
| 5 | Read model behaviour from the dashboard and the logs |

Every step ends with `make verify` (tests, plus ESLint, TFLint and Checkov once configured).

## Make commands

`make help` prints this list.

| Command | What it does |
|---|---|
| `make help` | List the targets |
| `make configure` | Write `infra/terraform.tfvars` (your fellow id and model profile) |
| `make init` | Download Terraform providers |
| `make plan` | Show what Terraform would change |
| `make preflight` | Check tools, AWS login, Region, fellow id, and the active model |
| `make prefix-check` | Verify your fellow id is set and not already used in the account |
| `make apply` | Ask for your fellow id if needed, download providers, then create or update the platform and enable the model |
| `make service-roles` | Facilitator only: create account service-linked roles before fellows apply |
| `make enable-bedrock-logging` | Facilitator only: shared Bedrock invocation logging for step 5 |
| `make outputs` | Print the Terraform outputs, one per line |
| `make deploy SERVICE=catalogue-api` | Build and deploy one service. `SERVICE` is `catalogue-api` or `chat-service` |
| `make deploy-frontend` | Upload the static site and refresh CloudFront |
| `make smoke` | Check the deployed site |
| `make verify` | Run the tests of every service and the quality checks that are configured |
| `make teammate-change` | Apply the change from your teammate |
| `make revert-change` | Revert the change from your teammate |
| `make destroy` | Empty the site bucket and image repositories, then destroy the stack |

`make apply MODEL_PROFILE=<profile>` selects a different model profile.

## Repository layout

```
.
├── README.md                 this page
├── PROMPTS.md                the exercise prompts
├── SETUP.md                  tools to install
├── Makefile                  deploy and helper commands
├── apps/
│   ├── frontend/             static site, no build step
│   ├── catalogue-api/        hello world on this branch
│   └── chat-service/         created in step 2
├── templates/
│   └── api-boilerplate/      starting point for a service, do not edit it
├── skills/                   procedures for your coding agent
├── harness/
│   └── reference/            a reference AGENTS.md if you want to compare
├── contracts/                API, chat frames and the five trips
├── docs/
│   └── adr/                  why the architecture is this shape
├── infra/                    Terraform for the AWS platform
└── scripts/                  deploy and helper commands
```

## Troubleshooting

Start with `make preflight`. It checks the most common problems.

The Bedrock model may take up to 15 minutes after the first call.

"`<model>` is not available for this account" means the account has no quota for that model yet. Check the Service Quotas value for the model. It will be 0. Run `make apply MODEL_PROFILE=<a profile that passed preflight>` and then `make deploy SERVICE=chat-service`, and ask your facilitator.

"Your account must be verified before you can add new CloudFront resources" means AWS Support must verify the account.

Docker must be running and able to build `linux/arm64`.

An `AccessDenied` for Bedrock can come from an organization policy that blocks a Region used by the EU inference profile.

Step 5 uses the shared Bedrock invocation log group `/bedrock/atlas/invocations`. The facilitator enables it with `make enable-bedrock-logging`. If that log group is missing, ask your facilitator.

`make destroy` only deletes resources listed in your laptop's Terraform state. The same AWS login can still delete another fellow's stack from the console.

## Clean up

```
make destroy
```

This empties the site bucket and the container repositories, then deletes your stack from this laptop's state.

## Note

Atlas Briefings is a workshop demo. The look is inspired by a public site. There is no affiliation.
