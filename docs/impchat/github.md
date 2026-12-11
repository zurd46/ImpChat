# GitHub

Agenten arbeiten mit Issues, Pull Requests, Code-Suche und Repositories über den offiziellen
[GitHub-MCP-Server](https://github.com/github/github-mcp-server) (`https://api.githubcopilot.com/mcp/`).

## So einfach geht es

**Einmalig, durch den Administrator:**

```bash
npm run impchat:connect github
npm run impchat:up
```

Der Assistent zeigt, was im Formular [New OAuth App](https://github.com/settings/applications/new) einzutragen ist:

| Feld | Wert |
|---|---|
| Application name | `IMP-Chat` |
| Homepage URL | `<DOMAIN_SERVER>`, lokal `http://localhost:3080` |
| Authorization callback URL | `<DOMAIN_SERVER>/api/mcp/github/oauth/callback` |

Danach *Register application*, die **Client ID** kopieren, *Generate a new client secret* wählen und beides im
Assistenten einfügen. Für eine Organisation legst du die App unter *Organisation → Settings → Developer settings →
OAuth Apps* an.

**Danach, durch jede Person:** im Chat im Werkzeug-Menü **GitHub** wählen → **Verbinden** → bei GitHub anmelden und
*Authorize* klicken.

Angefragte Rechte: `repo`, `read:org`, `read:user`, `gist`, `notifications` (in `impchat.yaml`,
`mcpServers.github.oauth.scope`). Schreibende Aktionen wie Issues anlegen, mergen oder pushen brauchen jedes Mal eine
[Freigabe](approvals.md).

In Organisationen mit OAuth-App-Beschränkung muss ein Owner die App einmal freigeben
(*Settings → Third-party access*).
