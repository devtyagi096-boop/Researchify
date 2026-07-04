import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d';
import axios from 'axios';
import { Search, Loader2, Download, Network, X, Maximize, Minimize, Lock, Unlock, Save, RefreshCw, Upload, Settings, Undo } from 'lucide-react';
import './App.css';

interface Paper {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  abstract: string | null;
  source: string;
  arxiv_id: string | null;
  doi: string | null;
  citation_count: number | null;
  summary: string | null;
}

interface Edge {
  from_id: string;
  to_id: string;
  type: "citation" | "similarity";
  weight: number | null;
}

interface GraphData {
  papers: Paper[];
  edges: Edge[];
  query: string;
  generated_at: string;
  analysis?: any;
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

function mergeGraphs(oldGraph: GraphData | null, newGraph: GraphData): GraphData {
  if (!oldGraph) return newGraph;
  
  const paperMap = new Map<string, Paper>();
  oldGraph.papers.forEach(p => paperMap.set(p.id, p));
  newGraph.papers.forEach(p => paperMap.set(p.id, p));

  const edgeSet = new Set<string>();
  const edges: Edge[] = [];
  
  const addEdge = (e: Edge) => {
    const key = `${e.from_id}-${e.to_id}-${e.type}`;
    if (!edgeSet.has(key)) {
      edgeSet.add(key);
      edges.push(e);
    }
  };
  
  oldGraph.edges.forEach(addEdge);
  newGraph.edges.forEach(addEdge);
  
  return {
    ...newGraph,
    papers: Array.from(paperMap.values()),
    edges
  };
}

function App() {
  const [password, setPassword] = useState(localStorage.getItem('app_password') || '');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [query, setQuery] = useState('');
  const [maxPapers, setMaxPapers] = useState<number | string>(20);
  const [analysisLevel, setAnalysisLevel] = useState<'off' | 'light' | 'deep'>('off');
  const [rawGraph, setRawGraph] = useState<GraphData | null>(null);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [fetchingSummaryId, setFetchingSummaryId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  
  // UI states
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hideAnalysis, setHideAnalysis] = useState(false);
  
  const [graphData, setGraphData] = useState<{nodes: any[], links: any[]}>({ nodes: [], links: [] });
  const [isLayoutLocked, setIsLayoutLocked] = useState(false);
  
  // New Interactive States
  const [hoverNode, setHoverNode] = useState<any>(null);
  const [neighborNodes, setNeighborNodes] = useState(new Set<string>());
  const [neighborLinks, setNeighborLinks] = useState(new Set<string>());

  const handleNodeHover = useCallback((node: any) => {
    setHoverNode(node || null);
    if (!node) {
      setNeighborNodes(new Set());
      setNeighborLinks(new Set());
      return;
    }
    
    const nodes = new Set<string>();
    const links = new Set<string>();
    nodes.add(node.id);
    
    graphData.links.forEach(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
      const targetId = typeof link.target === 'object' ? link.target.id : link.target;
      
      if (sourceId === node.id) {
        nodes.add(targetId);
        links.add(`${sourceId}-${targetId}`);
      } else if (targetId === node.id) {
        nodes.add(sourceId);
        links.add(`${sourceId}-${targetId}`);
      }
    });
    
    setNeighborNodes(nodes);
    setNeighborLinks(links);
  }, [graphData]);

  const handleNodeRightClick = useCallback((node: any, event: MouseEvent) => {
    event.preventDefault();
    setContextMenu({ node, x: event.clientX, y: event.clientY });
  }, []);
  const [localSearch, setLocalSearch] = useState('');
  const [contextMenu, setContextMenu] = useState<{node: any, x: number, y: number} | null>(null);
  
  // Physics & Pro Tools
  const defaultPhysics = { charge: -800, distance: 180, velocityDecay: 0.15 };
  const [physics, setPhysics] = useState(defaultPhysics);
  const [showPhysicsPanel, setShowPhysicsPanel] = useState(false);
  
  // History
  const [history, setHistory] = useState<GraphData[]>([]);
  
  const pushToHistory = useCallback((newData: GraphData) => {
    setHistory(prev => [...prev.slice(-9), newData]); // keep last 10 states
  }, []);

  const handleUndo = useCallback(() => {
    if (history.length > 0) {
      const prevGraph = history[history.length - 1];
      setHistory(prev => prev.slice(0, -1));
      setRawGraph(prevGraph);
    }
  }, [history]);
  
