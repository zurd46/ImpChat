# IMP-Chat in Slack

Agenten aus IMP-Chat lassen sich in Slack erwähnen (`@Agent`) oder per Direktnachricht
ansprechen. Jede Person verknüpft beim ersten Mal ihr Slack-Konto mit ihrem IMP-Chat-Konto.
Der Agent arbeitet dann mit ihren Rechten, ihren Verbindungen (Microsoft 365, Google, GitHub)
und ihrem Budget. Wer nicht verknüpft ist oder keinen Zugriff auf den Agenten hat, bekommt keine
Antwort.

## Voraussetzungen

- IMP-Chat ist über **öffentliches HTTPS** erreichbar: `DOMAIN_SERVER` und `DOMAIN_CLIENT` in
  `.env` zeigen auf `https://…`, nicht auf `localhost`.
- MongoDB läuft als Replica-Set. Das Overlay `docker-compose.mongo-replica.yml` stellt das um.
  **Vorher den Ordner `data-node` sichern** und den Stack stoppen.
- `CHANNEL_SERVICE_TOKEN` steht in `.env`. Neue Installationen bekommen ihn von
  `npm run impchat:setup`. Bestehende ergänzen ihn mit `openssl rand -hex 32`.

## Starten

```bash
npm run impchat:down
npm run impchat:slack
```

Das startet IMP-Chat zusätzlich mit dem Slack-Gateway (`impchat-slack`). Das Gateway hört nur
auf `127.0.0.1:3081`. Leitet in eurem HTTPS-Proxy die Slack-Adresse dorthin weiter:

```
https://chat.example.ch/…  → IMP-Chat (Port 3080)
https://slack.example.ch   → Slack-Gateway (127.0.0.1:3081)
```

Läuft das Gateway unter einer eigenen Adresse, tragt sie als `SLACK_GATEWAY_URL` in `.env` ein.

## Agent mit Slack verbinden

1. In IMP-Chat den Agenten öffnen, **Kanäle → Slack-Kanal hinzufügen**.
2. **Erstellen**: Manifest kopieren, **In Slack erstellen**, Workspace wählen, *Next* und
   *Create*. Danach in Slack *Install to Workspace* und *Allow*.
3. **Zugangsdaten**: App-ID, Bot-Token (`xoxb-…`) und Signing Secret aus der Slack-App
   eintragen. IMP-Chat speichert sie verschlüsselt.
4. **Aktivieren**.

In Slack: den Bot mit `/invite @Name` in einen Kanal holen und erwähnen, oder ihm unter *Apps*
direkt schreiben. Beim ersten Mal fragt Slack nach der Verknüpfung mit IMP-Chat.

Organisations-Admins können eine Slack-App auch einmal zentral verbinden (**Einstellungen →
Konto → Verbundene Konten → Slack**). Dann sind alle Agenten über diese App erreichbar.

## Freigaben und Protokoll

Es gelten dieselben Regeln wie im Browser: Aktionen mit Wirkung nach aussen laufen nicht ohne
Freigabe, und jeder Werkzeugaufruf steht im [Audit-Protokoll](governance.md).

## Stoppen

```bash
npm run impchat:down
npm run impchat:up      # ohne Slack weiter betreiben
```
