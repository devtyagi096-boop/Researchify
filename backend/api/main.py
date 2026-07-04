import os
import asyncio
from dotenv import load_dotenv

# Load environment variables before initializing anything
load_dotenv()

from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional

from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher
from backend.core.graph import GraphBuilder
from backend.core.ai import Analyzer

app = FastAPI(title="Researchify API")

APP_PASSWORD = os.environ.get("APP_PASSWORD")

def verify_password(x_app_password: Optional[str] = Header(None)):
    if APP_PASSWORD and x_app_password != APP_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid or missing password")
    return True

# Enable CORS for the Vite frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

cache = CacheManager()
fetcher = Fetcher(cache)
builder = GraphBuilder(cache)
analyzer = Analyzer(cache)

class SearchRequest(BaseModel):
    topic: str
    max_papers: int = 20
    sim_threshold: float = 0.5
    analysis_mode: str = "light"  # off, light, deep

class ExpandRequest(BaseModel):
    paper_id: str
    max_papers: int = 15
    sim_threshold: float = 0.5
    analysis_mode: str = "light"

@app.post("/search", dependencies=[Depends(verify_password)])
def search(req: SearchRequest):
    papers = fetcher.search(req.topic, max_papers=req.max_papers)
    if not papers:
        raise HTTPException(status_code=404, detail="No papers found.")
        
    graph = builder.build_graph(papers, req.topic, sim_threshold=req.sim_threshold)
    graph = analyzer.analyze_graph(graph, mode=req.analysis_mode)
    
    return graph.model_dump()

@app.post("/expand", dependencies=[Depends(verify_password)])
def expand(req: ExpandRequest):
    papers = fetcher.search(req.paper_id, max_papers=req.max_papers)
    if not papers:
        raise HTTPException(status_code=404, detail="No papers found for this ID.")
        
    graph = builder.build_graph(papers, f"Expansion of {req.paper_id}", sim_threshold=req.sim_threshold)
    graph = analyzer.analyze_graph(graph, mode=req.analysis_mode)
    
    return graph.model_dump()

@app.get("/analysis/{paper_id}", dependencies=[Depends(verify_password)])
def get_analysis(paper_id: str):
    paper_data = cache.get_paper(paper_id)
    if not paper_data:
        raise HTTPException(status_code=404, detail=f"Paper {paper_id} not found in local cache.")
        
    from schema.models import Paper
    paper = Paper(**paper_data)
    
    summary = asyncio.run(analyzer._summarize_paper(paper))
    return {"id": paper.id, "title": paper.title, "summary": summary}
