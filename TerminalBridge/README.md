# Terminal Bridge

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/terminalbridge)](https://marketplace.sdisk.us/@sandisk/terminalbridge)

Run shell commands from TurboWarp through a small local Python bridge. Shell
sessions persist, so `cd` and other state carry between commands. Output can be
multi-line.

The extension is unsandboxed and talks to `http://127.0.0.1:3050/run` by
default. Change the address with `set bridge url to [URL]`. The address and
password are not shared between projects: loading a project, including a new
empty one, resets them to the default address and no password. Each project
that needs another address or a password must set it again.

## Password

The bridge requires a password. The first time you start the server it asks
whether to type one or generate one. Generated passwords can come from a seed
you choose or from a random seed.

A password must be exactly 16 characters, contain a lowercase letter, an
uppercase letter, a digit and a symbol, and score at least 4.00 on the bundled
strength scorer. Generated passwords always meet the policy and are shown once.

Only a salted PBKDF2 hash is saved, at
`~/.config/terminalbridge/auth.json` on Linux and
`%APPDATA%\TerminalBridge\auth.json` on Windows. Set `TERM_BRIDGE_AUTH_FILE`
to use another path, or delete that file to choose a new password. For a
headless first run, set `TERM_BRIDGE_PASSWORD` instead of using the prompt.

After starting the server, give the same password to the extension with
`set bridge password to [PASSWORD]`. The `/run` and `/health` endpoints require
it in the `X-Bridge-Password` header (or as a bearer token).

Five wrong passwords from one client within five minutes lock that client out
for five minutes. A locked-out request gets HTTP `429` with `Retry-After`, and
even the correct password is refused until the lockout ends. Requests with no
password do not count, so a polling `bridge server online?` check cannot lock
you out. Change the limits with `TERM_BRIDGE_AUTH_MAX_FAILURES`,
`TERM_BRIDGE_AUTH_WINDOW` (seconds) and `TERM_BRIDGE_AUTH_LOCKOUT` (seconds).
Lockout state is kept in memory and clears when the server restarts.

To rotate the password, stop the server and run:

    python server.py --reset-password

That removes the saved hash and runs the same password prompt again. With
`TERM_BRIDGE_PASSWORD` set it uses that value instead of prompting.

## Bridge server

Install the Python dependencies and run the server on the same machine as the
browser:

    pip install -r requirements.txt
    python server.py

Then load the built extension in TurboWarp, PenguinMod or MistWarp.

The server reads `TERM_BRIDGE_HOST`, `TERM_BRIDGE_PORT`,
`TERM_BRIDGE_MAX_OUTPUT`, `TERM_BRIDGE_TIMEOUT`, `TERM_BRIDGE_AUTH_FILE`,
`TERM_BRIDGE_PASSWORD`, `TERM_BRIDGE_AUTH_MAX_FAILURES`,
`TERM_BRIDGE_AUTH_WINDOW` and `TERM_BRIDGE_AUTH_LOCKOUT` from the environment.
It serialises commands, keeps the shell alive between them, reports the real
exit code, and exposes a `/health` endpoint used by the extension.

You can also download the server and its requirements straight from the
extension's palette with the **download bridge server** and
**download requirements.txt** buttons.

## Blocks

- `run command and wait [CMD]` reports the command's output.
- `run command async [CMD]` runs the command without waiting.
- `when terminal outputs` fires after every command.
- `last terminal output`, `last terminal error`, `last exit code`,
  `last command` and `last command duration (ms)` report the most recent run.
- `command running?` is true while a command is in flight.
- `bridge server online?` checks the `/health` endpoint.
- `bridge url` reports the current address.
- `set bridge url to [URL]` points the extension at another bridge.
- `set command timeout to [MS] ms` changes the request timeout (0 disables it).
- `set bridge password to [PASSWORD]` authenticates the extension to the bridge.
- `clear terminal output` forgets the last result.

The server bounds its internal output queue to `TERM_BRIDGE_MAX_QUEUE_LINES`
lines (default `4096`). When a timed-out command leaves output unconsumed, the
queue applies backpressure to the shell writer without dropping lines or
changing stream order.

## Development

Build it with:

    extend validate
    extend build
    extend dev

Originally based on
[mc20000-01/terminal-turbowarp-extenson](https://github.com/mc20000-01/terminal-turbowarp-extenson)
(MIT).
