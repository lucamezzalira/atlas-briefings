.PHONY: help init plan configure preflight prefix-check service-roles enable-bedrock-logging apply outputs deploy deploy-frontend smoke verify teammate-change revert-change destroy

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-18s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

init: ## Download Terraform providers
	terraform -chdir=infra init

plan: ## Show what Terraform would change
	scripts/prefix-check.sh
	terraform -chdir=infra plan

configure: ## Write infra/terraform.tfvars interactively
	scripts/configure.sh

preflight: ## Check tools, AWS login, Region and model access
	scripts/preflight.sh

prefix-check: ## Verify fellow id and that the prefix is free in the account
	scripts/prefix-check.sh

service-roles: ## Facilitator: create service-linked roles before fellows apply
	scripts/precreate-service-roles.sh

enable-bedrock-logging: ## Facilitator: enable shared Bedrock invocation logging
	scripts/enable-bedrock-invocation-logging.sh

apply: ## Ask for your fellow id if needed, then create or update the platform and enable the model
	scripts/configure.sh --if-needed
	terraform -chdir=infra init
	scripts/prefix-check.sh
	terraform -chdir=infra apply $(if $(MODEL_PROFILE),-var model_profile=$(MODEL_PROFILE),)
	scripts/enable-bedrock.sh

outputs: ## Print the Terraform outputs, one per line
	terraform -chdir=infra output

deploy: ## Build and deploy one service. Usage: make deploy SERVICE=catalogue-api
	@if [ -z "$(SERVICE)" ]; then echo "Missing SERVICE. Use: make deploy SERVICE=catalogue-api"; exit 1; fi
	@case "$(SERVICE)" in catalogue-api|chat-service) ;; *) echo "SERVICE must be catalogue-api or chat-service"; exit 1 ;; esac
	scripts/deploy.sh "$(SERVICE)"

deploy-frontend: ## Upload the static site and refresh CloudFront
	scripts/deploy-frontend.sh

smoke: ## Check the deployed site
	scripts/smoke.sh

verify: ## Run the tests of every service and the quality checks that are configured
	./scripts/verify.sh

teammate-change: ## Apply the change from your teammate
	@terraform -chdir=infra apply -auto-approve -no-color -var release_channel=canary > /tmp/atlas-teammate-change.log 2>&1 \
		&& echo "Applied the change from your teammate." \
		|| { echo "The change failed. Log: /tmp/atlas-teammate-change.log"; exit 1; }

revert-change: ## Revert the change from your teammate
	@terraform -chdir=infra apply -auto-approve -no-color -var release_channel=stable > /tmp/atlas-revert-change.log 2>&1 \
		&& echo "Reverted." \
		|| { echo "The revert failed. Log: /tmp/atlas-revert-change.log"; exit 1; }

destroy: ## Empty the site bucket and image repositories, then destroy the stack
	scripts/empty-for-destroy.sh
	terraform -chdir=infra destroy
