import os
from mcp.server.fastmcp import FastMCP
from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher
from backend.core.graph import GraphBuilder
from backend.core.ai import Analyzer

mcp = FastMCP("researchify")

cache = CacheManager()
fetcher = Fetcher(cache)
builder = GraphBuilder(cache)
analyzer = Analyzer(cache)

@mcp.tool()
def search_topic(topic: str, max_papers: int = 15, sim_threshold: float = 0.5, analysis_mode: str = "light") -> str:
    """
    Search for academic papers on a topic, build a graph, and optionally analyze them.
    
    Args:
        topic: The topic or keyword to search for.
        max_papers: Maximum number of papers to fetch.
        sim_threshold: Similarity threshold for edges (0.0 to 1.0).
        analysis_mode: 'off', 'light', or 'deep'.
    """
    papers = fetcher.search(topic, max_papers=max_papers)
    if not papers:
        return "No papers found."
        
    graph = builder.build_graph(papers, topic, sim_threshold=sim_threshold)
    graph = analyzer.analyze_graph(graph, mode=analysis_mode)
    
    return graph.model_dump_json(indent=2)

@mcp.tool()
def expand_from_paper(paper_id: str, max_papers: int = 15) -> str:
    """
    Given a paper ID (like arxiv_2104.13155 or DOI), fetch it and related papers.
    """
    papers = fetcher.search(paper_id, max_papers=max_papers)
    if not papers:
        return "No papers found for this ID."
        
    graph = builder.build_graph(papers, f"Expansion of {paper_id}", sim_threshold=0.5)
    return graph.model_dump_json(indent=2)

@mcp.tool()
def get_paper_analysis(paper_id: str) -> str:
    """
    Get detailed analysis of a single paper using Groq.
    """
    paper_data = cache.get_paper(paper_id)
    if not paper_data:
        return f"Paper {paper_id} not found in local cache."
        
    from schema.models import Paper
    paper = Paper(**paper_data)
    
    import asyncio
    summary = asyncio.run(analyzer._summarize_paper(paper))
    return f"Title: {paper.title}\nSummary: {summary}"

if __name__ == "__main__":
    mcp.run()