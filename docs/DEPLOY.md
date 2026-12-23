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

**Online at https://aerotrace-inspect.pages.dev** since 23 December 2026, on the free plan of Cloudflare Pages.
It holds the homepage, `/demo` and a 404 page, and makes no request to any server except for its own files. A test
checks this.

**Why Pages:** Cloudflare recommends Workers for new projects. Pages is just as free, and its address does not
contain the name of the Cloudflare account.

### Redeploy

```bash
cd frontend
npm run deploy
```

This builds `dist-site/` and uploads it. The address comes from `homepage` in `frontend/package.json` and is used for
the social preview, the canonical links and the sitemap. The project name is in `frontend/wrangler.jsonc`. The first
time on a new computer, run `npm ci` and then sign in with only the rights that are needed:

```bash
npx wrangler@4.177.0 login --scopes account:read user:read workers_scripts:write pages:write
```

Look at the site before uploading it: `npm run build:site && node scripts/serve-site.mjs`, then open
http://127.0.0.1:4173.

### Check the live site

```bash
AEROTRACE_URL=https://aerotrace-inspect.pages.dev npx playwright test e2e/public.spec.ts
```

Add `PW_BROWSER=firefox` or `PW_BROWSER=webkit` in front for the other engines
(`npx playwright install firefox webkit` once).

### Roll back

Every deployment is kept. The quickest way is the dashboard: **Workers & Pages**, `aerotrace-inspect`, **Deployments**,
the menu of an older one, **Rollback to this deployment**. From the command line, build an older commit again:

```bash
npx wrangler@4.177.0 pages deployment list --project-name aerotrace-inspect   # shows the commit of each deployment
git switch --detach OLD_COMMIT && npm ci && npm run deploy
git switch main && npm ci
```

This works for commits from 23 December 2026 on, when `npm run deploy` was added.

**Take it offline:** `npx wrangler@4.177.0 pages project delete aerotrace-inspect`.

**Headers:** security and caching rules are written to `dist-site/_headers` by `frontend/scripts/prerender.mjs`.

**First setup only:** new projects are sent to Workers unless `--force` is given:
`npx wrangler@4.177.0 pages project create NAME --production-branch main --force`.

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
