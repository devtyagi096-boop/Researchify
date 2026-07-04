import json
from schema.models import Graph
from backend.storage.cache import CacheManager
from pathlib import Path

def generate_schema():
    schema_path = Path("schema/schema.json")
    schema_json = Graph.model_json_schema()
    with open(schema_path, "w") as f:
        json.dump(schema_json, f, indent=2)
    print(f"Generated schema at {schema_path}")

def test_cache():
    cache = CacheManager()
    
    # Test paper cache
    test_paper = {
        "id": "test_arxiv_123",
        "title": "Test Paper",
        "authors": ["Alice", "Bob"],
        "year": 2024,
        "abstract": "A test abstract.",
        "source": "arxiv"
    }
    cache.save_paper(test_paper["id"], test_paper)
    retrieved_paper = cache.get_paper(test_paper["id"])
    assert retrieved_paper == test_paper
    assert cache.get_paper("nonexistent") is None
    print("Paper cache read/write test passed.")
    
    # Test query cache
    test_query = "quantum computing"
    test_result = ["test_arxiv_123"]
    cache.save_query_result(test_query, test_result)
    assert cache.get_query_result(test_query) == test_result
    assert cache.get_query_result("missing") is None
    print("Query cache read/write test passed.")

if __name__ == "__main__":
    generate_schema()
    test_cache()
    print("Phase 0 complete and verified.")
