import sys
from backend.storage.cache import CacheManager
from backend.core.fetchers import Fetcher

def main():
    if len(sys.argv) < 2:
        print("Usage: python test_phase1.py <topic>")
        sys.exit(1)
        
    topic = sys.argv[1]
    
    cache = CacheManager()
    fetcher = Fetcher(cache)
    
    papers = fetcher.search(topic, max_papers=10)
    
    print(f"\nFetched {len(papers)} deduplicated papers for topic '{topic}':\n")
    
    source_counts = {"arxiv": 0, "semantic_scholar": 0}
    
    for p in papers:
        source_counts[p.source] += 1
        print(f"Title: {p.title}")
        print(f"Authors: {', '.join(p.authors[:3])}" + ("..." if len(p.authors) > 3 else ""))
        print(f"Source: {p.source} | ID: {p.id}")
        print(f"Citations: {p.citation_count} | Year: {p.year}")
        print("-" * 40)
        
    print("\nSummary:")
    print(f"Total Papers: {len(papers)}")
    print(f"Sources: {source_counts}")

if __name__ == "__main__":
    main()
