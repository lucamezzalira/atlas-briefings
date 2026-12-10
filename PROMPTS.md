# Prompts

You will build on top of a working base by giving prompts to your own coding agent (Codex, Claude Code, Cursor or similar). Copy a prompt block, paste it into your agent, read what it does, and check the "Expected result" list before you move on.

## Rules of the game
1. Your agent never runs `terraform apply`. You do, with `make apply`.
2. Read the agent's plan before you approve commands. Allow `make`, `npm`, `docker` and read-only AWS commands.
3. Commit after each step: `git add -A && git commit -m "step N"`.
4. In steps 1 and 2 a second, fresh agent writes the tests before your main agent writes the code. Your main agent never edits those tests. This is how you know the code does what the criteria say, and not just what the agent decided to check.
5. Every step ends with `make verify`. It runs the same checks for everyone: the tests, and ESLint, TFLint and Checkov once step 3 has set them up. If it fails, paste the report to your agent. The agent fixes the code and runs it again. From step 3b on, it also runs by itself when your agent says it is finished and before every commit.
6. If you are stuck for 10 minutes, tell your facilitator. Checkpoints for steps 1 to 3 are released by the facilitator, who will announce when `checkpoint-N` is available. Then follow "Using a checkpoint" at the end of this file. Do not run it earlier, it will find nothing.
7. Your site URL and the resource names are printed by `make outputs`.
8. Something fails on the first deploy? Run `make preflight`. It checks your tools, your AWS login and the model, and says what to fix.

---

## Step A. Deploy the hello world (15 min)

Not a prompt. Run these in the repository folder.

```
make deploy SERVICE=catalogue-api
make deploy-frontend
make outputs
```

Open the `site_url`. The page loads, and the catalogue says it is connected and waiting for step 1.

Expected result
- [ ] `make deploy` ends with a stable service and prints a check command.
- [ ] The site loads over HTTPS.
- [ ] `<site_url>/api/catalogue` returns a small JSON message saying hello.
- [ ] The chat button says the chat service is not available yet.

---

## Step 0. Give your agent a harness (15 min)

### 0a. Make the skill visible to your tool
Skills are folders with a `SKILL.md` file. Each tool looks in its own place, so we copy ours there.

```
Copy the folder skills/create-api-service to the place where my tool reads repository skills, and keep the original in skills/. Use .agents/skills/ for Codex and Cursor, and .claude/skills/ for Claude Code. Then read the skill and tell me in 5 lines what it will make you do when I ask for a new service.
```

### 0b. Write your AGENTS.md by being interviewed
```
You are going to help me write the AGENTS.md file for this repository by interviewing me. I am the one who answers. You never answer for me.

First, without asking me anything, read README.md, PROMPTS.md (the rules of the game), the Makefile, the folder structure, the contracts folder, docs/adr/ and skills/create-api-service/SKILL.md, so that your questions are informed. Then start the interview.

How the interview works:
1. Every message you send during the interview contains exactly one question. It is a real question addressed to me, it ends with a question mark, and it starts with a word like What, Which, Who, How or Where. It is never a statement, never a list of facts about the repository, and never two questions.
2. Use exactly this format, and nothing else, in every interview message:

Question <k> of <n>: <the question>
Why I ask: <one line>
My suggestion: <a suggested answer based on what you read, in one or two lines>
Reply "yes" to accept the suggestion, or tell me what to change.

3. Then stop and wait for my reply. Do not send the next question before I have answered. If you have a tool that shows multiple-choice questions, do not use it, ask in plain text so that I can answer "yes".
4. Ask between 7 and 8 questions in total (n is the number you choose). Cover, in this order: what this repository is, the stack, the AWS Region and who uses it; the exact commands to install, run, test, build and deploy; the testing rules, and what "done" means, which is the most important answer; the architecture decisions that already exist, and which source wins when two of them disagree; security, meaning secrets, what must never be logged, and what needs a person to approve; the code style that no tool enforces yet, and the git workflow; the boundaries, meaning what an agent must never do and the safe alternative for each; and the pointers, meaning which file to read before which kind of task.
5. If my answer is vague, ask one follow-up in the same format, numbered "Follow-up to question <k>", that makes it checkable, for example "How would a reviewer see that in a pull request?". Do not accept "be careful" or "follow best practices".
6. Do not write any file and do not show a draft until I have answered every question.

After the last answer, draft AGENTS.md in the repository root: plain Markdown, well under 80 lines, with one paragraph first (what this repository is), then the sections Setup commands, Testing, What done means, Architecture, Security, Code style, Git workflow, Boundaries, and Pointers. In Boundaries and Security, every "Never" is followed by a "Do instead" line with the safe alternative. Pointers say when to read what ("Before you change X, read Y"). Link to files, never paste their content.

Check every line with four questions, and delete the lines that fail: Could a reviewer catch the agent breaking it? Does every Never have a Do instead? Did a real mistake or a decision put it here? Is the file still short? Leave out anything a linter already enforces, any procedure with steps (that is a skill), and any copy of an ADR (point to it).

Show me the draft and wait. Write the file only after I say "write it".
```

