import os
import json
import asyncio
from typing import List, Dict, Any, Optional
from groq import AsyncGroq
from schema.models import Graph, Paper, AnalysisResult
from backend.storage.cache import CacheManager

class Analyzer:
    def __init__(self, cache: CacheManager):
        self.cache = cache
        self.api_key = os.environ.get("GROQ_API_KEY", "")
        self.client = AsyncGroq(api_key=self.api_key) if self.api_key else None

    async def _summarize_paper(self, paper: Paper) -> str:
        cache_key = f"summary:{paper.id}"
        cached_summary = self.cache.get_query_result(cache_key)
        if cached_summary and isinstance(cached_summary, list) and len(cached_summary) > 0:
            return cached_summary[0]

        if not self.client:
            # Fallback to extractive summary using abstract when Groq is not configured
            if paper.abstract:
                sentences = [s.strip() for s in paper.abstract.split('.') if len(s.strip()) > 5]
                summary = '. '.join(sentences[:2]) + '.' if sentences else "No abstract available for summarization."
                self.cache.save_query_result(cache_key, [summary])
                return summary
            return "Summary unavailable (Groq API key not set and no abstract)."

        prompt = f"Summarize the following academic paper in 1-2 plain-language sentences. Focus on the core contribution and findings.\n\nTitle: {paper.title}\nAbstract: {paper.abstract or 'N/A'}"
        
        try:
            response = await self.client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[
                    {"role": "system", "content": "You are a concise research assistant."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.3,
                max_tokens=150,
            )
            summary = response.choices[0].message.content.strip()
            self.cache.save_query_result(cache_key, [summary])
            return summary
        except Exception as e:
            print(f"Error summarizing paper {paper.id}: {e}")
            return "Summary unavailable due to an error."

    async def _deep_analysis(self, graph: Graph) -> AnalysisResult:
        if not self.client:
            print("No Groq API key, skipping deep analysis.")
            return AnalysisResult()
            
        # Prepare context for the prompt
        papers_context = []
        for p in graph.papers:
            papers_context.append(f"- [{p.id}] {p.title}\n  Summary: {p.summary}")
            
        papers_str = "\n".join(papers_context)
        
        prompt = (
            "Analyze the following research papers and identify thematic clusters, "
            "contradictions/debates, and research gaps.\n\n"
            f"Topic: {graph.query}\n\n"
            f"Papers:\n{papers_str}\n\n"
            "Return a JSON object with exactly these keys: 'clusters', 'contradictions', 'gaps'. "
            "Each key should map to an array of strings (1-3 sentences per item)."
        )
        
        try:
            response = await self.client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[
                    {"role": "system", "content": "You are an expert research analyst. Output strictly valid JSON."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.2,
                response_format={"type": "json_object"}
            )
            
            content = response.choices[0].message.content
            data = json.loads(content)
            
            return AnalysisResult(
                clusters=data.get("clusters", []),
                contradictions=data.get("contradictions", []),
                gaps=data.get("gaps", [])
            )
            
        except Exception as e:
            print(f"Error during deep analysis: {e}")
            return AnalysisResult()

    async def analyze_graph_async(self, graph: Graph, mode: str = "off") -> Graph:
        if mode == "off":
            return graph
            
        # Light mode: Summarize all papers concurrently
        tasks = []
        for paper in graph.papers:
            tasks.append(self._summarize_paper(paper))
            
        summaries = await asyncio.gather(*tasks)
        for paper, summary in zip(graph.papers, summaries):
            paper.summary = summary
            
        if mode == "light":
            return graph
            
        if mode == "deep":
            # Requires light mode summaries to be done first
            analysis = await self._deep_analysis(graph)
            graph.analysis = analysis
            return graph
            
        return graph

    def analyze_graph(self, graph: Graph, mode: str = "off") -> Graph:
        return asyncio.run(self.analyze_graph_async(graph, mode))