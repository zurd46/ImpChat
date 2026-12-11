# Budgets und Kosten

IMP-Chat begrenzt, wie viel jede Person mit Cloud-Modellen ausgeben kann. Lokale Modelle
(Ollama, LM Studio) laufen auf eurer eigenen Hardware und kosten nichts: Sie zählen nicht
gegen das Budget und bleiben auch nutzbar, wenn es aufgebraucht ist.

## Standard

| Einstellung | Wert |
| --- | --- |
| Budget pro Person | 20 USD pro Kalendermonat |
| Abrechnung | Listenpreise der Anbieter, 1'000'000 Credits = 1 USD |
| Rest am Monatsende | verfällt, am 1. gibt es wieder 20 USD |
| Anzeige | Restbetrag in USD im Kontomenü |
| Lokale Modelle | kostenlos (`freeOfCharge: true`) |

Jeder Modellaufruf wird mit Tokens und Kosten gespeichert (`transactions`). Ist das Budget
aufgebraucht, lehnt IMP-Chat weitere Anfragen an Cloud-Modelle ab, bis der nächste Monat beginnt.
Das gilt auch für Agenten, geplante Läufe und die API.

## Budget ändern

Für alle in `impchat.yaml`, Abschnitt `balance`:

```yaml
balance:
  enabled: true
  startBalance: 50000000     # 50 USD im ersten Monat
  refillAmount: 50000000     # 50 USD pro Monat
  refillIntervalValue: 1
  refillIntervalUnit: months # oder weeks / days
```

Danach `npm run impchat:up`. Mit `enabled: false` gibt es kein Limit mehr, die Kosten werden
weiter erfasst.

## Einzelne Personen

Guthaben gutschreiben oder fest setzen (Betrag in Credits):

```bash
docker compose -f docker-compose.yml -f docker-compose.impchat.yml exec api \
  npm run add-balance person@firma.ch 10000000   # +10 USD

docker compose -f docker-compose.yml -f docker-compose.impchat.yml exec api \
  npm run set-balance person@firma.ch 0          # Cloud-Modelle sperren

docker compose -f docker-compose.yml -f docker-compose.impchat.yml exec api \
  npm run list-balances
```

## Andere Budgets pro Rolle oder Gruppe

Der Abschnitt `balance` lässt sich pro Rolle, Gruppe oder Person überschreiben, über die
Admin-API (`/api/admin/config`). Beispiel: Rolle `ADMIN` bekommt 100 USD pro Monat.

```bash
curl -X PATCH https://chat.example.ch/api/admin/config/role/ADMIN/fields \
  -H "Authorization: Bearer <Admin-Token>" -H 'Content-Type: application/json' \
  -d '{"entries":[{"fieldPath":"balance.refillAmount","value":100000000}]}'
```

Der Aufruf braucht ein Konto mit Admin-Zugriff und wird im Audit-Protokoll festgehalten.

## Verbrauch ansehen

Unter **Insights** sehen Admins den Verbrauch nach Person, Modell und Zeitraum. Rohdaten
liefert `npm run user-stats` im `api`-Container.

## Preise für eigene Endpunkte

Für Modelle, die IMP-Chat nicht kennt, rechnet es mit einem Standardsatz. Eigene Preise
(USD pro Million Tokens) setzt ihr am Endpunkt:

```yaml
    - name: 'Mistral'
      tokenConfig:
        'mistral-large-latest': { prompt: 2, completion: 6, context: 128000 }
```
