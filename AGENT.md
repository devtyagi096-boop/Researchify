# Research Connector Tool - Agent Instructions

## Context
Build a research assistant tool for an AI research team. The tool takes a topic/keyword or seed paper, fetches related academic papers from Semantic Scholar and arXiv, builds a citation/similarity graph, runs optional AI analysis via Groq, and outputs structured JSON. This will be exposed as an MCP server, a REST API, and a web app.

## Global Constraints
- **Free tier only**: No paid APIs or paid hosting. Every service must have a genuinely free tier.
- **Language/Stack**: Python for backend (data fetching, graph building, AI orchestration).
- **No API key required**: Support optional keys (e.g., Semantic Scholar), but must fall back and work without them. arXiv needs no auth.
- **AI**: Groq (free tier, OpenAI-compatible API) ONLY. Pick their current best free-tier instruct model.
- **Structured Output**: Single well-defined JSON schema across all layers. Must be clean enough to paste into AI chat tools.
- **Caching**: Local SQLite caching is required to prevent re-fetching and re-summarizing.
- **Code Style**: Explicit, readable code with comments. Avoid heavy unexplained framework magic or complex abstractions.

## Agent Working Style
- **Phase-by-Phase**: Do not skip ahead. After completing a phase, stop and report: what was built, how it was tested, limitations, and wait for approval before moving to the next phase.
- **No Paid Swaps**: Do not silently swap a "free tier" component for a paid one.
- **Verify Docs**: If any external API's behavior doesn't match the prompt (e.g., rate limits), check current docs and report changes rather than assuming.

---

## Phases Checklist

### Phase 0: Schema & Project Setup
- [ ] Create project structure (`backend/core`, `backend/mcp_server`, `backend/api`, `backend/storage`, `web/`, `schema/`).
- [ ] Define JSON schema (TypedDict/Pydantic + `.json`) for `Paper`, `Edge`, `Graph`, and `AnalysisResult`.
- [ ] Set up SQLite cache with tables for papers (keyed by normalized ID) and query results.
- [ ] **Verify**: Project scaffolding exists, schema is importable, empty SQLite DB can be read/written to via a trivial test script.
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 1.

### Phase 1: Data Fetching Layer
- [ ] Implement arXiv fetcher (keyword search, ID fetch, enforce rate limits of ~1 req/3s).
- [ ] Implement Semantic Scholar fetcher (keyword search, ID fetch with citations/references, request SPECTER2 embeddings).
- [ ] Add merge/dedupe logic (priority: DOI > arXiv ID > normalized title similarity via `rapidfuzz`).
- [ ] Implement result capping (default 75, range 10-150) and rank by citation count/relevance if capping.
- [ ] Integrate SQLite caching before hitting APIs and save newly fetched papers.
- [ ] Write CLI test script (`test_phase1.py`) for topic search.
- [ ] **Verify**: Test script returns sensible, deduplicated paper list on various topics; repeated queries are visibly faster (cache hit).
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 2.

### Phase 2: Graph Layer
- [ ] Add direct `citation` edges using Semantic Scholar data (only between fetched papers).
- [ ] Compute `similarity` edges using SPECTER2 embeddings (cosine similarity).
- [ ] Implement local embedding fallback (`sentence-transformers`, e.g., `all-MiniLM-L6-v2`) for arXiv-only papers. Document cross-space similarity limitations.
- [ ] Cap similarity edges per paper (e.g., top 5) above threshold (default 0.7).
- [ ] Output full `Graph` object matching Phase 0 schema.
- [ ] Extend test script to print graph stats (nodes, edges, types, isolated nodes).
- [ ] **Verify**: Graph output is sensible; citation/similarity edges both present, no O(n²) edge explosion.
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 3.

### Phase 3: AI Analysis Layer (Toggleable)
- [ ] Implement analysis modes (`off`, `light`, `deep`).
- [ ] **Light mode**: Batch async Groq calls for 1-2 sentence plain-language summaries per paper. Cache summaries.
- [ ] **Deep mode**: Single Groq call providing summaries/graph to identify: (a) clusters, (b) contradictions, (c) gaps. Return `AnalysisResult` JSON.
- [ ] Add error handling (rate limits, backoff, retry on malformed responses, graceful degradation).
- [ ] **Verify**: Full pipeline (`deep` mode) produces valid Graph + AnalysisResult JSON; summaries are cached and reused on repeated runs.
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 4.

### Phase 4: MCP Server
- [ ] Implement local MCP server (stdio) exposing `search_topic`, `expand_from_paper`, and `get_paper_analysis`.
- [ ] Wrap `backend/core` functions (no business logic in the MCP layer).
- [ ] Provide local run config snippet (e.g., for `claude_desktop_config.json`).
- [ ] Flag requirements for future HTTP/SSE deployment (do not implement yet).
- [ ] **Verify**: MCP tool calls work directly from Claude Code/Desktop with a real query, returning usable graph + analysis.
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 5.

### Phase 5: REST API + Web App
- [ ] Build FastAPI wrapper with `POST /search`, `POST /expand`, `GET /analysis/{paper_id}`.
- [ ] Build React (Vite) frontend with a search bar (topic string or paper URL/ID).
- [ ] Integrate graph visualization (evaluate and justify `react-force-graph` vs `vis-network`).
- [ ] Add click-to-view node details, analysis level toggle, and raw JSON export.
- [ ] **Verify**: Web app allows searching, rendering the graph, clicking papers, and exporting JSON entirely outside the terminal.
- [ ] **PAUSE**: Summarize progress and request user approval before Phase 6.

### Phase 6: Team Rollout (Lightweight)
- [ ] Evaluate and add simple authentication (Firebase Auth vs. shared password gate; recommend one).
- [ ] Document deployment process (Vercel for frontend, Render/Railway for backend).
- [ ] **Verify**: Deployment guide is written, and system is usable by non-technical team members.
- [ ] **PAUSE**: Summarize final delivery and project completion.