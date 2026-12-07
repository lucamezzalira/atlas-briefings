# chat-service

WebSocket service for Atlas Briefings. `GET /health` returns `{"status":"ok"}`. Chat clients connect to `/ws/chat` and receive a streamed briefing from Amazon Bedrock.

The model id, token limit and extra request fields come from `BEDROCK_MODEL_ID`, `MAX_TOKENS` and `MODEL_REQUEST_FIELDS`. The default port is 3001.

```bash
npm ci
npm test
npm start
```

Deploy from the repository root with `make deploy SERVICE=chat-service`.