  const graphRef = useRef<ForceGraphMethods>(null as any);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight
        });
      }
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    window.addEventListener('resize', updateDimensions);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    updateDimensions();
    setTimeout(updateDimensions, 100);

    return () => {
      window.removeEventListener('resize', updateDimensions);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const getHeaders = () => ({
    'X-App-Password': password
  });

  const loadingMessages = [
    "Scanning Global Research Networks...",
    "Querying Semantic Scholar & ArXiv...",
    "Extracting abstract and citations...",
    "Computing vector embeddings...",
    "Building semantic knowledge graph...",
    "Applying force-directed layout..."
  ];
  const [loadingStep, setLoadingStep] = useState(0);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (loading) {
      setLoadingStep(0);
      interval = setInterval(() => {
        setLoadingStep(prev => (prev + 1) % loadingMessages.length);
      }, 2500);
    }
    return () => clearInterval(interval);
  }, [loading]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setSelectedPaperId(null);
    setHideAnalysis(false);
    try {
      const res = await axios.post<GraphData>(`${API_URL}/search`, {
        topic: query,
        max_papers: typeof maxPapers === 'number' ? maxPapers : 20,
        analysis_mode: analysisLevel
      }, { headers: getHeaders() });
      if (rawGraph) pushToHistory(rawGraph);
      setRawGraph(res.data);
      if (!isAuthenticated) {
        setIsAuthenticated(true);
        localStorage.setItem('app_password', password);
      }
    } catch (err: any) {
      console.error("Search error", err);
      if (err.response?.status === 401) {
        setIsAuthenticated(false);
        localStorage.removeItem('app_password');
        alert("Invalid password.");
      } else if (err.response?.status === 404) {
        alert("No papers found for this query. Try a different topic!");
      } else {
        alert("Error performing search. The server might be overloaded. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExpand = async (paperId: string) => {
    setLoading(true);
    try {
      const res = await axios.post<GraphData>(`${API_URL}/expand`, {
        paper_id: paperId,
        max_papers: typeof maxPapers === 'number' ? maxPapers : 20,
        analysis_mode: analysisLevel
      }, { headers: getHeaders() });
      if (rawGraph) pushToHistory(rawGraph);
      setRawGraph(prev => mergeGraphs(prev, res.data));
    } catch (err: any) {
      console.error("Expand error", err);
      if (err.response?.status === 401) {
        setIsAuthenticated(false);
        localStorage.removeItem('app_password');
        alert("Invalid password.");
      } else if (err.response?.status === 404) {
        alert("No papers found to expand from this node.");
      } else {
        alert("Error expanding graph. The server might be overloaded. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    if (!rawGraph) return;
    const blob = new Blob([JSON.stringify(rawGraph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `research-graph-${new Date().toISOString()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!rawGraph) {
      setGraphData({ nodes: [], links: [] });
      return;
    }

    setGraphData(prev => {
      const existingNodes = new Map(prev.nodes.map(n => [n.id, n]));

      const rootNodeObj = existingNodes.get('root-query') || {
        id: 'root-query',
        isRoot: true,
        x: 0,
        y: 0,
        fx: 0,
        fy: 0
      };
      rootNodeObj.title = rawGraph.query;

      const nodes = [rootNodeObj, ...rawGraph.papers.map(p => {
        const existing = existingNodes.get(p.id);
        if (existing) {
          // Mutate the existing object so D3 physics properties are preserved exactly
          return Object.assign(existing, p);
        }
        return { ...p };
      })];

      const links = [
        ...rawGraph.papers.map(p => ({
          source: p.id,
          target: 'root-query',
          type: 'retrieval'
        })),
        ...rawGraph.edges.map(e => ({ 
          source: e.from_id, 
          target: e.to_id, 
          type: e.type, 
          weight: e.weight 
        }))
      ];
      
      return { nodes, links };
    });
  }, [rawGraph]);

  const selectedPaper = useMemo(() => {
    if (!rawGraph || !selectedPaperId) return null;
    return rawGraph.papers.find(p => p.id === selectedPaperId) || null;
  }, [rawGraph, selectedPaperId]);

  const filteredPapers = useMemo(() => {
    if (!rawGraph || !localSearch.trim()) return [];
    const term = localSearch.toLowerCase();
    return rawGraph.papers.filter(p => 
      (p.title || '').toLowerCase().includes(term) || 
      (p.authors && p.authors.some(a => a.toLowerCase().includes(term))) ||
      (p.id || '').toLowerCase().includes(term)
    ).slice(0, 8);
  }, [rawGraph, localSearch]);

  const handleNodeDragEnd = useCallback((node: any) => {
    if (isLayoutLocked) {
      // Pin the node at the dropped location
      node.fx = node.x;
      node.fy = node.y;
    } else {
      // Let it snap back to physics
      delete node.fx;
      delete node.fy;
    }
  }, [isLayoutLocked]);

  const toggleLayoutLock = () => {
    const newLockState = !isLayoutLocked;
    setIsLayoutLocked(newLockState);
    
    if (!newLockState) {
      // If unlocking, free all manually pinned nodes (except root)
      setGraphData(prev => {
        const newNodes = prev.nodes.map(n => {
          if (n.isRoot) return n;
          const { fx, fy, ...rest } = n;
          return rest;
        });
        return { ...prev, nodes: newNodes };
      });
      if (graphRef.current) {
        graphRef.current.d3ReheatSimulation();
      }
    }
  };

  const resetLayout = () => {
    setIsLayoutLocked(false);
    setGraphData(prev => {
      const newNodes = prev.nodes.map(n => {
        if (n.isRoot) return { ...n, x: 0, y: 0, fx: 0, fy: 0 };
        const { fx, fy, x, y, vx, vy, ...rest } = n;
        return rest; // Wipe out positions and velocities to force recalculation
      });
      return { ...prev, nodes: newNodes };
    });
    
    // Re-warm simulation
    if (graphRef.current) {
      graphRef.current.d3ReheatSimulation();
    }
  };

  const saveLayout = () => {
    if (!graphData.nodes.length) return;
    const layout = graphData.nodes.map(n => ({ id: n.id, x: n.x, y: n.y }));
    localStorage.setItem(`graph_layout_${query}`, JSON.stringify(layout));
    alert('Layout saved successfully!');
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'SELECT') return;

      if (e.key === 'f' || e.key === 'F') {
        setIsFullscreen(prev => !prev);
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(err => console.error(err));
        } else {
          if (document.exitFullscreen) document.exitFullscreen();
        }
      }
      if (e.key === 'l' || e.key === 'L') toggleLayoutLock();
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        handleUndo();
      }
      if (e.key === 'Escape') {
        setSelectedPaperId(null);
        setContextMenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, isLayoutLocked, toggleLayoutLock]);

  const restoreLayout = () => {
    const saved = localStorage.getItem(`graph_layout_${query}`);
    if (!saved) {
      alert('No saved layout found for this query.');
      return;
    }
    try {
      const layoutData: {id: string, x: number, y: number}[] = JSON.parse(saved);
      const layoutMap = new Map(layoutData.map(l => [l.id, l]));
      
      setGraphData(prev => {
        const newNodes = prev.nodes.map(n => {
          const savedPos = layoutMap.get(n.id);
          if (savedPos) {
            return { ...n, x: savedPos.x, y: savedPos.y, fx: isLayoutLocked ? savedPos.x : undefined, fy: isLayoutLocked ? savedPos.y : undefined };
          }
          return n;
        });
        return { ...prev, nodes: newNodes };
      });
      
      if (graphRef.current) {
        graphRef.current.d3ReheatSimulation();
      }
    } catch (e) {
      console.error(e);
      alert('Error restoring layout.');
    }
  };

  const handleNodeClick = useCallback(async (node: any) => {
    setSelectedPaperId(node.id);
    
    if (graphRef.current) {
      graphRef.current.centerAt(node.x, node.y, 1000);
      graphRef.current.zoom(1.5, 1000);
    }

    if (!node.summary && !node.isRoot) {
      setFetchingSummaryId(node.id);
      try {
        const token = localStorage.getItem('app_password') || '';
        const res = await axios.get(`${API_URL}/analysis/${node.id}`, {
          headers: { 'X-App-Password': token }
        });
        if (res.data && res.data.summary) {
          setRawGraph(prev => {
            if (!prev) return prev;
            return {
              ...prev,
              papers: prev.papers.map(p => p.id === node.id ? { ...p, summary: res.data.summary } : p)
            };
          });
        }
      } catch (err) {
        console.error("Failed to fetch summary", err);
      } finally {
        setFetchingSummaryId(null);
      }
    }
  }, []);

  const drawNodeCanvas = useCallback((node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
    const isSelected = node.id === selectedPaperId;
    const isRoot = node.isRoot;
    const isHovered = hoverNode?.id === node.id;
    const isNeighbor = hoverNode ? neighborNodes.has(node.id) || isHovered : true;
    
    let isSearchMatch = true;
    if (localSearch.trim()) {
      const term = localSearch.toLowerCase();
      isSearchMatch = (node.title || '').toLowerCase().includes(term) || 
                      (node.authors && node.authors.some((a: string) => a.toLowerCase().includes(term))) ||
                      (node.id || '').toLowerCase().includes(term);
    }
    
    const isHighlighted = isNeighbor && isSearchMatch;
    const isFastMode = graphData.nodes.length > 50;
    
    // Opacity fade for non-highlighted nodes
    ctx.globalAlpha = isHighlighted ? 1 : 0.15;
    
    // Assign a pseudo-random depth factor between 0.6 and 1.2 if not root
    if (!node.pseudoDepth && !isRoot) {
      const hash = node.id.split('').reduce((a: number, b: string) => a + b.charCodeAt(0), 0);
      node.pseudoDepth = 0.6 + (hash % 100) / 100 * 0.6;
      node.panelType = (hash % 4) + 1;
    }
    
    if (isRoot) {
      const width = 240 / globalScale;
      const height = 320 / globalScale;
      
      ctx.save();
      ctx.translate(node.x, node.y);
      ctx.scale(0.5, 0.5);
      ctx.translate(-node.x, -node.y);

      if (!isFastMode) {
        ctx.shadowColor = 'rgba(186, 230, 253, 0.8)';
        ctx.shadowBlur = 60 / globalScale;
      }
      
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
      ctx.lineWidth = 2 / globalScale; // Increased slightly so it doesn't get too thin when scaled
      
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(node.x - width/2, node.y - height/2, width, height, 8 / globalScale);
      else ctx.rect(node.x - width/2, node.y - height/2, width, height);
      ctx.fill();
      ctx.stroke();
      
      if (!isFastMode) {
        ctx.shadowBlur = 10 / globalScale;
        ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
      }
      
      ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
      ctx.fillRect(node.x - width/2 + 20/globalScale, node.y - height/2 + 20/globalScale, width - 40/globalScale, 12/globalScale);
      
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      for(let i=0; i<4; i++) {
        ctx.fillRect(node.x - width/2 + 20/globalScale, node.y - height/2 + 50/globalScale + i*14/globalScale, width - 40/globalScale, 6/globalScale);
      }
      ctx.fillRect(node.x - width/2 + 20/globalScale, node.y - height/2 + 50/globalScale + 4*14/globalScale, (width - 40/globalScale)*0.7, 6/globalScale);
      
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.fillRect(node.x - width/2 + 20/globalScale, node.y - height/2 + 130/globalScale, width - 40/globalScale, 80/globalScale);
      
      ctx.fillStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.fillRect(node.x - width/2 + 30/globalScale, node.y - height/2 + 145/globalScale, 60/globalScale, 5/globalScale);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.6)';
      ctx.fillRect(node.x - width/2 + 40/globalScale, node.y - height/2 + 160/globalScale, 100/globalScale, 5/globalScale);
      ctx.fillRect(node.x - width/2 + 40/globalScale, node.y - height/2 + 175/globalScale, 80/globalScale, 5/globalScale);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
      ctx.fillRect(node.x - width/2 + 30/globalScale, node.y - height/2 + 190/globalScale, 40/globalScale, 5/globalScale);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.fillRect(node.x - width/2 + 20/globalScale, node.y + 70/globalScale, width/2 - 25/globalScale, 40/globalScale);
      ctx.fillRect(node.x + 5/globalScale, node.y + 70/globalScale, width/2 - 25/globalScale, 40/globalScale);
      
      // Let's add the query title to the root node so the user knows what it represents!
      const label = node.title || '';
      if (label) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.9)'; // white text
        ctx.font = `600 ${14 / globalScale}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        let displayLabel = label;
        if (displayLabel.length > 25) {
          displayLabel = displayLabel.substring(0, 22) + '...';
        }
        
        ctx.fillText(displayLabel, node.x, node.y + height/2 + 20/globalScale);
      }
      
      ctx.restore();
    } else {
      const depth = node.pseudoDepth || 1;
      const width = (100 * depth) / globalScale;
      const height = (70 * depth) / globalScale;
      
      ctx.save();
      
      if (isSelected || isHovered) {
        if (!isFastMode) {
          ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
          ctx.shadowBlur = 25 / globalScale;
        }
        ctx.strokeStyle = 'rgba(34, 211, 238, 1)';
        ctx.lineWidth = 1.5 / globalScale;
      } else {
        if (!isFastMode) {
          ctx.shadowColor = 'rgba(14, 165, 233, 0.2)';
          ctx.shadowBlur = 10 / globalScale;
        }
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.3 * depth})`;
        ctx.lineWidth = 1 / globalScale;
      }
      
      ctx.fillStyle = `rgba(2, 6, 23, ${0.85 * depth})`;
      
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(node.x - width/2, node.y - height/2, width, height, 3 / globalScale);
      else ctx.rect(node.x - width/2, node.y - height/2, width, height);
      ctx.fill();
      ctx.stroke();
      
      ctx.fillStyle = `rgba(15, 23, 42, ${0.9 * depth})`;
      ctx.fillRect(node.x - width/2, node.y - height/2, width, 12 * depth / globalScale);
      
      ctx.fillStyle = `rgba(56, 189, 248, ${0.5 * depth})`;
      ctx.beginPath();
      ctx.arc(node.x - width/2 + 8*depth/globalScale, node.y - height/2 + 6*depth/globalScale, 1.5*depth/globalScale, 0, 2*Math.PI);
      ctx.fill();

      if (node.panelType === 1) {
        ctx.fillStyle = `rgba(34, 211, 238, ${0.7 * depth})`;
        ctx.fillText(">", node.x - width/2 + 6*depth/globalScale, node.y - height/2 + 20*depth/globalScale);
        ctx.fillStyle = `rgba(226, 232, 240, ${0.6 * depth})`;
        ctx.fillRect(node.x - width/2 + 15*depth/globalScale, node.y - height/2 + 20*depth/globalScale, width*0.6, 2*depth/globalScale);
        ctx.fillRect(node.x - width/2 + 6*depth/globalScale, node.y - height/2 + 28*depth/globalScale, width*0.8, 2*depth/globalScale);
        ctx.fillRect(node.x - width/2 + 6*depth/globalScale, node.y - height/2 + 34*depth/globalScale, width*0.5, 2*depth/globalScale);
      } else if (node.panelType === 2) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 * depth})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y + 5*depth/globalScale, 10*depth/globalScale, 0, 2*Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(node.x - 15*depth/globalScale, node.y + 15*depth/globalScale, 6*depth/globalScale, 0, 2*Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(node.x, node.y + 5*depth/globalScale);
        ctx.lineTo(node.x - 15*depth/globalScale, node.y + 15*depth/globalScale);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(125, 211, 252, ${0.5 * depth})`;
        ctx.fillRect(node.x - width/2 + 8*depth/globalScale, node.y - height/2 + 20*depth/globalScale, width*0.3, 3*depth/globalScale);
        ctx.fillStyle = `rgba(226, 232, 240, ${0.3 * depth})`;
        ctx.fillRect(node.x - width/2 + 8*depth/globalScale, node.y - height/2 + 30*depth/globalScale, width*0.8, 2*depth/globalScale);
        ctx.fillRect(node.x - width/2 + 8*depth/globalScale, node.y - height/2 + 36*depth/globalScale, width*0.7, 2*depth/globalScale);
        ctx.fillRect(node.x - width/2 + 8*depth/globalScale, node.y - height/2 + 42*depth/globalScale, width*0.9, 2*depth/globalScale);
      }

      ctx.restore();
      
      const label = node.title || node.id;
      const fontSize = (7.5 * depth) / globalScale;
      ctx.font = `${isSelected || isHovered ? '600' : '500'} ${fontSize}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      
      let displayLabel = label;
      if (displayLabel.length > 55) {
        displayLabel = displayLabel.substring(0, 52) + '...';
      }
      
      const textY = node.y + height/2 + 8*depth/globalScale;
      
      // Fast text measurement approximation to prevent severe lag
      const textWidth = displayLabel.length * (fontSize * 0.55);
      const textHeight = fontSize;
      
      ctx.fillStyle = `rgba(2, 6, 23, ${0.7 * depth})`;
      const paddingX = 4 * depth / globalScale;
      const paddingY = 2 * depth / globalScale;
      
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(node.x - textWidth/2 - paddingX, textY - paddingY, textWidth + paddingX*2, textHeight + paddingY*2, 2/globalScale);
      else ctx.rect(node.x - textWidth/2 - paddingX, textY - paddingY, textWidth + paddingX*2, textHeight + paddingY*2);
      ctx.fill();
      
      ctx.fillStyle = isSelected || isHovered ? '#38bdf8' : `rgba(226, 232, 240, ${0.8 * depth})`;
      ctx.fillText(displayLabel, node.x, textY);
    }
    
    ctx.globalAlpha = 1; // reset alpha
  }, [selectedPaperId, hoverNode, neighborNodes, graphData]);

  const drawNodePointerArea = useCallback((node: any, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
    ctx.fillStyle = color;
    const isRoot = node.isRoot;
    
    if (isRoot) {
      const scaleFactor = 0.5;
      const width = 240 * scaleFactor / globalScale;
      const height = 320 * scaleFactor / globalScale;
      // Add extra space for text label
      ctx.fillRect(node.x - width/2, node.y - height/2, width, height + 40/globalScale);
    } else {
      const depth = node.pseudoDepth || 1;
      const width = (100 * depth) / globalScale;
      const height = (70 * depth) / globalScale;
      // Expand click area slightly for text label underneath
      ctx.fillRect(node.x - width/2, node.y - height/2, width, height + 20/globalScale);
    }
  }, []);

  useEffect(() => {
    if (graphRef.current && rawGraph) {
      // Space nodes out more for better readability and cinematic spread
      graphRef.current.d3Force('charge')?.strength(physics.charge);
      graphRef.current.d3Force('link')?.distance(physics.distance);
      graphRef.current.d3ReheatSimulation();
    }
  }, [rawGraph, physics]);

  if (!isAuthenticated && !localStorage.getItem('app_password')) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <div className="auth-icon">
            <Lock size={32} />
          </div>
          <h2 className="auth-title">Authentication Required</h2>
          <p className="auth-subtitle">Please enter the shared team password to access the platform.</p>
          <form onSubmit={(e) => { e.preventDefault(); setIsAuthenticated(true); localStorage.setItem('app_password', password); }}>
            <div className="auth-input-group">
              <input 
                type="password" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="auth-input"
                required
              />
              <Unlock size={18} className="auth-input-icon" />
            </div>
            <button type="submit" className="auth-btn">
              Access Platform
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className={`app-container ${isFullscreen ? 'fullscreen-mode' : ''}`}>
      <header className={`header ${isFullscreen ? 'hidden' : ''}`}>
        <a href="#" className="header-logo" onClick={(e) => e.preventDefault()}>
          <div className="header-icon">
            <Network size={18} />
          </div>
          Research Connector
        </a>
        
        <form className="search-form" onSubmit={handleSearch}>
          <div className="search-input-wrapper">
            <Search size={16} color="#94a3b8" style={{ marginLeft: '0.75rem', position: 'absolute' }} />
            <input 
              type="text" 
              className="search-input"
              style={{ paddingLeft: '2.5rem' }}
              placeholder="Search topic or Paper ID..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          
          <div className="search-divider"></div>
          
          <input
            type="number"
            className="count-input"
            value={maxPapers}
            onChange={(e) => setMaxPapers(e.target.value === '' ? '' : Number(e.target.value))}
            min="1"
            max="100"
            title="Max Papers"
          />
          
          <div className="search-divider"></div>
          
          <select 
            className="select-input"
            value={analysisLevel}
            onChange={(e) => setAnalysisLevel(e.target.value as any)}
          >
            <option value="off">No AI</option>
            <option value="light">Light AI</option>
            <option value="deep">Deep AI</option>
          </select>
          
          <button type="submit" className="btn" disabled={loading || !query.trim()} style={{ marginLeft: '0.25rem' }}>
            {loading ? <Loader2 size={16} className="loading-spinner" /> : <Search size={16} />}
            Generate
          </button>
        </form>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <div className="search-input-wrapper" style={{ background: 'rgba(3, 7, 18, 0.5)', padding: '0.25rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <Search size={14} color="#94a3b8" style={{ marginLeft: '0.5rem', position: 'absolute' }} />
            <input 
              type="text" 
              className="search-input"
              placeholder="Filter graph..."
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              style={{ paddingLeft: '2rem', width: '150px', paddingTop: '0.4rem', paddingBottom: '0.4rem' }}
            />
            {localSearch.trim() && rawGraph && filteredPapers.length > 0 && (
              <div className="filter-dropdown">
                <div className="filter-dropdown-header">
                  {filteredPapers.length} Result{filteredPapers.length !== 1 ? 's' : ''} Found
                </div>
                {filteredPapers.map(p => (
                  <div key={p.id} className="filter-item" onClick={() => {
                    const node = graphData.nodes.find(n => n.id === p.id);
                    if (node) {
                      handleNodeClick(node);
                      // Clear the filter after selection so they can see the graph again without dimming
                      setLocalSearch('');
                    }
                  }}>
                    <div className="filter-item-title">{p.title}</div>
                    {p.authors && p.authors.length > 0 && (
                      <div className="filter-item-authors">{p.authors.join(', ')}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {localSearch.trim() && rawGraph && filteredPapers.length === 0 && (
              <div className="filter-dropdown">
                <div className="filter-dropdown-header">No results found</div>
              </div>
            )}
          </div>
          <button 
            className="btn btn-secondary" 
            onClick={handleExport}
            disabled={!rawGraph || rawGraph.papers.length === 0}
            style={{ padding: '0.5rem 0.75rem' }}
            title="Export JSON"
          >
            <Download size={16} />
          </button>
        </div>
      </header>

      <main className="main-content">
        {loading && (
          <div className="loading-overlay">
            <div className="loading-content">
              <div className="hex-loader">
                <div className="hex hex-1"></div>
                <div className="hex hex-2"></div>
                <div className="hex hex-3"></div>
                <div className="core-node">
                  <Network size={32} className="scanner-icon" />
                </div>
              </div>
              <div className="loading-text-container">
                <div className="loading-text" key={loadingStep}>
                  {loadingMessages[loadingStep]}
                </div>
                <div className="loading-subtext">
                  This may take a moment while AI models are processing the knowledge graph
                </div>
              </div>
            </div>
          </div>
        )}
        
        <div className="graph-container" ref={containerRef}>
          {!rawGraph ? (
            <div className="empty-state">
              <div className="empty-icon-wrapper">
                <Network size={40} />
              </div>
              <p>Enter a query to map the research landscape.</p>
            </div>
          ) : (
            <>
              {rawGraph.analysis && (rawGraph.analysis.clusters?.length > 0 || rawGraph.analysis.contradictions?.length > 0 || rawGraph.analysis.gaps?.length > 0) && !isFullscreen && !hideAnalysis && (
                <div className="overall-analysis-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <h3>Deep Analysis Insights</h3>
                    <button onClick={() => setHideAnalysis(true)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={16} /></button>
                  </div>
                  {rawGraph.analysis.clusters?.length > 0 && (
                    <>
                      <h4>Themes & Clusters</h4>
                      <ul>
                        {rawGraph.analysis.clusters.map((c: string, i: number) => <li key={i}>{c}</li>)}
                      </ul>
                    </>
                  )}
                  {rawGraph.analysis.contradictions?.length > 0 && (
                    <>
                      <h4>Contradictions & Debates</h4>
                      <ul>
                        {rawGraph.analysis.contradictions.map((c: string, i: number) => <li key={i}>{c}</li>)}
                      </ul>
                    </>
                  )}
                  {rawGraph.analysis.gaps?.length > 0 && (
                    <>
                      <h4>Research Gaps</h4>
                      <ul>
                        {rawGraph.analysis.gaps.map((g: string, i: number) => <li key={i}>{g}</li>)}
                      </ul>
                    </>
                  )}
                </div>
              )}
              
              <ForceGraph2D
                ref={graphRef}
                width={dimensions.width}
                height={dimensions.height}
                graphData={graphData}
                nodeId="id"
                onNodeClick={handleNodeClick}
                onNodeHover={handleNodeHover}
                onNodeRightClick={handleNodeRightClick}
                onNodeDragEnd={handleNodeDragEnd}
                nodeCanvasObject={drawNodeCanvas}
                nodePointerAreaPaint={drawNodePointerArea}
                backgroundColor="transparent"
                linkColor={(link: any) => {
                  const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
                  const targetId = typeof link.target === 'object' ? link.target.id : link.target;
                  const isHighlighted = hoverNode ? neighborLinks.has(`${sourceId}-${targetId}`) || neighborLinks.has(`${targetId}-${sourceId}`) : true;
                  if (!isHighlighted) return 'rgba(56, 189, 248, 0.02)';
                  return link.type === 'retrieval' ? 'rgba(56, 189, 248, 0.4)' : 'rgba(56, 189, 248, 0.15)';
                }}
                linkWidth={(link: any) => {
                  const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
                  const targetId = typeof link.target === 'object' ? link.target.id : link.target;
                  const isHighlighted = hoverNode ? neighborLinks.has(`${sourceId}-${targetId}`) || neighborLinks.has(`${targetId}-${sourceId}`) : true;
                  if (!isHighlighted) return 0.5;
                  return link.type === 'retrieval' ? 2 : 1;
                }}
                linkCurvature={0.3}
                enableZoomInteraction={true}
                enablePanInteraction={true}
                linkDirectionalParticles={(link: any) => link.type === 'retrieval' ? 4 : 2}
                linkDirectionalParticleWidth={1.5}
                linkDirectionalParticleSpeed={0.005}
                linkDirectionalParticleColor={() => 'rgba(125, 211, 252, 0.8)'}
                d3VelocityDecay={physics.velocityDecay}
                d3AlphaDecay={0.02}
                cooldownTicks={100}
                warmupTicks={0}
              />

              {contextMenu && (
                <div style={{
                  position: 'absolute',
                  left: contextMenu.x,
                  top: contextMenu.y,
                  background: 'rgba(15, 23, 42, 0.95)',
                  backdropFilter: 'blur(16px)',
                  border: '1px solid rgba(56, 189, 248, 0.2)',
                  borderRadius: '8px',
                  padding: '0.5rem',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
                  zIndex: 100,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem'
                }}>
                  <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', justifyContent: 'flex-start' }} onClick={() => {
                    handleExpand(contextMenu.node.id);
                    setContextMenu(null);
                  }}>Expand Graph</button>
                  {contextMenu.node.doi && (
                    <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', justifyContent: 'flex-start' }} onClick={() => {
                      window.open(`https://doi.org/${contextMenu.node.doi}`, '_blank');
                      setContextMenu(null);
                    }}>Open DOI</button>
                  )}
                  <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', justifyContent: 'flex-start' }} onClick={() => setContextMenu(null)}>Close</button>
                </div>
              )}

              <div className="graph-actions">
                <button 
                  className={`icon-btn ${isLayoutLocked ? 'active' : ''}`} 
                  onClick={toggleLayoutLock}
                  title={isLayoutLocked ? "Unlock Layout" : "Lock Layout"}
                >
                  {isLayoutLocked ? <Lock size={20} /> : <Unlock size={20} />}
                </button>
                <button 
                  className={`icon-btn ${showPhysicsPanel ? 'active' : ''}`} 
                  onClick={() => setShowPhysicsPanel(!showPhysicsPanel)}
                  title="Physics Tuning"
                >
                  <Settings size={20} />
                </button>
                <div className="search-divider"></div>
                <button 
                  className="icon-btn" 
                  onClick={handleUndo}
                  title="Undo"
                  disabled={history.length === 0}
                >
                  <Undo size={20} />
                </button>
                <button 
                  className="icon-btn" 
                  onClick={resetLayout}
                  title="Reset Layout"
                >
                  <RefreshCw size={20} />
                </button>
                <div className="search-divider"></div>
                <button 
                  className="icon-btn" 
                  onClick={saveLayout}
                  title="Save Layout"
                >
                  <Save size={20} />
                </button>
                <button 
                  className="icon-btn" 
                  onClick={restoreLayout}
                  title="Restore Layout"
                >
                  <Upload size={20} />
                </button>
                <div className="search-divider"></div>
                <button 
                  className="icon-btn" 
                  onClick={() => {
                    setIsFullscreen(!isFullscreen);
                    if (!document.fullscreenElement) {
                      document.documentElement.requestFullscreen().catch(err => console.error(err));
                    } else {
                      if (document.exitFullscreen) document.exitFullscreen();
                    }
                  }}
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Graph"}
                >
                  {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
                </button>
              </div>

              {showPhysicsPanel && (
                <div className="physics-panel">
                  <div className="physics-panel-header">
                    <h3 className="physics-panel-title">Physics Engine</h3>
                    <button onClick={() => setShowPhysicsPanel(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={16} /></button>
                  </div>
                  
                  <div className="physics-slider-group">
                    <label className="physics-slider-label">
                      <span>Charge Strength</span>
                      <span>{physics.charge}</span>
                    </label>
                    <input type="range" className="physics-slider" min="-2000" max="-100" step="50" value={physics.charge} onChange={(e) => setPhysics({...physics, charge: parseInt(e.target.value)})} />
                  </div>
                  
                  <div className="physics-slider-group">
                    <label className="physics-slider-label">
                      <span>Link Distance</span>
                      <span>{physics.distance}</span>
                    </label>
                    <input type="range" className="physics-slider" min="50" max="400" step="10" value={physics.distance} onChange={(e) => setPhysics({...physics, distance: parseInt(e.target.value)})} />
                  </div>
                  
                  <div className="physics-slider-group">
                    <label className="physics-slider-label">
                      <span>Velocity Decay</span>
                      <span>{physics.velocityDecay}</span>
                    </label>
                    <input type="range" className="physics-slider" min="0" max="1" step="0.05" value={physics.velocityDecay} onChange={(e) => setPhysics({...physics, velocityDecay: parseFloat(e.target.value)})} />
                  </div>
                  
                  <button className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center', marginTop: '1rem' }} onClick={() => {
                    setPhysics(defaultPhysics);
                  }}>Reset to Default</button>
                </div>
              )}
            </>
          )}
        </div>

        {selectedPaper && (
          <aside className={`side-panel ${isFullscreen ? 'hidden' : ''}`}>
            <div className="panel-header">
              <h2>{selectedPaper.title}</h2>
              <button className="close-btn" onClick={() => setSelectedPaperId(null)}>
                <X size={18} />
              </button>
            </div>
            
            <div className="panel-content">
              <div className="meta-info">
                {selectedPaper.authors && selectedPaper.authors.length > 0 && (
                  <div className="authors">
                    {selectedPaper.authors.join(', ')}
                  </div>
                )}
                <div>
                  {selectedPaper.year && <span>{selectedPaper.year} • </span>}
                  <span>Source: <span style={{fontWeight: 500}}>{selectedPaper.source}</span></span>
                  {selectedPaper.citation_count !== null && <span> • Citations: <span style={{fontWeight: 500}}>{selectedPaper.citation_count}</span></span>}
                </div>
              </div>

              <div className="panel-actions-row">
                {selectedPaper.doi && (
                  <a href={`https://doi.org/${selectedPaper.doi}`} target="_blank" rel="noopener noreferrer" className="link-btn">
                    View DOI
                  </a>
                )}
                {selectedPaper.arxiv_id && (
                  <a href={`https://arxiv.org/abs/${selectedPaper.arxiv_id}`} target="_blank" rel="noopener noreferrer" className="link-btn">
                    View ArXiv
                  </a>
                )}
              </div>
              <button 
                className="btn" 
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => handleExpand(selectedPaper.id)}
                disabled={loading}
              >
                <Network size={16} /> Expand Graph from Here
              </button>

              {(selectedPaper.summary || fetchingSummaryId === selectedPaper.id) && (
                <div className="summary-card">
                  <div className="summary-card-header">
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Network size={14} /> AI Summary
                    </span>
                  </div>
                  <div className="summary">
                    {fetchingSummaryId === selectedPaper.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#64748b' }}>
                        <Loader2 size={16} className="loading-spinner" /> Fetching intelligent summary...
                      </div>
                    ) : (
                      selectedPaper.summary
                    )}
                  </div>
                </div>
              )}

              {selectedPaper.abstract && (
                <div>
                  <h3 className="section-title">Abstract</h3>
                  <div className="abstract">{selectedPaper.abstract}</div>
                </div>
              )}

              <div className="connection-logic">
                <h3 className="section-title">Connection Logic</h3>
                <div className="logic-item">
                  <span className="logic-type">Retrieval</span>
                  <span className="logic-target">Connected to central query: "{rawGraph?.query}"</span>
                </div>
                {rawGraph?.edges.filter((e: any) => e.from_id === selectedPaper.id || e.to_id === selectedPaper.id).map((edge: any, idx: number) => {
                  const isOutgoing = edge.from_id === selectedPaper.id;
                  const connectedNodeId = isOutgoing ? edge.to_id : edge.from_id;
                  const connectedNode = rawGraph.papers.find((p: any) => p.id === connectedNodeId);
                  if (!connectedNode) return null;
                  
                  return (
                    <div key={idx} className="logic-item">
                      <span className="logic-type">{edge.type} {isOutgoing ? '→' : '←'}</span>
                      <span className="logic-target" title={connectedNode.title}>{connectedNode.title}</span>
                      {edge.weight && <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Similarity: {edge.weight.toFixed(2)}</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </main>
      <div style={{ position: 'fixed', bottom: '4px', right: '6px', fontSize: '9px', color: '#ffffff', opacity: 0.08, pointerEvents: 'none', zIndex: 9999, userSelect: 'none' }}>made by arnav tyagi</div>
    </div>
  );
}

export default App;
