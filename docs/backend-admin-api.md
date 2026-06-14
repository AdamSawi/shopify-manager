# Acces backend a l'Admin API Shopify

Cette app utilise aujourd'hui le Direct API access Shopify depuis l'app home embarquee. C'est adapte au code UI, mais ca ne cree pas de session backend reutilisable par un script local.

Le backend minimal ajoute dans `backend/` introduit un chemin OAuth separe pour stocker une session Admin API offline :

- `backend/server.js` expose `/api/auth`, `/api/auth/callback`, `/api/admin/session`, `/api/admin/shop`, `/api/webhooks/app-uninstalled`, `/api/media`, `/media/...` et `/health`.
- `backend/session/fileSessionStore.js` stocke les sessions offline dans `.data/shopify-sessions.json`.
- `backend/shopifyAdminClient.js` cree un client GraphQL Admin API depuis une session stockee.
- `backend/scripts/sessionStatus.js` affiche l'etat sanitise d'une session offline stockee sans exposer le token.
- `backend/scripts/whoami.js` verifie qu'un script hors navigateur peut reutiliser la session stockee.
- `backend/scripts/addProductMedia.js` relie un fichier deja expose sous `/media/...` a une mutation `productCreateMedia`, avec mode `--dry-run` pour preparer sans ecrire dans Shopify.
- `backend/scripts/appUninstalledWebhook.js` liste, cree ou met a jour le webhook `APP_UNINSTALLED` via l'Admin GraphQL en reutilisant la session offline stockee.
- `backend/mediaServer.js` sert des images locales depuis un dossier controle pour les reutiliser comme `originalSource` Shopify.

## Environnement

Creer un fichier local `.env` ou exporter ces variables avant de demarrer le backend. Le backend charge automatiquement `.env`.

```sh
export SHOPIFY_API_KEY="..."
export SHOPIFY_API_SECRET="..."
export SHOPIFY_APP_URL="https://your-public-backend-url.example"
export SHOPIFY_API_VERSION="2026-07"
export SHOPIFY_SCOPES="write_products"
export PUBLIC_MEDIA_DIR="backend/public/media"
```

`SHOPIFY_API_KEY` reprend par defaut le `client_id` de `shopify.app.toml`, et `SHOPIFY_SCOPES` reprend par defaut les scopes de `shopify.app.toml`. `SHOPIFY_API_SECRET` doit venir des reglages de l'app Shopify et ne doit pas etre stocke dans le repo.

En local, `SHOPIFY_APP_URL` doit etre une URL HTTPS publique qui pointe vers `backend/server.js`; Shopify ne peut pas rappeler un simple `localhost`.

## Media public pour `originalSource`

Shopify attend une URL publique accessible par ses serveurs pour ajouter une image produit. Le backend expose donc un dossier local controle sous une route stable :

```text
GET /media/<filename>
HEAD /media/<filename>
GET /api/media
HEAD /api/media
```

Par defaut, les fichiers sont lus depuis :

```text
backend/public/media
```

Formats servis : `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`.

Le chemin `/media/<filename>` accepte seulement un nom de fichier simple, sans sous-dossier, slash encode ni traversal. Une extension non supportee, un fichier absent ou un nom refuse renvoie `404` avec une reponse JSON. Les methodes autres que `GET` et `HEAD` renvoient `405` avec le header `Allow: GET, HEAD`.

Pour ajouter une image de test reutilisable :

1. Placer l'image dans le dossier media :

   ```text
   backend/public/media/test-product.png
   ```

2. Verifier que le backend la liste :

   ```sh
   curl https://your-public-backend-url.example/api/media
   ```

3. Utiliser cette URL comme `originalSource` :

   ```text
   https://your-public-backend-url.example/media/test-product.png
   ```

Si l'image existe deja ailleurs sur la machine, le dossier peut etre remplace sans changer l'URL publique :

```sh
export PUBLIC_MEDIA_DIR="/absolute/path/to/local/images"
```

Dans ce cas, `PUBLIC_MEDIA_DIR/test-product.png` sera servi a la meme URL publique :

```text
https://your-public-backend-url.example/media/test-product.png
```

