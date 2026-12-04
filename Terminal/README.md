# Terminal

<iframe src="https://marketplace.sdisk.us/embed/@sandisk/terminal?theme=light&size=compact" width="360" height="80" title="Terminal" loading="lazy" style="border:0;max-width:100%"></iframe>

Run shell commands from TurboWarp through a small local Python bridge. Shell
sessions persist, so `cd` and other state carry between commands. Output can be
multi-line.

The extension is unsandboxed and talks to `http://127.0.0.1:3050/run` by
default. Change the address with `set bridge url to [URL]`.

## Bridge server

Install the Python dependencies and run the server on the same machine as the
browser:

    pip install -r requirements.txt
    python server.py

Then load the built extension in TurboWarp, PenguinMod or MistWarp.

The server reads `TERM_BRIDGE_HOST`, `TERM_BRIDGE_PORT`,
`TERM_BRIDGE_MAX_OUTPUT` and `TERM_BRIDGE_TIMEOUT` from the environment. It
serialises commands, keeps the shell alive between them, reports the real exit
code, and exposes a `/health` endpoint used by the extension.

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
- `clear terminal output` forgets the last result.

## Development

Build it with:

    extend validate
    extend build
    extend dev

Originally based on
[mc20000-01/terminal-turbowarp-extenson](https://github.com/mc20000-01/terminal-turbowarp-extenson)
(MIT).
