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
                         (fewest build warnings first, so review delays come last)
  -r, --release          Create or update a Rotur release for the current commit
      --vbump [LEVEL]    Bump every extension version (patch, minor or major;
                         default patch) and update index.html
      --version-bump     Alias for --vbump
  -c, --commit MESSAGE   Stage and commit all changes with MESSAGE
      --push             Push the current branch
  -h, --help             Show this help

Options:
  -t, --token TOKEN      Marketplace token. Defaults to $TRIFLARE_TOKEN.
                         Omit to use `extend login`
  -m, --message MESSAGE  Commit message (same as --commit)

Examples:
  ./extensions.sh
  ./extensions.sh --publish
  ./extensions.sh --vbump --publish
  ./extensions.sh --vbump minor --publish --token "$TRIFLARE_TOKEN"
  ./extensions.sh --release --commit "Update extensions" --push
EOF
}

token="${TRIFLARE_TOKEN:-}"
message=""
want_build=0
want_publish=0
want_release=0
want_commit=0
want_push=0
want_vbump=0
bump_level="patch"

while [ $# -gt 0 ]; do
  case "$1" in
    -b | --build) want_build=1; shift ;;
    -p | --publish) want_publish=1; shift ;;
    -r | --release) want_release=1; shift ;;
    --vbump | --version-bump)
      want_vbump=1
      if [ $# -ge 2 ]; then
        case "$2" in
          major | minor | patch) bump_level="$2"; shift 2 ;;
          *) shift ;;
        esac
      else
        shift
      fi
      ;;
    --vbump=* | --version-bump=*)
      want_vbump=1
      bump_level="${1#*=}"
      shift
      ;;
    -c | --commit | -m | --message)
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
    -h | --help) usage; exit 0 ;;
    *) echo "error: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ "$want_build$want_publish$want_release$want_commit$want_push$want_vbump" = "000000" ]; then
  want_build=1
fi

case "$bump_level" in
  major | minor | patch) ;;
  *) echo "error: bump level must be major, minor or patch" >&2; exit 2 ;;
esac

if command -v extend >/dev/null 2>&1; then
  EXTEND=(extend)
else
  EXTEND=(npx --yes @triflarejs/extend@latest)
fi

tmp_files=()
cleanup() {
  if [ "${#tmp_files[@]}" -gt 0 ]; then
    rm -f "${tmp_files[@]}"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM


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

declare -A warning_counts=()
declare -A build_failed=()

config_for() {
  local dir="$1"
  if [ -f "$dir/extend.yaml" ]; then
    printf '%s\n' "$dir/extend.yaml"
  else
    printf '%s\n' "$dir/extend.yml"
  fi
}

yaml_value() {
  local file="$1" key="$2"
  sed -n "s/^[[:space:]]*${key}:[[:space:]]*//p" "$file" |
    head -n1 |
    sed 's/[[:space:]]*$//' |
    tr -d "\"'" |
    sed 's/^[[:space:]]*//'
}

bump_semver() {
  local version="$1" level="$2" major minor patch
  if [[ ! "$version" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+) ]]; then
    echo "error: invalid version: $version" >&2
    return 1
  fi
  major="${BASH_REMATCH[1]}"
  minor="${BASH_REMATCH[2]}"
  patch="${BASH_REMATCH[3]}"
  case "$level" in
    major) major=$((major + 1)); minor=0; patch=0 ;;
    minor) minor=$((minor + 1)); patch=0 ;;
    patch) patch=$((patch + 1)) ;;
  esac
  printf '%s.%s.%s\n' "$major" "$minor" "$patch"
}

bump_all_versions() {
  local dir config old_version new_version ext_id
  local count=0
  local -a updates=()

  echo "== bumping versions ($bump_level)"
  for dir in "${extensions[@]}"; do
    config="$(config_for "$dir")"
    old_version="$(yaml_value "$config" version)"
    ext_id="$(yaml_value "$config" id)"
    if [ -z "$old_version" ]; then
      echo "error: missing version in $config" >&2
      exit 1
    fi
    if [ -z "$ext_id" ]; then
      echo "error: missing id in $config" >&2
      exit 1
    fi
    if ! grep -qE '^version:' "$config"; then
      echo "error: no top-level version line in $config" >&2
      exit 1
    fi
    if ! new_version="$(bump_semver "$old_version" "$bump_level")"; then
      exit 1
    fi
    sed -i -E "s|^version:[[:space:]]*.*$|version: \"${new_version}\"|" "$config"
    updates+=("${ext_id}:${old_version}:${new_version}")
    printf '  %-18s %s -> %s\n' "$dir" "$old_version" "$new_version"
    count=$((count + 1))
  done

  if [ -f index.html ] && [ "${#updates[@]}" -gt 0 ]; then
    node -e '
      const fs = require("fs");
      const updates = new Map();
      for (const arg of process.argv.slice(1)) {
        const [id, oldVersion, newVersion] = arg.split(":");
        if (id) updates.set(id, newVersion);
      }
      let html = fs.readFileSync("index.html", "utf8");
      let updated = 0;
      html = html.replace(/<article>[\s\S]*?<\/article>/g, (block) => {
        for (const [id, newVersion] of updates) {
          if (!block.includes(`/@sandisk/${id}"`)) continue;
          let next = block.replace(/<small>v[^<]*<\/small>/, `<small>v${newVersion}</small>`);
          next = next.replace(new RegExp(`/${id}-v[0-9A-Za-z.+-]+\\.js`, "g"), `/${id}-v${newVersion}.js`);
          if (next !== block) updated += 1;
          return next;
        }
        return block;
      });
      fs.writeFileSync("index.html", html);
      console.log(`  index.html: updated ${updated} entr${updated === 1 ? "y" : "ies"}`);
    ' "${updates[@]}"
  fi

  echo "== bumped $count extension version(s)"
}

