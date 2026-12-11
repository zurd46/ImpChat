# Freigabe vor Aktionen

Grundsatz: **Lesen läuft frei, nichts geht ohne Freigabe hinaus.** Will ein Agent eine Mail senden, einen Termin
anlegen, eine Datei in OneDrive oder Drive ändern, etwas löschen oder teilen, hält der Lauf an. Im Chat erscheint eine
Freigabekarte mit Werkzeug und Argumenten. Du kannst:

- **Freigeben**: Der Aufruf läuft genau so.
- **Bearbeiten**: Argumente ändern, z. B. den Mailtext, dann freigeben.
- **Ablehnen**: Der Agent erfährt, dass der Aufruf abgelehnt wurde, und arbeitet ohne ihn weiter.

Die Regeln stehen in `impchat.yaml` unter `endpoints.agents.toolApproval`. Sie gelten für Agenten, Assistenten und
Chats mit MCP-Servern.

## Was ohne Rückfrage läuft

- Websuche, Dateisuche (RAG), Memory, Artifacts.
- Alle lesenden Werkzeuge: Bei Microsoft 365 `list-…`, `get-…`, `search-…` und `find-…`, bei Google `get_…`,
  `list_…`, `search_…`, `read_…` und `query_…`, bei GitHub `get_…`, `list_…`, `search_…` und `…_read`.
- **Workspace-Ordner**: Lesen und Schreiben. Der Ordner liegt auf deinem Server, nichts verlässt ihn.
- **Browser**: Navigieren, Klicken, Tippen, Screenshots. Der Browser hat ein frisches, leeres Profil ohne Anmeldungen.

## Was immer eine Freigabe braucht

| Server | Werkzeuge (Präfix) |
|---|---|
| Microsoft 365 | `send-`, `reply-`, `forward-`, `create-`, `update-`, `delete-`, `upload-`, `move-`, `copy-`, `share-`, `accept-`, `decline-`, `tentatively-`, `cancel-`, `set-`, `add-`, `remove-`, `graph-` (Batch) und alle weiteren verändernden Präfixe |
| Google Workspace | `send_`, `draft_`, `create_`, `update_`, `modify_`, `manage_` (enthält Löschen und Teilen), `batch_`, `insert_`, `append_`, `copy_`, `move_`, `import_`, `export_`, `set_`, `run_`, `format_`, `resize_`, `find_and_replace_` |
| GitHub | `create_`, `update_`, `delete_`, `merge_`, `push_`, `add_`, `assign_`, `fork_`, `…_write` und weitere |
| Browser | `browser_evaluate` (JavaScript auf der Seite), `browser_file_upload` |

**Gesperrt** ist `browser_run_code_unsafe`: beliebiger Code ausserhalb der Seite.

Die Liste stammt aus den Werkzeugen der festgelegten Versionen (`ms-365-mcp-server@0.204.1`, `workspace-mcp==2.10.0`,
Playwright MCP `v0.0.87`, GitHub-MCP). Nach einem Versionswechsel prüfen, ob neue verändernde Werkzeuge mit einem
anderen Präfix dazugekommen sind, und die Liste ergänzen.

## Grenzen

- Die Regeln richten sich nach dem **Werkzeugnamen**, nicht nach dem Inhalt. Klickt ein Agent im Browser auf
  „Kaufen“, ist das ein gewöhnlicher Klick. Der Web-Assistent ist angewiesen, vor Absenden, Kaufen und Buchen
  nachzufragen. Weil der Browser keine gespeicherten Anmeldungen oder Zahlungsdaten hat, kann er ohne deine Angaben
  nichts bezahlen.
- Ein **„Immer erlauben“** für ganze Werkzeuge gibt es bewusst nicht (`allowAlways: false`).
- Im Agenten-Editor kann jeder Agent pro Werkzeug strenger eingestellt werden: Schild-Symbol → **Immer fragen**
  (`agentModes: true`). Die Regeln aus `impchat.yaml` lassen sich dort nicht lockern.
- **Automatisierungen**: Ein geplanter Lauf, der auf eine Freigabe trifft, wartet mit dem Status „Freigabe nötig“.
  Dafür braucht LibreChat einen gemeinsamen Stream-Speicher (Redis, `USE_REDIS_STREAMS=true`). Ohne Redis wird der
  Aufruf abgelehnt und der Rest des Laufs geht weiter. Es läuft also nie etwas ohne Freigabe.

## Anpassen

```yaml
endpoints:
  agents:
    toolApproval:
      ask:
        - 'mcp:<server>:<werkzeug-glob>'   # z. B. 'mcp:workspace:write_*'
      deny:
        - 'mcp:<server>:<werkzeug>'
```

`deny` geht vor `ask`, und `ask` geht vor `allow`. Was keine Regel trifft, läuft wegen `mode: bypass` ohne Rückfrage.
Mehr dazu in [docs/tool-approval-modes.md](../tool-approval-modes.md).
