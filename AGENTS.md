# Atlas Briefings

Atlas Briefings is a one-day workshop. You and your coding agent deploy a travel site into your own AWS account in eu-west-1, and a visitor browses five trips and asks for a briefing. The stack is CloudFront and private S3, Fastify on Node 26 on Fargate (catalogue-api on port 3000, chat-service on port 3001, linux/arm64) behind a private load balancer, DynamoDB, Amazon Bedrock, CloudWatch, and Terraform for the platform.

## Setup commands

- Install the tools in [SETUP.md](SETUP.md), then `make init`.
- Inside `apps/<service>/`: `npm ci`, `npm run dev` and `npm test`.
- For the repo: `make lint`, `make verify`, `make deploy SERVICE=catalogue-api` or `SERVICE=chat-service`, `make deploy-frontend`, `make outputs`, `make smoke` and `make plan`.
- `make lint` runs ESLint (`npm run lint`), TFLint (`tflint --config=.tflint.hcl --chdir=infra`) and Checkov (`checkov -d infra --framework terraform --compact`).
- `make verify` also runs by itself when an agent finishes a turn and before every commit.
- The person runs `make apply`.

## Testing

- Tests come from [contracts/acceptance/](contracts/acceptance/) and are written by a separate agent before the code.
- Tests pass fake clients to `buildApp({ clients })`.
- Never call AWS.
  Do instead: pass a fake client.
- Never skip, edit or delete a failing test.
  Do instead: fix the code, or ask.

## What done means

- A change is done when `make verify` exits 0.
- `make verify` exits 0 and the image builds for linux/arm64.
- After a deploy, `make smoke` passes and the new behaviour is visible at the URL from `make outputs`.
- Reply with the files changed, the commands and their results, the URL you checked, and anything left for a person to decide.

## Architecture

- Private subnets with VPC endpoints, CloudFront as the only public entry, Terraform for infrastructure and `make deploy` for images, and chat as a WebSocket on Fargate with the model from configuration. See [docs/adr/](docs/adr/).
- [contracts/](contracts/) wins over the code. An ADR wins over this file. The nearest `AGENTS.md` wins over a parent one.

## Security

- Never put credentials, tokens or account ids in code, logs or commits.
  Do instead: read them from the environment.
- Never log visitor text, tokens or full model output.
  Do instead: log ids, counts and durations.
- Never send stack traces to a client.
  Do instead: send a fixed message and log the real error.
- Never change a file in [contracts/](contracts/) unless the person asks in the same message.
  Do instead: propose the change and stop.

## Code style

- Every route declares a JSON schema for its input and its output and rejects invalid input with 400.
- Read configuration only in `src/config.js`. Create AWS clients once in `src/clients.js` and pass them in.

## Git workflow

- Commit after each finished step with a short message such as `step N`.
- Never rewrite history.
  Do instead: add a new commit.
- Never commit with --no-verify.
  Do instead: fix what make verify reports.

## Boundaries

- Never run `terraform apply` or `terraform destroy` unless the person asks for that command in the same message.
  Do instead: show the plan and stop.
- Never change `infra/` unless the person asks for that change in the same message.
  Do instead: describe the change and stop.
- Never edit `templates/api-boilerplate/`.
  Do instead: copy it into `apps/<service>/`.
- Never add a NAT gateway, a public subnet, a public IP or a public load balancer.
  Do instead: propose a VPC endpoint.
- Never hard-code a model id, an effort value or a token limit.
  Do instead: read them from the environment.
- Never build or push images from Terraform.
  Do instead: run `make deploy`.
- Never call Bedrock or DynamoDB from the frontend.
  Do instead: call the services.

## Pointers

- Before you create or replace a service, read [skills/create-api-service/SKILL.md](skills/create-api-service/SKILL.md). For a WebSocket, also read [skills/create-api-service/references/websocket.md](skills/create-api-service/references/websocket.md).
- Before you change the network, the routing, the deploy flow or the chat transport, read [docs/adr/](docs/adr/).
- Before you change a route or a frame, read [contracts/README.md](contracts/README.md).
- When you work in `apps/chat-service/`, read its own `AGENTS.md` once it exists.
