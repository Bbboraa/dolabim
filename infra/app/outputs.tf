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

output "web_config" {
  value = {
    VITE_API_URL           = google_cloud_run_v2_service.api.uri
    VITE_ENTRA_TENANT_ID   = local.bootstrap.entra_tenant_id
    VITE_ENTRA_CLIENT_ID   = local.bootstrap.entra_client_id
    VITE_API_SCOPE         = local.bootstrap.entra_api_scope
    VITE_GA_MEASUREMENT_ID = local.bootstrap.ga_measurement_id
  }
}

output "firebase_site_id" {
  value = local.bootstrap.firebase_site_id
}

output "gcp_project_id" {
  value = local.bootstrap.gcp_project_id
}

output "gcp_region" {
  value = local.bootstrap.gcp_region
}
