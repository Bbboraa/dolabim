resource "google_artifact_registry_repository" "api" {
  repository_id = local.name
  location      = local.bootstrap.gcp_region
  format        = "DOCKER"
  description   = "Dolabım API images"

  cleanup_policy_dry_run = false

  cleanup_policies {
    id     = "keep-latest-3"
    action = "KEEP"
    most_recent_versions {
      keep_count = 3
    }
  }

  cleanup_policies {
    id     = "delete-older"
    action = "DELETE"
    condition {
      older_than = "86400s"
    }
  }
}

resource "google_firestore_database" "default" {
  name                    = "(default)"
  location_id             = local.bootstrap.gcp_region
  type                    = "FIRESTORE_NATIVE"
  concurrency_mode        = "OPTIMISTIC"
  delete_protection_state = "DELETE_PROTECTION_DISABLED"
  deletion_policy         = "DELETE"
}

resource "google_secret_manager_secret" "callback" {
  secret_id = "dolabim-callback-hmac"

  replication {
    auto {}
  }

  labels = {
    project = "dolabim"
  }
}

resource "google_secret_manager_secret_version" "callback" {
  secret      = google_secret_manager_secret.callback.id
  secret_data = random_password.callback_secret.result
}

resource "google_secret_manager_secret_iam_member" "api_reads_callback" {
  secret_id = google_secret_manager_secret.callback.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${local.bootstrap.api_service_account_email}"
}

resource "google_cloud_run_v2_service" "api" {
  name                = "${local.name}-api"
  location            = local.bootstrap.gcp_region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = false

  template {
    service_account                  = local.bootstrap.api_service_account_email
    max_instance_request_concurrency = 80
    timeout                          = "30s"

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      image = var.api_image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = local.bootstrap.gcp_project_id
      }
      env {
        name  = "ENTRA_TENANT_ID"
        value = local.bootstrap.entra_tenant_id
      }
      env {
        name  = "ENTRA_CLIENT_ID"
        value = local.bootstrap.entra_client_id
      }
      env {
        name  = "ALLOWED_ORIGINS"
        value = join(",", local.allowed_origin)
      }
      env {
        name  = "S3_BUCKET"
        value = aws_s3_bucket.wardrobe.bucket
      }
      env {
        name  = "AWS_REGION"
        value = local.bootstrap.aws_region
      }
      env {
        name  = "AWS_ROLE_ARN"
        value = aws_iam_role.cloud_run.arn
      }
      env {
        name  = "AWS_TOKEN_AUDIENCE"
        value = local.token_audience
      }
      env {
        name  = "WEATHER_CITY"
        value = var.weather_city
      }
      env {
        name  = "WEATHER_LATITUDE"
        value = tostring(var.weather_latitude)
      }
      env {
        name  = "WEATHER_LONGITUDE"
        value = tostring(var.weather_longitude)
      }
      env {
        name = "CALLBACK_HMAC_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.callback.secret_id
            version = "latest"
          }
        }
      }

      startup_probe {
        http_get {
          path = "/health"
        }
        period_seconds    = 3
        failure_threshold = 10
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.api_reads_callback,
    google_secret_manager_secret_version.callback,
    google_firestore_database.default,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "public" {
  name     = google_cloud_run_v2_service.api.name
  location = google_cloud_run_v2_service.api.location
  role     = "roles/run.invoker"
  member   = "allUsers"
}
