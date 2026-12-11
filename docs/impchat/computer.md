# Bot-Computer mit Live-Ansicht

Der Browser, den die Agenten über das MCP-Werkzeug **Browser** bedienen, läuft nicht mehr unsichtbar
(headless), sondern auf einem virtuellen Bildschirm. Diesen Bildschirm siehst du live im eigenen Browser
und kannst jederzeit selbst Maus und Tastatur übernehmen – etwa für einen Login, ein Captcha oder um
zu prüfen, was der Agent gerade tut.

## Öffnen

1. `npm run impchat:setup` erzeugt `VNC_PASSWORD` in `.env`. Bestehende Installationen: Zeile
   `VNC_PASSWORD=<8 Zeichen>` von Hand in `.env` ergänzen (z. B. `openssl rand -hex 4`).
2. `npm run impchat:up` (baut das Image `impchat-computer:local` beim ersten Start).
3. <http://localhost:6080> öffnen, **Connect** klicken, `VNC_PASSWORD` eingeben.

Im Chat einen Assistenten mit Browser-Werkzeug (z. B. **Web-Aufgabe**) starten – die Schritte erscheinen
in der Live-Ansicht. Den Port ändert `COMPUTER_VIEW_PORT` in `.env`.

Ohne `VNC_PASSWORD` startet der Browser trotzdem; nur die Live-Ansicht bleibt aus.

## Wichtig zu wissen

- **Ein gemeinsamer Bildschirm.** Alle Agenten-Läufe teilen sich diesen einen Browser (Container
  `impchat-browser`); jeder Lauf bekommt zwar ein eigenes, sauberes Browser-Profil (`--isolated`), aber
  alle Fenster erscheinen auf demselben Bildschirm. Wer die Live-Ansicht öffnet, sieht alles, was gerade
  läuft. Geeignet für Einzelpersonen und kleine Teams.
- **Eingriffe wirken sofort.** Klicks und Eingaben in der Live-Ansicht gehen an denselben Browser, den der
  Agent bedient. Während ein Lauf aktiv ist, nur gezielt eingreifen (z. B. Login), sonst arbeitet der Agent
  mit einem veränderten Zustand weiter.
- **Schwaches Passwort, deshalb nur lokal.** VNC wertet nur die ersten 8 Zeichen des Passworts aus und die
  Verbindung zwischen Browser und noVNC ist unverschlüsselt (HTTP). Der Port ist deshalb nur auf
  `127.0.0.1` veröffentlicht. **Nie** auf `0.0.0.0` umstellen oder ungeschützt ins Internet stellen.
- **Isolation bleibt.** Der Browser hängt weiterhin nur im Netzwerk `browser`: Von Agenten geöffnete Seiten
  erreichen weder MongoDB noch Meilisearch noch die RAG-API. Der MCP-Port 8931 ist nicht veröffentlicht.

## Von einem anderen Rechner zusehen

Über einen SSH-Tunnel, nicht über eine Portfreigabe:

```bash
ssh -L 6080:127.0.0.1:6080 user@server
```

Danach auf dem eigenen Rechner <http://localhost:6080> öffnen.

## Technik

`utils/docker/computer/Dockerfile` erweitert das per Digest fixierte Image
`mcr.microsoft.com/playwright/mcp` um Xvfb (virtueller Bildschirm, 1280×800), Fluxbox, x11vnc (nur auf
`localhost` im Container) und noVNC/websockify. Das Passwort gelangt über eine private Datei an x11vnc,
die nach dem Lesen gelöscht wird, und erscheint nicht in der Prozessliste. Die Bildschirmgrösse ändert
`SCREEN` (Standard `1280x800x24`) im Dienst `playwright`.
