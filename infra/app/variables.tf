variable "api_image" {
  description = "Container image used when the Cloud Run service is first created. Later deploys change the image outside Terraform."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}

variable "lambda_package_dir" {
  description = "Folder built by `npm run package` in functions/analyzer."
  type        = string
  default     = "../../functions/analyzer/dist"
}

variable "weather_city" {
  description = "City used for the weather-aware outfit suggestion."
  type        = string
  default     = "Antalya"
}

variable "weather_latitude" {
  type    = number
  default = 36.8969
}

variable "weather_longitude" {
  type    = number
  default = 30.7133
}
