resource "random_uuid" "access_as_user_scope" {}

resource "azuread_application" "dolabim" {
  display_name     = "Dolabım"
  sign_in_audience = "AzureADMyOrg"

  api {
    requested_access_token_version = 2

    oauth2_permission_scope {
      id                         = random_uuid.access_as_user_scope.result
      value                      = "access_as_user"
      type                       = "User"
      enabled                    = true
      admin_consent_display_name = "Dolabım API erişimi"
      admin_consent_description  = "Uygulamanın, oturum açan kullanıcı adına Dolabım API'sini çağırmasına izin verir."
      user_consent_display_name  = "Dolabım hesabına erişim"
      user_consent_description   = "Dolabım'ın senin adına kıyafetlerini ve kombinlerini yönetmesine izin verir."
    }
  }

  single_page_application {
    redirect_uris = [for origin in concat(local.site_origins, [var.local_site_origin]) : "${origin}/"]
  }

  required_resource_access {
    resource_app_id = "00000003-0000-0000-c000-000000000000"

    resource_access {
      id   = "e1fe6dd8-ba31-4d61-89e7-88639da4683d"
      type = "Scope"
    }
  }

  lifecycle {
    ignore_changes = [identifier_uris]
  }
}

resource "azuread_application_identifier_uri" "dolabim" {
  application_id = azuread_application.dolabim.id
  identifier_uri = "api://${azuread_application.dolabim.client_id}"
}

resource "azuread_application_pre_authorized" "spa_to_api" {
  application_id       = azuread_application.dolabim.id
  authorized_client_id = azuread_application.dolabim.client_id
  permission_ids       = [random_uuid.access_as_user_scope.result]
}

resource "azuread_application_pre_authorized" "azure_cli_to_api" {
  application_id       = azuread_application.dolabim.id
  authorized_client_id = "04b07795-8ddb-461a-bbee-02f9e1bf7b46"
  permission_ids       = [random_uuid.access_as_user_scope.result]
}

resource "azuread_service_principal" "dolabim" {
  client_id = azuread_application.dolabim.client_id
}
