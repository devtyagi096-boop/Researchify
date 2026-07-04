import sqlite3
import json
from typing import Optional, List, Dict, Any
from pathlib import Path

# Use a local database file
DB_PATH = Path(__file__).parent.parent.parent / "cache.db"

class CacheManager:
    def __init__(self, db_path: str = str(DB_PATH)):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self):
        return sqlite3.connect(self.db_path)

    def _init_db(self):
        with self._get_connection() as conn:
            cursor = conn.cursor()
            # Papers table
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS papers (
                    id TEXT PRIMARY KEY,
                    data TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            # Query results table (for simple K-V caching)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS query_cache (
                    query_key TEXT PRIMARY KEY,
                    result_data TEXT NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            conn.commit()

    def save_paper(self, paper_id: str, paper_data: dict):
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT OR REPLACE INTO papers (id, data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
                (paper_id, json.dumps(paper_data))
            )
            conn.commit()

    def get_paper(self, paper_id: str) -> Optional[dict]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT data FROM papers WHERE id = ?", (paper_id,))
            row = cursor.fetchone()
            if row:
                return json.loads(row[0])
            return None
            
    def save_query_result(self, query_key: str, result_data: Any):
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT OR REPLACE INTO query_cache (query_key, result_data, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)",
                (query_key, json.dumps(result_data))
            )
            conn.commit()
            
    def get_query_result(self, query_key: str) -> Optional[Any]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT result_data FROM query_cache WHERE query_key = ?", (query_key,))
            row = cursor.fetchone()
            if row:
                return json.loads(row[0])
            return None
