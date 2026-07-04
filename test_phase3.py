import sys
import os
from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher
from backend.core.graph import GraphBuilder
from backend.core.ai import Analyzer

def main():
    if len(sys.argv) < 3:
        print("Usage: python test_phase3.py <topic> <mode>")
        print("mode: off, light, deep")
        sys.exit(1)
        
    topic = sys.argv[1]
    mode = sys.argv[2]
    
    # Optional: Load .env if present
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except ImportError:
        pass
        
    cache = CacheManager()
    fetcher = Fetcher(cache)
    builder = GraphBuilder(cache)
    analyzer = Analyzer(cache)
    
    print(f"Fetching papers for '{topic}'...")
    papers = fetcher.search(topic, max_papers=5) # Keep it small for AI test
    
    if not papers:
        print("No papers found. Exiting.")
        sys.exit(0)
        
    print("Building graph...")
    # Low threshold to get some edges even with small paper count
    graph = builder.build_graph(papers, topic, sim_threshold=0.3)
    
    print(f"\nRunning AI Analysis in '{mode}' mode...")
    graph = analyzer.analyze_graph(graph, mode=mode)
    
    print("\n--- RESULTS ---")
    print(f"Graph nodes: {len(graph.papers)}")
    print(f"Graph edges: {len(graph.edges)}")
    
    if mode in ["light", "deep"]:
        print("\nSummaries (Light Mode):")
        for p in graph.papers[:2]:
            print(f"- [{p.id}] {p.title}")
            print(f"  Summary: {p.summary}")
        if len(graph.papers) > 2:
            print(f"  ... and {len(graph.papers) - 2} more.")
            
    if mode == "deep":
        print("\nDeep Analysis Result:")
        if graph.analysis:
            print("Clusters:")
            for c in graph.analysis.clusters:
                print(f"  - {c}")
            print("Contradictions:")
            for c in graph.analysis.contradictions:
                print(f"  - {c}")
            print("Gaps:")
            for g in graph.analysis.gaps:
                print(f"  - {g}")
        else:
            print("No analysis result.")
            
    print("\nPhase 3 test complete.")

if __name__ == "__main__":
    main()