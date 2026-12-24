# Rezepte

Rezepte is a self-hosted recipe book for families and small groups. Save a recipe on your laptop, adjust the serving size on your phone, and check off ingredients and steps as you cook. The interface is in German.

Everyone you grant access to can view, edit, share, and delete recipes in the same collection. Each person has their own favorites and preferences.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/paranerd/rezepte)

## Features

- **Collect recipes** with photos, ingredients, instructions, preparation times, notes, and sources. Paste text or import Markdown, plain text, or JSON files.
- **Find a dish** by searching for a title or ingredient, filtering by category or tag, or browsing favorites.
- **Cook step by step** with a checklist and adjustable servings. Scaling updates the ingredient list. Quantities written into the instructions stay as entered.
- **Share a single recipe** through a read-only link you can revoke. You can optionally allow guests to open these links without signing in.
- **Export your recipes** as individual JSON files or a ZIP archive with one JSON file per recipe, including its photo.

## Choose a setup

| Setup                                                                 | What you need                                              | Where recipes and photos live             |
| --------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- |
| [Deploy from GitHub to Cloudflare](#deploy-from-github-to-cloudflare) | GitHub, a Cloudflare-managed domain, and Cloudflare Access | Cloudflare D1                             |
| [Self-host with Docker](#self-host-with-docker)                       | A server and an authenticating reverse proxy               | SQLite and image files in a Docker volume |
| [Try the local demo](#try-the-local-demo)                             | Node.js 24.12 or later and npm                             | A local demo directory                    |

The Vue frontend and Hono API run on the same hostname. GitHub Pages alone cannot run the API.

## Deploy from GitHub to Cloudflare

You can complete the entire setup in a browser. Cloudflare Workers Builds checks out the repository, installs dependencies, builds the frontend, and deploys the Worker. You do not need a local clone, Node.js, or GitHub Actions.

### 1. Set up Cloudflare Access

1. In [Cloudflare Zero Trust](https://one.dash.cloudflare.com/), create a **Self-hosted** Access application covering the entire hostname you plan to use, such as `recipes.example.com`. Add an **Allow** policy for the people who should have access.
2. Copy the application's **Application Audience (AUD) Tag** and your organization's **team domain**. The Worker uses both to validate the Access token on private API requests.

### 2. Deploy to Cloudflare

Use the [Deploy to Cloudflare](https://developers.cloudflare.com/workers/platform/deploy-buttons/) button on the public repository. If the badge is missing, append the public GitHub repository URL to `https://deploy.workers.cloudflare.com/?url=` and open the resulting URL in your browser.

1. Connect your GitHub account and choose names for your repository copy and Worker.
2. Let Cloudflare provision the D1 database for the `DB` binding. Cloudflare writes the database ID to your copy of `wrangler.jsonc`. The Worker creates its tables on the first API request.
3. Set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. If prompted for `TEAM_DOMAIN` and `AUD`, enter the values from step 1. Start the deployment.

### 3. Finish configuration in your copy

Open `wrangler.jsonc` in your new GitHub repository. The source template does not declare Access variables, so the setup page may skip them. Add any missing settings shown below using the GitHub web editor. Keep the generated Worker name and D1 binding intact.

```json
{
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "recipes.example.com", "custom_domain": true }],
  "vars": {
    "TEAM_DOMAIN": "https://your-team.cloudflareaccess.com",
    "AUD": "YOUR_APPLICATION_AUD"
  }
}
```

Merge these fields into the top-level object. Use the hostname protected in step 1, the team domain with `https://` and no trailing slash, and the application's AUD tag. Commit to the production branch to trigger a redeployment. Disable preview builds in the Worker’s build settings. Once the deployment finishes, [verify access](#verify-access).

### Alternative: connect an existing GitHub repository

If you want to deploy an existing repository without creating another copy, complete step 1, then create a D1 database in the [Cloudflare dashboard](https://dash.cloudflare.com/) and copy its ID.

#### Configure the Worker on GitHub

Use your own repository or fork this one. Open [wrangler.jsonc](wrangler.jsonc) in the GitHub web editor and adapt it using the example below. Replace the hostname, database ID, team domain, and AUD tag. Include `https://` in the team domain and omit the trailing slash.

```json
{
  "name": "recipes",
  "main": "server/worker.ts",
  "compatibility_date": "2026-12-01",
  "workers_dev": false,
  "preview_urls": false,
  "routes": [{ "pattern": "recipes.example.com", "custom_domain": true }],
  "assets": {
    "directory": "dist",
    "binding": "ASSETS",
    "run_worker_first": ["/api/*", "/share/*"]
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "recipes",
      "database_id": "YOUR_D1_DATABASE_ID"
    }
  ],
  "vars": {
    "TEAM_DOMAIN": "https://your-team.cloudflareaccess.com",
    "AUD": "YOUR_APPLICATION_AUD"
  }
}
```

Commit the file to your production branch. Changes in a public repository are public. Keep credentials, API tokens, and private keys out of Git. The Worker reads `TEAM_DOMAIN` and `AUD` at runtime, so setting them only as build variables will not work.

#### Connect GitHub and deploy

In the Cloudflare dashboard, go to **Workers & Pages → Create application → GitHub**. Authorize access to the repository, select it, and configure the build.

| Setting           | Value                                             |
| ----------------- | ------------------------------------------------- |
| Worker name       | `recipes` (must match `name` in `wrangler.jsonc`) |
| Production branch | Your deployment branch, usually `main`            |
| Root directory    | Repository root                                   |
| Build command     | `npm run build`                                   |
| Deploy command    | `npx wrangler deploy`                             |
| Preview builds    | Disable for this private cookbook                 |

Choose **Save and Deploy**, then open your custom domain and [verify access](#verify-access). Subsequent pushes to the production branch trigger a new build and deployment. To connect an existing Worker, open its **Settings → Builds → Connect** instead.

The build command creates `dist/`. The deploy command publishes the Worker and those assets together. Using `npm run deploy` in the deploy field would build the frontend a second time.

See Cloudflare's guides to [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/), [build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [D1](https://developers.cloudflare.com/d1/get-started/), [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), and [Access tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

### Optional manual deployment

If you prefer to deploy from a local checkout, configure Access, D1, and the full Wrangler file as described above, then run these commands from the configured repository using Node.js 24.12 or later.

```sh
npm ci
npx wrangler login
npm run build
npx wrangler deploy --dry-run
```

Review the bindings in the dry run. When ready, run `npm run deploy` to build and publish.

## Self-host with Docker

This example assumes Docker, OpenSSL, and a reverse proxy running on the same host. The proxy handles HTTPS and sign-in. The app has no built-in account management.

### 1. Build the image and create a shared secret

Run the following command from the repository root.

```sh
docker build -t recipes .
```

Generate a shared secret once. Store it outside the repository and reuse it when updating the container. The command below refuses to overwrite an existing file.

```sh
mkdir -p "$HOME/.config/recipes"
(umask 077 && set -C && printf 'PROXY_SECRET=%s\n' "$(openssl rand -hex 32)" > "$HOME/.config/recipes/proxy.env")
```

### 2. Start the container

```sh
docker run -d --name recipes \
  --restart unless-stopped \
  --env-file "$HOME/.config/recipes/proxy.env" \
  --publish 127.0.0.1:3000:3000 \
  --volume recipes-data:/data \
  recipes
```

Docker creates the `recipes-data` volume on first use. Reuse it when replacing the container. It holds the database at `/data/book.db` and photos under `/data/photos/`.

### 3. Configure the reverse proxy

Serve the app over HTTPS and forward requests to `http://127.0.0.1:3000`. Keep port 3000 private. If your proxy also runs in Docker, connect both containers to the same private Docker network, omit `--publish`, and forward requests to `http://recipes:3000`.

Strip any client-supplied values for both headers below. After authenticating the user, have the proxy set the headers itself.

| Header             | Value                                        |
| ------------------ | -------------------------------------------- |
| `X-Forwarded-User` | A stable, unique ID for the signed-in user   |
| `X-Proxy-Secret`   | The value of `PROXY_SECRET` from `proxy.env` |

The private API returns HTTP 401 if the ID is missing or the secret is invalid. Use a distinct ID for each person to keep favorites and preferences separate.

## Allow guest access to shared recipes

By default, keep the entire site behind sign-in. To let guests view shared recipes, exempt only `/share/*` from authentication. With Cloudflare Access, create a separate application for that path with a [Bypass policy](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/). With Docker, configure the exception on the reverse proxy.

Anyone with a valid link can read the shared recipe. Keep all of `/api/*` protected, including `/api/share/*`, which creates and revokes links.

## Verify access

1. Open a private browser window while signed out. The homepage should require sign-in, and `/api/book` should return no recipe data.
2. Sign in, save a recipe with a photo, and reload the page. Check that the recipe and photo are still there.
3. If you enabled guest access, open a share link in a separate signed-out browser. Revoke the link and reload it to confirm it no longer works.

## Try the local demo

With Node.js 24.12 or later and npm installed, run the following commands from a local checkout.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The demo starts with six sample recipes and saves changes in `.data/demo/`. It runs without authentication on the local machine. Deploying the app does not transfer your demo recipes.

## Offline use and backups

- **Offline access** – After an online visit, the production app can display cached recipe text offline. Private photos may be unavailable. Cached data can remain on the device after sign-in expires. Clear site data before switching users on a shared device.
- **Backups** – Back up the D1 database on Cloudflare or the entire data volume on Docker. Stop the container before making a simple file copy. ZIP exports omit deleted recipes, personal settings, and share links. You can import individual JSON files from an extracted archive.
- **Trash** – The app hides deleted recipes after 30 days. It does not automatically purge them from storage.

## Development

| Command         | Purpose                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`      | Test quantity scaling, API behavior, sharing, and file formats.                                                                                                 |
| `npm run build` | Check TypeScript and build the frontend into `dist/`.                                                                                                           |
| `npm start`     | Run the production Node.js server on port 3000 after a build. Proxy authentication is required. Set `DATA_DIR` to override the default `.data/live/` directory. |
