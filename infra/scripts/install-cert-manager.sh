#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════
# Flows — cert-manager Bootstrap Script
# ═══════════════════════════════════════════════════════════════════════
# Installs cert-manager + Let's Encrypt ClusterIssuer via Helm.
#
# Prerequisites: kubectl, helm, a running k3s cluster
# Usage: ./infra/scripts/install-cert-manager.sh [email]
# ═══════════════════════════════════════════════════════════════════════

set -euo pipefail

EMAIL="${1:-admin@example.com}"
NAMESPACE="cert-manager"
RELEASE="cert-manager"
CHART="jetstack/cert-manager"
VERSION="v1.16.0"

echo "==> Adding jetstack Helm repo..."
helm repo add jetstack https://charts.jetstack.io --force-update
helm repo update

echo "==> Installing cert-manager ${VERSION}..."
helm upgrade --install "${RELEASE}" "${CHART}" \
  --namespace "${NAMESPACE}" \
  --create-namespace \
  --version "${VERSION}" \
  --set crds.enabled=true \
  --set global.leaderElection.namespace="${NAMESPACE}" \
  --wait \
  --timeout 5m

echo "==> Creating Let's Encrypt production ClusterIssuer..."
cat <<EOF | kubectl apply -f -
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    email: ${EMAIL}
    server: https://acme-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-prod-account-key
    solvers:
      - http01:
          ingress:
            class: nginx
---
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-staging
spec:
  acme:
    email: ${EMAIL}
    server: https://acme-staging-v02.api.letsencrypt.org/directory
    privateKeySecretRef:
      name: letsencrypt-staging-account-key
    solvers:
      - http01:
          ingress:
            class: nginx
EOF

echo "==> Verifying cert-manager pods..."
kubectl -n "${NAMESPACE}" wait --for=condition=Ready pods --all --timeout=120s

echo ""
echo "✅ cert-manager installed successfully!"
echo "   Production issuer:  letsencrypt-prod"
echo "   Staging issuer:     letsencrypt-staging"
