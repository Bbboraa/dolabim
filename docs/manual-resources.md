# Resources created by hand

The assignment requires every cloud resource to be created with Terraform, except
those listed and justified here.

| Cloud | Resource | Created | Why by hand |
|---|---|---|---|
| GCP | Project `foto-album-f8ixg`, linked to the billing account, with the required APIs enabled | 2026-12-11, gcloud | Terraform's remote state bucket and the CI/CD identity live in this project, so it must exist before Terraform runs. |
| GCP | Budget `monthly-5-usd` (TRY 250 ≈ USD 5/month; alerts at 50%, 90%, 100% actual and 100% forecasted, sent to billing admins) | 2026-12-11, gcloud | Required on every account before building anything. The billing account's currency is TRY. |
| AWS | Budget `monthly-5-usd` on account 174685924025 (free plan, region eu-north-1; USD 5/month; email alerts at 80% actual and 100% forecasted) | 2026-12-11, AWS CLI | The assignment requires a budget alert on every account **before** building anything, i.e. before the Terraform state backend and CI/CD exist. |
| GCP | Bucket `foto-album-f8ixg_europe-west1_cloudbuild` | 2026-12-11, created automatically by `gcloud builds submit --default-buckets-behavior regional-user-owned-bucket` | Cloud Build stores the uploaded source there. It is a side effect of the build command, not an app resource. |
| GCP | Bootstrap stack `infra/bootstrap` applied from the laptop, not from CI | 2026-12-11, `terraform apply` | It creates the state bucket and the CI identities (GitHub OIDC on AWS and GCP) plus the Entra app, so CI cannot create it. The resources themselves are still Terraform-managed; only the first apply was manual. |
| GCP | Firebase added to the project, Google Analytics 4 property `569310785` linked (all Google data sharing off) | 2026-12-12, Firebase console | Adding Firebase to a project and creating the Analytics account need a person to accept the Firebase and Google Analytics terms. Terraform then imported `google_firebase_project` and created the web app and hosting site. |
| GCP | Default hosting site `foto-album-f8ixg` | 2026-12-12, created automatically by Firebase | Firebase creates a default site with the project; it cannot be deleted and is not used. The app is served from the Terraform-managed site `dolabim-4d79d5`. |
| GCP | Project display name changed to `Dolabim` | 2026-12-12, gcloud | The project id cannot be renamed; only the display name was updated to match the app. |
