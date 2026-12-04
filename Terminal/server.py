#!/usr/bin/env python3
"""Local bridge between the Terminal TurboWarp extension and your shell."""

import os
import platform
import queue
import subprocess
import sys
import threading

from flask import Flask, jsonify, request
from flask_cors import CORS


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

if real_os == "android":
    shelltype = "sh"
elif real_os == "linux":
    shelltype = "bash"
elif real_os == "windows":
    shelltype = "cmd"
else:
    shelltype = "sh"

print("Using shell:", shelltype)

app = Flask(__name__)
CORS(app)

res_queue = queue.Queue()

shell = subprocess.Popen(
    [shelltype],
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
    universal_newlines=True,
)


def read_output():
    for line in shell.stdout:
        res_queue.put(line)


threading.Thread(target=read_output, daemon=True).start()


@app.route("/run", methods=["POST"])
def run():
    data = request.get_json()
    command = data.get("command", "")

    if not command.endswith("\n"):
        command += "\n"

    try:
        shell.stdin.write(command)
        shell.stdin.flush()

        output = ""
        while True:
            try:
                line = res_queue.get(timeout=0.1)
                output += line
            except queue.Empty:
                break

        return jsonify({"stdout": output, "stderr": "", "returncode": 0})

    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=3050)
