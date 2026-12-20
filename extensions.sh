#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

usage() {
  cat <<'EOF'
Build, publish, release and ship every extension in this repo.

Usage: ./extensions.sh [actions] [options]

Actions (combine them):
  -b, --build            Validate and build every extension into build/ (default)
  -p, --publish          Build and publish every extension to the marketplace
  -r, --release          Create or update a Rotur release for the current commit
  -c, --commit MESSAGE   Stage and commit all changes with MESSAGE
      --push             Push the current branch
  -h, --help             Show this help

Options:
  -t, --token TOKEN      Marketplace token. Omit it to use `extend login`
  -m, --message MESSAGE  Commit message (same as --commit)

Examples:
  ./extensions.sh
  ./extensions.sh --publish
  ./extensions.sh --publish --token "$TRIFLARE_TOKEN"
  ./extensions.sh --release --commit "Update extensions" --push
EOF
}

token=""
message=""
want_build=0
want_publish=0
want_release=0
want_commit=0
want_push=0

while [ $# -gt 0 ]; do
  case "$1" in
    -b | --build) want_build=1; shift ;;
    -p | --publish) want_publish=1; shift ;;
    -r | --release) want_release=1; shift ;;
    -c | --commit)
      [ $# -ge 2 ] || { echo "error: $1 needs a message" >&2; exit 2; }
      want_commit=1
      message="$2"
      shift 2
      ;;
    --push) want_push=1; shift ;;
    -t | --token)
      [ $# -ge 2 ] || { echo "error: $1 needs a token" >&2; exit 2; }
      token="$2"
      shift 2
      ;;
    -m | --message)
      [ $# -ge 2 ] || { echo "error: $1 needs a message" >&2; exit 2; }
      want_commit=1
      message="$2"
      shift 2
      ;;
    -h | --help) usage; exit 0 ;;
    *) echo "error: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ "$want_build$want_publish$want_release$want_commit$want_push" = "00000" ]; then
  want_build=1
fi

if command -v extend >/dev/null 2>&1; then
  EXTEND=(extend)
else
  EXTEND=(npx --yes @triflarejs/extend@latest)
fi

extensions=()
for config in */extend.yaml */extend.yml; do
  [ -e "$config" ] || continue
  dir="${config%/extend.yaml}"
  dir="${dir%/extend.yml}"
  case " ${extensions[*]-} " in *" $dir "*) continue ;; esac
  extensions+=("$dir")
done

if [ "${#extensions[@]}" -eq 0 ]; then
  echo "error: no extensions with an extend.yaml found" >&2
  exit 1
fi

yaml_value() {
  local file="$1" key="$2"
  { grep -m1 "^[[:space:]]*${key}:" "$file" || true; } |
    sed "s/^[[:space:]]*${key}: *//" |
    tr -d "\"'" |
    xargs || true
}