If your answers were weak, compare with the reference and take what is better:
`harness/reference/AGENTS.md`. You can copy it as it is: `cp harness/reference/AGENTS.md AGENTS.md`.

### 0c. Check that your agent really reads it
```
Without opening any file, tell me which rules from AGENTS.md apply if I ask you to add a new route to the catalogue API.
```
If the answer does not mention your rules, your tool is not loading `AGENTS.md`. Start the next prompts with "Read AGENTS.md first." Claude Code needs version 2.1.277 or later to read `AGENTS.md` on its own.

Expected result
- [ ] Your agent asked you one question at a time, 7 to 8 in total, each with a reason and a suggested answer.
- [ ] `AGENTS.md` exists in the repository root and is well under 80 lines.
- [ ] It has "What done means" and "Boundaries" sections, and every Never in them has a "Do instead" line you could check in a pull request.
- [ ] Your agent can quote rules from it without opening the file.

---

## Step 1. The catalogue API (30 min)

Two agents work on this step. A **test author** writes the tests from the acceptance criteria without ever seeing the code. Then your **main agent** (the one from step 0) writes the code until those tests pass. The agent that writes the code cannot grade its own work, because the tests were not written by it.

### 1a. The test author writes the tests (5 min)
Open a second, fresh session of your tool in this repository: a new terminal tab with `claude` or `codex`, or a new agent chat in Cursor. Do not reuse the session where you did step 0. Paste:

