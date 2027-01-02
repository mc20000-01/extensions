#!/usr/bin/env python3
"""Local bridge between the Terminal TurboWarp extension and your shell."""

import atexit
import hashlib
import hmac
import json
import math
import os
import platform
import queue
import secrets
import subprocess
import sys
import threading
import time
import uuid
from functools import wraps
from getpass import getpass
from pathlib import Path

from flask import Flask, jsonify, request
from flask_cors import CORS

SCHEME = "http"
HOST = os.environ.get("TERM_BRIDGE_HOST", "127.0.0.1")
PORT = int(os.environ.get("TERM_BRIDGE_PORT", "3050"))
MAX_OUTPUT = int(os.environ.get("TERM_BRIDGE_MAX_OUTPUT", "1000000"))
MAX_QUEUE_LINES = max(1, int(os.environ.get("TERM_BRIDGE_MAX_QUEUE_LINES", "4096")))
WAIT_TIMEOUT = float(os.environ.get("TERM_BRIDGE_TIMEOUT", "35"))

AUTH_HEADER = "X-Bridge-Password"
AUTH_MAX_FAILURES = max(
    1, int(os.environ.get("TERM_BRIDGE_AUTH_MAX_FAILURES", "5"))
)
AUTH_WINDOW_SECONDS = max(
    1.0, float(os.environ.get("TERM_BRIDGE_AUTH_WINDOW", "300"))
)
AUTH_LOCKOUT_SECONDS = max(
    1.0, float(os.environ.get("TERM_BRIDGE_AUTH_LOCKOUT", "300"))
)
PASSWORD_LENGTH = 16
MIN_PASSWORD_SCORE = 4.0
PBKDF2_ITERATIONS = 250_000

LOWER_SET = "abcdefghijklmnopqrstuvwxyz"
UPPER_SET = LOWER_SET.upper()
DIGIT_SET = "0123456789"
SYMBOL_SET = "!@#$%^&*()-_=+[]{};:,.?~"
ALL_SETS = (LOWER_SET, UPPER_SET, DIGIT_SET, SYMBOL_SET)
ALL_CHARS = "".join(ALL_SETS)

FALLBACK_WORDS = {
    "password", "mesh", "admin", "login", "welcome", "monkey", "dragon",
    "master", "shadow", "sunshine", "princess", "football", "letmein",
    "iloveyou", "qwerty", "hello", "secret", "freedom", "whatever",
    "trustno", "batman", "superman", "summer", "winter", "love", "home",
}
LEET_MAP = str.maketrans("013457@$!", "oleastasi")
KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890"]
DICT_BITS = 12
FULL_SCORE_BITS = 64

_words = None


def load_words():
    global _words
    if _words is not None:
        return _words

    words = set(FALLBACK_WORDS)
    try:
        with open("/usr/share/dict/words", encoding="utf-8", errors="ignore") as f:
            for line in f:
                word = line.strip().lower()
                if len(word) >= 4 and word.isalpha():
                    words.add(word)
    except OSError:
        pass

    _words = words
    return words


def pool_size(password):
    pool = 0
    if any(c.islower() for c in password):
        pool += 26
    if any(c.isupper() for c in password):
        pool += 26
    if any(c.isdigit() for c in password):
        pool += 10
    if any(not c.isalnum() for c in password):
        pool += 33
    return max(pool, 2)


def shannon(password):
    size = len(password)
    counts = {}
    for char in password:
        counts[char] = counts.get(char, 0) + 1
    return -sum(
        (count / size) * math.log2(count / size) for count in counts.values()
    )


