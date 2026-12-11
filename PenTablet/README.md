# Pens and Tablets

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/pentablet)](https://marketplace.sdisk.us/@sandisk/pentablet)

Read pen and touch input from a drawing tablet in TurboWarp, PenguinMod and
MistWarp. The extension connects to PadStation's localhost event store, so it
gets the data a normal browser pointer cannot:
pressure, the active tool (pen, eraser or finger), and the full down/move/up
sequence.

PadStation runs on the same machine as the browser. It receives plus/minus and
touch/pen input from an iPad, and in `websocket` mode it keeps strokes in memory
instead of injecting them into the desktop. The extension reads that store; it
never injects input itself.

## Setup

1. Start PadStation and switch it to the store mode:

   ```sh
   padctl input set websocket
   padctl input status
   ```

2. In the project, run `connect to padstation at [ws://127.0.0.1:8765/ws]`.
3. Use `padstation connected?` to wait for the socket, then the pen reporters
   and the event hats.

`check padstation at [URL]` performs an HTTP pull from
`/api/pointer/events`, which confirms the server is reachable and reports its
pointer mode and whether it carries pressure. `padstation online?`,
`padstation pointer mode` and `padstation pressure available?` show that result.
The server must allow requests from the editor page; PadStation's HTTP API
already sends CORS headers and the Private Network Access opt-in.

## Blocks

### Connection

- `connect to padstation at [URL]` opens the WebSocket (default
  `ws://127.0.0.1:8765/ws`). Connecting again replaces the previous socket.
- `disconnect from padstation` closes it.
- `padstation connected?` is true while the socket is open.
- `padstation url` reports the address in use.
- `check padstation at [URL]` pulls `/api/pointer/events` over HTTP.
- `padstation online?`, `padstation pointer mode` and
  `padstation pressure available?` report the most recent check or hello.
- `last padstation error` reports the last socket/fetch error.

### Pen

- `pen x (0-1)` and `pen y (0-1)` are the normalized position from the tablet,
  with the origin at the top left.
- `pen stage x` and `pen stage y` map that position onto the current stage
  (`-240..240` and `-180..180` by default), so a stroke can be drawn directly.
- `pen pressure` is `0-1`.
- `pen touching?` is true between a `down` and the matching `up`.
- `pen tool` is `pen`, `eraser` or `finger`.
- `last pointer event` is `down`, `move`, `up` or `tap`.
- `last pointer sequence` and `pointer events received` expose the server
  sequence number and session count.
- `reset pointer state` clears the last event, sequence, down state and count.

### Events

- `when padstation sends a pointer event` fires for every accepted event.
- `when pen touches down`, `when pen lifts` and `when pen moves` fire for the
  matching kind. A `tap` fires both the down and up hats.

While connecting, PadStation replays its last 64 events. The extension applies
them to the pen state but does not fire hats for them, so a project does not
redraw the whole buffered stroke when it connects.

## PadStation event store

These are the endpoints the extension uses. They are part of PadStation, not of
this extension.

### WebSocket

`ws://127.0.0.1:8765/ws`, standard RFC 6455 handshake with no path parameters.
On connect the server sends:

1. `{"type":"hello","pointer":"websocket-store","pointer_mode":"websocket","pressure":true,"ips":[...],"port":8765,"seq":N,"smoothing":true}`
2. the last 64 stored events, in order.

After that every accepted event is pushed as its own JSON message, using the
same record shape as the HTTP API. Events sent by the client are written to the
store and broadcast to the other clients, skipping the sender. Ping frames are
answered with pong, and a `{"type":"ping"}` message gets
`{"type":"pong","seq":N}`.

### HTTP pull

```http
GET /api/pointer/events?after=<seq>&limit=<n>
```

`after` returns only events with a greater `seq` (default 0); `limit` is 1-512
(default 128). The response:

```json
{
  "ok": true,
  "seq": 412,
  "pointer_mode": "websocket",
  "pressure": true,
  "events": [
    {"type": "pointer", "seq": 411, "kind": "down",
     "x": 0.42, "y": 0.31, "w": 1024, "h": 768,
     "pressure": 0.37, "tool": "pen", "time": 1765310000.1}
  ]
}
```

Poll with the newest `seq` as `after`; the buffer is ordered, so no event is
lost between polls.

### Posting events

`POST /api/pointer` and the WebSocket accept the same event objects:

```json
{"events": [
  {"type": "down", "x": 0.5, "y": 0.5, "w": 100, "h": 100,
   "pressure": 0.6, "tool": "pen"}
]}
```

`type` is `down`, `move`, `up` or `tap`; `x`/`y` are normalized 0-1; `w`/`h`
are the source dimensions; `pressure` is 0-1; `tool` is `pen`, `eraser` or
`finger`. One to 512 events per batch.

## Pointer modes and pressure

PadStation can also inject input into the desktop, but this extension reads the
store, so choose `websocket` for drawing projects:

| Mode | Injects | Pressure |
| --- | --- | --- |
| `pen` | uinput `PadStation Pen` tablet | `ABS_PRESSURE` 0-4095 |
| `touch` | uinput multitouch touchscreen | `ABS_MT_PRESSURE` 0-255 |
| `mouse` | uinput absolute pointer | `ABS_PRESSURE` 0-4095 |
| `websocket` | nothing, keeps strokes in the store | in the event records |
| `xtest` | X11 XTEST only | no |
| `log` | nothing, logs strokes | no |

On Wayland, pen and touch delivery depend on the compositor: it must advertise
the touch capability for touch, and implement tablet-v2 for the pen. A
compositor that only advertises `pointer keyboard` silently drops those devices
even though the kernel device works. `/api/state` exposes a `wayland` object
with `touch` and `tablet` flags and `padctl input status` prints warnings. The
store (`websocket`) path does not depend on the compositor at all, which is why
it is the recommended mode here.

## Environment

PadStation reads these variables; the extension needs none.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PADSTATION_POINTER` | saved mode / `pen` | Force the pointer mode |
| `PADSTATION_STATE` | `padstation/state` | Where the mode is saved |
| `PADSTATION_SMOOTH` | `1` | One-Euro pointer smoothing |
| `PADSTATION_WAYLAND_PROBE` | `1` | `0` skips the compositor probe |
| `HOST`, `PORT` | `0.0.0.0`, `8765` | HTTP/WebSocket bind address |

If the server does not listen on `127.0.0.1`, point the block at the right
`ws://` address and use the matching HTTP origin for `check padstation`.

## Development

```sh
extend validate
extend build
extend dev
```
