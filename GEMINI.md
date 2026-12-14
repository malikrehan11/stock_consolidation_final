# Project: Consolidation Scanner SaaS

## Architecture & Stack
- **Backend:** Python 3.12, FastAPI, SQLAlchemy, Alembic (`backend/alembic`), PostgreSQL 16 (`db`), WebSockets (`backend/app/websocket/`).
- **Frontend:** React, TypeScript, Vite, Tailwind CSS (`frontend/src/`).
- **Market Data:** Upstox API (`backend/app/market_data/providers/upstox_provider.py`) and sample fallback (`sample_provider.py`).
- **Core Logic:** Technical consolidation & breakout scoring in `backend/app/scanner/scoring_engine.py`, exposed via `backend/app/api/v1/scanner.py`.
- **Infrastructure:** Docker Compose (`docker-compose.yml`).

## Coding Rules
- Keep API endpoints modular under `backend/app/api/v1/`.
- Load all secrets and API keys from `.env` via `backend/app/core/config.py`.
- Maintain strict TypeScript types across `frontend/src/`.