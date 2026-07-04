import sys
from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher
from backend.core.graph import GraphBuilder

def main():
    if len(sys.argv) < 2:
        print("Usage: python test_phase2.py <topic>")
        sys.exit(1)
        
    topic = sys.argv[1]
    
    cache = CacheManager()
    fetcher = Fetcher(cache)
    builder = GraphBuilder(cache)
    
    print(f"Fetching papers for '{topic}'...")
    papers = fetcher.search(topic, max_papers=10)
    
    print(f"Fetched {len(papers)} deduplicated papers.")
    if not papers:
        print("No papers found. Exiting.")
        sys.exit(0)
        
    print("Building graph...")
    graph = builder.build_graph(papers, topic, sim_threshold=0.3)
    
    print("\nGraph Summary:")
    print(f"Nodes (Papers): {len(graph.papers)}")
    print(f"Edges: {len(graph.edges)}")
    
    edge_types = {}
    for e in graph.edges:
        edge_types[e.type] = edge_types.get(e.type, 0) + 1
        
    print(f"Edge Types: {edge_types}")
    
    # Check for isolated nodes
    connected_nodes = set()
    for e in graph.edges:
        connected_nodes.add(e.from_id)
        connected_nodes.add(e.to_id)
        
    isolated = len(graph.papers) - len(connected_nodes)
    print(f"Isolated Nodes: {isolated}")
    
    print("\nPhase 2 test complete.")

if __name__ == "__main__":
    main()