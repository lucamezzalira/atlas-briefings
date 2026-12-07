data "aws_iam_policy_document" "ecs_tasks" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "execution" {
  name               = "${var.name_prefix}-ecs-execution"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks.json
}

resource "aws_iam_role_policy_attachment" "execution" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "catalogue" {
  name               = "${var.name_prefix}-catalogue-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks.json
}

data "aws_iam_policy_document" "catalogue" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:Scan",
      "dynamodb:Query",
    ]
    resources = [aws_dynamodb_table.catalogue.arn]
  }
}

resource "aws_iam_role_policy" "catalogue" {
  name   = "${var.name_prefix}-catalogue-task"
  role   = aws_iam_role.catalogue.id
  policy = data.aws_iam_policy_document.catalogue.json
}

locals {
  chat_bedrock_actions = var.release_channel == "stable" ? [
    "bedrock:InvokeModel",
    "bedrock:InvokeModelWithResponseStream",
  ] : ["bedrock:InvokeModel"]
}

data "aws_iam_policy_document" "chat" {
  statement {
    sid       = "InferenceProfileAccess"
    actions   = local.chat_bedrock_actions
    resources = [local.inference_profile_arn]

    dynamic "condition" {
      for_each = local.profile.global ? [1] : []
      content {
        test     = "StringEquals"
        variable = "aws:RequestedRegion"
        values   = [var.region]
      }
    }
  }

  dynamic "statement" {
    for_each = local.profile.global ? [] : [1]
    content {
      sid       = "FoundationModelAccess"
      actions   = local.chat_bedrock_actions
      resources = ["arn:aws:bedrock:*::foundation-model/${local.profile.base_model_id}"]

      condition {
        test     = "StringEquals"
        variable = "bedrock:InferenceProfileArn"
        values   = [local.inference_profile_arn]
      }
    }
  }

  dynamic "statement" {
    for_each = local.profile.global ? [1] : []
    content {
      sid       = "SourceRegionFoundationModel"
      actions   = local.chat_bedrock_actions
      resources = ["arn:aws:bedrock:${var.region}::foundation-model/${local.profile.base_model_id}"]

      condition {
        test     = "StringEquals"
        variable = "aws:RequestedRegion"
        values   = [var.region]
      }

      condition {
        test     = "StringEquals"
        variable = "bedrock:InferenceProfileArn"
        values   = [local.inference_profile_arn]
      }
    }
  }

  dynamic "statement" {
    for_each = local.profile.global ? [1] : []
    content {
      sid       = "GlobalFoundationModel"
      actions   = local.chat_bedrock_actions
      resources = ["arn:aws:bedrock:::foundation-model/${local.profile.base_model_id}"]

      condition {
        test     = "StringEquals"
        variable = "aws:RequestedRegion"
        values   = ["unspecified"]
      }

      condition {
        test     = "StringEquals"
        variable = "bedrock:InferenceProfileArn"
        values   = [local.inference_profile_arn]
      }
    }
  }
}

resource "aws_iam_role" "chat" {
  name               = "${var.name_prefix}-chat-task"
  assume_role_policy = data.aws_iam_policy_document.ecs_tasks.json
}

resource "aws_iam_role_policy" "chat" {
  name   = "${var.name_prefix}-chat-task"
  role   = aws_iam_role.chat.id
  policy = data.aws_iam_policy_document.chat.json
}

data "aws_iam_policy_document" "bedrock_logging_assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["bedrock.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }

    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:bedrock:${var.region}:${data.aws_caller_identity.current.account_id}:*"]
    }
  }
}

resource "aws_iam_role" "bedrock_logging" {
  count              = var.enable_bedrock_invocation_logging ? 1 : 0
  name               = "${var.name_prefix}-bedrock-logging"
  assume_role_policy = data.aws_iam_policy_document.bedrock_logging_assume.json
}

data "aws_iam_policy_document" "bedrock_logging" {
  statement {
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = ["${aws_cloudwatch_log_group.bedrock.arn}:log-stream:aws/bedrock/modelinvocations"]
  }
}

resource "aws_iam_role_policy" "bedrock_logging" {
  count  = var.enable_bedrock_invocation_logging ? 1 : 0
  name   = "${var.name_prefix}-bedrock-logging"
  role   = aws_iam_role.bedrock_logging[0].id
  policy = data.aws_iam_policy_document.bedrock_logging.json
}
