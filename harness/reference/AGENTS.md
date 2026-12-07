# Atlas Briefings

A one-day AWS workshop repository: a travel site with a catalogue API and a chat assistant, deployed by each fellow into their own AWS account in eu-west-1. Plain JavaScript on Node 26, Fastify services on ECS Fargate (linux/arm64), a static frontend with no build step, and Terraform for everything in AWS. The assistant calls a model on Amazon Bedrock that is chosen in `infra/model-profiles.json`.

## Setup commands
- Install and run one service: `npm ci`, then `npm run dev`, inside `apps/<service>/`.
- Test one service: `npm test` inside `apps/<service>/`.
- Check everything: `make verify` (the tests, plus ESLint, TFLint and Checkov once they are configured).
- Deploy: `make deploy SERVICE=catalogue-api` or `SERVICE=chat-service`, and `make deploy-frontend` for the site.
- `make outputs` prints the site URL. `make smoke` checks the deployed site. `make plan` shows infrastructure changes.

## Testing
- Tests come from `contracts/acceptance/` and are written by a separate agent before the code. Never skip, edit or delete a failing test to make a change pass. Fix the code, or ask.
- Tests use fake clients passed to `buildApp({ clients })`. They never call AWS.

## What done means
- `make verify` exits 0 and the image builds for linux/arm64.
- After a deploy, `make smoke` passes and the new behaviour is visible at the URL from `make outputs`.
- A change that only compiles is not done.
- Reply with the files changed, the commands and their results, the URL you checked, and anything left for a person to decide.

## Architecture
- Everything runs in private subnets behind CloudFront and an internal load balancer (docs/adr/0001, 0002).
- Terraform owns the infrastructure and `make deploy` owns the images (docs/adr/0003).
- Chat is a WebSocket on Fargate, and the model comes from configuration (docs/adr/0004).
- `contracts/` wins over the code. If this file and an ADR disagree, the ADR wins.

## Security
- Never put credentials, tokens or account ids in code, logs or commits. Do instead: read them from the environment.
- Never log visitor text, tokens or model output. Do instead: log ids, counts and durations.
- Never send exception messages or stack traces to a client. Do instead: send a fixed message and log the real error.

## Code style
- Every route declares a JSON schema for input and output and rejects invalid input with a 400.
- Read configuration only in `src/config.js`. Create AWS clients once in `src/clients.js` and pass them in.

## Git workflow
- Commit after each finished step with a short message. Never rewrite history.

## Boundaries
- Never run `terraform apply` or `terraform destroy` unless the person asks for that command in the same message.
  Do instead: show the plan and stop.
- Never change `infra/` unless the person asks for that change in the same message.
  Do instead: describe the change and stop.
- Never edit `templates/api-boilerplate/`.
  Do instead: copy it into `apps/<service>/`.
- Never add a NAT gateway, a public subnet, a public IP on a task or a public load balancer.
  Do instead: propose a VPC endpoint.
- Never hard-code a model id, an effort value or a token limit.
  Do instead: read them from the environment.
- Never build or push images from Terraform.
  Do instead: run `make deploy`.
- Never call Bedrock or DynamoDB from the frontend.
  Do instead: call the services.

## Pointers
- Before you create or replace a service, read `skills/create-api-service/SKILL.md`. For a WebSocket, also read `references/websocket.md`.
- Before you change the network, the routing, the deploy flow or the chat transport, read `docs/adr/`.
- Before you change a route or a frame, read `contracts/README.md`.
- When you work in `apps/chat-service/`, read its own `AGENTS.md` once it exists.
