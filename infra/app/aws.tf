resource "aws_s3_bucket" "wardrobe" {
  bucket        = "${local.name}-wardrobe-${local.bootstrap.aws_account_id}"
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "wardrobe" {
  bucket                  = aws_s3_bucket.wardrobe.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "wardrobe" {
  bucket = aws_s3_bucket.wardrobe.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "wardrobe" {
  bucket = aws_s3_bucket.wardrobe.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "wardrobe" {
  bucket = aws_s3_bucket.wardrobe.id

  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "wardrobe" {
  bucket = aws_s3_bucket.wardrobe.id

  cors_rule {
    allowed_methods = ["POST", "GET"]
    allowed_origins = local.allowed_origin
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 600
  }
}

data "aws_iam_policy_document" "deny_insecure_transport" {
  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.wardrobe.arn,
      "${aws_s3_bucket.wardrobe.arn}/*",
    ]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "wardrobe" {
  bucket = aws_s3_bucket.wardrobe.id
  policy = data.aws_iam_policy_document.deny_insecure_transport.json

  depends_on = [aws_s3_bucket_public_access_block.wardrobe]
}

resource "aws_ssm_parameter" "callback_secret" {
  name        = "/${local.name}/callback-hmac"
  description = "Shared secret that signs analyzer callbacks to the Dolabım API"
  type        = "SecureString"
  value       = random_password.callback_secret.result
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "analyzer" {
  name               = "${local.name}-app-analyzer"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

resource "aws_cloudwatch_log_group" "analyzer" {
  name              = "/aws/lambda/${local.name}-analyzer"
  retention_in_days = 7
}

data "aws_iam_policy_document" "analyzer" {
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.analyzer.arn}:*"]
  }

  statement {
    sid       = "ReadUploads"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.wardrobe.arn}/uploads/*"]
  }

  statement {
    sid       = "WriteThumbnails"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.wardrobe.arn}/thumbnails/*"]
  }

  statement {
    sid       = "ReadCallbackSecret"
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.callback_secret.arn]
  }
}

resource "aws_iam_role_policy" "analyzer" {
  name   = "${local.name}-analyzer"
  role   = aws_iam_role.analyzer.id
  policy = data.aws_iam_policy_document.analyzer.json
}

data "archive_file" "analyzer" {
  type        = "zip"
  source_dir  = var.lambda_package_dir
  output_path = "${path.module}/.build/analyzer.zip"
}

resource "aws_lambda_function" "analyzer" {
  function_name    = "${local.name}-analyzer"
  description      = "Makes a thumbnail and finds the dominant colours of an uploaded clothing photo"
  role             = aws_iam_role.analyzer.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "src/index.handler"
  filename         = data.archive_file.analyzer.output_path
  source_code_hash = data.archive_file.analyzer.output_base64sha256
  memory_size      = 1024
  timeout          = 30

  environment {
    variables = {
      API_URL                   = google_cloud_run_v2_service.api.uri
      CALLBACK_SECRET_PARAMETER = aws_ssm_parameter.callback_secret.name
      NODE_OPTIONS              = "--enable-source-maps"
    }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.analyzer.name
  }

  depends_on = [aws_iam_role_policy.analyzer]
}

resource "aws_lambda_permission" "s3_invokes_analyzer" {
  statement_id   = "AllowS3Invoke"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.analyzer.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = aws_s3_bucket.wardrobe.arn
  source_account = local.bootstrap.aws_account_id
}

resource "aws_s3_bucket_notification" "uploads" {
  bucket = aws_s3_bucket.wardrobe.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.analyzer.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
  }

  depends_on = [aws_lambda_permission.s3_invokes_analyzer]
}

data "aws_iam_policy_document" "cloud_run_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = ["accounts.google.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "accounts.google.com:aud"
      values   = [local.bootstrap.api_service_account_unique_id]
    }

    condition {
      test     = "StringEquals"
      variable = "accounts.google.com:sub"
      values   = [local.bootstrap.api_service_account_unique_id]
    }

    condition {
      test     = "StringEquals"
      variable = "accounts.google.com:oaud"
      values   = [local.token_audience]
    }
  }
}

resource "aws_iam_role" "cloud_run" {
  name                 = "${local.name}-app-cloudrun"
  assume_role_policy   = data.aws_iam_policy_document.cloud_run_trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "cloud_run" {
  statement {
    sid       = "PresignUploads"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.wardrobe.arn}/uploads/*"]
  }

  statement {
    sid     = "ReadAndDeleteImages"
    actions = ["s3:GetObject", "s3:DeleteObject"]
    resources = [
      "${aws_s3_bucket.wardrobe.arn}/uploads/*",
      "${aws_s3_bucket.wardrobe.arn}/thumbnails/*",
    ]
  }
}

resource "aws_iam_role_policy" "cloud_run" {
  name   = "${local.name}-cloudrun"
  role   = aws_iam_role.cloud_run.id
  policy = data.aws_iam_policy_document.cloud_run.json
}
