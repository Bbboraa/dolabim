locals {
  name           = "dolabim"
  allowed_origin = concat(local.bootstrap.site_origins, [local.bootstrap.local_site_origin])
  token_audience = "dolabim-api"
}

resource "random_password" "callback_secret" {
  length  = 48
  special = false
}
