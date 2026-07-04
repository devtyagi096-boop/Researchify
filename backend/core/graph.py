import math
from typing import List, Dict, Set
from schema.models import Paper, Edge, Graph
from backend.storage.cache import CacheManager
from sentence_transformers import SentenceTransformer

# Cache the model so we don't load it multiple times
_local_embedding_model = None

def get_embedding_model():
    global _local_embedding_model
    if _local_embedding_model is None:
        print("Loading local sentence-transformer model...")
        _local_embedding_model = SentenceTransformer('all-MiniLM-L6-v2')
    return _local_embedding_model

def cosine_similarity(vec1: List[float], vec2: List[float]) -> float:
    dot_product = sum(a * b for a, b in zip(vec1, vec2))
    norm_a = math.sqrt(sum(a * a for a in vec1))
    norm_b = math.sqrt(sum(b * b for b in vec2))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot_product / (norm_a * norm_b)

class GraphBuilder:
    def __init__(self, cache: CacheManager):
        self.cache = cache

    def build_graph(self, papers: List[Paper], query: str, sim_threshold: float = 0.7, max_sim_edges: int = 5) -> Graph:
        edges: List[Edge] = []
        paper_ids = {p.id for p in papers}
        
        # 1. Citation Edges
        for p in papers:
            if p.s2_references:
                for ref_id in p.s2_references:
                    if ref_id in paper_ids:
                        edges.append(Edge(from_id=p.id, to_id=ref_id, type="citation"))
        
        # 2. Similarity Edges
        # Ensure all papers have embeddings
        embeddings = {}
        papers_to_embed = []
        
        for p in papers:
            if p.embedding and len(p.embedding) > 0:
                embeddings[p.id] = p.embedding
            else:
                papers_to_embed.append(p)
                
        if papers_to_embed:
            model = get_embedding_model()
            texts = [f"{p.title} {p.abstract or ''}" for p in papers_to_embed]
            local_embeddings = model.encode(texts, convert_to_numpy=True).tolist()
            for p, emb in zip(papers_to_embed, local_embeddings):
                p.embedding = emb
                embeddings[p.id] = emb
                # Warning: cross-space similarity (SPECTER vs MiniLM) is unreliable!
                # We will only compare MiniLM with MiniLM, or SPECTER with SPECTER.
                
        # To handle cross-space limitation properly:
        specter_ids = [p.id for p in papers if p.source == "semantic_scholar" and getattr(p, "embedding", None)]
        local_ids = [p.id for p in papers_to_embed]
        
        # Build similarity edges within the same embedding space
        def add_sim_edges(group_ids):
            for i in range(len(group_ids)):
                id1 = group_ids[i]
                sims = []
                for j in range(len(group_ids)):
                    if i == j: continue
                    id2 = group_ids[j]
                    sim = cosine_similarity(embeddings[id1], embeddings[id2])
                    if sim >= sim_threshold:
                        sims.append((id2, sim))
                
                # Keep top K
                sims.sort(key=lambda x: x[1], reverse=True)
                for id2, sim in sims[:max_sim_edges]:
                    # To avoid duplicates, we could enforce id1 < id2, 
                    # but similarity can be directional if we want. We'll add one way.
                    if id1 < id2:
                        edges.append(Edge(from_id=id1, to_id=id2, type="similarity", weight=sim))
                        
        add_sim_edges(specter_ids)
        add_sim_edges(local_ids)
        
        import datetime
        return Graph(
            papers=papers,
            edges=edges,
            query=query,
            generated_at=datetime.datetime.now().isoformat()
        )
