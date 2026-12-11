terraform {
  backend "gcs" {
    bucket = "foto-album-f8ixg-tfstate"
    prefix = "bootstrap"
  }
}
