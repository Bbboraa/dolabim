resource "google_firebase_project" "default" {
  provider = google-beta
  project  = var.project_id
}

resource "google_firebase_web_app" "site" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "Dolabım"
  deletion_policy = "DELETE"

  depends_on = [google_firebase_project.default]
}

resource "google_firebase_hosting_site" "site" {
  provider = google-beta
  project  = var.project_id
  site_id  = local.site_id
  app_id   = google_firebase_web_app.site.app_id

  depends_on = [google_project_service.extra_apis]
}

locals {
  site_id = "dolabim-${substr(md5(var.project_id), 0, 6)}"
  site_origins = [
    "https://${local.site_id}.web.app",
    "https://${local.site_id}.firebaseapp.com",
  ]
}

data "google_firebase_web_app_config" "site" {
  provider   = google-beta
  project    = var.project_id
  web_app_id = google_firebase_web_app.site.app_id
}
