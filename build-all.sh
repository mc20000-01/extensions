#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# Build directory for latest versions
BUILD_DIR="build"
mkdir -p "$BUILD_DIR"

if command -v extend >/dev/null 2>&1; then
  EXTEND=(extend)
else
  EXTEND=(npx --yes @triflare/extend)
fi

# List of extensions to build (directories with extend.yml)
EXTENSIONS=(SenseColor AdvancedTImers OptomisedBlocks moremaths comments VMTools Terminal ui)

for d in "${EXTENSIONS[@]}"; do
  echo "== $d"
  if [ -f "$d/extend.yml" ]; then
    (cd "$d" && "${EXTEND[@]}" validate && "${EXTEND[@]}" build)

    # Get output path from extend.yml
    output_path=$(grep '^outputPath:' "$d/extend.yml" | sed 's/outputPath: *//' | tr -d '"'"'" | xargs)
    if [ -z "$output_path" ]; then
      output_path="dist/extension.js"
    fi

    # Resolve relative path
    if [[ "$output_path" == ../* ]]; then
      full_output_path="$(realpath "$d/$output_path")"
    else
      full_output_path="$d/$output_path"
    fi

    # Extract version from extend.yml
    version=$(grep '^version:' "$d/extend.yml" | sed 's/version: *//' | tr -d '"'"'" | xargs)
    ext_id=$(grep 'id:' "$d/extend.yml" | head -1 | sed 's/.*id: *//' | tr -d '"'"'" | xargs)

    # Clean version string
    version=$(echo "$version" | xargs)
    ext_id=$(echo "$ext_id" | xargs)

    # Copy to build dir with version
    if [ -f "$full_output_path" ]; then
      cp "$full_output_path" "$BUILD_DIR/${ext_id}-v${version}.js"
      echo "  -> copied to $BUILD_DIR/${ext_id}-v${version}.js"

      # Also copy as latest (overwrites previous)
      cp "$full_output_path" "$BUILD_DIR/${ext_id}-latest.js"
      echo "  -> copied to $BUILD_DIR/${ext_id}-latest.js"
    else
      echo "  !! Output file not found at $full_output_path"
    fi
  else
    echo "  !! No extend.yml found, skipping"
  fi
done

echo ""
echo "== Build Summary =="
ls -la "$BUILD_DIR"/