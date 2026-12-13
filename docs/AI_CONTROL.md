# External AI control

Let an outside agent (Codex, Claude, a script) drive Riffmancer without
mouse automation. Local-first and opt-in on both sides:

1. **Backend** — off unless started with the env flag, bound to localhost:

   ```bash
   cd backend
   RIFFMANCER_AI_CONTROL=1 .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
   # optional shared token:
   RIFFMANCER_AI_CONTROL=1 RIFFMANCER_AI_CONTROL_TOKEN=change-me \
     .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

2. **Frontend** — open the Workstation (`#/workstation`) and turn on
   **External AI control**. The page polls the local queue every 2 s,
   validates each command, and runs it. Toggle off = nothing runs.
   No telemetry, nothing leaves localhost.

## Commands

POST one JSON object per command to `http://127.0.0.1:8000/api/control`
(add `-H "X-Riffmancer-Token: change-me"` if a token is set):

| Command | Body | Effect |
|---|---|---|
| genre | `{"command":"genre","genre":"darkwave"}` | Load a Beat Maker genre as the style band |
| tempo | `{"command":"tempo","bpm":128}` | Set band tempo (40–240) |
| play / stop | `{"command":"play"}` | Start/stop the style band |
| fill | `{"command":"fill"}` | Queue a drum fill next bar |
| preset | `{"command":"preset","preset":"acid-lead"}` | Load a workstation sound |
| arp | `{"command":"arp","on":true,"pattern":"up-down","division":"16n","octaves":1,"gate":0.7}` | Arpeggiator settings (all fields optional) |
| octave | `{"command":"octave","shift":1}` | Keyboard octave shift (-1..3) |
| split | `{"command":"split","note":60}` | Split point MIDI note |
| chord | `{"command":"chord","degree":6}` | Point the band at a scale degree (1–7) |
| note | `{"command":"note","midi":69,"velocity":0.85,"seconds":0.6}` | Play one note on the workstation sound |
| setlist-next / setlist-previous | `{"command":"setlist-next"}` | Advance the Live Mode setlist |

Genre ids: post-punk, metal, punk, drum-and-bass, reggaeton, darkwave,
ebm, darksynth, phonk, norteno, shoegaze, boom-bap, house.
Preset ids are in `frontend/src/workstation/presets.ts`.

## curl examples

```bash
curl -X POST localhost:8000/api/control -H 'Content-Type: application/json' \
  -d '{"command":"genre","genre":"phonk"}'
curl -X POST localhost:8000/api/control -H 'Content-Type: application/json' \
  -d '{"command":"preset","preset":"cowbell"}'
curl -X POST localhost:8000/api/control -H 'Content-Type: application/json' \
  -d '{"command":"play"}'
curl localhost:8000/api/control/status
```

Responses: `202 {"queued": n}` on success; `404` when AI control is off;
`401` on token mismatch; `422` on malformed JSON; `503` when the queue
is full (64) because no page is polling. Invalid command *semantics*
(unknown genre/preset) are caught by the frontend parser and shown on
the Workstation page; they never crash playback.

Security notes: this is a localhost control surface, not a network API.
Never bind the backend to 0.0.0.0 with AI control on. The token is a
shared secret for other local processes, not internet-grade auth.
