# Microsoft 365

Agenten arbeiten mit Outlook (Mail, Kalender, Kontakte), OneDrive, To Do und OneNote, über den MCP-Server
[`ms-365-mcp-server`](https://github.com/softeria/ms-365-mcp-server). Das funktioniert mit Firmenkonten (Microsoft 365)
und mit privaten Microsoft-Konten (Outlook.com).

## So einfach geht es

**Einmalig, durch den Administrator:**

```bash
npm run impchat:connect      # "Microsoft 365 verbinden?" -> j
npm run impchat:up
```

- **Mit Azure CLI** (`az`, Firmenkonto mit Admin-Rechten): Der Assistent öffnet die Microsoft-Anmeldung im Browser,
  legt die App „IMP-Chat“ samt Umleitungs-URI und Clientschlüssel selbst an und trägt alles in `.env` ein.
- **Ohne Azure CLI**: Der Assistent zeigt die vier Klicks im Azure-Portal mit der fertigen Umleitungs-URI an und
  fragt danach Client-ID und Schlüssel ab.

**Danach, durch jede Person:** im Chat im Werkzeug-Menü **Microsoft 365** wählen → **Verbinden** → mit dem eigenen
Microsoft-Konto anmelden und zustimmen. Fertig. IMP-Chat speichert die Anmeldung verschlüsselt pro Person und erneuert
sie selbst (`offline_access`), auch für geplante Automatisierungen.

Jeder Agent sieht nur, was die verbundene Person sehen darf. Der MCP-Server hält keine Zugangsdaten. Er bekommt bei
jedem Aufruf das Token der Person und prüft es bei Microsoft Graph.

## Manuelle Registrierung im Detail

[Azure-Portal → App-Registrierungen](https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
→ *Neue Registrierung*:

| Feld | Wert |
|---|---|
| Name | `IMP-Chat` |
| Kontotypen | *Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten*. Nur die eigene Firma: *Nur Konten in diesem Organisationsverzeichnis* |
| Umleitungs-URI | Plattform **Web**: `<DOMAIN_SERVER>/api/mcp/microsoft365/oauth/callback`, lokal `http://localhost:3080/api/mcp/microsoft365/oauth/callback` |

Dann *Zertifikate & Geheimnisse* → *Neuer geheimer Clientschlüssel* und den **Wert** kopieren. In `.env`:

```env
MS365_TENANT_ID=common            # oder die Verzeichnis-(Mandanten-)ID bei "Nur dieses Organisationsverzeichnis"
MS365_CLIENT_ID=<Anwendungs-(Client-)ID>
MS365_CLIENT_SECRET=<Wert des Clientschlüssels>
COMPOSE_PROFILES=microsoft
```

API-Berechtigungen musst du nicht vorab eintragen. Die Person stimmt beim Verbinden den angefragten Rechten zu.
Erlaubt deine Firma keine Zustimmung durch Benutzer, erteilt ein Administrator sie beim ersten eigenen Verbinden für
alle („Im Namen Ihrer Organisation zustimmen“).

Angefragte Rechte (in `impchat.yaml`, `mcpServers.microsoft365.oauth.scope`): `User.Read`, `Mail.ReadWrite`,
`Mail.Send`, `MailboxSettings.ReadWrite`, `Calendars.ReadWrite`, `Contacts.ReadWrite`, `Files.ReadWrite`,
`Tasks.ReadWrite`, `Notes.ReadWrite`, `offline_access`. Senden, Anlegen, Ändern und Löschen brauchen trotzdem jedes
Mal eine [Freigabe](approvals.md).

## Hinweise

- Der Clientschlüssel läuft ab (Standard: 2 Jahre bei der Azure CLI, sonst je nach Wahl). Dann
  `npm run impchat:connect microsoft` erneut ausführen.
- Teams, SharePoint und Planner sind standardmässig nicht dabei, weil private Konten sie nicht haben. Für reine
  Firmenkonten den Dienst `ms365` in `docker-compose.impchat.yml` mit `--org-mode` starten und die nötigen Rechte
  ergänzen (`npx @softeria/ms-365-mcp-server@0.204.1 --org-mode --list-permissions` listet sie). Einige davon
  brauchen die Zustimmung eines Administrators.

## Anmeldung mit Microsoft (optional)

Unabhängig davon können sich Nutzer bei IMP-Chat selbst mit Microsoft Entra ID anmelden (SSO). Dafür eine zweite
Umleitungs-URI `<DOMAIN_SERVER>/oauth/openid/callback` (Web) in derselben App eintragen und in `.env` setzen:

```env
OPENID_CLIENT_ID=<Anwendungs-(Client-)ID>
OPENID_CLIENT_SECRET=<Wert des Clientschlüssels>
OPENID_ISSUER=https://login.microsoftonline.com/<Verzeichnis-(Mandanten-)ID>/v2.0
OPENID_SCOPE="openid profile email offline_access"
OPENID_BUTTON_LABEL="Mit Microsoft anmelden"
OPENID_EMAIL_CLAIM=upn
```

### SharePoint-/OneDrive-Dateiauswahl (optional, braucht die Anmeldung mit Microsoft)

In der App-Registrierung `<DOMAIN_CLIENT>` als Umleitungs-URI vom Typ **Single-Page-Anwendung** eintragen und die
delegierten Berechtigungen `Files.Read.All` (Graph) sowie `AllSites.Read` (SharePoint) erteilen. Dann in `.env`:

```env
OPENID_REUSE_TOKENS=true
ENABLE_SHAREPOINT_FILEPICKER=true
SHAREPOINT_BASE_URL=https://<tenant>.sharepoint.com
SHAREPOINT_PICKER_SHAREPOINT_SCOPE=https://<tenant>.sharepoint.com/AllSites.Read
SHAREPOINT_PICKER_GRAPH_SCOPE=Files.Read.All
CSP_FRAME_SRC_EXTRA="https://<tenant>.sharepoint.com"
```