def apply_patterns(password, costs):
    size = len(password)
    low = password.lower()

    for i in range(1, size):
        if password[i] == password[i - 1]:
            costs[i] = min(costs[i], 1)

    for i in range(2, size):
        d1 = ord(low[i]) - ord(low[i - 1])
        d2 = ord(low[i - 1]) - ord(low[i - 2])
        if d1 == d2 and abs(d1) == 1:
            costs[i] = min(costs[i], 2)

    for row in KEY_ROWS:
        for line in (row, row[::-1]):
            for i in range(size - 2):
                if low[i:i + 3] in line:
                    for k in range(i + 1, i + 3):
                        costs[k] = min(costs[k], 2)

    for i in range(size):
        for length in range(size - i, 1, -1):
            if password[i:i + length] in password[:i]:
                for k in range(i, i + length):
                    costs[k] = min(costs[k], 1)
                break

    words = load_words()
    variants = [low, low.translate(LEET_MAP)]
    covered = [False] * size
    for variant in variants:
        i = 0
        while i < size:
            hit = 0
            for j in range(size, i + 3, -1):
                if variant[i:j] in words:
                    hit = j - i
                    break
            if hit:
                for k in range(i, i + hit):
                    covered[k] = True
                i += hit
            else:
                i += 1

    i = 0
    while i < size:
        if covered[i]:
            j = i
            while j < size and covered[j]:
                j += 1
            span_cost = sum(costs[i:j])
            if span_cost > DICT_BITS:
                scale = DICT_BITS / span_cost
                for k in range(i, j):
                    costs[k] *= scale
            i = j
        else:
            i += 1


def score_password(password):
    if not password:
        return 0.0, 0.0

    size = len(password)
    base = math.log2(pool_size(password))
    costs = [base] * size

    for i in range(size):
        if password[i] in password[:i]:
            costs[i] = base * 0.5

    apply_patterns(password, costs)

    bits = sum(costs)
    spontaneity = shannon(password) / math.log2(size) if size > 1 else 0.0
    bits *= 0.5 + 0.5 * min(1.0, spontaneity)

    score = 5 * min(1.0, bits / FULL_SCORE_BITS)
    return round(score, 2), bits


def password_problems(password):
    problems = []

    if len(password) != PASSWORD_LENGTH:
        problems.append(f"must be exactly {PASSWORD_LENGTH} characters long")
    if not any(c.islower() for c in password):
        problems.append("must contain a lowercase letter")
    if not any(c.isupper() for c in password):
        problems.append("must contain an uppercase letter")
    if not any(c.isdigit() for c in password):
        problems.append("must contain a digit")
    if not any(not c.isalnum() for c in password):
        problems.append("must contain a symbol")
    if not all(c.isascii() and c.isprintable() and not c.isspace() for c in password):
        problems.append("must use printable ASCII characters without spaces")

    if not problems:
        score, _ = score_password(password)
        if score < MIN_PASSWORD_SCORE:
            problems.append(
                f"score is {score:.2f}, below the required {MIN_PASSWORD_SCORE:.2f}"
            )

    return problems


def derive_password(seed, version=0, length=PASSWORD_LENGTH):
    salt = f"terminalbridge|{version}".encode("utf-8")
    key = seed.encode("utf-8")

    try:
        raw = hashlib.scrypt(key, salt=salt, n=2 ** 14, r=8, p=1, dklen=128)
    except (AttributeError, ValueError, OSError):
        raw = hashlib.pbkdf2_hmac(
            "sha256", key, salt, 200_000, dklen=128
        )

    number = int.from_bytes(raw, "big")
    chars = []
    for charset in ALL_SETS:
        number, index = divmod(number, len(charset))
        chars.append(charset[index])

    while len(chars) < length:
        number, index = divmod(number, len(ALL_CHARS))
        chars.append(ALL_CHARS[index])

    for i in range(len(chars) - 1, 0, -1):
        number, j = divmod(number, i + 1)
        chars[i], chars[j] = chars[j], chars[i]

    return "".join(chars)


def generate_password(seed):
    for version in range(200):
        password = derive_password(seed, version)
        if not password_problems(password):
            return password
    raise RuntimeError("could not generate a password that meets the policy")


def auth_file_path():
    override = os.environ.get("TERM_BRIDGE_AUTH_FILE")
    if override:
        return Path(override).expanduser()

    if os.name == "nt":
        base = Path(os.environ.get("APPDATA") or Path.home()) / "TerminalBridge"
    else:
        config = os.environ.get("XDG_CONFIG_HOME")
        base = Path(config).expanduser() if config else Path.home() / ".config"
        base = base / "terminalbridge"

    return base / "auth.json"


