# 0002. CloudFront is the only public entry and reaches an internal load balancer through a VPC origin

## Status
Accepted, 6 December 2026.

## Context
Visitors need one HTTPS address that serves the static site, the catalogue API and the chat WebSocket. The load balancer and the tasks are private (ADR 0001), so something public must sit in front of them. The same address should serve all three so the browser makes only same-origin calls and the frontend needs no configuration.

We considered 3 other options:
- A public Application Load Balancer, with CloudFront sending a secret header that the load balancer checks. It works, but the load balancer is reachable from the internet and the secret must be created, rotated and kept out of logs.
- API Gateway as the public entry, with a VPC link to the load balancer. This is a good fit for REST traffic, but the chat service is a WebSocket server that we run ourselves (ADR 0004), and we want one entry point for static files, REST and WebSocket.
- Separate public addresses for the site and for the API. This adds CORS configuration and a second address to explain, for no benefit in a demo.

## Decision
One CloudFront distribution is the only public entry point. The default behavior serves the private S3 bucket through origin access control. The behaviors `/api/*` and `/ws/*` forward to an internal Application Load Balancer in the private subnets through a CloudFront VPC origin, with caching disabled and all viewer headers forwarded so that WebSocket upgrades work. The load balancer routes `/api/*` to the catalogue service and `/ws/*` to the chat service, and answers 404 to everything else.

The VPC has an internet gateway attached, because CloudFront requires one on a VPC that holds a VPC origin. The AWS documentation says it only marks the VPC as able to receive internet traffic and that no routes to it are needed, so no subnet routes to it.

## Consequences
- The load balancer has no public address, and nothing can reach it except through the distribution.
- A VPC origin takes up to 15 minutes to deploy, so the first `make apply` takes 15 to 20 minutes. The workshop schedule uses that time for the talks.
- The internal load balancer listens on HTTP port 80 inside the VPC, and TLS ends at CloudFront. A scanner will flag the missing TLS on the internal hop. This is a deliberate trade-off for a demo.
- CloudFront account verification can block a brand new account with the error "Your account must be verified before you can add new CloudFront resources". Resolving it needs an AWS Support case, and we cannot fix it from Terraform.
- WebSocket support through a CloudFront VPC origin is recent. We should test a full chat session through the distribution before the workshop.
- The load balancer idle timeout applies to quiet WebSocket connections, so the chat service sends a ping every 30 seconds.

## Pattern
Routing in CloudFront (in `infra/cloudfront.tf`):
```hcl
ordered_cache_behavior {
  path_pattern             = "/ws/*"
  target_origin_id         = "alb"
  viewer_protocol_policy   = "https-only"
  allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
  cached_methods           = ["GET", "HEAD"]
  cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
  origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
}
```

## Anti-pattern
```hcl
resource "aws_lb" "app" {
  internal = false      # rejected: the load balancer must stay private
}
```
A frontend that calls an absolute API address (`fetch("https://api.example.com/...")`) is also rejected. Calls are always relative: `fetch("/api/catalogue")`.

## AI usage notes
- When you add a service, add a listener rule and a target group on the existing load balancer. Do not add a new public entry point.
- Frontend code calls `/api/...` and `/ws/...` only, with relative addresses.
- If a change needs a custom domain, a WAF or TLS on the internal hop, stop and propose a new ADR.

## Metadata
- Related ADRs: 0001, 0004
- Related docs: `spec/prd/PRD-02-platform.md`, requirements 7 to 9 and 20 to 22; CloudFront documentation "Restrict access with VPC origins"
- Code: `infra/cloudfront.tf`, `infra/alb.tf`, `apps/frontend/api.js`, `apps/frontend/chat.js`
