# Microsoft Teams

Mit dem Teams-Bot stellen freigeschaltete Personen deiner Organisation einem IMP-Chat-Agenten Fragen direkt in
Teams. Die Bridge (`utils/teams/`) ist ein kleiner eigener Container ohne npm-Abhängigkeiten. Sie

- prüft jede Nachricht kryptografisch (Bot-Framework-Token: Signatur, Aussteller, App-ID, Ablauf, `serviceUrl`),
- nimmt nur Nachrichten aus **deinem** Microsoft-365-Tenant an,
- antwortet nur Personen auf der Liste `TEAMS_ALLOWED_USERS` – leer heisst: niemand,
- antwortet nur im **persönlichen Chat** (1:1), nicht in Kanälen oder Gruppenchats,
- ruft den Agenten über die OpenAI-kompatible Agenten-API von IMP-Chat mit einem API-Schlüssel auf.

## Was der Bot darf

Läufe aus Teams haben keine Freigabekarte. Werkzeuge, die laut `endpoints.agents.toolApproval` eine Freigabe
brauchen (Mail senden, Termine anlegen, Dateien ändern …), werden deshalb **automatisch abgelehnt**. Lesen,
Websuche, Browser und eigene Dateien funktionieren. Wer handeln lassen will, nutzt IMP-Chat im Browser.

Alle Teams-Nutzer arbeiten mit **einer** IMP-Chat-Identität: der Person, der der API-Schlüssel gehört. Ihre
verbundenen Konten (Outlook, Google, GitHub), ihr Budget und ihr Audit-Log gelten für alle Teams-Anfragen.
Deshalb: einen eigenen Dienst-Benutzer anlegen, **keine** persönlichen Konten damit verbinden.

## Einrichten

### 1. IMP-Chat: Dienst-Benutzer, Agent, API-Schlüssel

1. Benutzer `teams-bot` anlegen (Registrierung oder Admin-Panel).
2. Diesem Benutzer das Recht **Remote Agents → Verwenden** geben. Admins haben es schon. Für normale Benutzer
   in `impchat.yaml` unter `interface` ergänzen (gilt dann für die Rolle USER) oder die Rolle im Admin-Panel
   anpassen:
   ```yaml
   remoteAgents:
     use: true
   ```
3. Als `teams-bot` anmelden und den Agenten für Teams **selbst anlegen** (oder einen bestehenden duplizieren).
   Der Besitz des Agenten genügt für den API-Zugriff. Alternativ teilt der Besitzer den Agenten mit
   `teams-bot` für den Remote-Zugriff. Die Agent-ID (`agent_…`) steht im Agent-Builder.
4. Einstellungen → Daten → **Agenten-API-Schlüssel** → Schlüssel anlegen. Unter „MCP-Zugriff für diesen
   Schlüssel“ nur die Server wählen, die der Bot braucht.

### 2. Azure: Bot registrieren

1. Azure-Portal → **Azure Bot** erstellen. Typ: **Single Tenant**, „Neue Microsoft-App-ID erstellen“.
2. Bot → Konfiguration: **Messaging-Endpunkt** `https://<deine-domain>/api/teams/messages`.
3. Bot → Kanäle → **Microsoft Teams** hinzufügen.
4. Bot → Konfiguration → Microsoft-App-ID → „Kennwort verwalten“ → neuen geheimen Clientschlüssel anlegen.

### 3. `.env`

```bash
TEAMS_APP_ID=<Microsoft-App-ID des Bots>
TEAMS_APP_PASSWORD=<geheimer Clientschlüssel>
TEAMS_TENANT_ID=<Verzeichnis-(Tenant-)ID>
TEAMS_IMPCHAT_API_KEY=<API-Schlüssel aus Schritt 1>
TEAMS_AGENT_ID=agent_...
# Objekt-IDs aus Entra ID → Benutzer, mit Komma getrennt; * = alle im Tenant
TEAMS_ALLOWED_USERS=
```

Wer nicht auf der Liste steht, bekommt vom Bot seine Objekt-ID genannt – so lässt sich die Liste leicht füllen.

### 4. Reverse Proxy

Teams erreicht den Bot nur über öffentliches HTTPS. Der Pfad `/api/teams/messages` muss **vor** der Regel für
`/api/*` auf die Bridge zeigen (Port `TEAMS_PORT`, Standard 3978, nur auf `127.0.0.1`). Beispiel Caddy:

```
chat.example.com {
  handle /api/teams/messages {
    rewrite * /api/messages
    reverse_proxy 127.0.0.1:3978
  }
  reverse_proxy 127.0.0.1:3080
}
```

### 5. Starten und App hochladen

```bash
npm run impchat:teams        # startet IMP-Chat plus Bridge
npm run impchat:teams-app    # erzeugt teams-app.zip (braucht Node 22+)
```

`teams-app.zip` in Teams hochladen: Apps → Apps verwalten → App hochladen. Für die ganze Organisation lädt ein
Teams-Admin die Datei im Teams Admin Center hoch.

Die Bridge braucht ausgehend: `login.botframework.com` (Signaturschlüssel), `login.microsoftonline.com` (eigenes
Token) und `smba.trafficmanager.net` (Antworten). Unterstützt ist die kommerzielle Microsoft-Cloud; Behörden-Clouds
(GCC, DoD) verwenden andere Anmelde-Endpunkte und funktionieren nicht. Weitere Antwort-Hosts gibt
`TEAMS_SERVICE_HOSTS` (Komma-Liste) in `.env` frei.

## Bedienung

- Einfach schreiben. Der Bot zeigt „schreibt …“ und antwortet, sobald der Agent fertig ist. Nach `TEAMS_TIMEOUT` Sekunden (Standard 120, höchstens 900) bricht er ab.
- `/neu` löscht den Gesprächsverlauf. Läuft gerade eine Antwort, wird sie verworfen und nicht mehr geschickt.
- Der Verlauf liegt nur im Arbeitsspeicher der Bridge (letzte 20 Nachrichten, `TEAMS_HISTORY`) und ist nach einem
  Neustart weg.

## Grenzen

- Keine Kanäle und Gruppenchats: Dort sähen Personen Antworten, die nicht freigeschaltet sind.
- Keine Dateien und Bilder aus Teams, nur Text.
- Keine Freigabekarten in Teams (siehe oben).
- Eine gemeinsame IMP-Chat-Identität für alle Teams-Nutzer.

## Stoppen

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml -f docker-compose.impchat-teams.yml stop teams
```
