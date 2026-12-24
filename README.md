# Rezepte

Rezepte is a self-hosted recipe book for families and small groups. Save a recipe on your laptop, adjust the serving size on your phone, and check off ingredients and steps as you cook. The interface is in German.

Everyone you grant access to can view, edit, share, and delete recipes in the same collection. Each person has their own favorites and preferences.

[Set up Cloudflare Access and deploy](#deploy-from-github-to-cloudflare)

## Features

- **Collect recipes** with photos, ingredients, instructions, preparation times, notes, and sources. Paste text or import Markdown, plain text, or JSON files.
- **Find a dish** by searching for a title or ingredient, filtering by category or tag, or browsing favorites.
- **Cook step by step** with a checklist and adjustable servings. Scaling updates the ingredient list. Quantities written into the instructions stay as entered.
- **Share a single recipe** through a read-only link you can revoke. You can optionally allow guests to open these links without signing in.
- **Export your recipes** as individual JSON files or a ZIP archive with one JSON file per recipe, including its photo.

## Choose a setup

| Setup                                                                 | What you need                                              | Where recipes and photos live             |
| --------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- |
| [Deploy from GitHub to Cloudflare](#deploy-from-github-to-cloudflare) | GitHub and Cloudflare accounts                            | Cloudflare D1                             |
| [Self-host with Docker](#self-host-with-docker)                       | A server and an authenticating reverse proxy               | SQLite and image files in a Docker volume |
| [Try the local demo](#try-the-local-demo)                             | Node.js 24.12 or later and npm                             | A local demo directory                    |

The Vue frontend and Hono API run on the same hostname. GitHub Pages alone cannot run the API.

## Deploy from GitHub to Cloudflare

You only need GitHub and Cloudflare accounts. The wizard creates a repository in your account and publishes the app on `workers.dev`.

### 1. Create a reusable Zero Trust policy

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Zero Trust → Access controls → Policies** and select **Add a policy**.
2. Name the policy `Family cookbook`, choose **Allow** as the action, and select a session duration.
3. Under **Include**, choose **Emails**. Enter your own full email address and one address for each person who should have access. For example, enter `alex@gmail.com` and `sam@gmail.com` separately.
4. Select **Save**. You can edit this list later without redeploying the app.

**Avoid domain-wide rules.** Choosing **Emails ending in** with `@gmail.com` would let anyone with a verified Gmail address edit your cookbook.

### 2. Deploy with the saved policy

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/paranerd/rezepte)

Open the wizard in the same Cloudflare account you used in step 1. Under **Set up your application**, choose these settings.

| Field | What to enter |
| --- | --- |
| **Git account** | Select your GitHub account. Check **Create private Git repository** if you want to keep your copy private. |
| **Project name** | Keep `recipes` or choose a name for your Worker. |
| **Select D1 database** | Create a database for this cookbook or select an existing one dedicated to it. |

Leave the build and deploy commands at their defaults (`npm run build` and `npm run deploy`).

Before clicking **Deploy**, apply the policy to the entire site.

1. Scroll down and turn on **Protect with Cloudflare Access**.
2. Under **Scope**, select **All traffic**. **Previews only** leaves the production site unprotected.
3. Open **Authentication policy → Add policy** and select the existing **Family cookbook** policy from step 1.
4. Click **Deploy** and wait for the build to finish.

### 3. Connect the Worker to Cloudflare Access

In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages → your Worker → Settings → Runtime variables and secrets**. Select **Production** and click **+ Add variable**. Add both values as **Text** and save your changes.

| Name | Where to find the value |
| --- | --- |
| `TEAM_DOMAIN` | **Zero Trust → Settings → Team name and domain**. Enter the full URL, e.g. `https://your-team.cloudflareaccess.com`, with no trailing slash. |
| `AUD` | **Zero Trust → Access controls → Applications**. Edit the application covering your production `workers.dev` hostname and copy the **Application Audience (AUD) Tag** from **Additional settings**. |

Open your Worker's production URL and [verify access](#verify-access).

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
| `npm run deploy` | Deploy the Worker and the existing `dist/` directory to Cloudflare. Run `npm run build` first when deploying locally. |
| `npm start`     | Run the production Node.js server on port 3000 after a build. Proxy authentication is required. Set `DATA_DIR` to override the default `.data/live/` directory. |
