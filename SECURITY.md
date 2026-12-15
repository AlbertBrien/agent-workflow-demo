# Modèle de menace

Deux surfaces : **les agents** qui écrivent le code, et **le code** qu'ils écrivent.

## Les agents
| Menace | Contrôle | Preuve |
|---|---|---|
| Une issue ou une page web contient des instructions cachées | Texte externe = données (`CLAUDE.md`). Le builder n'a pas le web. Le researcher ne lit que des sources approuvées | `the researcher only reaches approved sources` |
| Un agent lit ou exfiltre un secret | Refus dans `settings.json`, le hook et le bac à sable | `secret files cannot be read by anyone` |
| Un agent lance une commande dangereuse | Liste blanche : une commande simple à la fois, par agent | `agent commands are an allowlist` |
| Un agent assouplit ses propres règles | Fichiers garde-fous en écriture humaine seulement, plus un job CI qui exige un label | `no agent can loosen its own rules` |
| Le travail déborde de la tâche | Portée approuvée par un humain, appliquée à chaque écriture | `only inside the approved scope` |
| « C'est testé » sans preuve | Verifier refait la preuve, sans lire le rapport du builder | rapport de Verifier |
| Du code non vérifié est poussé | Trois PASS exigés sur le commit exact, écrits par un hook | `release gate` |
| Merge sans humain | `gh pr merge` bloqué, `main` protégée sur GitHub | `cannot force, merge, or forge` |

Les tests nommés sont dans `test/guardrails/`. Chaque appel d'outil est journalisé dans `.work/audit.log`.

## Le code produit
Règles « sécuritaire par défaut » dans le SOP du builder, liste de contrôle et requêtes hostiles dans
celui de l'agent security, puis CI : tests, recherche de secrets (historique inclus, gitleaks), `npm audit`.

## Tiers externe
Verity (Codacy), s'il est connecté, reçoit du code, des demandes et des commandes. Les fichiers en forme de
secret sont exclus par l'outil, mais un secret tapé dans une commande peut partir. Détails dans son README.

## Limites honnêtes
- Le hook et les règles de permission comparent des motifs. Ce ne sont pas des frontières étanches.
- Le bac à sable de Claude Code ajoute une couche au niveau du système, sans être une frontière de sécurité.
- Les tests exécutent du code écrit par un agent : n'y mettez pas de vrais secrets sur la machine.
- Les verdicts prouvent que les vérifications ont eu lieu sur ce commit, pas qu'elles sont parfaites.
- La dernière barrière est côté serveur (branche protégée, CI) et humaine.
