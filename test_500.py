import asyncio
import os
from dotenv import load_dotenv
load_dotenv()
from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher
from backend.core.graph import GraphBuilder

try:
    cache = CacheManager()
    fetcher = Fetcher(cache)
    builder = GraphBuilder(cache)

    papers = fetcher.search("mamba", max_papers=100)
    print(f"Found {len(papers)} papers")
    graph = builder.build_graph(papers, "mamba", sim_threshold=0.5)
    print("Graph built successfully")
except Exception as e:
    import traceback
    traceback.print_exc()
