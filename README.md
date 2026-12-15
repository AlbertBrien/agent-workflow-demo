# Une équipe d'agents qui livre, avec des règles appliquées par le code

**Les agents proposent. Les vérifications prouvent. L'humain approuve.**

```mermaid
flowchart LR
  I[Issue] --> R[researcher] --> P{{Humain : portée}} --> B[builder] --> V[Verity]
  V --> RV[reviewer] & S[security] --> G{Porte : 3 PASS sur ce commit}
  G --> H{{Humain : push}} --> C[CI] --> M{{Humain : merge}}
  V -. FAIL .-> B
  RV & S -. FAIL .-> B
```

## L'équipe
| Agent | Mission | Peut modifier | SOP |
|---|---|---|---|
| researcher | vérifie l'approche avec des sources primaires | rien | [SOP](.claude/skills/sop-researcher/SKILL.md) |
| builder | une tâche, une branche, tests d'abord | `src/`, `test/` dans la portée approuvée | [SOP](.claude/skills/sop-builder/SKILL.md) |
| verity | prouve chaque critère avec ses propres preuves | rien | [SOP](.claude/skills/sop-verity/SKILL.md) |
| reviewer | revue de code comme un sénior | rien | [SOP](.claude/skills/sop-reviewer/SKILL.md) |
| security | pense comme l'attaquant, scanne et attaque | rien | [SOP](.claude/skills/sop-security/SKILL.md) |

Chaque agent a trois choses : sa **définition** (`.claude/agents/`), son **SOP** chargé au démarrage
(`.claude/skills/sop-*`) et sa **politique** appliquée à chaque appel d'outil (`.claude/policy.json`).

## Utiliser
```
claude
/livrer issues/001-webhook-leads.md
```
Vous approuvez deux fois (la portée, puis le push), puis vous mergez sur GitHub.

## Sécurité
Six couches : règles écrites, permissions, hook de garde, bac à sable, CI, branche protégée.
Détail, preuves et limites dans [SECURITY.md](SECURITY.md).

```
npm test                                   # inclut les tests des garde-fous
node scripts/scan-secrets.js --history
```

## Réutiliser sur un autre projet
Copier `.claude/`, `scripts/`, `.github/`, `CLAUDE.md`, puis réécrire un seul fichier :
[`docs/project-context.md`](docs/project-context.md). Ajuster les listes blanches dans `policy.json`.

Demande de départ : [issues/001-webhook-leads.md](issues/001-webhook-leads.md). Node 22 ou plus, aucune dépendance.