### Script local pret a l'emploi

Une fois le backend public demarre et la session offline stockee, on peut preparer ou pousser une image produit sans reconstruire manuellement la mutation.

Dry-run sans write Shopify :

```sh
npm run admin:add-product-media -- \
  --shop your-shop.myshopify.com \
  --product gid://shopify/Product/1234567890 \
  --file test-product.png \
  --alt "Test product image" \
  --dry-run
```

Execution reelle :

```sh
npm run admin:add-product-media -- \
  --shop your-shop.myshopify.com \
  --product gid://shopify/Product/1234567890 \
  --file test-product.png \
  --alt "Test product image"
```

Contraintes du script :

- le fichier doit deja exister dans `PUBLIC_MEDIA_DIR`
- seuls les noms de fichier simples et extensions images supportees sont acceptes
- le script reconstruit `https://.../media/<filename>` depuis `SHOPIFY_APP_URL`
- `--dry-run` valide la chaine locale (`PUBLIC_MEDIA_DIR` + URL publique + payload GraphQL) sans ecrire dans Shopify

### Exemple cote `shopify-admin-api`

Pour un tool `product.image.add`, fournir directement l'URL backend stable :

```json
{
  "productId": "gid://shopify/Product/1234567890",
  "originalSource": "https://your-public-backend-url.example/media/test-product.png",
  "alt": "Test product image"
}
```

Si le tool construit lui-meme la mutation Admin GraphQL, la valeur a passer reste la meme :

```graphql
mutation AddProductMedia($productId: ID!, $media: [CreateMediaInput!]!) {
  productCreateMedia(productId: $productId, media: $media) {
    media {
      id
      alt
      mediaContentType
    }
    mediaUserErrors {
      field
      message
    }
  }
}
```

Variables :

```json
{
  "productId": "gid://shopify/Product/1234567890",
  "media": [
    {
      "mediaContentType": "IMAGE",
      "originalSource": "https://your-public-backend-url.example/media/test-product.png",
      "alt": "Test product image"
    }
  ]
}
```

## Flow OAuth

1. Demarrer le backend :

   ```sh
   npm run backend:dev
   ```

2. Ajouter cette URL de redirection a la configuration Shopify de l'app cible :

   ```text
   https://your-public-backend-url.example/api/auth/callback
   ```

3. Ouvrir l'URL d'installation/auth pour une boutique :

   ```text
   https://your-public-backend-url.example/api/auth?shop=your-shop.myshopify.com
   ```

4. Apres le redirect Shopify, le backend ecrit une session offline dans `.data/shopify-sessions.json`.

5. Verifier d'abord que la session offline est bien presente :

   ```sh
   npm run admin:session -- your-shop.myshopify.com
   ```

6. Verifier ensuite l'acces Shopify depuis un script :

   ```sh
   npm run admin:whoami -- your-shop.myshopify.com
   ```

Le backend valide maintenant les points de configuration les plus fragiles avant les appels OAuth/Admin API :

- `SHOPIFY_APP_URL` doit etre une URL HTTPS absolue.
- `PORT` doit etre un port TCP valide.
- `SHOPIFY_API_VERSION` doit suivre le format `YYYY-MM`.
- Le domaine `shop` est normalise et doit finir par `.myshopify.com`.

## Branchement futur de `shopify-admin-api`

Le prochain increment doit consommer `backend/shopifyAdminClient.js` au lieu de chercher un token navigateur.

Forme recommandee :

```js
const { createAdminClientForShop } = require("./backend/shopifyAdminClient");

const client = createAdminClientForShop("your-shop.myshopify.com");
const result = await client.graphql(`#graphql
  query {
    shop {
      name
    }
  }
`);
```

Ce point d'entree centralise la recherche du token, le format de stockage, la version d'API et les headers Admin API. Si l'app passe ensuite du stockage fichier vers SQLite, Prisma, Redis ou le session storage officiel Shopify, seuls `backend/session/*` et `createSessionStore()` devraient changer.

## Inspection rapide de session

Pour verifier qu'une boutique possede bien une session offline stockee avant de lancer des writes Admin API :

```sh
npm run admin:session -- your-shop.myshopify.com
```

