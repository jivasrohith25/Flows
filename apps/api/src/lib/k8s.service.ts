/**
 * Kubernetes deployment service for Flows.
 *
 * Uses kubectl (via CLI) to apply K8s manifests. This is more reliable
 * than the @kubernetes/client-node API which changes signatures across
 * minor versions.
 *
 * Each app gets a Deployment, Service, Ingress (with cert-manager TLS),
 * and optionally an HPA — all in the "flows" namespace.
 *
 * Requires: kubectl installed and configured (kubeconfig or in-cluster).
 */

import { execSync, type ExecSyncOptions } from 'node:child_process';
import { writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { logger } from './logger.js';
import { config } from './config.js';

const FLOWS_NAMESPACE = 'flows';

const KUBECTL_OPTS: ExecSyncOptions = {
  stdio: 'pipe',
  timeout: 30_000,
  maxBuffer: 1024 * 1024,
};

// ─── Public Interface ─────────────────────────────────────────────

export interface DeployInput {
  appId: string;
  appName: string;
  imageUri: string;
  subdomain: string;
  domain: string;
  envVars?: Record<string, string>;
  replicas?: number;
  containerPort?: number;
}

export interface DeployResult {
  namespace: string;
  deploymentName: string;
  serviceName: string;
  ingressName: string;
  namespaceCreated: boolean;
}

/**
 * Deploy (or update) an app in the K8s cluster.
 *
 * Creates/updates:
 *   - Namespace        (flows)
 *   - Secret           (env vars)
 *   - Deployment       (app container)
 *   - Service          (ClusterIP, port 80 -> container port)
 *   - Ingress          (with cert-manager TLS)
 *   - HPA              (if replicas > 1)
 *   - ImagePullSecret  (GHCR auth)
 */
export async function deployToK8s(input: DeployInput): Promise<DeployResult> {
  const appLabel = sanitizeLabel(input.appName);
  const hostname = `${input.subdomain}.${input.domain}`;
  const containerPort = input.containerPort ?? 8080;
  const replicas = input.replicas ?? 1;

  let namespaceCreated = false;

  // 1. Ensure namespace exists
  try {
    kubectl(`get namespace ${FLOWS_NAMESPACE}`);
  } catch {
    kubectl(`create namespace ${FLOWS_NAMESPACE}`);
    namespaceCreated = true;
    logger.info({ namespace: FLOWS_NAMESPACE }, 'Namespace created');
  }

  // 2. Ensure GHCR image pull secret
  ensureGHCRSecret();

  // 3. Create/update Secret for env vars
  if (input.envVars && Object.keys(input.envVars).length > 0) {
    const secretYaml = generateSecretYaml(appLabel, input.envVars);
    applyYaml(secretYaml, `secret-${appLabel}`);
  }

  // 4. Create/update Deployment
  const deploymentYaml = generateDeploymentYaml(appLabel, input.appId, input.imageUri, containerPort, replicas);
  applyYaml(deploymentYaml, `deployment-${appLabel}`);

  // 5. Create/update Service
  const serviceYaml = generateServiceYaml(appLabel, input.appId, containerPort);
  applyYaml(serviceYaml, `service-${appLabel}`);

  // 6. Create/update Ingress (cert-manager TLS)
  const ingressYaml = generateIngressYaml(appLabel, hostname);
  applyYaml(ingressYaml, `ingress-${appLabel}`);

  // 7. Create/update HPA if replicas > 1
  if (replicas > 1) {
    const hpaYaml = generateHPAYaml(appLabel, replicas);
    applyYaml(hpaYaml, `hpa-${appLabel}`);
  }

  logger.info({ appName: input.appName, hostname, image: input.imageUri }, 'App deployed to K8s');

  return {
    namespace: FLOWS_NAMESPACE,
    deploymentName: `flows-app-${appLabel}`,
    serviceName: `flows-app-${appLabel}`,
    ingressName: `flows-app-${appLabel}`,
    namespaceCreated,
  };
}

/**
 * Delete an app's K8s resources.
 */
export async function deleteFromK8s(appName: string): Promise<void> {
  const appLabel = sanitizeLabel(appName);

  const resources = [
    `deployment flows-app-${appLabel}`,
    `service flows-app-${appLabel}`,
    `ingress flows-app-${appLabel}`,
    `hpa flows-app-${appLabel}`,
    `secret flows-app-${appLabel}`,
    `secret flows-env-${appLabel}`,
  ];

  for (const resource of resources) {
    try {
      kubectl(`-n ${FLOWS_NAMESPACE} delete ${resource} --ignore-not-found=true --wait=false`);
    } catch (err: unknown) {
      logger.warn({ err, resource }, 'Failed to delete K8s resource');
    }
  }
}

// ─── YAML Generators ──────────────────────────────────────────────

function generateSecretYaml(appLabel: string, envVars: Record<string, string>): string {
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(envVars)) {
    data[key] = Buffer.from(value).toString('base64');
  }

  return [
    `apiVersion: v1`,
    `kind: Secret`,
    `metadata:`,
    `  name: flows-env-${appLabel}`,
    `  namespace: ${FLOWS_NAMESPACE}`,
    `  labels:`,
    `    app.kubernetes.io/managed-by: flows`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `type: Opaque`,
    `data:`,
    ...Object.entries(data).map(([k, v]) => `  ${k}: ${v}`),
  ].join('\n');
}