build_all() {
  rm -rf build
  mkdir -p build
  local dir config output_path version ext_id full_output log rc warnings
  local failures=0

  for dir in "${extensions[@]}"; do
    echo "== $dir"
    config="$(config_for "$dir")"

    log="$(mktemp)"
    tmp_files+=("$log")
    set +e
    (
      cd "$dir" &&
        "${EXTEND[@]}" validate --config "${config#"$dir/"}" &&
        "${EXTEND[@]}" build --config "${config#"$dir/"}"
    ) 2>&1 | tee "$log"
    rc=${PIPESTATUS[0]}
    set -e

    warnings="$(grep -oE '[0-9]+ warnings?' "$log" | tail -n1 | grep -oE '[0-9]+' || true)"
    warning_counts["$dir"]="${warnings:-0}"

    if [ "$rc" -ne 0 ]; then
      echo "  !! build failed for $dir" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi

    output_path="$(yaml_value "$config" outputPath)"
    [ -n "$output_path" ] || output_path="dist/extension.js"
    if [[ "$output_path" == ../* ]]; then
      full_output="$(realpath "$dir/$output_path")"
    else
      full_output="$dir/$output_path"
    fi
    version="$(yaml_value "$config" version)"
    ext_id="$(yaml_value "$config" id)"

    if [ -z "$ext_id" ]; then
      echo "  !! missing id in $config" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi
    if [ -z "$version" ]; then
      echo "  !! missing version in $config" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi
    if [ ! -f "$full_output" ]; then
      echo "  !! output not found: $full_output" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi

    cp "$full_output" "build/${ext_id}-v${version}.js"
    cp "$full_output" "build/${ext_id}-latest.js"
    echo "  -> build/${ext_id}-v${version}.js"
  done

  echo "== build summary"
  for dir in "${extensions[@]}"; do
    if [ -n "${build_failed[$dir]:-}" ]; then
      printf '  %-18s FAILED\n' "$dir"
    else
      printf '  %-18s %s warning(s)\n' "$dir" "${warning_counts[$dir]:-0}"
    fi
  done

  if [ "$failures" -ne 0 ]; then
    echo "error: $failures extension build(s) failed" >&2
    exit 1
  fi
}

publish_one() {
  local dir="$1" config log rc
  local -a publish_cmd
  config="$(config_for "$dir")"
  log="$(mktemp)"
  tmp_files+=("$log")

  publish_cmd=("${EXTEND[@]}" publish --config "${config#"$dir/"}")
  if [ -n "$token" ]; then
    publish_cmd+=(--token "$token")
  fi

  while true; do
    : > "$log"
    set +e
    (cd "$dir" && "${publish_cmd[@]}") 2>&1 | tee "$log"
    rc=${PIPESTATUS[0]}
    set -e

    if [ "$rc" -eq 0 ]; then
      return 0
    fi

    if grep -Eqi "awaiting review|Only one version can wait for review" "$log"; then
      echo "  .. awaiting review; retrying in 30s"
      sleep 30
      continue
    fi

    return "$rc"
  done
}

publish_order() {
  local dir count
  for dir in "${extensions[@]}"; do
    count="${warning_counts[$dir]:-0}"
    printf '%d\t%s\n' "$count" "$dir"
  done | sort -n -k1,1 -k2,2 | cut -f2-
}

publish_all() {
  local dir
  local -a ordered=()

  while IFS= read -r dir; do
    ordered+=("$dir")
  done < <(publish_order)

  echo "== publish order (fewest warnings first)"
  for dir in "${ordered[@]}"; do
    printf '  %-18s %s warning(s)\n' "$dir" "${warning_counts[$dir]:-0}"
  done

  for dir in "${ordered[@]}"; do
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

json_body() {
  node -e '
    const data = {};
    for (const pair of process.argv.slice(1)) {
      const index = pair.indexOf("=");
      if (index > 0) data[pair.slice(0, index)] = pair.slice(index + 1);
    }
    process.stdout.write(JSON.stringify(data));
  ' "$@"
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
  local tag="$1" title="$2" notes="$3" json body
  json="$(curl -fsS "${rotur_auth[@]}" "$rotur_api/releases/tags/$tag" 2>/dev/null || true)"
  rotur_release_id="$(printf '%s' "$json" | json_get id)"
  if [ -n "$rotur_release_id" ]; then
    echo "== updating release $tag"
    body="$(json_body "name=$title" "body=$notes" "target_commitish=$rotur_sha")"
    curl -fsS -X PATCH "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "$body" "$rotur_api/releases/$rotur_release_id" >/dev/null
  else
    echo "== creating release $tag"
    body="$(json_body "tag_name=$tag" "target_commitish=$rotur_sha" "name=$title" "body=$notes")"
    curl -fsS -X POST "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "$body" "$rotur_api/releases" >/dev/null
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
    [ -e "$file" ] || continue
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

if [ "$want_vbump" -eq 1 ]; then
  bump_all_versions
fi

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
