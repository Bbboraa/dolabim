variable "project_id" {
  description = "Google Cloud project that holds the app and the Terraform state."
  type        = string
  default     = "foto-album-f8ixg"
}

variable "gcp_region" {
  description = "Google Cloud region for Cloud Run, Artifact Registry and the state bucket."
  type        = string
  default     = "europe-west1"
}

variable "aws_region" {
  description = "AWS region. The free plan account only allows eu-north-1."
  type        = string
  default     = "eu-north-1"
}

variable "aws_account_id" {
  description = "AWS account that Terraform is allowed to change."
  type        = string
  default     = "174685924025"
}

variable "entra_tenant_id" {
  description = "Microsoft Entra tenant used for sign-in."
  type        = string
  default     = "9c14f60f-44b7-43ef-9af9-fd89e5878d23"
}

variable "github_repository" {
  description = "GitHub repository (owner/name) allowed to deploy through OIDC."
  type        = string
  default     = "Bbboraa/dolabim"
}

variable "local_site_origin" {
  description = "Origin of the local development server for the front end."
  type        = string
  default     = "http://localhost:5173"
}

variable "github_immutable_subject" {
  description = "Repository part of the GitHub OIDC subject when the repository uses immutable subjects (owner@id/name@id)."
  type        = string
  default     = "Bbboraa@210423437/dolabim@1493329064"
}
