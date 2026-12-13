# Dolabım

**Dolabım** ("my wardrobe" in Turkish) is a personal digital wardrobe and outfit assistant. You photograph your clothes and the app finds the colour of each piece. It then suggests an outfit for today from your own wardrobe, based on the current weather in Antalya and on which colours go together.

It is a multi-cloud term project. The site, API and database run on **Google Cloud**, photo storage and image analysis run on **AWS**, and sign-in uses **Microsoft Entra ID**.

| | |
|---|---|
| Live site | https://dolabim-4d79d5.web.app |
| API | https://dolabim-api-liaviwayiq-ew.a.run.app (`/health` is public, everything under `/api` needs an Entra token) |
| Demo video | https://youtu.be/HY7xjOSw1A0 |

## Features

- **Sign in with Microsoft.** The API checks each request's Entra ID token: its signature, issuer, audience and scope.
- **Add clothes with a photo.** The browser uploads the photo straight to a private S3 bucket. An AWS Lambda function then makes a thumbnail and finds up to three dominant colours. Colours from the edges of the photo are treated as background and skipped, so a navy jumper on a white wall comes out as "Lacivert" (navy), not white.
- **Turkish colour names.** Each colour is matched to the nearest of 24 Turkish colour names. The user can correct a wrong colour by hand.
- **"Bugün ne giysem?" (what should I wear today?).** The API reads the live weather from Open-Meteo, picks the season, and scores combinations of top, bottom and shoes using colour-harmony rules. When it is cold it adds outerwear.
- **Saved outfits and "worn today" tracking.**
- **Statistics:** colour and category distribution, the most-worn pieces and the never-worn ones.
- **Google Analytics 4** with custom events (see [Analytics](#analytics)).

## Architecture

```mermaid
flowchart TB
    user([User's browser])
    ga[Google Analytics 4]

    subgraph MS[Microsoft]
        entra[Entra ID<br/>app registration]
    end

    subgraph GCP[Google Cloud · europe-west1]
        hosting[Firebase Hosting<br/>static site]
        run[Cloud Run<br/>dolabim-api · Node.js]
        fs[(Firestore)]
        sm[Secret Manager<br/>HMAC key]
        ar[Artifact Registry<br/>API image]
    end

    subgraph AWS[AWS · eu-north-1]
        s3[(S3 bucket<br/>private)]
        lambda[Lambda<br/>dolabim-analyzer]
        ssm[SSM Parameter Store<br/>HMAC key]
    end

    meteo[Open-Meteo<br/>weather API]

    user -- "1 sign in" --> entra
    user -- "2 load site" --> hosting
    user -- "3 REST + Bearer token" --> run
    user -- "4 presigned POST upload" --> s3
    user -. events .-> ga
    run -- check token via JWKS --> entra
    run --> fs
    sm -- secret env var --> run
    ar -. image .-> run
    run -- weather --> meteo
    run -- "presigned URLs (STS web identity)" --> s3
    s3 -- "5 ObjectCreated uploads/" --> lambda
    ssm --> lambda
    lambda -- thumbnails/ --> s3
    lambda -- "6 HMAC-signed callback" --> run
```

### What happens when a photo is uploaded

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as Cloud Run API
    participant DB as Firestore
    participant S3 as S3
    participant L as Lambda
    participant SSM as SSM

    B->>API: POST /api/items
    API->>DB: item: processing
    API-->>B: presigned POST
    B->>S3: upload photo
    S3->>L: ObjectCreated
    L->>S3: read photo
    L->>L: thumbnail + colours
    L->>S3: write thumbnail
    L->>SSM: read HMAC key
    L->>API: signed callback
    API->>API: check signature
    API->>DB: item: ready + colours
    loop every 2 s
        B->>API: GET /api/items/{id}
    end
    API-->>B: colours + thumbnail URL
```

1. The browser sends the category, season and file type with the user's Entra token.
2. The API saves the item in Firestore under `users/{id}/items` with `status: processing`.
3. The API answers with a presigned POST that is valid for 5 minutes, fixes the key `uploads/{user}/{item}.{jpg,png,webp}` and the content type (JPEG, PNG or WEBP), and allows at most 10 MB.
4. The browser uploads the photo straight to the private bucket. The photo never passes through the API.
5. S3 sends an `ObjectCreated` event for the `uploads/` prefix and Lambda starts.
6. Lambda reads the photo and turns it the right way up from its EXIF data.
7. It makes a 300 px WEBP thumbnail. It takes the average colour of the photo's border as the background, groups the centre 60 % of the photo into five colour clusters with k-means, drops the clusters that are close to the background colour or cover less than 5 %, and keeps the largest three.
8. It writes the thumbnail to `thumbnails/{user}/{item}.webp`.
9. It reads the shared HMAC key from SSM Parameter Store (SecureString) and keeps it for later calls.
10. It posts the result to `/internal/processed` with an HMAC-SHA256 signature over a timestamp and the body. A 5xx answer is retried up to three times.
11. The API checks the signature and that the timestamp is at most 5 minutes from its own clock.
12. It names each colour with the nearest of 24 Turkish colour names and sets `status: ready`.
13. Meanwhile the browser asks for the item every 2 seconds while it is still processing.
14. It gets the colours and a presigned thumbnail URL that expires after 15 minutes.

If the file is over 10 MB or cannot be read as an image, Lambda sends `status: failed` with a Turkish error message instead, and the card shows that message.

### Why each cloud

| Need | Cloud | Reason |
|---|---|---|
| Static site | GCP (Firebase Hosting) | Free tier, global CDN and HTTPS with no setup. |
| API | GCP (Cloud Run) | Runs the container on demand and scales to zero, so it costs nothing when idle. |
| Database | GCP (Firestore) | Serverless document store, works well with per-user data (`users/{id}/items`), free daily quota. |
| Photo storage | AWS (S3) | Private bucket. Browser uploads go straight to S3 with presigned POST policies, so large files never pass through the API. |
| Event-driven processing | AWS (Lambda) | S3 `ObjectCreated` events invoke the function with no polling or queue. The function runs on arm64 (Graviton), which is cheaper. |
| Sign-in | Microsoft Entra ID | Required by the assignment. One app registration serves both the SPA and the API scope. |

## Security

- **No long-lived keys anywhere.**
  - **GitHub Actions** reaches GCP through Workload Identity Federation and AWS through an IAM OIDC provider.
  - **Cloud Run** reaches AWS by sending its Google-signed identity token to `sts:AssumeRoleWithWebIdentity`. The AWS role trusts only that one service account (`aud`, `sub`) and that one token audience.
- **Token check:** Every `/api` call needs an Entra ID v2 access token. The API checks the signature against Microsoft's JWKS, plus the issuer (this tenant only), the audience (the API's client id) and the scope `access_as_user`.
- **Per-user isolation:** Each user can only read and change documents under their own id. Tests cover this.
- **S3:**
  - Public access is fully blocked, and a bucket policy denies any request that does not use TLS.
  - Uploads must match a 5-minute presigned POST policy that fixes the key, the content type and a 10 MB limit.
  - Photos are only ever shown through presigned GET URLs that expire after 15 minutes.
- **Signed Lambda callback:** Lambda signs its result with HMAC-SHA256 over a timestamp and the body. The API rejects a bad signature and any timestamp more than 5 minutes away from its own clock. The shared key is random, created by Terraform, and stored in GCP Secret Manager and AWS SSM (SecureString); it is never in the repository.
- **Firestore rules** deny all direct client access. Only the API's service account can use the database.
- **CORS** on both the API and the bucket allows only the site's own origins.
- **Least privilege:** Each workload has its own service account or role with only the permissions it needs.

## Analytics

GA4 (measurement id `G-WVEKF4T8W3`) is loaded only when the id is set at build time. Custom events:

| Event | When | Parameters |
|---|---|---|
| `upload_item` | A photo was uploaded | `category`, `season`, `file_type`, `file_size_kb` |
| `generate_outfit` | An outfit was suggested | `temperature`, `weather`, `season`, `item_count`, `score`, `outerwear_added` |
| `save_outfit` | An outfit was saved | `item_count` |
| `correct_color` | The user fixed a colour by hand | `color` |
| `login` | Sign-in finished | `method` |

To see events live in **GA4 → Admin → DebugView**, add `?ga_debug` to the site URL.

## Repository layout

```
backend/              Express 5 API (Cloud Run), Dockerfile, tests
functions/analyzer/   S3-triggered Lambda: thumbnail + colour analysis (sharp), tests, packaging script
frontend/             Vite + vanilla JS site, MSAL sign-in, GA4, tests
infra/bootstrap/      Terraform: state bucket, CI identities (GCP WIF, AWS OIDC), service accounts, Entra app, Firebase
infra/app/            Terraform: S3, Lambda, SSM, IAM, Firestore + rules, Secret Manager, Artifact Registry, Cloud Run
.github/workflows/    CI (tests + terraform plan) and deploy pipelines
docs/                 Resources that had to be created by hand, with reasons; billing screenshots
firebase.json         Hosting config (SPA rewrite, cache and security headers)
```

### API

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness check (public) |
| GET | `/api/me` | Signed-in user |
| GET | `/api/palette` | The 24 Turkish colour names |
| GET | `/api/items` | List the wardrobe |
| POST | `/api/items` | Create an item, returns a presigned upload |
| GET / PATCH / DELETE | `/api/items/:id` | Read, edit (name, category, season, colour) or delete one item |
| POST | `/api/items/:id/worn` | Mark an item as worn today |
| GET | `/api/outfits/suggest` | Weather- and colour-aware outfit suggestion |
| GET / POST | `/api/outfits` | List or save outfits |
| DELETE | `/api/outfits/:id` | Delete a saved outfit |
| GET | `/api/stats` | Wardrobe statistics |
| POST | `/internal/processed` | Lambda callback (HMAC-signed, not for browsers) |

## Infrastructure as code

All cloud resources are Terraform. The few exceptions are listed in [docs/manual-resources.md](docs/manual-resources.md). The state lives in a versioned GCS bucket (`foto-album-f8ixg-tfstate`).

| Stack | Applied by | Contents |
|---|---|---|
| `infra/bootstrap` | An administrator, once, from a laptop | State bucket, GitHub OIDC for GCP and AWS, service accounts, Entra app registration, Firebase project, web app and hosting site |
| `infra/app` | GitHub Actions on every merge to `main` | Everything the app runs on |

The two stacks are separate because CI cannot create its own identity. The app stack reads the bootstrap outputs through `terraform_remote_state`.

## CI/CD

| Workflow | Trigger | Steps |
|---|---|---|
| `ci.yml` | Pull request to `main` | Unit tests for all three packages, frontend build, `terraform fmt -check`, `validate` and `plan` for `infra/app`. The plan summary is added to the run page. |
| `deploy.yml` | Push to `main` | Tests, then `terraform apply` (also ships new Lambda code), then build and push the API image and deploy it to Cloud Run with a smoke test, then build the site with the values from Terraform outputs and deploy it to Firebase Hosting. |

GitHub stores no secrets. Both workflows sign in through OIDC, and the identifiers they need (provider path, service account, role ARN) are public values written in the workflow files.

## Running locally

Requirements: Node.js 24. Run every command from the repository root.

```bash
npm --prefix backend ci && npm --prefix backend test
npm --prefix functions/analyzer ci && npm --prefix functions/analyzer test
npm --prefix frontend ci && npm --prefix frontend test
```

To run the site against the deployed API, copy `frontend/.env.example` to `frontend/.env.local` and fill in the values from `terraform -chdir=infra/app output web_config`. Then:

```bash
npm --prefix frontend run dev
```

The site opens on http://localhost:5173. This address is registered as a redirect URI in Entra.

## Deploying from scratch

### Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Node.js | 24 | Tests, building the site and packaging the Lambda |
| Terraform | 1.9 or later | Both stacks |
| Google Cloud CLI (`gcloud`) | current | Signing in to GCP for Terraform |
| AWS CLI | 2.32 or later (for `aws login`) | Signing in to AWS for Terraform |
| Azure CLI (`az`) | current | Signing in to Entra for Terraform |
| GitHub CLI (`gh`) | optional | Reading the repository IDs in step 2 |

The Firebase CLI is not installed separately; the deploy workflow runs it with `npx`.

### 1. Accounts and sign-in

1. Create a GCP project with billing, an AWS account and an Entra tenant. Add budget alerts (see `docs/manual-resources.md`).
2. Add Firebase to the GCP project once in the Firebase console. Accepting the Firebase terms can only be done by a person.
3. Sign in from the repository root:

```bash
gcloud auth login
gcloud auth application-default login
aws login --region eu-north-1
az login --allow-no-subscriptions
```

### 2. Values to change for another account

The values below are tied to this deployment. None of them is a secret, but they must point to your own accounts. Terraform backend blocks cannot use variables, so the state bucket name appears in three places.

| File | Setting | Set it to |
|---|---|---|
| `infra/bootstrap/variables.tf` | `project_id` | Your GCP project ID |
| `infra/bootstrap/variables.tf` | `aws_account_id` | Your AWS account ID |
| `infra/bootstrap/variables.tf` | `entra_tenant_id` | Your Entra tenant ID (`az account show --query tenantId -o tsv`) |
| `infra/bootstrap/variables.tf` | `github_repository` | `owner/name` of your repository |
| `infra/bootstrap/variables.tf` | `github_immutable_subject` | `owner@OWNER_ID/name@REPO_ID`; read the IDs with `gh api repos/OWNER/NAME --jq '.owner.id, .id'` |
| `infra/bootstrap/variables.tf` | `gcp_region`, `aws_region` | Change only if you use other regions |
| `infra/bootstrap/backend.tf` | `bucket` | `<project_id>-tfstate` |
| `infra/app/versions.tf` | `bucket` in `backend "gcs"` and in `terraform_remote_state` | `<project_id>-tfstate` |
| `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` | `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `AWS_ROLE_ARN` | Bootstrap outputs `github_workload_identity_provider`, `github_deployer_service_account`, `github_aws_role_arn` (after step 3) |
| `firebase.json` | `hosting.site` | Bootstrap output `firebase_site_id` (after step 3) |

### 3. Bootstrap stack and the state bucket

The bootstrap stack creates the bucket that stores Terraform state, so the bucket does not exist yet at the first `terraform init`. The first apply therefore uses local state and then moves it into the bucket:

```bash
mv infra/bootstrap/backend.tf infra/bootstrap/backend.tf.off
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap apply
mv infra/bootstrap/backend.tf.off infra/bootstrap/backend.tf
terraform -chdir=infra/bootstrap init -migrate-state
```

Answer `yes` when Terraform asks to copy the state to the bucket, then delete the local `infra/bootstrap/terraform.tfstate*` files. Later runs need only `terraform -chdir=infra/bootstrap apply`.

Print the values for the workflow files and `firebase.json`:

```bash
terraform -chdir=infra/bootstrap output
```

### 4. App stack

```bash
npm --prefix functions/analyzer ci
npm --prefix functions/analyzer run package
terraform -chdir=infra/app init
terraform -chdir=infra/app apply
```

The first apply runs Cloud Run with a placeholder image. The deploy workflow replaces it with the real API image.

### 5. First deploy

Commit the changed values and push to `main`. From then on the deploy workflow builds and ships the API image, the Lambda code and the site on every merge.

## Cost

Everything is sized to stay inside the free tiers. Cloud Run, Lambda and Firestore all scale to zero.

| Service | Free tier | Expected use during the term |
|---|---|---|
| Cloud Run | 2 M requests, 180k vCPU-s per month | A few thousand requests |
| Firestore | 50k reads, 20k writes per day, 1 GiB | Hundreds per day |
| Firebase Hosting | 10 GB storage, 360 MB/day transfer | Site is about 0.4 MB |
| Artifact Registry | 0.5 GB | Cleanup policy keeps the last 3 images |
| Secret Manager | 6 active secret versions | 1 |
| S3 | 5 GB, 20k GET, 2k PUT (free plan) | Under 100 MB |
| Lambda | 1 M requests, 400k GB-s per month | Under 1k invocations of about 1 s |
| SSM Parameter Store | Standard parameters are free | 1 |

**Estimated monthly cost: USD 0.** Budget alerts of about USD 5 per month are set on both clouds (AWS USD 5, GCP TRY 250).

Google Cloud billing report for December 2026 (TRY 0.00, free trial credit untouched):

![Google Cloud billing report](docs/images/gcp-billing.jpg)

AWS Cost Explorer for the account since it was opened (USD 0.00 total):

![AWS Cost Explorer](docs/images/aws-billing.jpg)

The same check for 1 to 12 December 2026 from the CLI, every service at USD 0:

```text
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-13 \
    --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
AWS Glue                            0
AWS Key Management Service          0
Amazon Simple Notification Service  0
Amazon Simple Queue Service         0
Amazon Simple Storage Service       0
Tax                                 0
```

## What I would improve

- **More varied outfits.** The same well-matching shoes come up again and again. Pieces suggested recently should get a small penalty.
- **Better weather rules.** Use the "feels like" temperature and add outerwear when it rains, not only below 15 °C.
- **The user's own city.** Let the user pick a city instead of the fixed Antalya setting.
- **Retries and alerts for the analyzer.** Send failed Lambda runs to a dead-letter queue and raise a CloudWatch alarm, so an item never stays in "processing".
- **Smarter colour detection.** Cut out the background before counting colours, so busy photos give better results.

## Contributions

This is a one-person project.

| Member | Work |
|---|---|
| Murat Bora Çakmak ([Bbboraa](https://github.com/Bbboraa)) | Everything: architecture, backend API, Lambda analyzer, web front end, Terraform, CI/CD, Entra ID and GA4 setup, testing, documentation and the demo video |

## Tear down

```bash
terraform -chdir=infra/app destroy
terraform -chdir=infra/bootstrap destroy
```

The state bucket `foto-album-f8ixg-tfstate` cannot be deleted by `terraform destroy` (it holds the state and has `force_destroy` turned off), so the bootstrap destroy ends with an error on that one resource. Remove the bucket by hand at the very end with `gcloud storage rm -r gs://foto-album-f8ixg-tfstate`. The Firebase default hosting site (`foto-album-f8ixg`) and the budgets are removed when the GCP project is deleted.
