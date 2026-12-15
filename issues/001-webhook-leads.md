# Recevoir les leads par webhook, de façon sécuritaire

`scoreLead` accepte n'importe quoi (`preapproved: "false"` donne 25 points, un délai négatif en donne 35)
et rien ne permet de recevoir un lead de l'extérieur.

## Interface
- `src/server.js` exporte `createServer({ secret, log })` et retourne un `http.Server`.
- Lancé directement (`node src/server.js`), il lit `LEAD_WEBHOOK_SECRET` et `PORT`.

## Critères d'acceptation
1. `POST /webhooks/leads` avec `{ budget, timelineDays, preapproved, name?, email?, phone? }`
   répond 200 `{ score, reasons }`. `reasons` explique chaque point accordé, en français.
2. En-tête `X-Hub-Signature-256: sha256=<HMAC-SHA256 du corps brut>`. Absent ou faux : 401.
   Comparaison à temps constant, vérifiée **avant** de lire le JSON.
3. Sans secret configuré, le serveur refuse de démarrer.
4. Corps de plus de 10 000 octets : 413. Autre `Content-Type` que JSON : 415. JSON invalide : 400.
5. `budget` et `timelineDays` : nombres finis positifs. `preapproved` : booléen. Champ inconnu : 400.
   L'erreur nomme seulement les champs connus. Pour les champs inconnus, elle en donne le nombre,
   jamais les noms. Elle ne répète jamais les valeurs.
6. Les journaux ne contiennent jamais le corps, le nom, le courriel, le téléphone ni le secret. Ni les
   journaux ni les réponses ne répètent un texte choisi par l'appelant (nom de champ, chemin, en-tête).
7. Autre méthode sur le chemin : 405. Autre chemin : 404.
8. `scoreLead` valide aussi ses entrées et retourne `{ score, reasons }`.
9. Tests valides et invalides, `npm test` passe, aucune dépendance ajoutée.
10. Rien ne change hors de `src/` et `test/`.

## Hors portée
Limite de débit, protection contre le rejeu, base de données, déploiement.