function generateDeploymentYaml(
  appLabel: string,
  appId: string,
  imageUri: string,
  containerPort: number,
  replicas: number,
): string {
  return [
    `apiVersion: apps/v1`,
    `kind: Deployment`,
    `metadata:`,
    `  name: flows-app-${appLabel}`,
    `  namespace: ${FLOWS_NAMESPACE}`,
    `  labels:`,
    `    app.kubernetes.io/managed-by: flows`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `    app.kubernetes.io/instance: ${appId}`,
    `spec:`,
    `  replicas: ${replicas}`,
    `  selector:`,
    `    matchLabels:`,
    `      app.kubernetes.io/name: ${appLabel}`,
    `      app.kubernetes.io/instance: ${appId}`,
    `  template:`,
    `    metadata:`,
    `      labels:`,
    `        app.kubernetes.io/name: ${appLabel}`,
    `        app.kubernetes.io/instance: ${appId}`,
    `    spec:`,
    `      securityContext:`,
    `        runAsNonRoot: true`,
    `        runAsUser: 1001`,
    `        runAsGroup: 1001`,
    `        fsGroup: 1001`,
    `      imagePullSecrets:`,
    `        - name: ghcr-secret`,
    `      containers:`,
    `        - name: app`,
    `          image: ${imageUri}`,
    `          imagePullPolicy: Always`,
    `          ports:`,
    `            - containerPort: ${containerPort}`,
    `              name: http`,
    `              protocol: TCP`,
    `          resources:`,
    `            requests:`,
    `              cpu: 100m`,
    `              memory: 128Mi`,
    `            limits:`,
    `              cpu: 500m`,
    `              memory: 512Mi`,
    ...(envVarReferences(appLabel)),
    `          livenessProbe:`,
    `            httpGet:`,
    `              path: /health`,
    `              port: http`,
    `            initialDelaySeconds: 10`,
    `            periodSeconds: 15`,
    `            timeoutSeconds: 5`,
    `            failureThreshold: 3`,
    `          readinessProbe:`,
    `            httpGet:`,
    `              path: /health`,
    `              port: http`,
    `            initialDelaySeconds: 5`,
    `            periodSeconds: 10`,
    `            timeoutSeconds: 3`,
    `            failureThreshold: 2`,
  ].join('\n');
}

function envVarReferences(appLabel: string): string[] {
  return [
    `          envFrom:`,
    `            - secretRef:`,
    `                name: flows-env-${appLabel}`,
  ];
}

function generateServiceYaml(appLabel: string, appId: string, containerPort: number): string {
  return [
    `apiVersion: v1`,
    `kind: Service`,
    `metadata:`,
    `  name: flows-app-${appLabel}`,
    `  namespace: ${FLOWS_NAMESPACE}`,
    `  labels:`,
    `    app.kubernetes.io/managed-by: flows`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `spec:`,
    `  selector:`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `    app.kubernetes.io/instance: ${appId}`,
    `  ports:`,
    `    - name: http`,
    `      port: 80`,
    `      targetPort: ${containerPort}`,
    `      protocol: TCP`,
    `  type: ClusterIP`,
  ].join('\n');
}

