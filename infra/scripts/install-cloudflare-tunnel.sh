#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════
# Flows — Cloudflare Tunnel Bootstrap Script
# ═══════════════════════════════════════════════════════════════════════
# Sets up cloudflared tunnel + Ingress for the Flows API.
#
# Prerequisites: kubectl, cloudflared CLI, Cloudflare account
# Usage:
#   1. Run: cloudflared tunnel login
#   2. Run: cloudflared tunnel create flows
#   3. Run: ./infra/scripts/install-cloudflare-tunnel.sh <tunnel-id> <tunnel-token> <domain>
# ═══════════════════════════════════════════════════════════════════════

set -euo pipefail

TUNNEL_ID="${1:-}"
TUNNEL_TOKEN="${2:-}"
DOMAIN="${3:-flows.example.com}"

if [[ -z "${TUNNEL_ID}" || -z "${TUNNEL_TOKEN}" ]]; then
  echo "Usage: $0 <tunnel-id> <tunnel-token> [domain]"
  echo ""
  echo "  Step 1: cloudflared tunnel login"
  echo "  Step 2: cloudflared tunnel create flows"
  echo "  Step 3: $0 <tunnel-id-from-step-2> <tunnel-token> your-domain.com"
  exit 1
fi

NAMESPACE="cloudflare-tunnel"
RELEASE="cloudflare-tunnel"

echo "==> Creating namespace ${NAMESPACE}..."
kubectl create namespace "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

echo "==> Creating tunnel token secret..."
kubectl -n "${NAMESPACE}" create secret generic tunnel-credentials \
  --from-literal="token=${TUNNEL_TOKEN}" \
  --dry-run=client -o yaml | kubectl apply -f -

echo "==> Deploying cloudflared via Helm..."
helm repo add cloudflare https://cloudflare.github.io/helm-charts --force-update
helm repo update

helm upgrade --install "${RELEASE}" cloudflare/cloudflare-tunnel \
  --namespace "${NAMESPACE}" \
  --create-namespace \
  --set cloudflare.tunnelId="${TUNNEL_ID}" \
  --set cloudflare.credentials.secretName="tunnel-credentials" \
  --set cloudflare.credentials.tokenKey="token" \
  --set metrics.enabled=true \
  --set metrics.serviceMonitor.enabled=false \
  --set replicas=2 \
  --wait \
  --timeout 3m

echo "==> Creating Ingress to route traffic through the tunnel..."
cat <<EOF | kubectl apply -f -
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: flows-api-tunnel
  namespace: flows
  annotations:
    kubernetes.io/ingress.class: nginx
spec:
  tls:
    - hosts:
        - "*.${DOMAIN}"
        - "${DOMAIN}"
      secretName: flows-tls-wildcard
  rules:
    - host: "*.${DOMAIN}"
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: flows-api-service
                port:
                  number: 3001
    - host: "${DOMAIN}"
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: flows-web-service
                port:
                  number: 80
EOF

echo ""
echo "✅ Cloudflare Tunnel deployed!"
echo "   Tunnel ID: ${TUNNEL_ID}"
echo "   Domain:    ${DOMAIN}"
echo ""
echo "   Next step: Configure DNS in Cloudflare Dashboard:"
echo "   - Type: CNAME"
echo "   - Name: *"
echo "   - Target: ${TUNNEL_ID}.cfargotunnel.com"
echo "   - Proxy: Proxied (orange cloud)"
