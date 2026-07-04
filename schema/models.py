from typing import List, Optional, Literal
from pydantic import BaseModel, Field

class Paper(BaseModel):
    id: str = Field(description="Normalized unique identifier for the paper")
    title: str
    authors: List[str]
    year: Optional[int]
    abstract: Optional[str]
    source: Literal["semantic_scholar", "arxiv"]
    arxiv_id: Optional[str] = None
    doi: Optional[str] = None
    citation_count: Optional[int] = None
    embedding: Optional[List[float]] = None
    summary: Optional[str] = None
    s2_references: Optional[List[str]] = Field(default_factory=list, description="List of S2 paper IDs this paper cites")

class Edge(BaseModel):
    from_id: str
    to_id: str
    type: Literal["citation", "similarity"]
    weight: Optional[float] = Field(None, description="Similarity score, null for citation edges")

class AnalysisResult(BaseModel):
    clusters: List[str] = Field(default_factory=list, description="Thematic clusters")
    contradictions: List[str] = Field(default_factory=list, description="Contradictions or open debates")
    gaps: List[str] = Field(default_factory=list, description="Unexplored areas")

class Graph(BaseModel):
    papers: List[Paper]
    edges: List[Edge]
    query: str
    generated_at: str
    analysis: Optional[AnalysisResult] = None
