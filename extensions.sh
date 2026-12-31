#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# git-old is the raw git-old binary; fall back to git-old where it is missing
if ! command -v git-old >/dev/null 2>&1; then
  git-old() { git "$@"; }
fi

usage() {
  cat <<'EOF'
Build, publish, release and ship every extension in this repo.

Usage: ./extensions.sh [actions] [options]

Actions (combine them):
  -b, --build            Validate and build every extension into build/ (default)
  -p, --publish          Build and publish every extension to the marketplace
                         (fewest build warnings first, so review delays come last)
  publish [DIR]          Build and publish extension(s) to the Mistwarp API
  listMine               List your extensions on the Mistwarp API
  -r, --release          Create or update a Rotur release for the current commit
      --vbump [LEVEL]    Bump every extension version (patch, minor or major;
                         default patch) and update index.html
      --version-bump     Alias for --vbump
  -c, --commit MESSAGE   Stage and commit all changes with MESSAGE
      --push             Push the current branch
  -f, --force [DIR]      Force publish all extensions, or only DIR
  -h, --help             Show this help

Options:
  -t, --token TOKEN      Marketplace token. Defaults to $TRIFLARE_TOKEN.
                         Omit to use `extend login`
  -m, --message MESSAGE  Commit/push message (same as --commit)
  --rotur-user USER      Rotur git user to save
  --rotur-pass PASS      Rotur git password to save
  --rotur-token TOKEN    Rotur API token to save

Environment:
  MISTWARP_TOKEN         Mistwarp session token for publish and listMine
                         (optional if a Rotur token is saved)

Examples:
  ./extensions.sh
  ./extensions.sh --publish
  ./extensions.sh --vbump --publish
  ./extensions.sh --vbump minor --publish --token "$TRIFLARE_TOKEN"
  ./extensions.sh --publish --force BrowserData
  ./extensions.sh publish BrowserData
  ./extensions.sh listMine
  ./extensions.sh --release --commit "Update extensions" --push
EOF
}

token="${TRIFLARE_TOKEN:-}"
message=""
mistwarpToken="${MISTWARP_TOKEN:-}"
mistwarpApi="https://api.mistwarp.org/v1"
mistwarpTarget=""
rotur_user="${ROTUR_USER:-${ROTUR_GIT_USER:-}}"
rotur_pass="${ROTUR_PASS:-${ROTUR_GIT_PASSWORD:-${ROTUR_PASSWORD:-}}}"
rotur_token="${ROTUR_TOKEN:-}"
rotur_credentials_file="${ROTUR_CREDENTIALS_FILE:-.rotur-credentials}"
want_build=0
want_publish=0
wantMistwarpPublish=0
wantListMine=0
want_release=0
want_commit=0
want_push=0
want_vbump=0
want_force=0
force_target=""
bump_level="patch"

while [ $# -gt 0 ]; do
  case "$1" in
    -b | --build) want_build=1; shift ;;
    -p | --publish) want_publish=1; shift ;;
    publish | mistwarp-publish | --mistwarp-publish)
      wantMistwarpPublish=1
      shift
      if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then
        mistwarpTarget="$1"
        shift
      fi
      ;;
    listMine | --list-mine | --listMine | --mistwarp-list)
      wantListMine=1
      shift
      ;;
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
    -f | --force)
      want_force=1
      want_publish=1
      shift
      if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then
        force_target="$1"
        shift
      fi
      ;;
    -t | --token)
      [ $# -ge 2 ] || { echo "error: $1 needs a token" >&2; exit 2; }
      token="$2"
      shift 2
      ;;
    --rotur-user | --rotur-username | --git-user | --git-username)
      [ $# -ge 2 ] || { echo "error: $1 needs a user" >&2; exit 2; }
      rotur_user="$2"
      shift 2
      ;;
    --rotur-pass | --rotur-password | --git-pass | --git-password)
      [ $# -ge 2 ] || { echo "error: $1 needs a password" >&2; exit 2; }
      rotur_pass="$2"
      shift 2
      ;;
    --rotur-token | --git-token)
      [ $# -ge 2 ] || { echo "error: $1 needs a token" >&2; exit 2; }
      rotur_token="$2"
      shift 2
      ;;
    --rotur-credentials-file)
      [ $# -ge 2 ] || { echo "error: $1 needs a file" >&2; exit 2; }
      rotur_credentials_file="$2"
      shift 2
      ;;
    -h | --help) usage; exit 0 ;;
    *) echo "error: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ "$want_build$want_publish$wantMistwarpPublish$wantListMine$want_release$want_commit$want_push$want_vbump" = "00000000" ]; then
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


