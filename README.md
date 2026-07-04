<div align="center">
  <h1>🚀 Flows</h1>
  <p><strong>Open-source, self-hosted PaaS platform</strong></p>
  <p>Deploy apps from GitHub to your own Kubernetes cluster — like having your own Heroku.</p>

  <br />

  ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
  ![React](https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black)
  ![Fastify](https://img.shields.io/badge/Fastify-000000?style=for-the-badge&logo=fastify&logoColor=white)
  ![Kubernetes](https://img.shields.io/badge/Kubernetes-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white)
  ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
  ![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
  ![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
  ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)
</div>

---

## What is Flows?

Flows is a **self-hosted Platform-as-a-Service (PaaS)** that lets you deploy applications directly from GitHub repositories to your own Kubernetes cluster. Think of it as your personal Heroku or Vercel, running on your own infrastructure.

### ✨ Features

- 🔐 **GitHub OAuth** — Login with GitHub, connect repositories
- 🔗 **Auto Webhooks** — Push to GitHub → automatic build + deploy
- 📦 **Buildpack Magic** — No Dockerfile needed (Paketo auto-detects your stack)
- 🚀 **K8s Native** — Deploys to k3s with auto-scaling (HPA)
- 🔒 **TLS Everywhere** — cert-manager + Let's Encrypt, automatic HTTPS
- 📊 **Live Metrics** — CPU, RAM, build times via Prometheus + Grafana
- 📜 **Real-time Logs** — Stream build logs live via WebSocket
- ⏪ **One-click Rollback** — Instantly revert to any previous deployment
- 📝 **Audit Trail** — Full history of who deployed what, when
- 🌐 **Custom Domains** — Each app gets its own subdomain with TLS
- 🆓 **Free-tier Friendly** — Runs on Oracle Cloud Always-Free ARM VM

### 🏗️ Architecture

```
GitHub Push → Webhook → BullMQ Queue → Build (Paketo) → Push to GHCR → Deploy to K8s
                                                                              ↓
                                           Dashboard ← WebSocket ← Live logs + status
```

## Quick Start

### Prerequisites

- GitHub account with a [Personal Access Token](https://github.com/settings/tokens)
- Domain name (free via [DuckDNS](https://www.duckdns.org/))
- Cloud VM or local server (Oracle Cloud free tier recommended)
- Docker, kubectl, Helm, Terraform, Node.js 20+, git

### Setup (3 commands)

```bash
# 1. Clone the repo
git clone https://github.com/jivasrohith25/Flows.git && cd Flows

# 2. Install dependencies
npm install

# 3. Run the setup wizard
npx flows-setup
```

The setup wizard will walk you through:
- ✅ Checking prerequisites
- ✅ Creating GitHub OAuth app
- ✅ Configuring your domain
- ✅ Setting up Cloudflare tunnel
- ✅ Provisioning your cloud VM (optional)
- ✅ Bootstrapping K8s cluster
- ✅ Generating your `.env` file

### Local Development

```bash
# Start all services (Postgres, Redis, API, Frontend)
docker compose up -d

# Or for hot-reload development
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

- **Dashboard**: http://localhost:5173
- **API**: http://localhost:3001
- **Health Check**: http://localhost:3001/health

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Node.js + Fastify + TypeScript |
| **Frontend** | React + Vite + TanStack Router |
| **Database** | PostgreSQL + Drizzle ORM |
| **Queue** | Redis + BullMQ |
| **Cluster** | k3s on ARM/x86 |
| **Registry** | GitHub Container Registry (GHCR) |
| **Build** | Paketo Buildpacks (Cloud Native) |
| **Tunnel** | Cloudflare Tunnel |
| **TLS** | cert-manager + Let's Encrypt |
| **IaC** | Terraform (Oracle Cloud) |
| **Monitoring** | Prometheus + Grafana + Loki |
| **Auth** | GitHub OAuth + JWT |

## Project Structure

```
flows/
├── cli/          # Setup CLI tool
├── docs/         # Documentation
├── apps/
│   ├── api/      # Fastify backend
│   └── web/      # React dashboard
├── infra/
│   ├── terraform/ # Cloud VM provisioning
│   └── k8s/       # K8s manifests
├── docker/       # Dockerfiles
└── docker-compose.yml
```

## Contributing

We welcome contributions! See [CONTRIBUTING.md](docs/CONTRIBUTING.md) for details.

## License

MIT © [jivasrohith25](https://github.com/jivasrohith25)
