# Research Connector Deployment Guide

This document outlines how to deploy the Research Connector tool for your team. We recommend a lightweight deployment using free tiers of modern hosting platforms.

## Architecture
- **Frontend**: React (Vite) - deployed to Vercel or Netlify.
- **Backend**: FastAPI (Python) - deployed to Render, Railway, or Fly.io.
- **Database**: Local SQLite (stored persistently if using a mounted disk, or ephemeral on every restart depending on the provider).
- **AI**: Groq API (Free Tier).

## Authentication Recommendation
For a lightweight internal team rollout, we recommend a **Shared Password Gate**.
**Why?**
- Zero cost and no third-party dependencies.
- No need to configure OAuth or Firebase projects.
- Easy to rotate by just changing an environment variable.

## Deploying the Backend (Render/Railway)

1. Create a new Web Service on your hosting provider connected to this repository.
2. Set the Root Directory to the project root (or leave default if the backend is at the root).
3. Build Command: `pip install -r requirements.txt` (ensure you generate a requirements.txt).
4. Start Command: `uvicorn backend.api.main:app --host 0.0.0.0 --port $PORT`
5. **Environment Variables**:
   - `GROQ_API_KEY`: Your Groq API Key.
   - `SEMANTIC_SCHOLAR_API_KEY`: (Optional) Your S2 API Key.
   - `APP_PASSWORD`: (Optional) A shared password for accessing the API.

## Deploying the Frontend (Vercel/Netlify)

1. Create a new project on Vercel/Netlify connected to the repository.
2. Set the Framework Preset to `Vite`.
3. Set the Root Directory to `web/`.
4. Build Command: `npm run build`
5. Output Directory: `dist`
6. **Environment Variables**:
   - `VITE_API_URL`: The URL of your deployed backend (e.g., `https://my-backend.onrender.com`).
   - `VITE_APP_PASSWORD`: (Optional) The shared password to restrict frontend access.

## Starting Locally
To run the full stack locally:
1. Terminal 1 (Backend): `uvicorn backend.api.main:app --reload`
2. Terminal 2 (Frontend): `cd web && npm run dev`