standalone_extensions=()
for pkg in */package.json; do
  [ -e "$pkg" ] || continue
  dir="${pkg%/package.json}"
  if node -e 'const p=require("./"+process.argv[1]);process.exit(p.scripts&&p.scripts["build:standalone"]?0:1)' "$pkg" >/dev/null 2>&1; then
    standalone_extensions+=("$dir")
  fi
done

extensions=()
for config in */extend.yaml */extend.yml; do
  [ -e "$config" ] || continue
  dir="${config%/extend.yaml}"
  dir="${dir%/extend.yml}"
  case " ${standalone_extensions[*]-} " in *" $dir "*) continue ;; esac
  case " ${extensions[*]-} " in *" $dir "*) continue ;; esac
  extensions+=("$dir")
done

if [ "${#extensions[@]}" -eq 0 ] && [ "${#standalone_extensions[@]}" -eq 0 ]; then
  echo "error: no extensions with an extend.yaml or build:standalone script found" >&2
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

build_hashes_file=".build-hashes"
publish_hashes_file=".publish-hashes"

extension_hash() {
  local dir="$1"
  find "$dir" -type f \
    -not -path '*/node_modules/*' \
    -not -path '*/dist/*' \
    -print0 2>/dev/null | sort -z |
    xargs -0 sha256sum 2>/dev/null |
    sha256sum | awk '{print $1}'
}

hash_from_file() {
  local file="$1" dir="$2"
  if [ -f "$file" ]; then
    awk -F '\t' -v d="$dir" '$1 == d { print $2 }' "$file" | tail -n1
  fi
}

save_hash_to_file() {
  local file="$1" dir="$2" hash="$3" tmp
  tmp="$(mktemp)"
  tmp_files+=("$tmp")
  if [ -f "$file" ]; then
    awk -F '\t' -v d="$dir" '$1 != d' "$file" > "$tmp" || true
  fi
  printf '%s\t%s\n' "$dir" "$hash" >> "$tmp"
  mv "$tmp" "$file"
}

hash_for() {
  hash_from_file "$build_hashes_file" "$1"
}

save_hash() {
  save_hash_to_file "$build_hashes_file" "$1" "$2"
}

publish_hash_for() {
  hash_from_file "$publish_hashes_file" "$1"
}

save_publish_hash() {
  save_hash_to_file "$publish_hashes_file" "$1" "$2"
}

standalone_meta() {
  local dir="$1"
  node -e '
    const fs = require("fs");
    const dir = process.argv[1];
    let id = "";
    let version = "";
    try {
      const m = JSON.parse(fs.readFileSync(dir + "/manifest.json", "utf8"));
      id = m.id || "";
      version = m.version || "";
    } catch {}
    if (!id || !version) {
      try {
        const p = JSON.parse(fs.readFileSync(dir + "/package.json", "utf8"));
        id = id || (p.standalone && p.standalone.id) || p.name || "";
        version = version || p.version || "";
      } catch {}
    }
    process.stdout.write(id + "\t" + version);
  ' "$dir"
}

bump_all_versions() {
  local dir config old_version new_version
  local count=0

  if [ "${#bump_targets[@]}" -eq 0 ]; then
    echo "== no changed extensions to bump"
    return 0
  fi
  echo "== bumping versions ($bump_level)"
  for dir in "${bump_targets[@]}"; do
    config="$(config_for "$dir")"
    old_version="$(yaml_value "$config" version)"
    if [ -z "$old_version" ]; then
      echo "error: missing version in $config" >&2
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
    printf '  %-18s %s -> %s\n' "$dir" "$old_version" "$new_version"
    count=$((count + 1))
  done

  echo "== bumped $count extension version(s)"
}

