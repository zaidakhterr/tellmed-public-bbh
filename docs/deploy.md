# Deploying

One container serves everything: the Hono server answers `/api` and serves the built web app on the
same port. The `Dockerfile` builds it on Node 24 slim, runs as a non-root user and puts no `.env`
inside; keys come from the environment at run time. It sets `NODE_ENV=production` (cookies become
`Secure`, so the site must be reached over HTTPS), `HOST=0.0.0.0` and `PORT=8080`.

Two ways to run it:

1. [One container behind a Cloudflare Tunnel](#one-container-behind-a-cloudflare-tunnel): what the
   live demo runs.
2. [Cloud Run](#cloud-run-untested): planned first, never run. The commands are kept as an
   untested option.

Either way, set up the [database](#database) first.

## Database

Run migrate and seed from a checkout with the production `DATABASE_URL` in `.env` (and no
`DB_SCHEMA`, so they use `public`). Migrate is safe to repeat; seed writes the fictional `demo`
clinic and is safe to repeat too, but skip it once real clinics exist.

```sh
pnpm db:migrate
pnpm db:seed   # demo data only
```

## Variables

| Variable                                            | Secret? | Notes                                                                                                             |
| --------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                      | yes     | managed Postgres URL with `sslmode=require`                                                                       |
| `GEMINI_API_KEY`                                    | yes     | conversation and report                                                                                           |
| `GRADIUM_API_KEY`                                   | yes     | voice; the browser only gets short-lived tokens                                                                   |
| `VONAGE_API_KEY`                                    | yes     | optional; texts the sign-in link (only the switch below shows it)                                                 |
| `VONAGE_API_SECRET`                                 | yes     | optional, goes with the key                                                                                       |
| `AIKIDO_TOKEN`                                      | yes     | optional; adds dashboard reporting to the Zen firewall                                                            |
| `AIKIDO_BLOCK`                                      | no      | `true`: Zen blocks attacks (without it or the token Zen is off)                                                   |
| `PUBLIC_ORIGIN`                                     | no      | the public `https:` address, e.g. `https://tellmed.example`; else no SMS                                          |
| `CLIENT_ADDRESS_HEADER`                             | no      | `CF-Connecting-IP` behind Cloudflare, for the rate limits; unset: socket                                          |
| `DATABASE_CA_CERT`                                  | no      | the database's CA (PEM, one line or a path); needed for a provider with its own CA, as production always verifies |
| `DATABASE_TLS_INSECURE`                             | no      | Not accepted in production: the server stops at start when it is `true`                                           |
| `DEMO_ACCOUNTS`                                     | no      | `true` only for a public demo: the Demo button signs in with no password                                          |
| `SIGNIN_LINK_ON_SCREEN`                             | no      | Does not count in production: the link is never shown there, only texted                                          |
| `DB_SCHEMA`                                         | no      | leave unset for `public`                                                                                          |
| `GEMINI_MODEL*`, `GRADIUM_VOICE_ID*`, `VONAGE_FROM` | no      | only to override the defaults                                                                                     |

`HOST` and `NODE_ENV` come from the image. Leave `PORT` to the image too (8080); on Cloud Run it is
set by the platform.

## One container behind a Cloudflare Tunnel

This is how the live demo runs: the image as one Docker container on a Linux machine, listening
on that machine's loopback address only, and `cloudflared` carrying a public hostname to it. The
tunnel dials out, so the machine needs no open port and no certificate; Cloudflare ends HTTPS.

Steps 1 to 3 (build, environment file, container, health check) and the ingress check in step 4
were run while this page was written, with a throwaway image tag and container name, `--rm` in
place of `--restart unless-stopped`, and a test port. The `cloudflared` commands that
sign in, create a tunnel and add a DNS record are the usual ones for a locally managed tunnel,
with placeholders; they and the update routine at the end were not run again for this page.

Replace every `<…>`: `<HOST_PORT>` is a free port on the machine, `<HOSTNAME>` the public name
(for example `tellmed.example.org`) in a zone your Cloudflare account holds.

### 1. Build the image

```sh
docker build -t tellmed:prod .
```

On an Apple Silicon Mac that builds for a Linux server, add `--platform linux/amd64`.

### 2. Write the environment file

Docker's `--env-file` passes quotes through as part of the value, which breaks `DATABASE_URL`, and
the image already sets its own port and address. So make a copy of `.env` without comments, empty
lines, surrounding quotes and the three local-only variables:

```sh
grep -v -E '^(#|$|PORT=|HOST=|WEB_PORT=)' .env \
  | sed -E "s/^([A-Za-z_]+)=([\"'])(.*)\2\$/\1=\3/" > .env.production
chmod 600 .env.production
```

`.env.production` is ignored by git and by the Docker build. Check that it holds what the public
site should have: no `DB_SCHEMA` unless you mean it, `AIKIDO_BLOCK=true`, and `DEMO_ACCOUNTS=true`
only for a demo.

### 3. Run the container

```sh
docker run -d --init --name tellmed --restart unless-stopped \
  -p 127.0.0.1:<HOST_PORT>:8080 --env-file .env.production tellmed:prod

curl -s http://127.0.0.1:<HOST_PORT>/api/health   # every configured partner shows true
```

`127.0.0.1:` in `-p` keeps the port off the network; only the tunnel reaches it.

### 4. Create the tunnel

```sh
cloudflared tunnel login                          # opens a browser; pick the zone
cloudflared tunnel create tellmed                 # prints the tunnel id, writes <TUNNEL_ID>.json
cloudflared tunnel route dns tellmed <HOSTNAME>   # adds the DNS record for the hostname
```

Write a config file for it, for example `cloudflared.yml`:

```yaml
tunnel: <TUNNEL_ID>
credentials-file: <path to>/<TUNNEL_ID>.json

ingress:
  - hostname: <HOSTNAME>
    service: http://127.0.0.1:<HOST_PORT>
  - service: http_status:404
```

Check the rules, then run it:

```sh
cloudflared tunnel --config cloudflared.yml ingress validate
cloudflared tunnel --config cloudflared.yml run
```

Keep `cloudflared` running under whatever keeps services up on the machine (a systemd unit, for
example). Then check the public side:

```sh
curl -s https://<HOSTNAME>/api/health
```

and open `https://<HOSTNAME>/` for the patient side and `https://<HOSTNAME>/clinic` for staff.

### Updating

```sh
git pull
docker build -t tellmed:prod .
docker stop tellmed && docker rm tellmed
docker run -d --init --name tellmed --restart unless-stopped \
  -p 127.0.0.1:<HOST_PORT>:8080 --env-file .env.production tellmed:prod
```

The site is down for the few seconds between `stop` and `run`. Run `pnpm db:migrate` first when the
update adds a migration. The tunnel stays as it is.

## Cloud Run (untested)

> **Not run.** These are the commands planned before the tunnel was chosen. The image is the same
> one; nothing has been deployed to Cloud Run. Correct this section the first time it runs.

Cloud Run serves HTTPS itself. Region: `europe-west3` (Frankfurt).

### Before the first deploy

Install the Google Cloud CLI and sign in, then pick your project. Replace every `<…>` below.

```sh
gcloud auth login
gcloud config set project <PROJECT_ID>
gcloud config set run/region europe-west3

gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com cloudbuild.googleapis.com

# One Docker repository for the images.
gcloud artifacts repositories create tellmed --repository-format=docker --location=europe-west3
gcloud auth configure-docker europe-west3-docker.pkg.dev
```

### Secrets

Keys go into Secret Manager, never into the image or the command line history. Create each one
once from a file or stdin (the values are in your local `.env`). `PORT` is set by Cloud Run
itself: never pass it as a variable (use `--port`).

```sh
for name in DATABASE_URL GEMINI_API_KEY GRADIUM_API_KEY; do
  printf 'value of %s: ' "$name"; read -rs value; echo
  printf '%s' "$value" | gcloud secrets create "$name" --data-file=-
done

# Let the service's runtime account read them (default compute account shown).
PROJECT_NUMBER=$(gcloud projects describe <PROJECT_ID> --format='value(projectNumber)')
for name in DATABASE_URL GEMINI_API_KEY GRADIUM_API_KEY; do
  gcloud secrets add-iam-policy-binding "$name" \
    --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
    --role=roles/secretmanager.secretAccessor
done
```

### Build, push, deploy

```sh
IMAGE=europe-west3-docker.pkg.dev/<PROJECT_ID>/tellmed/app:$(git rev-parse --short HEAD)

# Either build in Cloud Build (no local Docker needed)…
gcloud builds submit --tag "$IMAGE" .
# …or build locally and push (on an Apple Silicon Mac add --platform linux/amd64).
docker build -t "$IMAGE" . && docker push "$IMAGE"

gcloud run deploy tellmed \
  --image "$IMAGE" \
  --region europe-west3 \
  --port 8080 \
  --allow-unauthenticated \
  --no-cpu-throttling \
  --min-instances 1 \
  --set-env-vars AIKIDO_BLOCK=true \
  --set-secrets DATABASE_URL=DATABASE_URL:latest,GEMINI_API_KEY=GEMINI_API_KEY:latest,GRADIUM_API_KEY=GRADIUM_API_KEY:latest
```

- `--no-cpu-throttling`: the report is written after the finish request has answered; with the
  default throttling the CPU stops between requests and the report may never be written.
- `--min-instances 1`: no cold start during a demo. Drop it to pay nothing while idle. Keep the
  service at one instance: each intake's turns are ordered by a lock inside the process.
- Add `VONAGE_API_KEY`, `VONAGE_API_SECRET` and `AIKIDO_TOKEN` to `--set-secrets` once they exist.

The command prints the service URL (`https://tellmed-<hash>.europe-west3.run.app`). Check it:

```sh
curl -s https://<SERVICE_URL>/api/health   # every configured partner shows true
```

Then open `<SERVICE_URL>/c/demo` for the patient side and `<SERVICE_URL>/clinic` for staff.
