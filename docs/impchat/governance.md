# Audit-Protokoll und Rechte

## Audit-Protokoll

IMP-Chat hält fest, was Agenten tun und wer was freigegeben hat. Eingeschaltet ist das in
`impchat.yaml`:

```yaml
audit:
  toolCalls: true
```

| Aktion | Wann |
| --- | --- |
| `tool_call.executed` | Ein Werkzeug lief erfolgreich |
| `tool_call.failed` | Ein Werkzeug lief und meldete einen Fehler |
| `tool_call.denied` | Ein Werkzeug wurde vor dem Lauf gestoppt (Regel `deny`, Freigabe abgelehnt) |
| `approval.decided` | Eine Person hat eine Freigabe entschieden (freigeben, ablehnen, ändern, antworten) – im Chat oder über die Responses-API |

Jeder Eintrag enthält die Person, in deren Auftrag der Agent arbeitet, das Werkzeug (z. B.
`send-mail_mcp_microsoft365`), den MCP-Server, Agent, Gespräch, Lauf und Zeitpunkt. Bei
Werkzeugaufrufen stehen nur die **Namen** der Argumente drin (`to,subject,body`), nie ihre
Werte, nie das Ergebnis und nie Fehlertexte. Auch geänderte Argumente, Antworttexte und
Ablehnungsgründe auf der Freigabekarte werden nicht gespeichert. So landen keine Mails,
Dokumente oder Zugangsdaten im Protokoll.

Das Protokoll ist fälschungssicher verkettet (SHA-256-Hash-Kette). Daneben stehen dort wie
bisher alle Admin-Aktionen: Rollen, Gruppen, Rechte, Konfiguration, MCP-Server, Freigaben.

Ein Schreibfehler des Protokolls hält keinen Werkzeugaufruf an: Der Eintrag geht verloren und
wird im Server-Log gemeldet.

### Protokoll lesen

Konten mit Admin-Zugriff und dem Recht `READ_AUDIT_LOG`:

```bash
# Letzte Einträge zu Werkzeugen und Freigaben
curl "https://chat.example.ch/api/admin/audit?category=tool_call&category=approval" \
  -H "Authorization: Bearer <Admin-Token>"

# Export als CSV (für Excel oder ein SIEM)
curl -o audit.csv "https://chat.example.ch/api/admin/audit/export.csv?from=2026-12-01" \
  -H "Authorization: Bearer <Admin-Token>"

# Kette prüfen
curl "https://chat.example.ch/api/admin/audit/verify" -H "Authorization: Bearer <Admin-Token>"
```

Jedes Lesen und Exportieren wird selbst protokolliert.

## Rechte pro Rolle, Gruppe oder Person

IMP-Chat kennt die Rollen `ADMIN` und `USER` und frei anlegbare Gruppen. Jede Einstellung aus
`impchat.yaml` lässt sich pro Rolle, Gruppe oder Person überschreiben (Admin-API
`/api/admin/config/<role|group|user>/<id>`). Jede Änderung steht im Audit-Protokoll.

### Ein Werkzeug für eine Rolle ausblenden

Beispiel: Die Rolle `USER` bekommt Microsoft 365 nicht zu sehen.

```bash
curl -X POST https://chat.example.ch/api/admin/config/role/USER/fields/tombstone \
  -H "Authorization: Bearer <Admin-Token>" -H 'Content-Type: application/json' \
  -d '{"fieldPath":"mcpServers.microsoft365"}'
```

Ausblenden lassen sich alle Server, die über das Netz angebunden sind (`browser`, `github`,
`microsoft365`, `google-workspace`). Lokal gestartete Server (`workspace`, `thinking`, `time`)
teilen sich alle Personen. Sie lassen sich nur für alle abschalten.

### Strengere Freigaben für eine Gruppe

Die Freigabe-Regeln (`endpoints.agents.toolApproval`) lassen sich pro Gruppe verschärfen.
Beispiel: Für die Gruppe „Praktikum“ ist Löschen in Microsoft 365 ganz gesperrt.

```bash
curl -X PATCH https://chat.example.ch/api/admin/config/group/<Gruppen-ID>/fields \
  -H "Authorization: Bearer <Admin-Token>" -H 'Content-Type: application/json' \
  -d '{"entries":[{"fieldPath":"endpoints.agents.toolApproval.deny","value":["mcp:browser:browser_run_code_unsafe","mcp:microsoft365:delete-*"]}]}'
```

Die Liste ersetzt die geerbte Liste. Übernehmt deshalb die bestehenden Einträge aus
`impchat.yaml` und ergänzt sie.

### Budgets

Kostenlimits pro Rolle oder Gruppe: [Budgets und Kosten](budgets.md).