sync_site() {
  [ -f index.html ] || return 0
  local meta dir config name version ext_id description
  meta="$(mktemp)"
  tmp_files+=("$meta")

  for dir in "${extensions[@]}"; do
    config="$(config_for "$dir")"
    name="$(yaml_value "$config" name)"
    version="$(yaml_value "$config" version)"
    ext_id="$(yaml_value "$config" id)"
    description="$(yaml_value "$config" description)"
    [ -n "$ext_id" ] || continue
    printf '%s\t%s\t%s\t%s\t%s\n' \
      "$dir" "$name" "$version" "$ext_id" "$description" >> "$meta"
  done

  echo "== syncing site and README"
  META="$meta" node <<'NODE'
    const fs = require("fs");
    const metaPath = process.env.META;
    const items = fs
      .readFileSync(metaPath, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [dir, name, version, id, description] = line.split("\t");
        return { dir, name, version, id, description };
      });

    const esc = (value) =>
      String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    let html = fs.readFileSync("index.html", "utf8");
    let added = 0;
    let updated = 0;
    for (const item of items) {
      const articles = html.match(/<article>[\s\S]*?<\/article>/g) || [];
      const block = articles.find((entry) => entry.includes(`/@sandisk/${item.id}"`));
      if (block) {
        let next = block.replace(/<small>v[^<]*<\/small>/, `<small>v${esc(item.version)}</small>`);
        next = next.replace(
          new RegExp(`/${item.id}-v[0-9A-Za-z.+-]+\\.js`, "g"),
          `/${item.id}-latest.js`,
        );
        if (next !== block) {
          html = html.replace(block, next);
          updated += 1;
        }
        continue;
      }
      const card =
        `\n        <article>\n` +
        `          <h3>${esc(item.name)} <small>v${esc(item.version)}</small></h3>\n` +
        `          <p>${esc(item.description)}</p>\n` +
        `          <p>\n` +
        `            <a href="https://marketplace.sdisk.us/@sandisk/${esc(item.id)}">Marketplace</a> ·\n` +
        `            <a href="https://marketplace.sdisk.us/api/v1/@sandisk/${esc(item.id)}/versions/latest/download">Download</a> ·\n` +
        `            <a href="https://github.com/mc20000-01/extensions/tree/main/${esc(item.dir)}">Source</a>\n` +
        `          </p>\n` +
        `        </article>`;
      const marker = "      </div>";
      const position = html.indexOf(marker);
      if (position !== -1) {
        html = html.slice(0, position) + card + "\n" + html.slice(position);
        added += 1;
      }
    }
    if (added || updated) fs.writeFileSync("index.html", html);
    console.log(`  index.html: added ${added} card(s), updated ${updated} card(s)`);

    if (fs.existsSync("README.md")) {
      let readme = fs.readFileSync("README.md", "utf8");
      const today = new Date().toISOString().slice(0, 10);
      let readmeAdded = 0;
      for (const item of items) {
        if (readme.includes(`](${item.dir})`)) continue;
        const desc = String(item.description || "").replace(/\|/g, "\\|");
        const row =
          `| [${item.name}](${item.dir}) ` +
          `[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/${item.id})](https://marketplace.sdisk.us/@sandisk/${item.id}) ` +
          `| ${desc} | ${today} | ${today} |`;
        const lines = readme.split("\n");
        let lastTableLine = -1;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].startsWith("|")) lastTableLine = i;
        }
        if (lastTableLine !== -1) {
          lines.splice(lastTableLine + 1, 0, row);
          readme = lines.join("\n");
          readmeAdded += 1;
        }
      }
      if (readmeAdded) fs.writeFileSync("README.md", readme);
      console.log(`  README.md: added ${readmeAdded} row(s)`);
    }
NODE
  rm -f "$meta"
}

