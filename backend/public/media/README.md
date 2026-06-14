# Public media fixtures

Files placed in this directory are served by the backend under:

```text
/media/<filename>
```

Use image formats Shopify can ingest as product media: `.png`, `.jpg`, `.jpeg`, `.webp`, or `.gif`.
Only simple filenames are served. Nested paths, encoded slashes, traversal attempts, missing files, and unsupported extensions return `404`. `GET` and `HEAD` are supported; other methods return `405`.

Example:

```text
backend/public/media/test-product.png
https://your-public-backend-url.example/media/test-product.png
```

The backend only serves files from this directory by default. Override the directory with `PUBLIC_MEDIA_DIR` when you need to expose a local test folder without moving files into the repo.
