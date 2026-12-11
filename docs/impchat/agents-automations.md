# Agenten & Automatisierungen

IMP-Chat schaltet in `impchat.yaml` alle Agenten-Fähigkeiten von LibreChat frei, auch die, die dort standardmäßig aus sind.

## Agenten

Unter **Agenten → Neu** legst du einen Agenten mit Name, Anweisungen, Modell und Werkzeugen an. Er kann:

| Fähigkeit | Was sie bewirkt |
|---|---|
| **Werkzeuge / MCP** | Workspace-Dateien, Browser, GitHub, Microsoft 365, Google Workspace und alle weiteren MCP-Server. `deferred_tools` lädt Werkzeuge erst bei Bedarf und spart so Tokens. |
| **Websuche** | Recherche über das selbst gehostete SearXNG. |
| **Dateisuche (RAG)** | Antworten aus hochgeladenen Dokumenten, mit Quellenangabe. |
| **Code ausführen** | Python, Node und mehr in einer Sandbox. Braucht einen Code-Interpreter (`LIBRECHAT_CODE_API_KEY` oder einen selbst gehosteten [code-interpreter](https://github.com/LibreChat-AI/code-interpreter)). |
| **Artifacts** | Erzeugt React- und HTML-Seiten sowie Mermaid-Diagramme direkt im Chat. |
| **Subagenten & Graphen** | Ein Agent delegiert Teilaufgaben an andere Agenten mit eigenem Kontext (`subagents`, `subagent_graphs`). |
| **Hintergrund** | Lange Aufgaben laufen weiter, auch wenn du den Tab schließt (`run_in_background`). |
| **Skills** | Wiederverwendbare Anleitungen als `SKILL.md`, manuell, automatisch oder immer aktiv (Ordner `skill/`). |
| **Memory** | Der Agent merkt sich Fakten über dich über Chats hinweg. |
| **Rückfragen & Freigaben** | Der Agent fragt nach, statt zu raten (`ask_user_question`). Aktionen mit Wirkung nach aussen werden zur Freigabe vorgelegt ([Freigabe vor Aktionen](approvals.md)). |
| **Agent-Builder** | Ein Agent kann selbst Agenten anlegen und anpassen (`agent_builder`). |

## Automatisierungen (geplante Läufe)

Bei einem Agenten oder im Chat-Menü **Zeitplan** wählen. Einstellbar sind:

- **Takt**: stündlich, täglich, werktags, wöchentlich oder ein eigener Cron-Ausdruck (Minimum 15 Minuten, einstellbar unter `interface.schedules.minIntervalMinutes`).
- **Ziel**: jedes Mal ein neuer Chat oder immer derselbe Chat, optional in einem Projekt.
- **Auftrag**: der Prompt, den der Agent zu jedem Termin ausführt.

Beispiele (fertige Anweisungen in [Fertige Assistenten](assistants.md#als-automatisierung-planen)):

- *Werktags 07:30:* „Fasse meine ungelesenen Mails (Microsoft 365) zusammen und erstelle eine To-do-Liste.“
- *Montags 08:00:* „Recherchiere Neuigkeiten zu <Thema> der letzten Woche und lege einen Bericht in `workspace/berichte/` ab.“
- *Stündlich:* „Prüfe die offenen GitHub-Issues mit Label `bug` und kommentiere neue mit einer Ersteinschätzung.“

Nach fünf Fehlschlägen in Folge pausiert ein Zeitplan automatisch (`autoDisableAfterFailures`). Fehlt einem Zeitplan eine
MCP-Anmeldung, steht er auf `mcp_reauth_required`, bis du dich neu verbindest. Ein Not-Aus für alle Läufe ist
`SCHEDULES_DISABLED=true` in `.env`.

> Läufe, die auf eine Freigabe warten können, brauchen bei mehreren Server-Instanzen Redis (`USE_REDIS_STREAMS=true`).
> Für eine einzelne Instanz setzt `docker-compose.impchat.yml` `SCHEDULES_SINGLE_PROCESS=true`.

## Workspace-Ordner

Der Ordner `workspace/` im Projekt ist im Container als `/app/workspace` eingebunden. Agenten mit dem MCP-Server
**Workspace** können darin Dateien lesen, anlegen, verschieben und durchsuchen, ähnlich einem freigegebenen Ordner
in Claude Cowork. Außerhalb dieses Ordners hat der Server keinen Zugriff.

## Browser

Der MCP-Server **Browser** steuert ein Chromium ohne Bildschirm (Playwright): Seiten öffnen, klicken, tippen, Formulare
ausfüllen, Screenshots machen. Der Browser läuft in einem eigenen Container und Netzwerk und kann weder die Datenbank
noch interne Dienste erreichen.

## Weitere MCP-Server hinzufügen

In `impchat.yaml` unter `mcpServers` eintragen. Beispiele stehen in `librechat.example.yaml`. Server über das Netzwerk
(`streamable-http`) mit privater Adresse müssen zusätzlich unter `mcpSettings.allowedAddresses` stehen. Für Server mit
persönlichen Zugangsdaten `requiresOAuth` (wie bei Microsoft 365, Google und GitHub) oder `customUserVars` (API-Schlüssel) verwenden, damit jeder
Nutzer seine eigenen Zugangsdaten hinterlegt.
