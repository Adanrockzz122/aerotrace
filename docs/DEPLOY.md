# Putting the demo online

Nothing is online yet. Limits below were read from the providers' own pages on 23 December 2026.
Check them again before you start.

| Option | Cost | Language model | Notes |
|---|---|---|---|
| **S. Cloudflare Pages, homepage and demo only** | Free, no card | Recorded runs in the browser | Recommended first step. Fast, always on, no server, database or login to attack. |
| **A. Google Cloud Run + Neon** | Free within the monthly allowance. Needs a payment card on file. | Recorded runs | Always reachable. The first visit after a quiet period is slow. |
| **B. Your laptop + Cloudflare quick tunnel** | Free, no account | Live | Works only while the laptop is on. The address changes every time. Good for an interview. |

**S is enough for a link in an application.** A and B add the working app behind a login.

Hugging Face Spaces was the first idea. Its documentation now says that a new Docker Space needs a
paid plan, so it was dropped. Render's free service has 512 MB of memory, less than the
models need.

- Cloud Run, instance-based billing: 240,000 vCPU-seconds and 450,000 GiB-seconds free per month in
  the US regions. With 1 vCPU and 2 GiB, memory runs out first, after about 62 hours of running time
  per month. ([pricing](https://cloud.google.com/run/pricing))
- Neon free plan: 1 GB per project and 100 compute-hours per month, with pgvector.
  ([pricing](https://neon.com/pricing))

- Cloudflare Pages free plan: 500 builds a month, 20,000 files per site and 25 MiB per file
  ([limits](https://developers.cloudflare.com/pages/platform/limits/)). Static requests and bandwidth are
  listed as unlimited ([product page](https://pages.cloudflare.com/)). This site has about 25 files and 1.4 MB.

## Option S: the homepage and demo as a static site

The build contains the homepage, `/demo` and a 404 page. It makes no request to any server except for its own files.
A test checks this.

```bash
cd frontend
npm ci
SITE_URL=https://YOUR_PROJECT.pages.dev npm run build:site   # writes dist-site/
node scripts/serve-site.mjs                                  # look at it: http://127.0.0.1:4173
```

`SITE_URL` is needed because social previews must have a complete image address. In PowerShell, write
`$env:SITE_URL="https://YOUR_PROJECT.pages.dev"; npm run build:site`.

Upload it by hand, without giving Cloudflare access to the repository:

1. Create a free Cloudflare account.
2. Open **Workers & Pages**, create a Pages project with **Direct Upload**, and choose the project name.
3. Drop the folder `frontend/dist-site` on the page and deploy.
4. Open `https://YOUR_PROJECT.pages.dev` and `/demo`, on a phone too.

The security headers are in `dist-site/_headers`, which Cloudflare reads by itself.

**The code link** on the page only works for visitors once the GitHub repository is public.

**Undo:** delete the project in its settings.

## Try the production build first

The same image runs locally and online.

```bash
docker compose up --build        # http://localhost:8000
```

The container runs with `AEROTRACE_LOW_MEMORY=true`. Its measured peak memory is in
[LIMITS.md](LIMITS.md) and stays below the 2 GiB of option A.

Set `AEROTRACE_LLM_MODE=recorded` in `.env` to see exactly what visitors of option A will see.

## Option A: Cloud Run and Neon

1. Create a Neon project (PostgreSQL 18). Copy the connection string and change its start from
   `postgresql://` to `postgresql+psycopg://`.
2. Create a Google Cloud project, turn on billing, and **create a budget alert at the lowest amount**.
   An alert sends an email. It does not stop charges.
3. Install the `gcloud` command and run, from the repository folder after `aerotrace build`:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create aerotrace --repository-format=docker --location=us-central1
gcloud auth configure-docker us-central1-docker.pkg.dev

docker build -f docker/Dockerfile -t us-central1-docker.pkg.dev/YOUR_PROJECT/aerotrace/app:1 .
docker push us-central1-docker.pkg.dev/YOUR_PROJECT/aerotrace/app:1
```

4. In Secret Manager create `aerotrace-db` (the Neon address), `aerotrace-key` (48 random
   characters) and `aerotrace-demo` (the password for demo visitors). Give the service account of
   Cloud Run the role "Secret Manager Secret Accessor".
5. Deploy:

```bash
gcloud run deploy aerotrace --image us-central1-docker.pkg.dev/YOUR_PROJECT/aerotrace/app:1 \
  --region us-central1 --allow-unauthenticated --cpu 1 --memory 2Gi --no-cpu-throttling \
  --min-instances 0 --max-instances 1 \
  --set-env-vars AEROTRACE_ENV=production,AEROTRACE_LLM_MODE=recorded,AEROTRACE_BEHIND_PROXY=true \
  --set-secrets AEROTRACE_DATABASE_URL=aerotrace-db:latest,AEROTRACE_SECRET_KEY=aerotrace-key:latest,AEROTRACE_DEMO_PASSWORD=aerotrace-demo:latest
```

`--no-cpu-throttling` is needed because photos are analysed in the background. `--max-instances 1`
limits both cost and the number of workers.

Stored images also cost money above 0.5 GB in Artifact Registry. Delete old versions.

**Undo:** `gcloud run services delete aerotrace --region us-central1`, then delete the Neon project.

**Expect it to be slow.** The same container limited to 1 CPU and 2 GiB on the laptop analysed
4.0 photos per minute, with a peak of 1.16 GiB (`reports/load_test_1cpu.json`). A cloud CPU
can be slower still. This was not tested on Cloud Run itself.

**Known limit:** uploaded photos live on the instance's temporary disk and disappear when it stops.
The case, measurements and audit log stay in the database.

## Option B: from this laptop

```bash
docker compose up --build
cloudflared tunnel --url http://localhost:8000
```

`cloudflared` prints a public address. Anyone with the address reaches the login page, so use a
strong demo password and stop the command afterwards.

## Before going public

- MVTec AD photos are licensed for non-commercial use. Keep the credit in the footer and do not use
  the demo commercially.
- Uploads from visitors are stored. The Inspect page asks people not to upload private photos.
