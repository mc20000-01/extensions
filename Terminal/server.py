#!/usr/bin/env python3
"""Local bridge between the Terminal TurboWarp extension and your shell."""

import atexit
import os
import platform
import queue
import subprocess
import sys
import threading
import uuid

from flask import Flask, jsonify, request
from flask_cors import CORS

HOST = os.environ.get("TERM_BRIDGE_HOST", "127.0.0.1")
PORT = int(os.environ.get("TERM_BRIDGE_PORT", "3050"))
MAX_OUTPUT = int(os.environ.get("TERM_BRIDGE_MAX_OUTPUT", "1000000"))
WAIT_TIMEOUT = float(os.environ.get("TERM_BRIDGE_TIMEOUT", "35"))


def detect_os():
    system = platform.system()

    if system == "Windows":
        return "windows"

    if system == "Darwin":
        return "mac"

    if system == "Linux":
        if "ANDROID_DATA" in os.environ or "PYDROID_APP" in os.environ:
            return "android"
        if "/data/data/" in sys.executable:
            return "android"
        return "linux"

    return "unknown"


real_os = detect_os()
print("Detected OS:", real_os)

if real_os == "windows":
    shell_command = ["cmd", "/V:ON"]
elif real_os == "android":
    shell_command = ["sh"]
elif real_os == "linux":
    shell_command = ["bash"]
elif real_os == "mac":
    shell_command = ["bash"]
else:
    shell_command = ["sh"]

print("Using shell:", " ".join(shell_command))

app = Flask(__name__)
CORS(app)

shell = subprocess.Popen(
    shell_command,
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
    universal_newlines=True,
)

output_queue = queue.Queue()
shell_lock = threading.Lock()
shell_alive = True


def read_output():
    global shell_alive
    try:
        for line in shell.stdout:
            output_queue.put(line)
    finally:
        shell_alive = False
        output_queue.put(None)


threading.Thread(target=read_output, daemon=True).start()


def shutdown():
    try:
        if shell.poll() is None:
            shell.terminate()
    except Exception:
        pass


atexit.register(shutdown)


def build_command(command, token):
    if real_os == "windows":
        return f"{command}\r\n& echo __TERM_{token}__!ERRORLEVEL!\r\n"
    return f"{command}\nprintf '__TERM_{token}__%s\\n' \"$?\"\n"


def parse_marker(line, token):
    marker = f"__TERM_{token}__"
    index = line.find(marker)
    if index == -1:
        return None
    tail = line[index + len(marker):].strip().split()
    if not tail:
        code = 0
    else:
        try:
            code = int(tail[0])
        except ValueError:
            code = 0
    return line[:index], code


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "ok": True,
            "os": real_os,
            "shell": " ".join(shell_command),
            "pid": shell.pid,
            "alive": shell.poll() is None,
        }
    )


@app.route("/run", methods=["POST"])
def run():
    data = request.get_json(silent=True) or {}
    command = data.get("command", "")

    if not isinstance(command, str) or not command.strip():
        return jsonify({"error": "command must be a non-empty string"}), 400
    if not shell_alive or shell.poll() is not None:
        return jsonify({"error": "shell is not running"}), 503

    token = uuid.uuid4().hex

    with shell_lock:
        try:
            shell.stdin.write(build_command(command, token))
            shell.stdin.flush()
        except Exception as exc:
            return jsonify({"error": str(exc)}), 500

        output = []
        size = 0
        truncated = False
        returncode = None

        while True:
            try:
                line = output_queue.get(timeout=WAIT_TIMEOUT)
            except queue.Empty:
                break

            if line is None:
                return (
                    jsonify(
                        {
                            "stdout": "".join(output),
                            "stderr": "shell exited",
                            "returncode": None,
                            "truncated": truncated,
                        }
                    ),
                    503,
                )

            parsed = parse_marker(line, token)
            if parsed is not None:
                prefix, returncode = parsed
                if prefix and size < MAX_OUTPUT:
                    remaining = MAX_OUTPUT - size
                    chunk = prefix[:remaining]
                    output.append(chunk)
                    size += len(chunk)
                    if len(prefix) > remaining:
                        truncated = True
                break

            if size < MAX_OUTPUT:
                remaining = MAX_OUTPUT - size
                chunk = line[:remaining]
                output.append(chunk)
                size += len(chunk)
                if len(line) > remaining:
                    truncated = True
            else:
                truncated = True

        return jsonify(
            {
                "stdout": "".join(output),
                "stderr": "",
                "returncode": returncode,
                "truncated": truncated,
            }
        )


if __name__ == "__main__":
    print(f"Listening on http://{HOST}:{PORT}")
    app.run(host=HOST, port=PORT)
