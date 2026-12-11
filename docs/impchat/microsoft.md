# Microsoft 365 & Entra ID

IMP-Chat verbindet sich auf drei Arten mit Microsoft:

1. **Anmeldung mit Microsoft (Entra ID, SSO)**: Nutzer melden sich mit ihrem Firmenkonto an.
2. **Microsoft 365 für Agenten**: Outlook (Mail, Kalender, Kontakte), OneDrive, SharePoint, Teams, To Do und OneNote,
   über den MCP-Server [`ms-365-mcp-server`](https://github.com/softeria/ms-365-mcp-server). Dafür wird kein
   eigenes Microsoft-Passwort und kein zusätzlicher Login gebraucht: IMP-Chat reicht das Token des angemeldeten Nutzers weiter, und der Server
   tauscht es *On-Behalf-Of* gegen ein Microsoft-Graph-Token. Jeder Agent sieht also nur, was die jeweilige Person sehen darf.
3. **SharePoint-/OneDrive-Dateiauswahl** in Chats und Agenten, um Dateien als Wissen (RAG) zu verwenden.

## 1. App in Entra ID registrieren

Im [Microsoft Entra Admin Center](https://entra.microsoft.com) → *Anwendungen* → *App-Registrierungen* → *Neue Registrierung*:

| Feld | Wert |
|---|---|
| Name | `IMP-Chat` |
| Kontotypen | Nur Konten in diesem Organisationsverzeichnis |
| Umleitungs-URI (Web) | `<DOMAIN_SERVER>/oauth/openid/callback`, lokal `http://localhost:3080/oauth/openid/callback` |

Danach in der App:

1. **Zertifikate & Geheimnisse** → neuen geheimen Clientschlüssel anlegen und den *Wert* notieren.
2. **API verfügbar machen** → Anwendungs-ID-URI festlegen (`api://<client-id>`) → Bereich `access_as_user` hinzufügen
   (Zustimmung durch Administratoren und Benutzer).
3. **API-Berechtigungen** → *Microsoft Graph* → *Delegierte Berechtigungen*:
   `openid`, `profile`, `email`, `offline_access`, `User.Read`, `Mail.ReadWrite`, `Mail.Send`, `Calendars.ReadWrite`,
   `Contacts.ReadWrite`, `Files.ReadWrite.All`, `Sites.Read.All`, `Tasks.ReadWrite`, `Notes.ReadWrite`, `Chat.ReadWrite`,
   `ChannelMessage.Send`, `Team.ReadBasic.All`.
   Die genaue Liste für die aktivierten Werkzeuge zeigt
   `npx @softeria/ms-365-mcp-server@0.204.1 --org-mode --list-permissions`. Gib nur frei, was deine Agenten brauchen.
4. **Administratorzustimmung erteilen**: Der On-Behalf-Of-Tausch läuft ohne Browser und kann deshalb nicht selbst um
   Zustimmung bitten.

## 2. `.env` ergänzen

```env
OPENID_CLIENT_ID=<Anwendungs-(Client-)ID>
OPENID_CLIENT_SECRET=<Wert des geheimen Clientschlüssels>
OPENID_ISSUER=https://login.microsoftonline.com/<Verzeichnis-(Mandanten-)ID>/v2.0
OPENID_SCOPE="openid profile email offline_access api://<client-id>/access_as_user"
OPENID_REUSE_TOKENS=true
OPENID_BUTTON_LABEL="Mit Microsoft anmelden"
OPENID_EMAIL_CLAIM=upn
MS365_TENANT_ID=<Verzeichnis-(Mandanten-)ID>
```

`OPENID_SESSION_SECRET` hat `npm run impchat:setup` bereits erzeugt.

## 3. Starten

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml --profile microsoft up -d --build
```

Danach mit Microsoft anmelden, im Chat oder beim Agenten den MCP-Server **Microsoft 365** wählen und z. B. fragen:
*„Fasse meine ungelesenen Mails von heute zusammen“* oder *„Welche Termine habe ich morgen?“*

Nur Konten aus `MS365_TENANT_ID` dürfen den Server nutzen (`MS365_MCP_OBO_ALLOWED_TENANTS`).

## 4. SharePoint-/OneDrive-Dateiauswahl (optional)

Zusätzlich in der App-Registrierung die Umleitungs-URI als **Single-Page-Anwendung** `<DOMAIN_CLIENT>` eintragen und die
delegierten Berechtigungen `Files.Read.All` (Graph) sowie `AllSites.Read` (SharePoint) erteilen. Dann in `.env`:

```env
ENABLE_SHAREPOINT_FILEPICKER=true
SHAREPOINT_BASE_URL=https://<tenant>.sharepoint.com
SHAREPOINT_PICKER_SHAREPOINT_SCOPE=https://<tenant>.sharepoint.com/AllSites.Read
SHAREPOINT_PICKER_GRAPH_SCOPE=Files.Read.All
CSP_FRAME_SRC_EXTRA="https://<tenant>.sharepoint.com"
```

## Automatisierungen mit Microsoft 365

Geplante Agenten-Läufe verwenden das gespeicherte Token des Nutzers, der den Zeitplan angelegt hat. Damit ein Lauf
auch Stunden später funktioniert, muss `offline_access` im `OPENID_SCOPE` stehen (siehe oben). Meldet sich der Nutzer
ab oder läuft seine Sitzung aus, pausiert der Zeitplan mit dem Hinweis `mcp_reauth_required`, bis er sich wieder anmeldet.
