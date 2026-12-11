<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/impulsai-logo-invers.svg">
    <img src="branding/impulsai-logo.svg" height="80" alt="impulsAI">
  </picture>
</p>

<h1 align="center">IMP-Chat</h1>

<p align="center">
  Open-Source-KI-Arbeitsplatz für lokale und Cloud-Modelle – mit Agenten, Automatisierungen, MCP, RAG und Microsoft-/Google-Anbindung.<br>
  <em>Open-source AI workspace for local and cloud models – agents, automations, MCP, RAG, Microsoft 365 and Google Workspace.</em>
</p>

---

IMP-Chat ist ein Fork von [LibreChat](https://github.com/LibreChat-AI/LibreChat) (MIT). Es übernimmt dessen ausgereifte
Oberfläche und Agenten-Plattform und liefert eine fertig eingerichtete Konfiguration für den Einsatz als persönlicher
oder Team-Arbeitsplatz – im Stil von ChatGPT bzw. Claude Cowork.

## Funktionen

| Bereich | Was IMP-Chat mitbringt |
|---|---|
| **Modelle** | Lokal: Ollama, LM Studio (und jeder OpenAI-kompatible Server). Cloud: OpenAI, Anthropic (Claude), Google Gemini, Mistral, OpenRouter (hunderte Modelle). |
| **Assistenten** | Fertig eingerichtet: Recherche, Dateien & Dokumente, Web-Aufgabe, Postfach & Kalender, Tagesbriefing. |
| **Freigaben** | Lesen läuft frei; Senden, Anlegen, Ändern, Löschen und Teilen nur nach Klick auf die Freigabekarte. |
| **Agenten** | No-Code-Agent-Builder, Subagenten und Agenten-Graphen, Hintergrund-Aufgaben, Skills (`SKILL.md`), Memory, Rückfragen und Tool-Freigaben, Agenten, die Agenten bauen. |
| **Automatisierung** | Geplante Agenten-Läufe (stündlich, täglich, werktags, wöchentlich oder Cron), Projekte, Agent-Events. |
| **Werkzeuge (MCP)** | Workspace-Ordner (Dateien lesen/schreiben), Browser-Steuerung (Playwright), Sequential Thinking, Zeit, GitHub, Microsoft 365, Google Workspace – plus beliebige eigene MCP-Server. |
| **Eigene Daten (RAG)** | Dateien hochladen und mit ihnen chatten; Vektordatenbank (pgvector) und lokale Embeddings über Ollama. SharePoint/OneDrive-Dateiauswahl. |
| **Websuche** | Selbst gehostetes SearXNG – ohne API-Key, ohne Tracking. |
| **Microsoft** | Anmeldung mit Entra ID (SSO), Outlook, Kalender, OneDrive, SharePoint, Teams, To Do über Microsoft Graph – im Namen des angemeldeten Nutzers. |
| **Google** | Anmeldung mit Google, Gmail, Drive, Kalender, Docs, Sheets, Slides, Forms, Tasks – pro Nutzer verbunden. |
| **Oberfläche** | Artifacts (React/HTML/Mermaid), Code-Interpreter (optionaler Zusatzdienst), Bilder, Sprache (diktieren, vorlesen, Gesprächsmodus – lokal mit Whisper und Piper), geteilte Links, Mehrbenutzer mit Rollen, Admin-Panel, Deutsch und viele weitere Sprachen. |

## Schnellstart (Docker)

Voraussetzungen: Docker mit Compose v2, Node.js ≥ 20 (nur für das Setup-Skript). Optional: [Ollama](https://ollama.com) für lokale Modelle.

```bash
git clone https://github.com/zurd46/ImpChat.git
cd ImpChat
npm run impchat:setup        # erzeugt .env mit eigenen, zufälligen Secrets
npm run impchat:up           # baut IMP-Chat und startet alle Dienste
```

Danach <http://localhost:3080> öffnen und ein Konto anlegen – **das erste Konto wird Administrator**.
Für den Privatbetrieb danach in `.env` `ALLOW_REGISTRATION=false` setzen.

Lokale Modelle (optional):

```bash
ollama pull qwen3:8b           # Chat-Modell der fertigen Assistenten
ollama pull nomic-embed-text   # Embeddings für "Mit eigenen Dateien chatten" (RAG)
```

Cloud-Modelle: API-Keys in `.env` eintragen (z. B. `ANTHROPIC_API_KEY=…`) oder auf `user_provided` lassen –
dann hinterlegt jeder Nutzer seinen eigenen Key in der Oberfläche.

Weitere Befehle: `npm run impchat:logs`, `npm run impchat:down`.

Microsoft 365 und Google Workspace zusätzlich starten (nach der Einrichtung laut Anleitung):

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml --profile microsoft --profile google up -d --build
```

## Dokumentation

- [Fertige Assistenten & Vorlagen für Automatisierungen](docs/impchat/assistants.md)
- [Freigabe vor Aktionen](docs/impchat/approvals.md)
- [Agenten & Automatisierungen](docs/impchat/agents-automations.md)
- [Sprache: diktieren und vorlesen](docs/impchat/speech.md)
- [Microsoft 365 & Entra ID](docs/impchat/microsoft.md)
- [Google Workspace & Google-Login](docs/impchat/google.md)
- [Sicherheit & Betrieb](docs/impchat/security.md)
- [Fork pflegen: Updates von LibreChat übernehmen](docs/impchat/upstream.md)
- Alle Konfigurationsoptionen: [`librechat.example.yaml`](librechat.example.yaml) und die [LibreChat-Dokumentation](https://www.librechat.ai/docs)

## Aufbau

| Datei | Zweck |
|---|---|
| `impchat.yaml` | IMP-Chat-Konfiguration: Modelle, Assistenten, Agenten-Fähigkeiten, Freigaben, Automatisierungen, MCP-Server, Websuche, Sprache. |
| `docker-compose.impchat.yml` | Overlay auf LibreChats `docker-compose.yml`: eigenes Image, SearXNG, Browser, Sprachdienst, Microsoft-/Google-Dienste. |
| `.env.impchat.example` | IMP-Chat-Einstellungen; `npm run impchat:setup` übernimmt sie in `.env`. |
| `searxng/settings.yml` | Einstellungen der Suchmaschine. |
| `workspace/` | Gemeinsamer Arbeitsordner, auf den Agenten über MCP zugreifen. |
| `branding/` | Logo und Icons. |

IMP-Chat ändert LibreChats Code so wenig wie möglich, damit Updates von LibreChat einfach übernommen werden können.

## Lizenz

MIT – siehe [LICENSE](LICENSE). IMP-Chat basiert auf [LibreChat](https://github.com/LibreChat-AI/LibreChat)
© LibreChat, ebenfalls MIT. Die ursprüngliche LibreChat-README liegt unter [docs/upstream-README.md](docs/upstream-README.md).
