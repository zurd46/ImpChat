# Google Workspace & Google-Login

IMP-Chat verbindet sich auf zwei Arten mit Google:

1. **Google Workspace für Agenten**: Gmail, Drive, Kalender, Docs, Sheets, Slides, Forms und Tasks, über den MCP-Server
   [`workspace-mcp`](https://github.com/taylorwilsdon/google_workspace_mcp). Jeder Nutzer verbindet sein eigenes
   Google-Konto. IMP-Chat speichert das Token verschlüsselt pro Nutzer. Der MCP-Server prüft nur das mitgeschickte
   Token und hält selbst keine Zugangsdaten (`EXTERNAL_OAUTH21_PROVIDER`, `WORKSPACE_MCP_STATELESS_MODE`).
2. **Anmeldung mit Google** bei IMP-Chat selbst (optional).

## So einfach geht es

**Einmalig, durch den Administrator:**

```bash
npm run impchat:connect google
npm run impchat:up
```

Google bietet keine Schnittstelle, um OAuth-Clients automatisch anzulegen. Der Assistent zeigt deshalb drei Links mit
fertigen Werten:

1. **APIs einschalten**: Ein Link schaltet Gmail, Drive, Kalender, Docs, Sheets, Slides, Forms und Tasks auf einmal ein.
2. **Zustimmungsbildschirm** (*Google Auth Platform → Branding*): App-Name `IMP-Chat`. Zielgruppe *Intern*
   (Google-Workspace-Firma) oder *Extern*. Bei *Extern* die eigenen Konten als Testnutzer eintragen, bis die App
   verifiziert ist.
3. **Client** (*Clients → Client erstellen*): Typ *Webanwendung*, autorisierte Weiterleitungs-URI
   `<DOMAIN_SERVER>/api/mcp/google-workspace/oauth/callback`, lokal
   `http://localhost:3080/api/mcp/google-workspace/oauth/callback`.

Client-ID und Clientschlüssel fügst du im Assistenten ein. Er schreibt sie in `.env` (`GOOGLE_WORKSPACE_CLIENT_ID`,
`GOOGLE_WORKSPACE_CLIENT_SECRET`) und schaltet den Dienst ein (`COMPOSE_PROFILES=google`).

**Danach, durch jede Person:** im Chat im Werkzeug-Menü **Google Workspace** wählen → **Verbinden** → Google-Konto
auswählen und zustimmen. Danach z. B.: *„Suche in meinem Drive nach dem Angebot für Kunde X und fasse es zusammen.“*

## Anmeldung mit Google (optional)

Damit sich Nutzer bei IMP-Chat selbst mit Google anmelden, im selben Client zusätzlich die Weiterleitungs-URI
`<DOMAIN_SERVER>/oauth/google/callback` eintragen. Dann in `.env`:

```env
GOOGLE_CLIENT_ID=<Client-ID>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<Clientschlüssel>
ALLOW_SOCIAL_LOGIN=true
```

und in `impchat.yaml` unter `registration.socialLogins` den Eintrag `'google'` ergänzen.

## Hinweise

- Die Authorization-URL fordert `access_type=offline&prompt=consent` an. Google stellt deshalb ein Refresh-Token aus, und
  geplante Automatisierungen laufen weiter, ohne dass sich der Nutzer stündlich neu anmelden muss.
- Die Berechtigungen stehen in `impchat.yaml` unter `mcpServers.google-workspace.oauth.scope`. Entferne, was du nicht
  brauchst, z. B. `gmail.modify` für reinen Lesezugriff.
- Für reinen Lesezugriff auf Werkzeugebene kann der Server zusätzlich mit `--read-only` gestartet werden
  (`docker-compose.impchat.yml`, Dienst `google-workspace`).