function generateIngressYaml(appLabel: string, hostname: string): string {
  return [
    `apiVersion: networking.k8s.io/v1`,
    `kind: Ingress`,
    `metadata:`,
    `  name: flows-app-${appLabel}`,
    `  namespace: ${FLOWS_NAMESPACE}`,
    `  annotations:`,
    `    kubernetes.io/ingress.class: nginx`,
    `    cert-manager.io/cluster-issuer: letsencrypt-prod`,
    `    nginx.ingress.kubernetes.io/ssl-redirect: "true"`,
    `    nginx.ingress.kubernetes.io/proxy-body-size: 50m`,
    `  labels:`,
    `    app.kubernetes.io/managed-by: flows`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `spec:`,
    `  ingressClassName: nginx`,
    `  tls:`,
    `    - hosts:`,
    `        - ${hostname}`,
    `      secretName: flows-tls-${appLabel}`,
    `  rules:`,
    `    - host: ${hostname}`,
    `      http:`,
    `        paths:`,
    `          - path: /`,
    `            pathType: Prefix`,
    `            backend:`,
    `              service:`,
    `                name: flows-app-${appLabel}`,
    `                port:`,
    `                  number: 80`,
  ].join('\n');
}

function generateHPAYaml(appLabel: string, replicas: number): string {
  return [
    `apiVersion: autoscaling/v2`,
    `kind: HorizontalPodAutoscaler`,
    `metadata:`,
    `  name: flows-app-${appLabel}`,
    `  namespace: ${FLOWS_NAMESPACE}`,
    `  labels:`,
    `    app.kubernetes.io/managed-by: flows`,
    `    app.kubernetes.io/name: ${appLabel}`,
    `spec:`,
    `  scaleTargetRef:`,
    `    apiVersion: apps/v1`,
    `    kind: Deployment`,
    `    name: flows-app-${appLabel}`,
    `  minReplicas: 1`,
    `  maxReplicas: ${Math.max(replicas * 3, 5)}`,
    `  metrics:`,
    `    - type: Resource`,
    `      resource:`,
    `        name: cpu`,
    `        target:`,
    `          type: Utilization`,
    `          averageUtilization: 70`,
  ].join('\n');
}

// ─── Helpers ───────────────────────────────────────────────────────

function sanitizeLabel(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

/**
 * Apply a YAML manifest by writing it to a temp file and running `kubectl apply`.
 */
function applyYaml(yaml: string, label: string): void {
  const tmpFile = join(tmpdir(), `flows-manifest-${randomUUID()}.yaml`);
  try {
    writeFileSync(tmpFile, yaml, 'utf8');
    kubectl(`apply -f "${tmpFile}"`);
    logger.info({ label }, 'K8s manifest applied');
  } catch (err: unknown) {
    logger.error({ err, label }, 'Failed to apply K8s manifest');
    throw err;
  } finally {
    if (existsSync(tmpFile)) {
      try { unlinkSync(tmpFile); } catch { /* ignore */ }
    }
  }
}

/**
 * Ensure the GHCR image pull secret exists in the namespace.
 */
function ensureGHCRSecret(): void {
  if (!config.GHCR_TOKEN || !config.GHCR_OWNER) return;

  try {
    kubectl(`-n ${FLOWS_NAMESPACE} get secret ghcr-secret`);
    return; // already exists
  } catch {
    // Create it
    const dockerConfig = JSON.stringify({
      auths: {
        'ghcr.io': {
          auth: Buffer.from(`${config.GHCR_OWNER}:${config.GHCR_TOKEN}`).toString('base64'),
        },
      },
    });

    const encoded = Buffer.from(dockerConfig).toString('base64');
    const secretYaml = [
      `apiVersion: v1`,
      `kind: Secret`,
      `metadata:`,
      `  name: ghcr-secret`,
      `  namespace: ${FLOWS_NAMESPACE}`,
      `  labels:`,
      `    app.kubernetes.io/managed-by: flows`,
      `type: kubernetes.io/dockerconfigjson`,
      `data:`,
      `  .dockerconfigjson: ${encoded}`,
    ].join('\n');

    applyYaml(secretYaml, 'ghcr-secret');
    logger.info({ namespace: FLOWS_NAMESPACE }, 'GHCR image pull secret created');
  }
}

/**
 * Run a kubectl command and return stdout.
 */
function kubectl(args: string): string {
  const kubeconfig = config.KUBECONFIG || '';
  const context = config.K8S_CONTEXT || '';
  const kubeconfigFlag = kubeconfig ? ` --kubeconfig "${kubeconfig}"` : '';
  const contextFlag = context ? ` --context ${context}` : '';
  const cmd = `kubectl${kubeconfigFlag}${contextFlag} ${args}`;

  try {
    const output = execSync(cmd, KUBECTL_OPTS).toString().trim();
    return output;
  } catch (err: unknown) {
    const error = err as Error & { stderr?: Buffer; stdout?: Buffer };
    const stderr = error.stderr?.toString()?.trim() || error.message;
    throw new Error(`kubectl failed: ${stderr}`);
  }
}
