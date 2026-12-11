# Resources created by hand

The assignment requires every cloud resource to be created with Terraform, except
those listed and justified here.

| Cloud | Resource | Created | Why by hand |
|---|---|---|---|
| GCP | Project `foto-album-f8ixg`, linked to the billing account, with the required APIs enabled | 2026-12-11, gcloud | Terraform's remote state bucket and the CI/CD identity live in this project, so it must exist before Terraform runs. |
| GCP | Budget `monthly-5-usd` (TRY 250 ≈ USD 5/month; alerts at 50%, 90%, 100% actual and 100% forecasted, sent to billing admins) | 2026-12-11, gcloud | Required on every account before building anything. The billing account's currency is TRY. |
| AWS | Budget `monthly-5-usd` on account 174685924025 (free plan, region eu-north-1; USD 5/month; email alerts at 80% actual and 100% forecasted) | 2026-12-11, AWS CLI | The assignment requires a budget alert on every account **before** building anything, i.e. before the Terraform state backend and CI/CD exist. |
