# Sicherheit & Betrieb

## Grundsätze der IMP-Chat-Konfiguration

- **Secrets** erzeugt `npm run impchat:setup` lokal und zufällig (`crypto.randomBytes`). `.env` wird mit den Rechten
  `0600` angelegt und ist in `.gitignore`. Nie committen.
- **Interne Dienste** (MongoDB, Meilisearch, RAG-API, SearXNG, Browser, Sprachdienst, Microsoft-/Google-MCP) sind nicht nach außen
  veröffentlicht. Veröffentlicht ist nur IMP-Chat selbst (Port `PORT`, Standard 3080), das Admin-Panel
  (`ADMIN_PANEL_PORT`, Standard 3000) und die Live-Ansicht des Bot-Computers (`COMPUTER_VIEW_PORT`, Standard 6080,
  nur auf `127.0.0.1`, siehe [Bot-Computer](computer.md)).
- **Browser-Isolation**: Der Playwright-Browser hängt nur im Netzwerk `browser`. Von Agenten geöffnete Webseiten
  erreichen weder die Datenbank noch die RAG-API. Der Sprachdienst hängt nur im Netzwerk `speech` und verlangt
  `SPEECH_API_KEY`.
- **SSRF-Schutz**: LibreChat blockiert Aufrufe an private Adressen. Ausnahmen sind einzeln pro `host:port` freigegeben
  (`endpoints.allowedAddresses`, `webSearch.allowedAddresses`, `mcpSettings.allowedAddresses`).
- **MCP-Server**: Nutzer dürfen die konfigurierten Server verwenden, aber keine eigenen anlegen
  (`interface.mcpServers.create: false`). Versionen sind festgelegt (z. B. `server-filesystem@2.4.3`), damit kein
  ungeprüftes Update automatisch läuft.
- **Persönliche Konten**: Microsoft 365, Google und GitHub (OAuth pro Nutzer, Token verschlüsselt gespeichert)
  arbeiten immer mit den Rechten des jeweiligen Nutzers. Es gibt kein gemeinsames Dienstkonto, und die
  MCP-Container halten keine Nutzer-Zugangsdaten.

## Für den Produktivbetrieb

1. **HTTPS**: IMP-Chat hinter einen Reverse-Proxy (Caddy, Traefik, nginx) stellen und `DOMAIN_CLIENT`/`DOMAIN_SERVER`
   auf die öffentliche `https://`-Adresse setzen. Den Port 3080 nicht direkt ins Internet geben.
2. **Registrierung schließen**: `ALLOW_REGISTRATION=false`, sobald alle Konten angelegt sind, oder nur SSO zulassen.
3. **Admin-Panel**: Port 3000 nicht öffentlich erreichbar machen.
4. **MongoDB** läuft wie bei LibreChat ohne Authentifizierung und ist nur im internen Docker-Netzwerk erreichbar. Für
   mehrere Hosts oder eine externe Datenbank Zugangsdaten setzen (`MONGO_URI`).
5. **Code-Interpreter**: Nur im gehärteten MicroVM-Modus für fremde Nutzer betreiben (siehe Code-Interpreter-README).
6. **Backups**: `data-node/` (MongoDB), das Volume `pgdata2` (Vektoren), `uploads/`, `images/` und `workspace/` sichern.

## Prompt Injection

Agenten lesen Webseiten, Mails und Dokumente. Darin können Anweisungen versteckt sein. Deshalb:

- Agenten nur die Werkzeuge geben, die sie brauchen (`toolFilter` je MCP-Server, Werkzeugauswahl je Agent).
- Aktionen mit Wirkung nach aussen (Mail senden, Termine, Löschen, Teilen) brauchen eine Freigabe. Die Regeln sind
  vorkonfiguriert: [Freigabe vor Aktionen](approvals.md).
- Für Microsoft und Google nur die nötigen Berechtigungen erteilen.
