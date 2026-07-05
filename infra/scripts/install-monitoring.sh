#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════
# Flows — Monitoring Stack Installer (Prometheus + Grafana + Loki)
# ═══════════════════════════════════════════════════════════════════════
# Prerequisites: kubectl, helm
# Usage: ./infra/scripts/install-monitoring.sh
# ═══════════════════════════════════════════════════════════════════════

set -euo pipefail

NAMESPACE="flows-monitoring"

echo "==> Creating namespace ${NAMESPACE}..."
kubectl create namespace "${NAMESPACE}" --dry-run=client -o yaml | kubectl apply -f -

echo "==> Adding Helm repos..."
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo update

echo ""
echo "==> Installing Prometheus + kube-state-metrics..."
helm upgrade --install prometheus prometheus-community/kube-prometheus-stack \
  --namespace "${NAMESPACE}" \
  --version "62.0.0" \
  --set alertmanager.enabled=false \
  --set grafana.enabled=false \
  --set prometheus.prometheusSpec.retention=7d \
  --set prometheus.prometheusSpec.resources.requests.cpu=200m \
  --set prometheus.prometheusSpec.resources.requests.memory=512Mi \
  --wait \
  --timeout 5m

echo ""
echo "==> Installing Loki..."
helm upgrade --install loki grafana/loki \
  --namespace "${NAMESPACE}" \
  --version "6.0.0" \
  --set loki.auth_enabled=false \
  --set loki.commonConfig.replication_factor=1 \
  --set loki.storage.type=filesystem \
  --set singleBinary.replicas=1 \
  --wait \
  --timeout 5m

echo ""
echo "==> Installing Promtail..."
helm upgrade --install promtail grafana/promtail \
  --namespace "${NAMESPACE}" \
  --version "6.16.0" \
  --set config.clients[0].url=http://loki.${NAMESPACE}:3100/loki/api/v1/push \
  --wait \
  --timeout 3m

echo ""
echo "==> Installing Grafana..."
helm upgrade --install grafana grafana/grafana \
  --namespace "${NAMESPACE}" \
  --version "8.0.0" \
  --set adminPassword=admin \
  --set persistence.enabled=true \
  --set persistence.size=10Gi \
  --set "datasources.datasources\.yaml.apiVersion=1" \
  --set "datasources.datasources\.yaml.datasources[0].name=Prometheus" \
  --set "datasources.datasources\.yaml.datasources[0].type=prometheus" \
  --set "datasources.datasources\.yaml.datasources[0].url=http://prometheus-kube-prometheus-prometheus.${NAMESPACE}:9090" \
  --set "datasources.datasources\.yaml.datasources[0].access=proxy" \
  --set "datasources.datasources\.yaml.datasources[0].isDefault=true" \
  --set "datasources.datasources\.yaml.datasources[1].name=Loki" \
  --set "datasources.datasources\.yaml.datasources[1].type=loki" \
  --set "datasources.datasources\.yaml.datasources[1].url=http://loki.${NAMESPACE}:3100" \
  --set "datasources.datasources\.yaml.datasources[1].access=proxy" \
  --wait \
  --timeout 5m

echo ""
echo "==> Getting Grafana admin password..."
kubectl -n "${NAMESPACE}" get secret grafana -o jsonpath="{.data.admin-password}" 2>/dev/null | base64 -d || echo "admin (default)"

echo ""
echo "✅ Monitoring stack installed!"
echo ""
echo "   Access Grafana:  kubectl -n ${NAMESPACE} port-forward svc/grafana 3000:80"
echo "   Username: admin"
echo "   Password: admin (or get from: kubectl get secret grafana -n ${NAMESPACE} -o jsonpath='{.data.admin-password}' | base64 -d)"
echo ""
echo "   Prometheus: kubectl -n ${NAMESPACE} port-forward svc/prometheus-kube-prometheus-prometheus 9090:9090"
echo "   Loki:       kubectl -n ${NAMESPACE} port-forward svc/loki 3100:3100"
