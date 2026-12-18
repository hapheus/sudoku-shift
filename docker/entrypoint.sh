#!/bin/sh
set -e

HTML_DIR="/usr/share/nginx/html"
WELL_KNOWN_DIR="${HTML_DIR}/.well-known"
mkdir -p "${WELL_KNOWN_DIR}"

# Generate runtime configuration so one container image works across environments/domains
cat > "${HTML_DIR}/env-config.js" <<EOF
window.__APP_CONFIG__ = {
  wsHost: "${WS_HOST:-}",
  wsPort: "${WS_PORT:-}",
  wsScheme: "${WS_SCHEME:-}",
  wsUrl: "${WS_URL:-}",
  publicAppUrl: "${PUBLIC_APP_URL:-}"
};
EOF

# Generate iOS Universal Links verification file (/.well-known/apple-app-site-association)
IOS_TEAM_ID_VAL="${IOS_TEAM_ID:-83EB97U8C3}"
IOS_BUNDLE_ID_VAL="${IOS_BUNDLE_ID:-dev.fraha.sudoku}"
IOS_APP_ID="${IOS_TEAM_ID_VAL}.${IOS_BUNDLE_ID_VAL}"

cat > "${WELL_KNOWN_DIR}/apple-app-site-association" <<EOF
{
  "applinks": {
    "apps": [],
    "details": [
      {
        "appID": "${IOS_APP_ID}",
        "appIDs": ["${IOS_APP_ID}"],
        "paths": ["/games/*"],
        "components": [
          {
            "/": "/games/*",
            "comment": "Matches Sudoku Shift live game and co-op invite links"
          }
        ]
      }
    ]
  }
}
EOF

# Generate Android App Links verification file (/.well-known/assetlinks.json)
ANDROID_PKG_VAL="${ANDROID_PACKAGE_NAME:-dev.fraha.sudoku}"
FINGERPRINTS_JSON=""
if [ -n "${ANDROID_SHA256_CERT_FINGERPRINTS:-}" ]; then
  OLD_IFS="$IFS"
  IFS=","
  for fp in ${ANDROID_SHA256_CERT_FINGERPRINTS}; do
    trimmed=$(printf '%s' "$fp" | tr -d '[:space:]')
    if [ -n "$trimmed" ]; then
      if [ -n "$FINGERPRINTS_JSON" ]; then
        FINGERPRINTS_JSON="${FINGERPRINTS_JSON}, \"${trimmed}\""
      else
        FINGERPRINTS_JSON="\"${trimmed}\""
      fi
    fi
  done
  IFS="$OLD_IFS"
fi

cat > "${WELL_KNOWN_DIR}/assetlinks.json" <<EOF
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "${ANDROID_PKG_VAL}",
      "sha256_cert_fingerprints": [${FINGERPRINTS_JSON}]
    }
  }
]
EOF

echo "Starting Nginx static SPA server on port 8000..."
exec nginx -g "daemon off;"
