# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

- backend: add `GET /api/admin/session?shop=...` and `npm run admin:session -- <shop>` to inspect sanitized offline session metadata without exposing the access token
- backend: add `POST /api/webhooks/app-uninstalled` to verify Shopify webhook HMAC and delete the stored offline session for the shop
- backend: add `FileSessionStore.delete(shop)` for reusable session cleanup flows
- backend: add `backend/scripts/addProductMedia.js` to validate or execute `productCreateMedia` from a file already exposed under `/media/...`
- backend: expose `buildPublicMediaUrl()` for reusable script-side media URL construction
- tests: cover uninstall webhook success, invalid HMAC, and invalid JSON payload cases
- docs: document backend routes, uninstall cleanup flow, and local verification commands
