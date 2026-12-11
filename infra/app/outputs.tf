output "api_url" {
  value = google_cloud_run_v2_service.api.uri
}

output "api_service_name" {
  value = google_cloud_run_v2_service.api.name
}

output "artifact_repository" {
  value = "${google_artifact_registry_repository.api.location}-docker.pkg.dev/${local.bootstrap.gcp_project_id}/${google_artifact_registry_repository.api.repository_id}"
}

output "wardrobe_bucket" {
  value = aws_s3_bucket.wardrobe.bucket
}

output "analyzer_function" {
  value = aws_lambda_function.analyzer.function_name
}

output "cloud_run_aws_role_arn" {
  value = aws_iam_role.cloud_run.arn
}
