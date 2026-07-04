import os
import time
import requests
import xml.etree.ElementTree as ET
from typing import List, Dict, Optional, Tuple
from rapidfuzz import fuzz

from schema.models import Paper
from backend.storage.cache import CacheManager

ARXIV_API_URL = "http://export.arxiv.org/api/query"
S2_API_URL = "https://api.semanticscholar.org/graph/v1/paper"
S2_SEARCH_URL = "https://api.semanticscholar.org/graph/v1/paper/search"

# Rate limiting settings
ARXIV_DELAY = 3.0  # seconds

class Fetcher:
    def __init__(self, cache: CacheManager):
        self.cache = cache
        self.s2_api_key = os.environ.get("SEMANTIC_SCHOLAR_API_KEY", "")
        self.last_arxiv_call = 0.0

    def _wait_arxiv(self):
        now = time.time()
        elapsed = now - self.last_arxiv_call
        if elapsed < ARXIV_DELAY:
            time.sleep(ARXIV_DELAY - elapsed)
        self.last_arxiv_call = time.time()

    def fetch_arxiv(self, query: str, max_results: int = 150) -> List[Paper]:
        """Fetch papers from arXiv."""
        self._wait_arxiv()
        
        # Check if query is an arXiv ID
        if query.replace(".", "").replace("/", "").isdigit() and len(query) > 5:
            params = {"id_list": query, "max_results": 1}
        else:
            params = {"search_query": f"all:{query}", "max_results": max_results, "sortBy": "relevance", "sortOrder": "descending"}
            
        for attempt in range(3):
            try:
                response = requests.get(ARXIV_API_URL, params=params, timeout=30)
                if response.status_code == 429:
                    print(f"arXiv rate limited (429). Waiting {3 ** attempt} seconds...")
                    time.sleep(3 ** attempt)
                    continue
                response.raise_for_status()
                break
            except Exception as e:
                print(f"arXiv fetch failed on attempt {attempt+1}: {e}")
                if attempt == 2:
                    print(f"arXiv failed completely after 3 attempts.")
                    return []
                time.sleep(2 ** attempt)
        else:
            return []

        papers = []
        root = ET.fromstring(response.text)
        ns = {"atom": "http://www.w3.org/2005/Atom", "arxiv": "http://arxiv.org/schemas/atom"}
        
        for entry in root.findall("atom:entry", ns):
            id_url = entry.find("atom:id", ns).text
            arxiv_id = id_url.split("/abs/")[-1]
            title = entry.find("atom:title", ns).text.replace("\n", " ").strip()
            summary = entry.find("atom:summary", ns).text.replace("\n", " ").strip()
            published = entry.find("atom:published", ns).text
            year = int(published[:4]) if published else None
            
            authors = [author.find("atom:name", ns).text for author in entry.findall("atom:author", ns)]
            
            paper = Paper(
                id=f"arxiv_{arxiv_id}",
                title=title,
                authors=authors,
                year=year,
                abstract=summary,
                source="arxiv",
                arxiv_id=arxiv_id
            )
            papers.append(paper)
            self.cache.save_paper(paper.id, paper.model_dump())
            
        return papers

    def fetch_s2(self, query: str, max_results: int = 150) -> List[Paper]:
        """Fetch papers from Semantic Scholar."""
        headers = {}
        if self.s2_api_key:
            headers["x-api-key"] = self.s2_api_key
            
        fields = "paperId,externalIds,title,authors,year,abstract,citationCount,embedding,citations,references"
        
        # Check if query is S2 paper ID or DOI or ArXiv
        is_id = False
        if len(query) == 40 and query.isalnum(): # S2 paperId
            is_id = True
        elif query.startswith("10."): # DOI
            is_id = True
        elif "arxiv" in query.lower() or (query.replace(".", "").isdigit() and len(query) > 5):
            is_id = True
            
        for attempt in range(3):
            try:
                if is_id:
                    # Fetch single paper
                    url = f"{S2_API_URL}/{query}" if len(query) == 40 else f"{S2_API_URL}/ARXIV:{query}"
                    if query.startswith("10."):
                        url = f"{S2_API_URL}/DOI:{query}"
                        
                    resp = requests.get(url, params={"fields": fields}, headers=headers, timeout=30)
                else:
                    s2_limit = min(max_results, 100) # S2 limit max is 100
                    params = {"query": query, "limit": s2_limit, "fields": fields}
                    resp = requests.get(S2_SEARCH_URL, params=params, headers=headers, timeout=30)
                    
                if resp.status_code == 429:
                    print(f"S2 rate limited (429). Waiting {3 ** attempt} seconds...")
                    time.sleep(3 ** attempt)
                    continue
                    
                resp.raise_for_status()
                data = [resp.json()] if is_id else resp.json().get("data", [])
                break
            except Exception as e:
                print(f"S2 fetch failed on attempt {attempt+1}: {e}")
                if attempt == 2:
                    print(f"S2 failed completely after 3 attempts.")
                    return []
                time.sleep(2 ** attempt)
        else:
            return []

        papers = []
        for item in data:
            if not item: continue
            
            external_ids = item.get("externalIds", {})
            arxiv_id = external_ids.get("ArXiv")
            doi = external_ids.get("DOI")
            
            s2_references = []
            refs = item.get("references")
            if refs:
                for ref in refs:
                    ref_id = ref.get("paperId")
                    if ref_id:
                        s2_references.append(f"s2_{ref_id}")

            paper = Paper(
                id=f"s2_{item['paperId']}",
                title=item.get("title", ""),
                authors=[a.get("name", "") for a in item.get("authors", [])],
                year=item.get("year"),
                abstract=item.get("abstract"),
                source="semantic_scholar",
                arxiv_id=arxiv_id,
                doi=doi,
                citation_count=item.get("citationCount"),
                embedding=item.get("embedding", {}).get("vector") if item.get("embedding") else None,
                s2_references=s2_references
            )
            papers.append(paper)
            self.cache.save_paper(paper.id, paper.model_dump())
            
        return papers

    def merge_and_dedupe(self, arxiv_papers: List[Paper], s2_papers: List[Paper], max_papers: int) -> List[Paper]:
        """Merge, deduplicate, and rank papers."""
        merged: Dict[str, Paper] = {}
        
        # Priority: S2 has richer metadata
        all_papers = []
        
        # Add a relevance score based on the original rank in the search results
        for idx, paper in enumerate(s2_papers):
            paper._relevance = len(s2_papers) - idx + (paper.citation_count or 0) * 0.1
            all_papers.append(paper)
            
        for idx, paper in enumerate(arxiv_papers):
            paper._relevance = len(arxiv_papers) - idx
            all_papers.append(paper)
        
        for paper in all_papers:
            # Determine normalized key
            key = None
            if paper.doi:
                key = f"doi:{paper.doi}"
            elif paper.arxiv_id:
                key = f"arxiv:{paper.arxiv_id}"
            else:
                # Fuzzy match title
                matched = False
                for existing_key, existing_paper in merged.items():
                    if fuzz.ratio(paper.title.lower(), existing_paper.title.lower()) > 90:
                        key = existing_key
                        matched = True
                        break
                if not matched:
                    key = f"title:{paper.title.lower()}"
            
            if key in merged:
                # Merge logic: prefer S2, but keep arxiv_id if missing
                existing = merged[key]
                if existing.source == "arxiv" and paper.source == "semantic_scholar":
                    if not paper.arxiv_id:
                        paper.arxiv_id = existing.arxiv_id
                    paper._relevance = max(getattr(paper, "_relevance", 0), getattr(existing, "_relevance", 0))
                    merged[key] = paper
                elif existing.source == "semantic_scholar" and paper.source == "arxiv":
                    if not existing.arxiv_id:
                        existing.arxiv_id = paper.arxiv_id
                    existing._relevance = max(getattr(paper, "_relevance", 0), getattr(existing, "_relevance", 0))
            else:
                merged[key] = paper
                
        result = list(merged.values())
        
        # Rank by combined relevance score (original search rank + citations)
        result.sort(key=lambda p: getattr(p, "_relevance", 0), reverse=True)
        return result[:max_papers]

    def search(self, query: str, max_papers: int = 75) -> List[Paper]:
        # Clean up internal prefixes if they exist
        if query.startswith("s2_"):
            query = query[3:]
        elif query.startswith("arxiv_"):
            query = query[6:]

        # Check cache for query
        cached_ids = self.cache.get_query_result(f"search:{query}:{max_papers}")
        if cached_ids:
            papers = []
            for pid in cached_ids:
                p_data = self.cache.get_paper(pid)
                if p_data:
                    papers.append(Paper(**p_data))
            if len(papers) == len(cached_ids):
                print(f"Cache hit for query: {query}")
                return papers

        print(f"Fetching from arXiv and S2 for query: {query}")
        # Not in cache, fetch
        arxiv_papers = self.fetch_arxiv(query, max_results=max_papers)
        s2_papers = self.fetch_s2(query, max_results=max_papers)
        
        merged = self.merge_and_dedupe(arxiv_papers, s2_papers, max_papers)
        
        # Save to query cache
        self.cache.save_query_result(f"search:{query}:{max_papers}", [p.id for p in merged])
        
        return merged