build_all() {
  rm -rf build
  mkdir -p build
  for dir in "${extensions[@]}"; do
    echo "== $dir"
    local config="extend.yaml"
    [ -f "$dir/extend.yaml" ] || config="extend.yml"
    (cd "$dir" && "${EXTEND[@]}" validate --config "$config" && "${EXTEND[@]}" build --config "$config")

    local output_path version ext_id full_output config
    config="$dir/extend.yaml"
    [ -f "$config" ] || config="$dir/extend.yml"
    output_path=$(yaml_value "$config" outputPath)
    [ -n "$output_path" ] || output_path="dist/extension.js"
    if [[ "$output_path" == ../* ]]; then
      full_output="$(realpath "$dir/$output_path")"
    else
      full_output="$dir/$output_path"
    fi
    version=$(yaml_value "$config" version)
    ext_id=$(yaml_value "$config" id)

    [ -n "$ext_id" ] || { echo "  !! missing id in $config" >&2; exit 1; }
    [ -n "$version" ] || { echo "  !! missing version in $config" >&2; exit 1; }

    if [ ! -f "$full_output" ]; then
      echo "  !! output not found: $full_output" >&2
      exit 1
    fi

    cp "$full_output" "build/${ext_id}-v${version}.js"
    cp "$full_output" "build/${ext_id}-latest.js"
    echo "  -> build/${ext_id}-v${version}.js"
  done
}

publish_one() {
  local dir="$1" config log rc
  config="extend.yaml"
  [ -f "$dir/extend.yaml" ] || config="extend.yml"

  while true; do
    log="$(mktemp)"
    set +e
    if [ -n "$token" ]; then
      (cd "$dir" && "${EXTEND[@]}" publish --config "$config" --token "$token") 2>&1 | tee "$log"
    else
      (cd "$dir" && "${EXTEND[@]}" publish --config "$config") 2>&1 | tee "$log"
    fi
    rc=${PIPESTATUS[0]}
    set -e

    if [ "$rc" -eq 0 ]; then
      rm -f "$log"
      return 0
    fi

    if grep -Eqi "awaiting review|Only one version can wait for review" "$log"; then
      echo "  .. awaiting review; retrying in 30s"
      rm -f "$log"
      sleep 30
      continue
    fi

    rm -f "$log"
    return "$rc"
  done
}

publish_all() {
  for dir in "${extensions[@]}"; do
    echo "== publishing $dir"
    publish_one "$dir"
  done
}

rotur_api="https://git.rotur.dev/api/v1/repos/SanDisk/marketplace-extensions"
rotur_auth=()
rotur_sha=""
rotur_release_id=""

json_get() {
  local path="$1"
  node -e '
    let s = "";
    process.stdin.on("data", (d) => s += d);
    process.stdin.on("end", () => {
      try {
        let value = JSON.parse(s);
        for (const key of process.argv[1].split(".")) {
          value = value == null ? undefined : value[key];
        }
        if (value !== undefined && value !== null) process.stdout.write(String(value));
      } catch {}
    });
  ' "$path"
}

json_asset_id() {
  local name="$1"
  node -e '
    let s = "";
    process.stdin.on("data", (d) => s += d);
    process.stdin.on("end", () => {
      try {
        const release = JSON.parse(s);
        const asset = (release.assets || []).find((item) => item.name === process.argv[1]);
        if (asset) process.stdout.write(String(asset.id));
      } catch {}
    });
  ' "$name"
}

init_rotur_auth() {
  local creds user pass
  if [ -n "${ROTUR_TOKEN:-}" ]; then
    rotur_auth=(-H "Authorization: token ${ROTUR_TOKEN}")
    return
  fi
  creds="$(printf 'protocol=https\nhost=git.rotur.dev\n\n' | git credential fill 2>/dev/null || true)"
  user="$(printf '%s\n' "$creds" | sed -n 's/^username=//p' | head -n1)"
  pass="$(printf '%s\n' "$creds" | sed -n 's/^password=//p' | head -n1)"
  if [ -z "$pass" ]; then
    echo "error: set ROTUR_TOKEN or store git credentials for git.rotur.dev" >&2
    exit 1
  fi
  rotur_auth=(--user "$user:$pass")
}

ensure_rotur_release() {
  local tag="$1" title="$2" notes="$3" json
  json="$(curl -fsS "${rotur_auth[@]}" "$rotur_api/releases/tags/$tag" 2>/dev/null || true)"
  rotur_release_id="$(printf '%s' "$json" | json_get id)"
  if [ -n "$rotur_release_id" ]; then
    echo "== updating release $tag"
    curl -fsS -X PATCH "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "{\"name\":\"$title\",\"body\":\"$notes\",\"target_commitish\":\"$rotur_sha\"}" \
      "$rotur_api/releases/$rotur_release_id" >/dev/null
  else
    echo "== creating release $tag"
    curl -fsS -X POST "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "{\"tag_name\":\"$tag\",\"target_commitish\":\"$rotur_sha\",\"name\":\"$title\",\"body\":\"$notes\"}" \
      "$rotur_api/releases" >/dev/null
    json="$(curl -fsS "${rotur_auth[@]}" "$rotur_api/releases/tags/$tag")"
    rotur_release_id="$(printf '%s' "$json" | json_get id)"
  fi
  if [ -z "$rotur_release_id" ]; then
    echo "error: could not create or find release $tag" >&2
    exit 1
  fi
}

upload_rotur_assets() {
  local id="$1" json file name asset_id
  json="$(curl -fsS "${rotur_auth[@]}" "$rotur_api/releases/$id")"
  for file in build/*.js; do
    name="$(basename "$file")"
    asset_id="$(printf '%s' "$json" | json_asset_id "$name")"
    if [ -n "$asset_id" ]; then
      curl -fsS -X DELETE "${rotur_auth[@]}" "$rotur_api/releases/$id/assets/$asset_id" >/dev/null
    fi
    curl -fsS -X POST "${rotur_auth[@]}" \
      -F "attachment=@$file" "$rotur_api/releases/$id/assets?name=$name" >/dev/null
    echo "  -> $name"
  done
}

release_all() {
  local files=()
  files=(build/*.js)
  if [ ! -e "${files[0]}" ]; then
    echo "error: no build artifacts; run --build first" >&2
    exit 1
  fi

  rotur_sha="$(git rev-parse HEAD)"
  init_rotur_auth

  ensure_rotur_release "build-$rotur_sha" "$rotur_sha" "Built from commit $rotur_sha"
  upload_rotur_assets "$rotur_release_id"

  ensure_rotur_release "build-latest" "Latest build" "Latest builds from commit $rotur_sha"
  upload_rotur_assets "$rotur_release_id"
}

if [ "$want_build" -eq 1 ] || [ "$want_publish" -eq 1 ] || [ "$want_release" -eq 1 ]; then
  build_all
fi

if [ "$want_publish" -eq 1 ]; then
  publish_all
fi

if [ "$want_commit" -eq 1 ]; then
  echo "== git commit"
  git add -A
  if git diff --cached --quiet; then
    echo "  nothing to commit"
  else
    git commit -m "$message"
  fi
fi

if [ "$want_push" -eq 1 ]; then
  echo "== git push"
  git push
fi

if [ "$want_release" -eq 1 ]; then
  release_all
fi
