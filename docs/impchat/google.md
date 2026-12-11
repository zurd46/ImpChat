# Google Workspace & Google-Login

IMP-Chat verbindet sich auf zwei Arten mit Google:

1. **Anmeldung mit Google** (optional).
2. **Google Workspace für Agenten**: Gmail, Drive, Kalender, Docs, Sheets, Slides, Forms und Tasks, über den MCP-Server
   [`workspace-mcp`](https://github.com/taylorwilsdon/google_workspace_mcp). Jeder Nutzer verbindet sein eigenes
   Google-Konto. IMP-Chat speichert das Token verschlüsselt pro Nutzer. Der MCP-Server prüft nur das mitgeschickte
   Token und hält selbst keine Zugangsdaten (`EXTERNAL_OAUTH21_PROVIDER`, `WORKSPACE_MCP_STATELESS_MODE`).

## 1. Google-Cloud-Projekt einrichten

In der [Google Cloud Console](https://console.cloud.google.com):

1. Projekt anlegen oder wählen.
2. **APIs & Dienste → Bibliothek**: Gmail API, Google Drive API, Google Calendar API, Google Docs API, Google Sheets API,
   Google Slides API, Google Forms API und Google Tasks API aktivieren.
3. **OAuth-Zustimmungsbildschirm**: Typ *Intern* (Google-Workspace-Organisation) oder *Extern*. Bei *Extern* die
   eigenen Konten als Testnutzer eintragen, bis die App verifiziert ist.
4. **Anmeldedaten → OAuth-Client-ID → Webanwendung**. Autorisierte Weiterleitungs-URIs:
   - `<DOMAIN_SERVER>/api/mcp/google-workspace/oauth/callback` (Workspace für Agenten)
   - `<DOMAIN_SERVER>/oauth/google/callback` (nur für die Anmeldung mit Google)

   Lokal ist `<DOMAIN_SERVER>` = `http://localhost:3080`.

## 2. `.env` ergänzen

```env
# Google Workspace für Agenten
GOOGLE_WORKSPACE_CLIENT_ID=<Client-ID>.apps.googleusercontent.com
GOOGLE_WORKSPACE_CLIENT_SECRET=<Clientschlüssel>

# Anmeldung mit Google (optional, kann derselbe Client sein)
GOOGLE_CLIENT_ID=<Client-ID>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<Clientschlüssel>
ALLOW_SOCIAL_LOGIN=true
```

Für die Anmeldung mit Google muss in `impchat.yaml` unter `registration.socialLogins` außerdem `'google'` stehen.

## 3. Starten und verbinden

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml --profile google up -d --build
```

Im Chat oder beim Agenten den MCP-Server **Google Workspace** wählen → *Verbinden* → Google-Konto auswählen und
zustimmen. Danach z. B.: *„Suche in meinem Drive nach dem Angebot für Kunde X und fasse es zusammen.“*

## Hinweise

- Die Authorization-URL fordert `access_type=offline&prompt=consent` an. Google stellt deshalb ein Refresh-Token aus, und
  geplante Automatisierungen laufen weiter, ohne dass sich der Nutzer stündlich neu anmelden muss.
- Die Berechtigungen stehen in `impchat.yaml` unter `mcpServers.google-workspace.oauth.scope`. Entferne, was du nicht
  brauchst, z. B. `gmail.modify` für reinen Lesezugriff.
- Für reinen Lesezugriff auf Werkzeugebene kann der Server zusätzlich mit `--read-only` gestartet werden
  (`docker-compose.impchat.yml`, Dienst `google-workspace`).
