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
  -r, --release          Create or update a GitHub release for the current commit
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
  EXTEND=(npx --yes @triflare/extend)
fi

extensions=()
for config in */extend.yml; do
  [ -e "$config" ] || continue
  dir="${config%/extend.yml}"
  extensions+=("$dir")
done

if [ "${#extensions[@]}" -eq 0 ]; then
  echo "error: no extensions with an extend.yml found" >&2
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
    (cd "$dir" && "${EXTEND[@]}" validate && "${EXTEND[@]}" build)

    local output_path version ext_id full_output
    output_path=$(yaml_value "$dir/extend.yml" outputPath)
    [ -n "$output_path" ] || output_path="dist/extension.js"
    if [[ "$output_path" == ../* ]]; then
      full_output="$(realpath "$dir/$output_path")"
    else
      full_output="$dir/$output_path"
    fi
    version=$(yaml_value "$dir/extend.yml" version)
    ext_id=$(yaml_value "$dir/extend.yml" id)

    [ -n "$ext_id" ] || { echo "  !! missing id in $dir/extend.yml" >&2; exit 1; }
    [ -n "$version" ] || { echo "  !! missing version in $dir/extend.yml" >&2; exit 1; }

    if [ ! -f "$full_output" ]; then
      echo "  !! output not found: $full_output" >&2
      exit 1
    fi

    cp "$full_output" "build/${ext_id}-v${version}.js"
    cp "$full_output" "build/${ext_id}-latest.js"
    echo "  -> build/${ext_id}-v${version}.js"
  done
}

publish_all() {
  for dir in "${extensions[@]}"; do
    echo "== publishing $dir"
    if [ -n "$token" ]; then
      (cd "$dir" && TRIFLARE_TOKEN="$token" "${EXTEND[@]}" publish)
    else
      (cd "$dir" && "${EXTEND[@]}" publish)
    fi
  done
}

release_all() {
  if ! command -v gh >/dev/null 2>&1; then
    echo "error: the GitHub CLI (gh) is required for --release" >&2
    exit 1
  fi
  if [ ! -e build/ ]; then
    echo "error: no build/ directory; run --build first" >&2
    exit 1
  fi

  local sha tag files
  sha="$(git rev-parse HEAD)"
  tag="build-$sha"
  files=(build/*.js)
  if [ ! -e "${files[0]}" ]; then
    echo "error: no build artifacts; run --build first" >&2
    exit 1
  fi

  if gh release view "$tag" >/dev/null 2>&1; then
    echo "== updating release $tag"
    gh release upload "$tag" "${files[@]}" --clobber
  else
    echo "== creating release $tag"
    gh release create "$tag" "${files[@]}" \
      --title "$sha" \
      --notes "Built from commit $sha"
  fi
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
