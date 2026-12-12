output "state_bucket" {
  value = google_storage_bucket.terraform_state.name
}

output "gcp_project_id" {
  value = var.project_id
}

output "gcp_region" {
  value = var.gcp_region
}

output "aws_region" {
  value = var.aws_region
}

output "aws_account_id" {
  value = var.aws_account_id
}

output "api_service_account_email" {
  value = google_service_account.api.email
}

output "api_service_account_unique_id" {
  value = google_service_account.api.unique_id
}

output "builder_service_account_email" {
  value = google_service_account.builder.email
}

output "github_deployer_service_account" {
  value = google_service_account.deployer.email
}

output "github_workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "github_aws_role_arn" {
  value = aws_iam_role.github_deployer.arn
}

output "entra_tenant_id" {
  value = var.entra_tenant_id
}

output "entra_client_id" {
  value = azuread_application.dolabim.client_id
}

output "entra_api_scope" {
  value = "api://${azuread_application.dolabim.client_id}/access_as_user"
}

output "firebase_site_id" {
  value = local.site_id
}


output "site_origins" {
  value = local.site_origins
}

output "local_site_origin" {
  value = var.local_site_origin
}

output "ga_measurement_id" {
  value = data.google_firebase_web_app_config.site.measurement_id
}
