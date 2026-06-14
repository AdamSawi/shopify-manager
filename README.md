# Shopify Manager

Shopify Manager is a Shopify app and backend toolkit for working with the Shopify Admin API from a local or hosted development environment.

It provides an embedded Shopify app, a backend OAuth flow for offline Admin API sessions, local media hosting for product images, and scripts for common administration tasks.

## Features

- Embedded Shopify admin app
- Backend OAuth callback for offline Admin API access
- File-based session storage for local development
- Product media upload support through public media URLs
- Session inspection without exposing access tokens
- `APP_UNINSTALLED` webhook helper for cleanup

## Requirements

- Node.js 20 or newer
- npm
- Shopify CLI
- A Shopify Partner app
- A Shopify development store
- A public HTTPS URL for the backend during OAuth and media uploads

For local development, the public HTTPS URL can come from Shopify CLI tunneling, Cloudflare Tunnel, ngrok, or another HTTPS tunnel.

## Installation

```sh
npm install
```

Create a local `.env` file:

```sh
SHOPIFY_API_KEY=your-shopify-client-id
SHOPIFY_API_SECRET=your-shopify-api-secret
SHOPIFY_APP_URL=https://your-public-backend-url.example
SHOPIFY_API_VERSION=2026-07
SHOPIFY_SCOPES=write_products
SHOPIFY_SESSION_STORE_PATH=.data/shopify-sessions.json
PUBLIC_MEDIA_DIR=backend/public/media
```

Update `shopify.app.toml` with the same app and backend values:

```toml
client_id = "your-shopify-client-id"
application_url = "https://your-public-backend-url.example"

[auth]
redirect_urls = [ "https://your-public-backend-url.example/api/auth/callback" ]
```

## Running The App

Start the backend:

```sh
npm run backend:dev
```

Start the Shopify app:

```sh
npm run dev
```

Open the app through Shopify CLI and install it on a development store.

## Backend OAuth

After the backend is running and reachable through `SHOPIFY_APP_URL`, open:

```text
https://your-public-backend-url.example/api/auth?shop=your-shop.myshopify.com
```

After Shopify redirects back to the backend, the offline session is stored at:

```text
.data/shopify-sessions.json
```

Verify the stored session:

```sh
npm run admin:session -- your-shop.myshopify.com
```

Verify Admin API access:

```sh
npm run admin:whoami -- your-shop.myshopify.com
```

## Product Media

Shopify product media requires a public URL. Put image files in:

```text
backend/public/media
```

The backend serves them as:

```text
https://your-public-backend-url.example/media/<filename>
```

Dry-run a product media upload:

```sh
npm run admin:add-product-media -- \
  --shop your-shop.myshopify.com \
  --product gid://shopify/Product/1234567890 \
  --file product-image.png \
  --alt "Product image" \
  --dry-run
```

Run the upload:

```sh
npm run admin:add-product-media -- \
  --shop your-shop.myshopify.com \
  --product gid://shopify/Product/1234567890 \
  --file product-image.png \
  --alt "Product image"
```

## Webhook Cleanup

List existing app uninstall webhooks:

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action list
```

Create the uninstall webhook:

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action create
```

When the app is uninstalled, the backend removes the stored offline session for that shop.

## Testing

```sh
npm run test:backend
```

## Project Structure

```text
backend/                 Backend OAuth, session storage, media routes, scripts
backend/public/media/    Public media folder used for Shopify image uploads
docs/                    Backend Admin API notes
extensions/              Shopify app extensions
shared/                  Shared app utilities and models
shopify.app.toml         Shopify app configuration
```

## Security

Do not commit `.env`, `.data`, access tokens, API secrets, or shop-specific session files. The default `.gitignore` excludes those files.
