# Reads one value from site.config.json (with jq if present, else node).   usage: config <key>
config() {
  local file
  file="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/site.config.json"
  if command -v jq >/dev/null 2>&1; then
    jq -er --arg k "$1" '.[$k] | tostring' "$file"
  else
    node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (c[process.argv[2]] === undefined) process.exit(1); console.log(c[process.argv[2]])' "$file" "$1"
  fi
}