Ou via HTTP backend :

```text
GET /api/admin/session?shop=your-shop.myshopify.com
```

Reponse typique :

```json
{
  "shop": "your-shop.myshopify.com",
  "scope": "write_products",
  "isOnline": false,
  "hasAccessToken": true,
  "installedAt": "2026-06-13T20:00:00.000Z",
  "updatedAt": "2026-06-13T20:15:42.000Z"
}
```

Le token lui-meme n'est jamais renvoye; l'objectif est seulement de diagnostiquer l'etat local du backend avant un appel Shopify reel.

## Webhook de cleanup d'installation

Le backend sait maintenant nettoyer la session offline stockee quand Shopify desinstalle l'app :

```text
POST /api/webhooks/app-uninstalled
```

Contraintes :

- verifier le header `X-Shopify-Hmac-Sha256` avec `SHOPIFY_API_SECRET`
- preferer `X-Shopify-Shop-Domain` pour identifier la boutique
- fallback sur `shop_domain` ou `domain` dans le payload JSON si besoin
- supprimer la session correspondante de `.data/shopify-sessions.json`

Exemple d'enregistrement cote Shopify :

- topic : `app/uninstalled`
- endpoint : `https://your-public-backend-url.example/api/webhooks/app-uninstalled`
- format : JSON

### Script local d'enregistrement

Une fois la session offline stockee, le webhook peut etre gere sans recopier les mutations GraphQL a la main. Le script utilise `SHOPIFY_APP_URL + /api/webhooks/app-uninstalled` comme endpoint par defaut.

Lister les subscriptions `APP_UNINSTALLED` existantes :

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action list
```

Preparer une creation sans ecriture Shopify :

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action create \
  --dry-run
```

Creer la subscription :

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action create
```

Mettre a jour une subscription existante :

```sh
npm run admin:app-uninstalled-webhook -- \
  --shop your-shop.myshopify.com \
  --action update \
  --id gid://shopify/WebhookSubscription/1234567890
```

Options utiles :

- `--uri https://.../api/webhooks/app-uninstalled` force un endpoint different de `SHOPIFY_APP_URL`
- `--limit 25` ajuste le nombre de subscriptions listees
- `--dry-run` fonctionne pour `create` et `update`, et affiche l'action qui serait envoyee sans appeler Shopify

Reponse backend attendue :

```json
{
  "ok": true,
  "topic": "app/uninstalled",
  "shop": "your-shop.myshopify.com",
  "removed": true
}
```

`removed` vaut `false` si Shopify renvoie un uninstall pour une boutique dont la session n'etait deja plus presente localement.

## Ce qui manque encore

C'est une base structurelle, pas un service d'auth production-ready.

- Pas de chiffrement du stockage de session.
- Le `state` OAuth est stocke en memoire; redemarrer le backend invalide un redirect OAuth en cours.
- Pas de configuration de tunnel/deploiement.
- Pas d'integration entre l'UI embarquee et le backend.
- Pas de migration du modele FAQ existant. `shared/models/faq.ts` utilise toujours `shopify:admin/...` depuis le navigateur.
- Pas d'upload, de transformation, de signature d'URL, de range requests ni de stockage durable media. La route `/media/...` sert seulement des fichiers image locaux deja presents sur disque.

## Verification backend

Les checks media/backend ciblent les comportements durcis :

```sh
npm run test:backend
```

Dans un environnement sans `npm`, la commande sous-jacente est :

```sh
node --test backend/*.test.js backend/scripts/*.test.js
```

Ces tests couvrent le listing `/api/media`, les URL publiques generees, `GET`/`HEAD`, les `404` pour chemins dangereux ou extensions non supportees, les `405` pour methodes non autorisees, le cleanup de session via webhook `app/uninstalled` (cas nominal, HMAC invalide, JSON invalide), et le script de gestion de subscription `APP_UNINSTALLED` sans appel reseau reel.

Pour la production, remplacer le stockage fichier par un stockage durable chiffre. Pour le besoin immediat de scripts locaux, faire tourner le flow OAuth une fois, puis utiliser les scripts `admin:*` qui reutilisent `createAdminClientForShop()`.
