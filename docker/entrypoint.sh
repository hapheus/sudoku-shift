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
    "details": [
      {
        "appIDs": ["${IOS_APP_ID}"],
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
ANDROID_FINGERPRINTS_VAL="${ANDROID_SHA256_CERT_FINGERPRINTS:-}"
# Public Play App Signing certificate fingerprints for the official Sudoku Shift app.
# Use them even when an existing production .env has no fingerprints configured.
if [ -z "$ANDROID_FINGERPRINTS_VAL" ] && [ "$ANDROID_PKG_VAL" = "dev.fraha.sudoku" ]; then
  ANDROID_FINGERPRINTS_VAL="B2:2C:13:EA:32:DE:BE:AA:DD:ED:CB:32:67:B5:F7:96:48:7F:ED:87:E4:B8:A9:61:CE:4C:2F:CC:8B:83:35:21,57:48:2D:9E:4F:5F:97:92:23:CC:08:66:CC:58:3A:18:3C:CC:2A:D9:79:EC:0E:71:21:9E:8A:34:2F:83:97:EE,1C:51:DE:A0:29:74:50:67:5D:6E:54:36:84:93:17:31:09:12:2B:EB:38:F7:B4:F4:FF:B6:6B:F0:58:BA:44:13"
fi
FINGERPRINTS_JSON=""
if [ -n "$ANDROID_FINGERPRINTS_VAL" ]; then
  OLD_IFS="$IFS"
  IFS=","
  for fp in ${ANDROID_FINGERPRINTS_VAL}; do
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
