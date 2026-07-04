# Researchify

**Researchify** is an AI-powered research assistant accelerating literature discovery. It fetches papers from arXiv and Semantic Scholar, builds interactive citation and similarity graphs, and uses Groq AI to provide quick summaries and identify research clusters, gaps, and contradictions. Built for AI researchers using entirely free-tier services.

## Core Features

- **Multi-Source Data Fetching:** Integrates with Semantic Scholar and arXiv to retrieve academic papers, managing rate limits and deduplicating results intelligently.
- **Dynamic Citation & Similarity Graphs:** Constructs relationships between papers using direct citations and computes cosine similarity edges using SPECTER2 embeddings (with local fallbacks via `sentence-transformers`).
- **AI-Powered Analysis:** Leverages Groq's high-speed API to provide varying levels of insight:
  - **Light Mode:** Generates quick, plain-language summaries for individual papers.
  - **Deep Mode:** Analyzes the entire graph to identify key research clusters, contradictions, and gaps in the literature.
- **Smart Caching:** Utilizes a local SQLite database to aggressively cache fetched papers and AI summaries, ensuring fast repeated queries and minimal API usage.
- **Versatile Interfaces:**
  - **MCP Server:** Exposes tools directly to AI assistants via the Model Context Protocol.
  - **REST API:** A robust backend built with Python and FastAPI.
  - **Web App:** A React (Vite) frontend featuring interactive graph visualization for exploring paper relationships and analysis details.

## Tech Stack

- **Backend:** Python, FastAPI, SQLite
- **AI & Embeddings:** Groq (Instruct models), `sentence-transformers`, `rapidfuzz`
- **Frontend:** React, Vite
- **Integration:** Model Context Protocol (MCP)

## Design Philosophy
This project is built under strict constraints to ensure accessibility: it requires **no paid APIs or hosting**. It is designed to work seamlessly with optional API keys while gracefully falling back to fully functional, keyless operation whenever possible. 

## Deployment & Setup

For instructions on deploying the frontend, backend, or running the system locally, please see the [Deployment Guide](DEPLOYMENT.md).

## Agent Specifications
For instructions on the phase-by-phase implementation plan, see the [Agent Instructions](AGENT.md).
