# Shopify Manager

Shopify Manager is a Shopify app with a small backend for reusable Admin API access, local media hosting, and webhook cleanup. It is built from the Shopify app template but the repo has been cleaned up for public use: no real shop domain, no tunnel URL, and no secret tokens are committed.

## What it does

- Shopify app shell with embedded admin UI
- OAuth-backed Admin API session storage on the backend
- Local media serving for product image uploads
- Utility scripts for session inspection, product media, and uninstall webhooks

## Requirements

- Node.js 20+
- Shopify CLI
- A Shopify app configured in your Partner account
- A public HTTPS backend URL for OAuth callback and media hosting

## Setup

1. Install dependencies

```sh
npm install
```

2. Create a local `.env`

```sh
SHOPIFY_API_KEY=your-shopify-client-id
SHOPIFY_API_SECRET=your-shopify-api-secret
SHOPIFY_APP_URL=https://your-public-backend-url.example
SHOPIFY_API_VERSION=2026-07
SHOPIFY_SCOPES=write_products
SHOPIFY_SESSION_STORE_PATH=.data/shopify-sessions.json
PUBLIC_MEDIA_DIR=backend/public/media
```

3. Update `shopify.app.toml`

- `client_id` should match your Shopify app client id
- `application_url` should match your public backend URL
- `redirect_urls` should point to `/api/auth/callback` on that same URL

## Run locally

Start the backend:

```sh
npm run backend:dev
```

Start the Shopify app:

```sh
npm run dev
```

## Useful commands

```sh
npm run admin:session -- your-shop.myshopify.com
npm run admin:whoami -- your-shop.myshopify.com
npm run admin:add-product-media -- --shop your-shop.myshopify.com --product gid://shopify/Product/123 --file test-product.png --dry-run
npm run admin:app-uninstalled-webhook -- --shop your-shop.myshopify.com --action list
npm run test:backend
```

## Media workflow

Put reusable image files in `backend/public/media` or point `PUBLIC_MEDIA_DIR` to another local folder. The backend exposes them under:

```text
https://your-public-backend-url.example/media/<filename>
```

That URL can be used as `originalSource` for Shopify media writes.

## Notes

- Do not commit `.env` or `.data`
- Keep the app URL and redirect URLs aligned with the backend URL you actually use
- Keep shop-specific values in local environment files, not in the repo
