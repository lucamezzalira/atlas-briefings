# Contracts

These files are the source of truth for how the parts of the system talk to each other.

- `catalogue.seed.json` holds the 5 trips. Terraform loads it into DynamoDB, and the frontend art keys come from it.
- `catalogue.openapi.yaml` describes the HTTP API served at `/api/*`.
- `ws-chat.schema.json` describes the WebSocket frames at `/ws/chat`.
- `acceptance/` holds the numbered acceptance criteria for each service (AC-1, AC-2, ...). The tests for a service are written from them, and a service is done when those tests pass.

If code and contract disagree, fix the code, or change the contract first and the code second.