build_all() {
  if [ "${#build_targets[@]}" -eq 0 ] && [ "${#standalone_build_targets[@]}" -eq 0 ]; then
    echo "== no changed extensions to build"
    mkdir -p build
    touch build/.layout-v2
    return 0
  fi
  if [ ! -f build/.layout-v2 ]; then
    rm -rf build
  fi
  mkdir -p build
  local dir config output_path version ext_id full_output log rc warnings
  local failures=0

  for dir in "${build_targets[@]}"; do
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

    if [ -d "build/$ext_id" ]; then
      shopt -s nullglob
      for oldver_dir in "build/$ext_id"/*/; do
        [ -d "$oldver_dir" ] || continue
        oldver="$(basename "$oldver_dir")"
        [ "$oldver" = "$version" ] && continue
        mkdir -p "build/old/$ext_id"
        if [ ! -e "build/old/$ext_id/$oldver" ]; then
          mv "$oldver_dir" "build/old/$ext_id/$oldver"
        else
          rm -rf "$oldver_dir"
        fi
      done
      find "build/$ext_id" -maxdepth 1 -type f -delete
      shopt -u nullglob
    fi
    mkdir -p "build/$ext_id/$version"
    cp "$full_output" "build/$ext_id/$version/${ext_id}-v${version}.js"
    cp "$full_output" "build/$ext_id/$version/${ext_id}-latest.js"
    echo "  -> build/$ext_id/$version/${ext_id}-v${version}.js"
    save_hash "$dir" "$(extension_hash "$dir")"
  done

  local standalone_log standalone_rc meta
  for dir in "${standalone_build_targets[@]}"; do
    echo "== $dir"
    standalone_log="$(mktemp)"
    tmp_files+=("$standalone_log")
    set +e
    (cd "$dir" && npm run --silent build:standalone) 2>&1 | tee "$standalone_log"
    standalone_rc=${PIPESTATUS[0]}
    set -e
    warning_counts["$dir"]=0
    if [ "$standalone_rc" -ne 0 ]; then
      echo "  !! build failed for $dir" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi
    meta="$(standalone_meta "$dir")"
    IFS=$'\t' read -r ext_id version <<< "$meta" || true
    if [ -z "$ext_id" ] || [ -z "$version" ]; then
      echo "  !! missing id or version in $dir" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi
    if [ ! -f "build/$ext_id/$version/${ext_id}-v${version}.js" ]; then
      echo "  !! output not found: build/$ext_id/$version/${ext_id}-v${version}.js" >&2
      build_failed["$dir"]=1
      failures=$((failures + 1))
      continue
    fi
    save_hash "$dir" "$(extension_hash "$dir")"
  done

  touch build/.layout-v2
  echo "== build summary"
  for dir in "${build_targets[@]}" "${standalone_build_targets[@]}"; do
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
  local dir count rc failures=0
  local -a ordered=()

  if [ "${#publish_targets[@]}" -eq 0 ] && [ "${#standalone_publish_targets[@]}" -eq 0 ]; then
    echo "== no changed extensions to publish"
    return 0
  fi

  while IFS= read -r dir; do
    ordered+=("$dir")
  done < <(
    for dir in "${publish_targets[@]}" "${standalone_publish_targets[@]}"; do
      count="${warning_counts[$dir]:-0}"
      printf '%d\t%s\n' "$count" "$dir"
    done | sort -n -k1,1 -k2,2 | cut -f2-
  )

  echo "== publish order (fewest warnings first)"
  for dir in "${ordered[@]}"; do
    printf '  %-18s %s warning(s)\n' "$dir" "${warning_counts[$dir]:-0}"
  done

  for dir in "${ordered[@]}"; do
    echo "== publishing $dir"
    set +e
    publish_one "$dir"
    rc=$?
    set -e
    if [ "$rc" -eq 0 ]; then
      save_publish_hash "$dir" "$(extension_hash "$dir")"
    else
      echo "  !! publish failed for $dir" >&2
      failures=$((failures + 1))
    fi
  done

  if [ "$failures" -ne 0 ]; then
    echo "error: $failures extension publish(es) failed" >&2
    exit 1
  fi
}

requireMistwarpToken() {
  if [ -n "$mistwarpToken" ]; then
    return 0
  fi
  if [ -z "$rotur_token" ]; then
    echo "error: set MISTWARP_TOKEN or save a Rotur token with --rotur-token" >&2
    exit 1
  fi
  local validator response encoded rc
  set +e
  response="$(curl -sS --fail-with-body -X POST https://api.rotur.dev/v2/validators \
    -H "Authorization: Bearer $rotur_token" \
    -H 'Content-Type: application/json' \
    -d '{"key":"mistwarp"}' 2>&1)"
  rc=$?
  set -e
  validator="$(printf '%s' "$response" | jq -r '.validator // empty' 2>/dev/null || true)"
  if [ "$rc" -ne 0 ] || [ -z "$validator" ]; then
    echo "error: could not sign in to Mistwarp with the saved Rotur token: $response" >&2
    exit 1
  fi
  encoded="$(jq -rn --arg v "$validator" '$v | @uri')"
  set +e
  response="$(curl -sS --fail-with-body -X POST "$mistwarpApi/auth?v=$encoded" 2>&1)"
  rc=$?
  set -e
  mistwarpToken="$(printf '%s' "$response" | jq -r '.token // empty' 2>/dev/null || true)"
  if [ "$rc" -ne 0 ] || [ -z "$mistwarpToken" ]; then
    echo "error: could not get a Mistwarp session token: $response" >&2
    exit 1
  fi
}

mistwarpSourcePath() {
  local dir="$1" extId="$2" version="$3" config outputPath fullOutput
  if [ -f "build/$extId/$version/${extId}-v${version}.js" ]; then
    printf '%s\n' "build/$extId/$version/${extId}-v${version}.js"
    return 0
  fi
  config="$(config_for "$dir")"
  outputPath="$(yaml_value "$config" outputPath)"
  [ -n "$outputPath" ] || outputPath="dist/extension.js"
  if [[ "$outputPath" == ../* ]]; then
    fullOutput="$(realpath "$dir/$outputPath")"
  else
    fullOutput="$dir/$outputPath"
  fi
  printf '%s\n' "$fullOutput"
}

mistwarpTagsJson() {
  local raw="$1"
  jq -cn --arg raw "$raw" \
    '$raw | gsub("^\\s*\\[|\\]\\s*$"; "") | split(",") | map(gsub("^\\s+|\\s+$"; "")) | map(select(length > 0))'
}

publishMistwarpOne() {
  local dir="$1" config meta extId version name description homepage notes tagsRaw tagsJson sourcePath payloadFile response rc existingId publishUrl
  config="$(config_for "$dir")"
  if [[ " ${standalone_extensions[*]-} " == *" $dir "* ]]; then
    meta="$(standalone_meta "$dir")"
    IFS=$'\t' read -r extId version <<< "$meta" || true
  else
    extId="$(yaml_value "$config" id)"
    version="$(yaml_value "$config" version)"
  fi
  if [ -z "$extId" ] || [ -z "$version" ]; then
    echo "error: missing id or version in $dir" >&2
    return 1
  fi
  name="$(yaml_value "$config" name)"
  [ -n "$name" ] || name="$extId"
  description="$(yaml_value "$config" description)"
  homepage="$(yaml_value "$config" homepage)"
  notes="$(yaml_value "$config" notes)"
  tagsRaw="$(yaml_value "$config" tags)"
  tagsJson="$(mistwarpTagsJson "$tagsRaw")"
  sourcePath="$(mistwarpSourcePath "$dir" "$extId" "$version")"
  if [ ! -f "$sourcePath" ]; then
    echo "error: source not found for $dir: $sourcePath" >&2
    return 1
  fi
  payloadFile="$(mktemp)"
  tmp_files+=("$payloadFile")
  jq -cn \
    --arg blockId "$extId" \
    --arg name "$name" \
    --arg description "$description" \
    --arg homepage "$homepage" \
    --arg notes "$notes" \
    --rawfile source "$sourcePath" \
    --argjson tags "$tagsJson" \
    --arg version "$version" \
    '{blockId: $blockId, name: $name, description: $description, homepage: $homepage, notes: $notes, source: $source, tags: $tags, version: $version}' > "$payloadFile"
  existingId="$(curl -sS -H "Authorization: Bearer $mistwarpToken" "$mistwarpApi/me/extensions" 2>/dev/null | jq -r --arg blockId "$extId" '.extensions[]? | select(.blockId == $blockId) | .id' 2>/dev/null | head -n1 || true)"
  if [ -n "$existingId" ]; then
    publishUrl="$mistwarpApi/extensions/$existingId/versions"
    echo "== publishing $dir $version to Mistwarp ($existingId)"
  else
    publishUrl="$mistwarpApi/extensions"
    echo "== publishing $dir to Mistwarp"
  fi
  set +e
  response="$(curl -sS --fail-with-body -X POST "$publishUrl" \
    -H "Authorization: Bearer $mistwarpToken" \
    -H 'Content-Type: application/json' \
    --data-binary "@$payloadFile" 2>&1)"
  rc=$?
  set -e
  rm -f "$payloadFile"
  if [ "$rc" -eq 0 ]; then
    printf '%s\n' "$response"
    return 0
  fi
  echo "error: Mistwarp publish failed for $dir: $response" >&2
  return "$rc"
}

publishMistwarpAll() {
  local dir failures=0
  local -a targets=()
  requireMistwarpToken
  if [ -n "$mistwarpTarget" ]; then
    if [[ " ${extensions[*]-} " == *" $mistwarpTarget "* ]] || [[ " ${standalone_extensions[*]-} " == *" $mistwarpTarget "* ]]; then
      targets=("$mistwarpTarget")
    else
      echo "error: unknown extension for publish: $mistwarpTarget" >&2
      exit 2
    fi
  else
    targets=("${extensions[@]}" "${standalone_extensions[@]}")
  fi
  for dir in "${targets[@]}"; do
    if ! publishMistwarpOne "$dir"; then
      failures=$((failures + 1))
    fi
  done
  if [ "$failures" -ne 0 ]; then
    echo "error: $failures Mistwarp publish(es) failed" >&2
    exit 1
  fi
}

listMine() {
  local response rc
  requireMistwarpToken
  set +e
  response="$(curl -sS --fail-with-body -H "Authorization: Bearer $mistwarpToken" "$mistwarpApi/me/extensions" 2>&1)"
  rc=$?
  set -e
  if [ "$rc" -eq 0 ]; then
    printf '%s\n' "$response"
    return 0
  fi
  echo "error: Mistwarp list failed: $response" >&2
  return "$rc"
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

load_rotur_credentials() {
  if [ -f "$rotur_credentials_file" ]; then
    if [ -z "$rotur_user" ]; then
      rotur_user="$(sed -n 's/^username=//p' "$rotur_credentials_file" | head -n1)"
    fi
    if [ -z "$rotur_pass" ]; then
      rotur_pass="$(sed -n 's/^password=//p' "$rotur_credentials_file" | head -n1)"
    fi
    if [ -z "$rotur_token" ]; then
      rotur_token="$(sed -n 's/^token=//p' "$rotur_credentials_file" | head -n1)"
    fi
  fi
}

save_rotur_credentials() {
  if [ -z "$rotur_user" ] && [ -z "$rotur_pass" ] && [ -z "$rotur_token" ]; then
    return 0
  fi
  umask 077
  : > "$rotur_credentials_file"
  if [ -n "$rotur_user" ]; then
    printf 'username=%s\n' "$rotur_user" >> "$rotur_credentials_file"
  fi
  if [ -n "$rotur_pass" ]; then
    printf 'password=%s\n' "$rotur_pass" >> "$rotur_credentials_file"
  fi
  if [ -n "$rotur_token" ]; then
    printf 'token=%s\n' "$rotur_token" >> "$rotur_credentials_file"
  fi
  chmod 600 "$rotur_credentials_file" 2>/dev/null || true
  if [ -n "$rotur_user" ] && [ -n "$rotur_pass" ]; then
    printf 'protocol=https\nhost=git.rotur.dev\nusername=%s\npassword=%s\n\n' \
      "$rotur_user" "$rotur_pass" | git-old credential approve 2>/dev/null || true
  fi
  echo "== saved rotur credentials to $rotur_credentials_file"
}

init_rotur_auth() {
  local creds user pass
  load_rotur_credentials
  if [ -n "$rotur_token" ]; then
    rotur_auth=(-H "Authorization: token $rotur_token")
    save_rotur_credentials
    return
  fi
  if [ -n "$rotur_user" ] && [ -n "$rotur_pass" ]; then
    rotur_auth=(--user "$rotur_user:$rotur_pass")
    save_rotur_credentials
    return
  fi
  creds="$(printf 'protocol=https\nhost=git.rotur.dev\n\n' | git-old credential fill 2>/dev/null || true)"
  user="$(printf '%s\n' "$creds" | sed -n 's/^username=//p' | head -n1)"
  pass="$(printf '%s\n' "$creds" | sed -n 's/^password=//p' | head -n1)"
  if [ -z "$pass" ]; then
    echo "error: set ROTUR_TOKEN or store git-old credentials for git.rotur.dev" >&2
    exit 1
  fi
  rotur_user="$user"
  rotur_pass="$pass"
  rotur_auth=(--user "$user:$pass")
  save_rotur_credentials
}

ensure_rotur_release() {
  local tag="$1" title="$2" notes="$3" json body
  json="$(curl -fsS "${rotur_auth[@]}" "$rotur_api/releases/tags/$tag" 2>/dev/null || true)"
  rotur_release_id="$(printf '%s' "$json" | json_get id)"
  if [ -n "$rotur_release_id" ]; then
    echo "== updating release $tag"
    body="$(json_body "name=$title" "body=$notes" "target_commitish=$rotur_sha")"
    if ! curl -fsS -X PATCH "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "$body" "$rotur_api/releases/$rotur_release_id" >/dev/null; then
      echo "error: could not update release $tag (check auth and that $rotur_sha exists on git.rotur.dev)" >&2
      exit 1
    fi
  else
    echo "== creating release $tag"
    body="$(json_body "tag_name=$tag" "target_commitish=$rotur_sha" "name=$title" "body=$notes")"
    if ! curl -fsS -X POST "${rotur_auth[@]}" -H 'Content-Type: application/json' \
      -d "$body" "$rotur_api/releases" >/dev/null; then
      echo "error: could not create release $tag (check auth and that $rotur_sha is pushed to git.rotur.dev)" >&2
      exit 1
    fi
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
  while IFS= read -r -d '' file; do
    [ -e "$file" ] || continue
    name="$(basename "$file")"
    asset_id="$(printf '%s' "$json" | json_asset_id "$name")"
    if [ -n "$asset_id" ]; then
      curl -fsS -X DELETE "${rotur_auth[@]}" "$rotur_api/releases/$id/assets/$asset_id" >/dev/null
    fi
    curl -fsS -X POST "${rotur_auth[@]}" \
      -F "attachment=@$file" "$rotur_api/releases/$id/assets?name=$name" >/dev/null
    echo "  -> $name"
  done < <(find build -type f -name '*.js' -not -path 'build/old/*' -print0)
}

release_all() {
  local files=()
  while IFS= read -r -d '' f; do files+=("$f"); done < <(find build -type f -name '*.js' -not -path 'build/old/*' -print0)
  if [ "${#files[@]}" -eq 0 ]; then
    echo "error: no build artifacts; run --build first" >&2
    exit 1
  fi

  rotur_sha="$(git-old rev-parse HEAD)"
  init_rotur_auth

  ensure_rotur_release "build-$rotur_sha" "$rotur_sha" "Built from commit $rotur_sha"
  upload_rotur_assets "$rotur_release_id"

  ensure_rotur_release "build-latest" "Latest build" "Latest builds from commit $rotur_sha"
  upload_rotur_assets "$rotur_release_id"
}

changed_extensions=()
build_targets=()
publish_targets=()
standalone_build_targets=()
standalone_publish_targets=()
for dir in "${extensions[@]}"; do
  h="$(extension_hash "$dir")"
  old="$(hash_for "$dir")"
  if [ "$h" != "$old" ]; then
    changed_extensions+=("$dir")
  fi
  if [ "$want_publish" -eq 1 ] && [ "$h" != "$(publish_hash_for "$dir")" ]; then
    publish_targets+=("$dir")
  fi
done

layout_missing=0
[ -f build/.layout-v2 ] || layout_missing=1
for dir in "${extensions[@]}"; do
  needs=0
  if [ "$layout_missing" -eq 1 ]; then
    needs=1
  elif [[ " ${changed_extensions[*]} " == *" $dir "* ]]; then
    needs=1
  else
    config="$(config_for "$dir")"
    ext_id="$(yaml_value "$config" id)"
    version="$(yaml_value "$config" version)"
    if [ ! -f "build/$ext_id/$version/${ext_id}-v${version}.js" ]; then
      needs=1
    fi
  fi
  if [ "$needs" -eq 1 ]; then
    build_targets+=("$dir")
  fi
done

for dir in "${standalone_extensions[@]}"; do
  h="$(extension_hash "$dir")"
  meta="$(standalone_meta "$dir")"
  IFS=$'\t' read -r ext_id version <<< "$meta" || true
  needs=0
  if [ "$layout_missing" -eq 1 ]; then
    needs=1
  elif [ "$h" != "$(hash_for "$dir")" ]; then
    needs=1
  elif [ -z "$ext_id" ] || [ -z "$version" ] || [ ! -f "build/$ext_id/$version/${ext_id}-v${version}.js" ]; then
    needs=1
  fi
  if [ "$needs" -eq 1 ]; then
    standalone_build_targets+=("$dir")
  fi
  if [ "$want_publish" -eq 1 ] && [ "$h" != "$(publish_hash_for "$dir")" ]; then
    standalone_publish_targets+=("$dir")
  fi
done

if [ "$want_force" -eq 1 ]; then
  if [ -n "$force_target" ]; then
    if [[ " ${extensions[*]-} " == *" $force_target "* ]]; then
      publish_targets=("$force_target")
      standalone_publish_targets=()
    elif [[ " ${standalone_extensions[*]-} " == *" $force_target "* ]]; then
      publish_targets=()
      standalone_publish_targets=("$force_target")
    else
      echo "error: unknown extension for --force: $force_target" >&2
      exit 2
    fi
  else
    publish_targets=("${extensions[@]}")
    standalone_publish_targets=("${standalone_extensions[@]}")
  fi
fi

load_rotur_credentials
if [ -n "$rotur_user" ] || [ -n "$rotur_pass" ] || [ -n "$rotur_token" ]; then
  save_rotur_credentials
fi

bump_targets=("${changed_extensions[@]}")
if [ "$want_vbump" -eq 1 ]; then
  if [ "${#bump_targets[@]}" -eq 0 ]; then
    echo "== no changed extensions to bump"
  else
    bump_all_versions
    for dir in "${bump_targets[@]}"; do
      save_hash "$dir" "$(extension_hash "$dir")"
    done
  fi
fi

if [ "$want_vbump$want_build$want_publish$want_release$want_commit" != "00000" ]; then
  sync_site
fi

if [ "$want_build" -eq 1 ] || [ "$want_publish" -eq 1 ] || [ "$wantMistwarpPublish" -eq 1 ] || [ "$want_release" -eq 1 ]; then
  build_all
fi

if [ "$want_publish" -eq 1 ]; then
  publish_all
fi

if [ "$wantMistwarpPublish" -eq 1 ]; then
  publishMistwarpAll
fi

if [ "$wantListMine" -eq 1 ]; then
  listMine
fi

if [ "$want_commit" -eq 1 ]; then
  echo "== git-old commit"
  git-old add -A -- .
  if git-old diff --cached --quiet; then
    echo "  nothing to commit"
  else
    git-old status --short
    git-old commit -m "$message"
  fi
fi

if [ "$want_push" -eq 1 ]; then
  echo "== git-old push"
  git-old push
fi

if [ "$want_release" -eq 1 ]; then
  release_all
fi
