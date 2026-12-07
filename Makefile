.PHONY: help init plan preflight apply outputs deploy deploy-frontend smoke verify lint teammate-change revert-change destroy

help: ## List the targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-18s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

init: ## Download Terraform providers
	terraform -chdir=infra init

plan: ## Show what Terraform would change
	terraform -chdir=infra plan

preflight: ## Check tools, AWS login, Region and model access
	scripts/preflight.sh

apply: ## Create or update the platform, then enable the model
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

lint: ## Run ESLint, TFLint and Checkov
	npm run lint
	tflint --config="$(CURDIR)/.tflint.hcl" --chdir=infra
	checkov -d infra --framework terraform --compact --config-file .checkov.yaml

teammate-change: ## Apply the change from your teammate
	@terraform -chdir=infra apply -auto-approve -no-color -var release_channel=canary > /tmp/atlas-teammate-change.log 2>&1 \
		&& echo "Applied the change from your teammate." \
		|| { echo "The change failed. Log: /tmp/atlas-teammate-change.log"; exit 1; }

revert-change: ## Revert the change from your teammate
	@terraform -chdir=infra apply -auto-approve -no-color -var release_channel=stable > /tmp/atlas-revert-change.log 2>&1 \
		&& echo "Reverted." \
		|| { echo "The revert failed. Log: /tmp/atlas-revert-change.log"; exit 1; }

destroy: ## Empty the site bucket and image repositories, then destroy the stack
	@bash -euo pipefail -c '\
	  if region=$$(terraform -chdir=infra output -raw region 2>/dev/null); then \
	    export AWS_REGION="$$region" AWS_DEFAULT_REGION="$$region"; \
	    if bucket=$$(terraform -chdir=infra output -raw frontend_bucket 2>/dev/null); then \
	      aws s3 rm "s3://$$bucket" --recursive --region "$$region"; \
	    fi; \
	    for key in catalogue_api_repository_url chat_service_repository_url; do \
	      url=$$(terraform -chdir=infra output -raw "$$key"); \
	      name=$${url##*/}; \
	      digests=$$(aws ecr list-images --region "$$region" --repository-name "$$name" --query "imageIds[].imageDigest" --output text); \
	      for digest in $$digests; do \
	        if [ -n "$$digest" ] && [ "$$digest" != "None" ]; then \
	          aws ecr batch-delete-image --region "$$region" --repository-name "$$name" --image-ids imageDigest="$$digest" >/dev/null; \
	        fi; \
	      done; \
	    done; \
	  fi'
	terraform -chdir=infra destroy
