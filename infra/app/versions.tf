terraform {
  required_version = ">= 1.9"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
  }

  backend "gcs" {
    bucket = "foto-album-f8ixg-tfstate"
    prefix = "app"
  }
}

data "terraform_remote_state" "bootstrap" {
  backend = "gcs"

  config = {
    bucket = "foto-album-f8ixg-tfstate"
    prefix = "bootstrap"
  }
}

locals {
  bootstrap = data.terraform_remote_state.bootstrap.outputs
}

provider "google" {
  project = local.bootstrap.gcp_project_id
  region  = local.bootstrap.gcp_region
}

provider "aws" {
  region              = local.bootstrap.aws_region
  allowed_account_ids = [local.bootstrap.aws_account_id]

  default_tags {
    tags = {
      project    = "dolabim"
      managed-by = "terraform"
    }
  }
}
