# Sprache: diktieren und vorlesen

IMP-Chat kann Nachrichten per Mikrofon diktieren, Antworten vorlesen und im **Gesprächsmodus** laufend zuhören und
antworten. Es gibt zwei Engines:

| Engine | Wo es läuft | Einstellung |
|---|---|---|
| **Browser** (Standard) | Spracherkennung und Stimme des Browsers. Chrome und Edge senden Audio dafür an ihren Hersteller. | Sofort nutzbar |
| **Extern** (lokal) | Im Dienst `speech` auf deinem Server: Whisper für die Erkennung, Piper mit der deutschen Stimme „Thorsten“ fürs Vorlesen. Kein Audio verlässt den Server. | Einstellungen → Sprache → Engine **Extern** |

Hochgeladene Audiodateien schreibt IMP-Chat über den lokalen Dienst ab.

## Lokaler Sprachdienst

`npm run impchat:up` startet ihn mit ([Speaches](https://github.com/speaches-ai/speaches) `0.8.3`, CPU, MIT-Lizenz):

- `speech`: OpenAI-kompatibler Dienst, nur im internen Netz `speech` erreichbar und mit `SPEECH_API_KEY` geschützt.
- `speech-models`: lädt beim ersten Start einmalig die Modelle `Systran/faster-whisper-small` (Erkennung) und
  `speaches-ai/piper-de_DE-thorsten-medium` (Stimme) von Hugging Face und beendet sich danach. Die Modelle liegen
  im Volume `speech-models`.

`SPEECH_API_KEY` erzeugt `npm run impchat:setup`. Für eine bestehende `.env` einmalig ergänzen:

```bash
echo "SPEECH_API_KEY=$(openssl rand -hex 32)" >> .env
```

## Modelle wechseln

Genauere Erkennung (mehr RAM und CPU): in `impchat.yaml` unter `speech.stt.openai.model` z. B.
`Systran/faster-whisper-medium` eintragen und das Modell einmal laden:

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml exec speech \
  sh -c 'curl -fsS -X POST -H "Authorization: Bearer $API_KEY" http://127.0.0.1:8000/v1/models/Systran/faster-whisper-medium'
```

Andere deutsche Stimmen: `speaches-ai/piper-de_DE-kerstin-low`, `-ramona-low`, `-eva_k-x_low`, `-thorsten-high`.
Dafür `speech.tts.openai.model` und `voices` anpassen und das Modell auf dieselbe Weise laden.
