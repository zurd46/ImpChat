# Fork pflegen: Updates von LibreChat übernehmen

IMP-Chat enthält die vollständige Git-Historie von LibreChat. Updates lassen sich deshalb wie bei einem normalen Fork mergen.

## Einmalig pro Klon

```bash
git remote add upstream https://github.com/LibreChat-AI/LibreChat.git
git config merge.ours.driver true   # README.md behält beim Merge die IMP-Chat-Fassung
```

## Update einspielen

```bash
git checkout -b update-librechat
npm run impchat:sync-upstream       # git fetch upstream main && git merge upstream/main
```

Typische Konflikte und wie man sie löst:

| Datei | Lösung |
|---|---|
| `.github/workflows/*.yml` (geändert/gelöscht) | IMP-Chat deaktiviert die LibreChat-Workflows. Neue Fassung nach `.github/upstream-workflows/` verschieben (`git mv`) oder löschen. Nur `impchat-*.yml` bleibt aktiv. |
| `client/public/assets/*` (Logo, Icons) | IMP-Chat-Fassung behalten: `git checkout --ours <datei>`. Die Originale liegen in `branding/`. |
| `client/index.html`, `client/vite.config.ts` | Neue LibreChat-Fassung übernehmen und Titel, Beschreibung und Manifest-Name wieder auf IMP-Chat setzen. |
| `package.json` | Neue Fassung übernehmen und die `impchat:*`-Skripte wieder einfügen. |
| `LICENSE` | Die zusätzliche Zeile `Copyright (c) … IMP-Chat contributors` behalten. |

Danach prüfen:

1. `librechat.example.yaml` mit dem Stand vor dem Update vergleichen (`git diff ORIG_HEAD -- librechat.example.yaml`).
   Neue oder umbenannte Optionen in `impchat.yaml` nachziehen und `version:` anpassen.
2. `UPGRADING.md` von LibreChat lesen.
3. `npm run impchat:up` und einmal anmelden, chatten, einen Agenten mit MCP-Werkzeug ausprobieren.

## Was IMP-Chat an LibreChat ändert

Absichtlich wenig, damit Merges einfach bleiben:

- Branding: `client/public/assets/` (Logo, Icons), `client/index.html`, Manifest in `client/vite.config.ts`
- `README.md` (Original: `docs/upstream-README.md`), `LICENSE` (zusätzliche Copyright-Zeile), `.gitattributes`
- `package.json`: Skripte `impchat:*`
- Workflows: `.github/workflows/` → `.github/upstream-workflows/`
- Neu: `impchat.yaml`, `docker-compose.impchat.yml`, `.env.impchat.example`, `searxng/`, `workspace/`, `branding/`,
  `scripts/impchat/`, `docs/impchat/`, `.github/workflows/impchat-*.yml`
