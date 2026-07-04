#!/usr/bin/env bash
set -euo pipefail

exec > >(tee -a /var/log/flows-bootstrap.log) 2>&1

PROJECT_NAME="${PROJECT_NAME:-flows}"
K3S_CHANNEL="${K3S_CHANNEL:-stable}"
K3S_DISABLE_TRAEFIK="${K3S_DISABLE_TRAEFIK:-true}"
INSTALL_METRICS_SERVER="${INSTALL_METRICS_SERVER:-true}"

export DEBIAN_FRONTEND=noninteractive

log() {
  echo "[flows-bootstrap] $*"
}

log "Starting standalone bootstrap at $(date -Iseconds)"

apt-get update -y
apt-get install -y curl git jq unzip ca-certificates apt-transport-https

if ! command -v k3s >/dev/null 2>&1; then
  log "Installing k3s"
  INSTALL_K3S_CHANNEL="$K3S_CHANNEL" \
  INSTALL_K3S_EXEC="server --write-kubeconfig-mode 644 \${K3S_DISABLE_TRAEFIK:+--disable traefik}" \
    curl -sfL https://get.k3s.io | sh -
fi

export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
for _ in $(seq 1 60); do
  if kubectl get nodes >/dev/null 2>&1; then
    break
  fi
  sleep 5
done

if ! command -v helm >/dev/null 2>&1; then
  log "Installing Helm"
  curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
fi

for ns in flows-system flows-apps ingress-nginx cert-manager monitoring; do
  kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f -
done

helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx || true
helm repo add jetstack https://charts.jetstack.io || true
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/ || true
helm repo update

log "Installing ingress-nginx"
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx \
  --set controller.service.type=LoadBalancer \
  --set controller.publishService.enabled=true \
  --wait

log "Installing cert-manager"
helm upgrade --install cert-manager jetstack/cert-manager \
  --namespace cert-manager \
  --set crds.enabled=true \
  --wait

if [ "$INSTALL_METRICS_SERVER" = "true" ]; then
  log "Installing metrics-server"
  helm upgrade --install metrics-server metrics-server/metrics-server \
    --namespace kube-system \
    --set args[0]=--kubelet-insecure-tls \
    --wait
fi

kubectl apply -f - <<'YAML'
apiVersion: v1
kind: ServiceAccount
metadata:
  name: flows-controller
  namespace: flows-system
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: flows-controller
rules:
  - apiGroups: [""]
    resources: ["namespaces", "services", "pods", "secrets", "configmaps"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["networking.k8s.io"]
    resources: ["ingresses", "networkpolicies"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
  - apiGroups: ["autoscaling"]
    resources: ["horizontalpodautoscalers"]
    verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: flows-controller
subjects:
  - kind: ServiceAccount
    name: flows-controller
    namespace: flows-system
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: flows-controller
YAML

log "Bootstrap complete at $(date -Iseconds)"