```
You are the test author for the catalogue API. A different agent will write the code later. You never write or change application code, and you never look at it.

Read AGENTS.md, contracts/catalogue.openapi.yaml, contracts/catalogue.seed.json and contracts/acceptance/catalogue-api.md. Do not read anything under apps/catalogue-api/src/ or under templates/. The real service does not exist yet, and your tests must come from the criteria, not from code.

Write two files in apps/catalogue-api/test/. Use only node:test and node:assert, no other package.
1. acceptance.test.js: one test for each criterion AC-1 to AC-10. Start every test name with its id, for example "AC-3 sorts the items by name".
2. unit.test.js: at least 8 additional unit tests for the cases the criteria leave open. Start their names with "UNIT". Use the ideas in the acceptance file and add your own.

Follow the "Test seam" section of the acceptance file exactly. Set the environment variables first, then load the app with a dynamic `await import("../src/app.js")`. Pass a fake clients.dynamo and use app.inject. Build the fake data from contracts/catalogue.seed.json.

Rules:
- Test what a caller can see: status codes, bodies, and the calls made to the fake. Do not test how the code is organised.
- Every assertion must be able to fail. A test must not pass when the service is missing or does nothing. Never skip a test or mark it todo.
- The service is an ES module package ("type": "module"). Write the tests as ES modules: `import test from "node:test"` and `export` for anything you share, never `require`, `module.exports`, `exports.`, `__dirname` or `__filename`. Read the seed file with `fs.readFileSync(new URL("../../../contracts/catalogue.seed.json", import.meta.url))`. When you finish, run `grep -nE "require\(|module\.exports|exports\.|__dirname|__filename" test/*.js`. It must print nothing.
- Do not edit any file outside apps/catalogue-api/test/. Do not install packages.
- You cannot run the tests yet, because the service does not exist. Check the syntax with `node --check` on both files.

Finish with a table: for each criterion, the id and the name of the test that covers it. List any criterion you could not turn into a test, with the reason.
```

Check the table it printed, then close this session. Do not ask it for code. Commit the tests, so that they are fixed from now on:
```
git add -A && git commit -m "step 1: tests"
```

### 1b. Your main agent builds the service (25 min)
Go back to your main session and paste:

```
Read AGENTS.md and skills/create-api-service/SKILL.md, then follow the skill.

Task: replace the hello world in apps/catalogue-api with a real catalogue service that passes the tests in apps/catalogue-api/test/.
- The tests and contracts/acceptance/catalogue-api.md are the specification. Read them first. Never edit, delete, skip or weaken a test that is already there. You may add more test files. If you think a test is wrong, stop and tell me why.
- Contract: contracts/catalogue.openapi.yaml. Routes GET /api/catalogue and GET /api/catalogue/{id}, plus GET /health.
- Data: the DynamoDB table named in the CATALOGUE_TABLE environment variable, with the key attribute id. GET /api/catalogue returns { "items": [...] } sorted by name. Use the AWS SDK for JavaScript v3 document client, created in src/clients.js.
- A missing id returns 404 with { "error": "not found" }. An id that does not match the pattern in the contract returns 400.
- Do not call AWS in tests. Do not change anything in infra/ or templates/.

When you think you are done:
1. Run `make verify`.
2. If it fails, read the report, fix the cause in the code, and run it again. Repeat up to 3 times. Never change a test and never switch a check off.
3. When it passes, deploy with `make deploy SERVICE=catalogue-api`, run `make smoke`, and show me the last `make verify` report and what the smoke test reported.
```

Expected result
- [ ] The acceptance and unit tests were committed before the code existed (`git log --oneline` shows "step 1: tests" first).
- [ ] `make verify` exits 0 and shows `PASS  tests: apps/catalogue-api` and `PASS  tests are unchanged`.
- [ ] `make smoke` reports 5 items from the real service.
- [ ] The site shows 5 trip cards, and the filter buttons work.
- [ ] `<site_url>/api/catalogue/dolomites-ski` returns one item, and an unknown id returns 404.
- [ ] `templates/` and `infra/` have no changes (`git status`).

Fast finishers: ask your agent to add a `tripType` query parameter (`/api/catalogue?tripType=ski`). It must update the contract and the acceptance file first, then the test author writes the tests (a new fresh session), then the code.

---

## Step 2. The chat service (50 min)

Same two agents as in step 1.

### 2a. The test author writes the tests (7 min)
Open a new, fresh session again (not the session of step 1a, not your main one). Paste:

```
You are the test author for the chat service. A different agent will write the code later. You never write or change application code, and you never look at it.

Read AGENTS.md, contracts/ws-chat.schema.json, contracts/catalogue.seed.json and contracts/acceptance/chat-service.md. Do not read anything under apps/chat-service/src/, apps/catalogue-api/src/ or templates/. Your tests must come from the criteria, not from code.

Write two files in apps/chat-service/test/. Use node:test, node:assert and the ws package as the WebSocket client, nothing else.
1. acceptance.test.js: one test for each criterion AC-1 to AC-15. Start every test name with its id, for example "AC-8 answers busy while a message is running".
2. unit.test.js: at least 8 additional unit tests for the cases the criteria leave open. Start their names with "UNIT". Use the ideas in the acceptance file and add your own.

Follow the "Test seam" section of the acceptance file exactly. Set the environment variables first, then load the app with a dynamic `await import("../src/app.js")`. Pass a fake clients.bedrock whose stream has the shape described there. Put a small helper in test/helpers.js (a fake stream, a fake that waits until you release it, a function that connects and collects frames) and use it in both files.

Rules:
- Test what a caller can see: the frames the client receives, the close codes, and the requests the fake receives. Do not test how the code is organised.
- Every assertion must be able to fail. A test must not pass when the service is missing or does nothing. Never skip a test or mark it todo.
- Every test closes its sockets and the app, so that the test run ends by itself. Every wait has a timeout of at most 2 seconds, so that a missing frame fails the test instead of hanging it.
- The service is an ES module package ("type": "module"). Write every file as an ES module: `import test from "node:test"`, `import WebSocket from "ws"`, and `export` for anything you share between files (helpers.js), never `require`, `module.exports`, `exports.`, `__dirname` or `__filename`. Read the seed file with `fs.readFileSync(new URL("../../../contracts/catalogue.seed.json", import.meta.url))`. When you finish, run `grep -nE "require\(|module\.exports|exports\.|__dirname|__filename" test/*.js`. It must print nothing.
- Do not edit any file outside apps/chat-service/test/. Do not install packages. Your tests need the ws package, so tell the builder to add it as a dev dependency by listing it at the end of your answer.
- You cannot run the tests yet, because the service does not exist. Check the syntax with `node --check` on every file.

Finish with a table: for each criterion, the id and the name of the test that covers it. List any criterion you could not turn into a test, with the reason.
```

Check the table it printed, then close this session. Commit the tests:
```
git add -A && git commit -m "step 2: tests"
```

### 2b. Your main agent builds the service (43 min)
Go back to your main session and paste:

```
Read AGENTS.md and skills/create-api-service/SKILL.md, including references/websocket.md, then follow the skill.

Task: create apps/chat-service, a WebSocket service that streams answers from Claude on Amazon Bedrock, and that passes the tests in apps/chat-service/test/.
- The tests and contracts/acceptance/chat-service.md are the specification. Read them first. Never edit, delete, skip or weaken a test that is already there. You may add more test files. Install the dev dependencies the tests import. If you think a test is wrong, stop and tell me why.
- Contract: contracts/ws-chat.schema.json. Route /ws/chat on port 3001, plus GET /health.
- Model: call ConverseStreamCommand from @aws-sdk/client-bedrock-runtime. Read the model id from BEDROCK_MODEL_ID, the Region from AWS_REGION, the extra request fields from MODEL_REQUEST_FIELDS (a JSON string, parse it once at startup and pass it as additionalModelRequestFields) and the token limit from MAX_TOKENS (pass it as maxTokens). Never hard-code a model id, an effort value or a token limit. Forward only text deltas to the client and ignore reasoning blocks.
- System prompt in src/prompt.js: you are the Atlas Briefings assistant. Write a trip briefing of at most 120 words for the destinations in contracts/catalogue.seed.json, covering when to go, what to pack and one tip. If asked about anything else, say politely that you only help with these trips.
- Keep the last 10 turns per connection in memory. Store nothing.
- Do not call AWS in tests. Do not change infra/ or apps/catalogue-api.

Then create apps/chat-service/AGENTS.md with only the rules that apply to this service: the protocol, how Bedrock is called, and what must never be logged. Show me that file and wait before writing it.

When the AGENTS.md is written, or when you think the code is done:
1. Run `make verify`.
2. If it fails, read the report, fix the cause in the code, and run it again. Repeat up to 3 times. Never change a test and never switch a check off.
3. When it passes and the image builds, deploy with `make deploy SERVICE=chat-service`, open the site, ask the assistant about one of the trips, and show me the last `make verify` report.
```

If your `apps/chat-service/AGENTS.md` came out weak, compare it with `harness/reference/chat-service/AGENTS.md`.

Expected result
- [ ] The tests were committed before the code existed (`git log --oneline` shows "step 2: tests").
- [ ] `make verify` exits 0 and shows `PASS  tests: apps/chat-service` and `PASS  tests are unchanged`.
- [ ] On the site, the chat status turns to "Ready" and an answer streams in word by word.
- [ ] A question about something other than travel gets a polite refusal.
- [ ] `apps/chat-service/AGENTS.md` exists, and the root `AGENTS.md` is unchanged.
- [ ] Your agent did not log user text (search the code for `log` calls and check).

Fast finishers: ask your agent to explain where the reasoning effort for your model comes from, and what you would change to make the assistant answer faster.

---

## Step 3. Quality gates (25 min)

Stop after 25 minutes even if you are not finished. The point is to see how each tool is set up, not to fix everything.

```
Read AGENTS.md. We are adding three quick quality checks. Keep every setup small and fast. Do not run terraform apply. Do not edit any file in a test/ folder: if a tool reports a problem in one, list it for me and leave it.

1. ESLint: add a root package.json with eslint as a dev dependency, and a flat config (eslint.config.js) that applies the recommended rules to apps/ and templates/. Add a "lint" script. Run it and fix real problems only.
2. TFLint: add .tflint.hcl with the AWS ruleset plugin. Run `tflint --init`, then tflint for infra/. Fix only what is clearly wrong and show me the rest.
3. Checkov: run `checkov -d infra --framework terraform --compact` (use uvx or pipx if it is not installed). Do not fix everything. Group the failed checks by theme and show me the groups. Propose 3 findings that are cheap and worth fixing now, and propose which others to skip, with a one-sentence reason for each skip. Wait for my answer before you change anything.

After I answer: fix the 3 findings in infra/, write the skips to .checkov.yaml with the reason as a comment on each one, and run `terraform plan` to show me what would change. Do not apply.

Finally, add a make target called lint that runs the three tools, and add the commands plus the line "A change is done when make verify exits 0" to AGENTS.md. Then run `make verify`, fix what it reports in the code or in infra/ (never in a test, and never switch a check off without asking me), and show me the last report.
```

Expected result
- [ ] `make lint` runs ESLint, TFLint and Checkov and exits cleanly.
- [ ] `make verify` exits 0. A tool that is not installed on your laptop shows `SKIP`, and a skip is not a pass: tell your facilitator.
- [ ] `.checkov.yaml` lists the skipped checks, each with a written reason.
- [ ] `terraform plan` shows only the 3 changes you approved.
- [ ] `AGENTS.md` mentions `make verify`.

Think before you answer your agent: a fix is only a fix if it does not break how you work. Check each proposal against `scripts/deploy.sh`.

---

## Step 3b. Make the gate automatic (15 min)

Until now `make verify` ran because you or your agent remembered to run it. In this step it becomes automatic: it runs when your agent says it is finished, and before every commit. You also add the rules from your `AGENTS.md` that a script can check, so the gate catches more than tests and linters.

### 3b-1. A separate agent writes the guardrails (5 min)

Open a new session of your tool, so that the agent has not seen your code, and paste this:

```
Read AGENTS.md, its Security section and its Boundaries section. Decide what to check from those rules, not from the code: do not read src/ or infra/ to choose checks (you may run the script against them). Do not change any file except scripts/guardrails.sh.

Write scripts/guardrails.sh: a bash script (it must work with the bash 3.2 that ships with macOS) that checks, by reading files with grep and git only, every rule in those two sections that a script can check. Skip rules that cannot be checked by reading files, for example "Never run terraform apply", and list the skipped ones at the end of your answer.

Each check prints "FAIL <what is wrong>", then "AGENTS.md: <the rule, copied>", then "Do instead: <the action from the rule>", then up to 8 matching lines. The script runs every check, prints "guardrails: PASS" or "guardrails: FAIL", and exits 1 if any check failed. It reads files and changes nothing. It finishes in under 5 seconds. Keep each pattern narrow so that today's code passes: a check that fails on good code is worse than no check.

Then prove it. Run the script: it must pass. For each check, make a temporary violation by hand (do not commit it), show me the script failing with that message, undo the violation, and show it passing again.
```

Expected result
- [ ] `scripts/guardrails.sh` exists and prints `guardrails: PASS` on your code.
- [ ] For each check you saw it fail on a planted violation and pass again after you undid it.
- [ ] `make verify` now lists a `guardrails` line that is PASS.
- [ ] Your main agent never edits this file. If a check is wrong, you decide.

### 3b-2. Run it at the end of every session (5 min)

Go back to your main session and paste this:

```
Read AGENTS.md. We are making the quality gate automatic. Do not change infra/, do not run terraform apply, and do not edit scripts/guardrails.sh or any file in a test/ folder.

1. Git hook: create .githooks/pre-commit (bash, executable). It changes to the repository root, runs `make verify`, and if that fails prints "Commit blocked. Fix what make verify reports, then commit again. Never use --no-verify." and exits 1. Then run `git config core.hooksPath .githooks`.
2. End-of-turn hook: scripts/agent-stop-gate.sh is already in the repository. Read it, do not change it. Register it as the Stop (end of turn) hook of the coding tool you are, in a file of this repository and not in my user settings:
   - Claude Code: .claude/settings.json, event Stop, command "$CLAUDE_PROJECT_DIR"/scripts/agent-stop-gate.sh claude
   - Cursor: .cursor/hooks.json, event stop, command scripts/agent-stop-gate.sh cursor
   - Codex: .codex/hooks.json, event Stop, command "$(git rev-parse --show-toplevel)/scripts/agent-stop-gate.sh" codex
   Tell me which tool you are and which file you wrote. If the tool needs me to trust or approve the hook (Codex asks for this in /hooks), tell me exactly what to do.
3. In AGENTS.md add, under Setup commands, the line "`make verify` also runs by itself when an agent finishes a turn and before every commit", and under Git workflow the rule "Never commit with --no-verify. Do instead: fix what make verify reports."
4. Run `make verify` and show me the result. Then commit with the message "step 3b".
```

Expected result
- [ ] `.githooks/pre-commit` exists and `git config core.hooksPath` prints `.githooks`.
- [ ] A hook file for your tool exists, and your agent told you what to approve, if anything.
- [ ] `make verify` exits 0 and `step 3b` is committed.

If your agent gets the hook file wrong, copy the one for your tool from "Hook files" at the end of this file.

### 3b-3. Watch it work (5 min)

1. Plant a violation by hand, outside your agent. In a terminal, run `printf 'export const key = "AKIA%s";\n' IOSFODNN7EXAMPLE > apps/catalogue-api/src/demo.js`. It builds a fake AWS key, the example key from the AWS documentation, while the command runs, so the key itself is not stored in this book. If your `guardrails.sh` has no check for credentials, pick another violation that it does check.
2. Ask your main agent for a small, unrelated change:
   ```
   Add a one-line comment above the health route that says what it returns.
   ```
3. When the agent says it is finished, do not type anything. Your tool should run the gate, show the failure to the agent, and the agent should remove the violation and run the gate again. Read what it did.
4. Run the `printf` command again, then `git add -A && git commit -m "should fail"`. The commit must be refused. Then remove the file and unstage it: `rm apps/catalogue-api/src/demo.js && git reset`.

Expected result
- [ ] You saw the gate run without asking for it, and the agent fixed the cause by itself.
- [ ] The commit with the violation was refused.
- [ ] You can say which of your own `AGENTS.md` rules are now checked by a script and which are still only text.

If nothing ran, run `scripts/agent-stop-gate.sh claude < /dev/null` by hand. If it prints a line of JSON, the script is fine and the registration is the problem. In Claude Code and Codex, `/hooks` lists the registered hooks. In Codex a new or changed hook does not run until you trust it there. Tell your facilitator if you are stuck for 5 minutes. A gate that is not wired is still useful: the pre-commit hook and `make verify` work without it.

---

## Step 4. Something broke (30 min)

### Setup (once, 5 min)
You need AWS CLI 2.32 or newer, `uv`, and an active session (`aws login`, then `aws sts get-caller-identity`). Then connect the AWS MCP server to your tool. It runs as a small local proxy that signs requests with your own credentials. The `--read-only` flag blocks any change.

Claude Code:
```
claude mcp add-json aws-mcp --scope user '{"command":"uvx","args":["mcp-proxy-for-aws@latest","https://aws-mcp.us-east-1.api.aws/mcp","--metadata","AWS_REGION=eu-west-1","--read-only"]}'
```

Cursor: add to `.cursor/mcp.json` in this repository (do not commit it)
```
{
  "mcpServers": {
    "aws-mcp": {
      "command": "uvx",
      "args": ["mcp-proxy-for-aws@latest", "https://aws-mcp.us-east-1.api.aws/mcp", "--metadata", "AWS_REGION=eu-west-1", "--read-only"]
    }
  }
}
```

Codex: add to `~/.codex/config.toml`
```
[mcp_servers.aws_mcp]
command = "uvx"
args = ["mcp-proxy-for-aws@latest", "https://aws-mcp.us-east-1.api.aws/mcp", "--metadata", "AWS_REGION=eu-west-1", "--read-only"]
```

Restart your tool, then check:
```
List the tools you get from the AWS MCP server, in one line each.
```

### 4a. Your teammate pushed a change
```
make teammate-change
```
Wait for it to finish, open the site, and ask the assistant a question.

### 4b. Investigate like an on-call engineer
```
The assistant on my site stopped answering after a change was applied to the AWS account. Use the AWS MCP server to find out why. Work like an on-call engineer:
1. Look at the chat-service log group in CloudWatch for the last 15 minutes and report the errors you find, with timestamps.
2. Check the ECS service and the target health for chat-service.
3. Check the Bedrock side: what the chat task role is allowed to do, and whether the model is reachable.
Tell me what is broken, the evidence for it (quote the log line or the API result), and what you would change. Do not change anything.
```

### 4c. Fix it with a human in the loop
```
Propose the smallest fix. Show me the exact change, either a Terraform diff or a command. Do not apply it.
```
Apply the fix yourself, then ask the assistant a question again and run:
```
make smoke
make verify
```

If you are stuck for 10 minutes, ask for help. As a last resort run `make revert-change`.

Expected result
- [ ] Your agent found the error in the CloudWatch logs and quoted it.
- [ ] Your agent explained the cause in one sentence, with the evidence.
- [ ] The assistant answers again after you applied the fix.
- [ ] You can say why the problem did not show up on the site itself.

---

## Step 5. How Bedrock behaves (10 min)

1. Open the `dashboard_url` from `make outputs`. Ask the assistant 3 questions of different length and watch the Bedrock widgets move. Those widgets are shared: they move when anyone in the account calls that model, not only you.
2. Then give this prompt to your agent (replace `FELLOW_PREFIX` with the `name_prefix` from `make outputs`):

```
Use the AWS MCP server. Read only. Do not delete or change Bedrock invocation logging or any log group.

In the shared CloudWatch log group /bedrock/atlas/invocations, find the entries for my last 3 questions to the assistant. Filter so you only see my calls: identity.arn must contain "FELLOW_PREFIX-chat-task". Use a Logs Insights query or filter log events, whichever the server allows.

For each entry tell me the input tokens, the output tokens, the latency, and whether the model used reasoning. Then explain in plain words what each number means for cost and for speed. Show me the command or query you used.
```

Expected result
- [ ] You can name, for one of your questions, how many tokens went in and out and how long it took.
- [ ] You can say what changes if the reasoning effort goes from medium to low (or, on a model without that setting, what controls how long it thinks).

Optional: if your model profile is a Claude one, change `effort` to "low" in `infra/model-profiles.json`, run `make apply` and `make deploy SERVICE=chat-service`, ask the same question again, and compare the latency in the dashboard.

---

## When you are done
Keep the stack until the end of the day. To remove everything and stop all charges, run `make destroy`.

---

## Using a checkpoint

A checkpoint is a working copy of the repository at the end of a step. Your facilitator releases it, so wait for the announcement. Your own work is safe: this procedure keeps it on its own branch.

1. Save what you have, even if it is broken:
   ```
   git add -A && git commit -m "my step N attempt"
   ```
2. Download the released checkpoint and switch to it on a new branch (replace N):
   ```
   git fetch --tags
   git switch -c checkpoint-N-work checkpoint-N
   ```
   If git says the tag does not exist, it has not been released yet. If git says files would be overwritten, you skipped step 1.
3. Deploy the step you skipped:
   - checkpoint-1: `make deploy SERVICE=catalogue-api`, then `make verify`
   - checkpoint-2: `make deploy SERVICE=chat-service` (and `make deploy-frontend` if your facilitator says so), then `make verify`
   - checkpoint-3: nothing to deploy. Run `git config core.hooksPath .githooks`, then `make verify`. In Codex, open `/hooks` and trust the hook. This checkpoint includes steps 3 and 3b.
4. Continue from the next step on this branch. Your Terraform state is not in git, so it is still there and `make apply` keeps working. To look at your own attempt later: `git switch main`.

---

## Hook files

Use these only if your agent could not write the hook for your tool. Put the file at the path shown, in the root of the repository, and save it.

`.claude/settings.json` (Claude Code):
```
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/scripts/agent-stop-gate.sh claude", "timeout": 300 }
        ]
      }
    ]
  }
}
```

`.cursor/hooks.json` (Cursor):
```
{
  "version": 1,
  "hooks": {
    "stop": [
      { "command": "scripts/agent-stop-gate.sh cursor" }
    ]
  }
}
```

`.codex/hooks.json` (Codex). After saving it, open `/hooks` in Codex and trust it:
```
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "\"$(git rev-parse --show-toplevel)/scripts/agent-stop-gate.sh\" codex",
            "timeout": 300
          }
        ]
      }
    ]
  }
}
```

`.githooks/pre-commit` (all tools), then run `chmod +x .githooks/pre-commit` and `git config core.hooksPath .githooks`:
```
#!/usr/bin/env bash
cd "$(git rev-parse --show-toplevel)" || exit 1
if ! make verify; then
  echo "Commit blocked. Fix what make verify reports, then commit again."
  echo "Never use --no-verify. If a test or a check looks wrong, stop and tell the person."
  exit 1
fi
```