def hash_password(password):
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS
    )
    return {
        "version": 1,
        "algorithm": "pbkdf2_sha256",
        "iterations": PBKDF2_ITERATIONS,
        "salt": salt.hex(),
        "hash": digest.hex(),
    }


def verify_password(password, record):
    try:
        salt = bytes.fromhex(record["salt"])
        expected = bytes.fromhex(record["hash"])
        iterations = int(record["iterations"])
    except (KeyError, TypeError, ValueError):
        return False

    actual = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations
    )
    return hmac.compare_digest(actual, expected)


def save_auth_record(path, record):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temporary = path.with_name(path.name + ".tmp")
    with open(temporary, "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2)
        f.write("\n")
    os.chmod(temporary, 0o600)
    os.replace(temporary, path)


def load_auth_record(path):
    try:
        with open(path, encoding="utf-8") as f:
            record = json.load(f)
    except (OSError, ValueError) as exc:
        raise SystemExit(
            f"Could not read the saved bridge password at {path}: {exc}\n"
            "Delete that file to set a new password."
        )

    if record.get("algorithm") != "pbkdf2_sha256":
        raise SystemExit(
            f"Unsupported password record in {path}. "
            "Delete that file to set a new password."
        )
    return record


def show_generated_password(password, seed):
    print()
    print("  Password:", password)
    print("  Seed:    ", seed)
    print()
    print(
        "Enter that password in the extension with "
        "'set bridge password to [PASSWORD]'."
    )
    print("Only a salted hash is saved; the password is shown once.")


def prompt_new_password():
    print(f"First launch: protect this bridge with a {PASSWORD_LENGTH}-character password.")
    print("It must include lowercase, uppercase, a digit and a symbol, and score at least 4.00.")
    print("  1) type my own password")
    print("  2) generate one from a seed")
    print("  3) generate one from a random seed")
    choice = input("choose [3]: ").strip() or "3"

    if choice == "1":
        while True:
            password = getpass("password: ")
            confirm = getpass("confirm:  ")
            if password != confirm:
                print("Passwords did not match.")
                continue
            problems = password_problems(password)
            if problems:
                print("That password does not meet the policy:")
                for problem in problems:
                    print("  -", problem)
                continue
            return password

    seed = ""
    if choice == "2":
        seed = input("seed: ").strip()
    if not seed:
        seed = secrets.token_urlsafe(18)

    password = generate_password(seed)
    show_generated_password(password, seed)
    return password


def get_or_create_auth(path):
    if path.exists():
        record = load_auth_record(path)
        print(f"Password auth enabled ({path}).")
        return record

    env_password = os.environ.get("TERM_BRIDGE_PASSWORD")
    if env_password:
        problems = password_problems(env_password)
        if problems:
            raise SystemExit(
                "TERM_BRIDGE_PASSWORD does not meet the policy:\n  - "
                + "\n  - ".join(problems)
            )
        password = env_password
        print("Using the password from TERM_BRIDGE_PASSWORD.")
    elif sys.stdin.isatty():
        password = prompt_new_password()
    else:
        raise SystemExit(
            "No saved bridge password and no terminal to ask for one.\n"
            "Set TERM_BRIDGE_PASSWORD once on the first run, or run the server "
            "from a terminal, then start it again."
        )

    record = hash_password(password)
    save_auth_record(path, record)
    print(f"Saved the password hash to {path}.")
    return record


AUTH_ATTEMPTS = {}
AUTH_ATTEMPTS_LOCK = threading.Lock()


def _supplied_password():
    supplied = request.headers.get(AUTH_HEADER, "")
    if not supplied:
        header = request.headers.get("Authorization", "")
        if header.lower().startswith("bearer "):
            supplied = header[7:]
    return supplied


def _lock_remaining(key, now):
    state = AUTH_ATTEMPTS.get(key)
    if not state:
        return 0.0

    locked_until = state["locked_until"]
    if locked_until > now:
        return locked_until - now

    if locked_until or now - state["window_start"] > AUTH_WINDOW_SECONDS:
        AUTH_ATTEMPTS.pop(key, None)
    return 0.0


def _record_failure(key, now):
    state = AUTH_ATTEMPTS.get(key)
    if state is None or now - state["window_start"] > AUTH_WINDOW_SECONDS:
        state = {"window_start": now, "failures": 0, "locked_until": 0.0}

    state["failures"] += 1
    if state["failures"] >= AUTH_MAX_FAILURES:
        state["failures"] = 0
        state["window_start"] = now
        state["locked_until"] = now + AUTH_LOCKOUT_SECONDS
        print(
            f"Locked out {key} for {AUTH_LOCKOUT_SECONDS:.0f}s "
            f"after {AUTH_MAX_FAILURES} failed password attempts."
        )
    AUTH_ATTEMPTS[key] = state

    for other, other_state in list(AUTH_ATTEMPTS.items()):
        if (
            other != key
            and other_state["locked_until"] <= now
            and now - other_state["window_start"] > AUTH_WINDOW_SECONDS
        ):
            del AUTH_ATTEMPTS[other]


def check_auth(record):
    key = request.remote_addr or "unknown"
    now = time.monotonic()

    with AUTH_ATTEMPTS_LOCK:
        remaining = _lock_remaining(key, now)
    if remaining > 0:
        return "locked", remaining

    supplied = _supplied_password()
    if not supplied:
        # A missing password is a configuration mistake, not a guess. Do not
        # let a polling health check lock the user out before they set one.
        return "missing", 0.0

    if verify_password(supplied, record):
        with AUTH_ATTEMPTS_LOCK:
            AUTH_ATTEMPTS.pop(key, None)
        return "ok", 0.0

    now = time.monotonic()
    with AUTH_ATTEMPTS_LOCK:
        remaining = _lock_remaining(key, now)
        if remaining > 0:
            return "locked", remaining
        _record_failure(key, now)
    return "bad", 0.0


def require_auth(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        status, remaining = check_auth(AUTH_RECORD)
        if status == "ok":
            return view(*args, **kwargs)

        if status == "locked":
            retry_after = max(1, math.ceil(remaining))
            response = jsonify(
                {
                    "error": "too many failed password attempts",
                    "retry_after": retry_after,
                }
            )
            response.status_code = 429
            response.headers["Retry-After"] = str(retry_after)
            return response

        response = jsonify(
            {"error": "unauthorized", "auth": "bridge password required"}
        )
        response.status_code = 401
        response.headers["WWW-Authenticate"] = 'Bearer realm="Terminal Bridge"'
        return response

    return wrapped


def reset_saved_password():
    path = auth_file_path()
    try:
        if path.exists():
            path.unlink()
            print(f"Removed the saved password at {path}.")
        else:
            print(f"No saved password at {path}.")
    except OSError as exc:
        raise SystemExit(f"Could not remove {path}: {exc}")

    get_or_create_auth(path)
    print("Password rotated. Start the server again to use it.")


if "--reset-password" in sys.argv[1:]:
    reset_saved_password()
    raise SystemExit(0)

if "--help" in sys.argv[1:] or "-h" in sys.argv[1:]:
    print("Usage: python server.py [--reset-password]")
    print("  --reset-password  remove the saved password and set a new one")
    raise SystemExit(0)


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

AUTH_RECORD = get_or_create_auth(auth_file_path())


@app.after_request
def allow_private_network(response):
    # Chrome blocks a public page from fetching loopback unless the server
    # opts in during the Private Network Access preflight. The bridge stays
    # on 127.0.0.1; this only lets the browser reach what is already local.
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

shell = subprocess.Popen(
    shell_command,
    stdin=subprocess.PIPE,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
    universal_newlines=True,
)

# Bounded queue applies backpressure when a timed-out command leaves output
# unconsumed, without dropping lines or changing stream order.
output_queue = queue.Queue(maxsize=MAX_QUEUE_LINES)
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
@require_auth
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
@require_auth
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
    print(f"Listening on {SCHEME}://{HOST}:{PORT}")
    app.run(host=HOST, port=PORT)
