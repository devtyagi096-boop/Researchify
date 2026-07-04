@echo off
color 0b
echo ==========================================
echo       STARTING RESEARCH CONNECTOR
echo ==========================================
echo.

echo [1/2] Starting Backend Server (FastAPI)...
start "Researchify Backend" cmd /k ".\.venv\Scripts\activate && uvicorn backend.api.main:app --reload"

echo [2/2] Starting Frontend Server (Vite)...
start "Researchify Frontend" cmd /k "cd web && npm run dev"

echo.
echo Servers are booting up in separate windows!
echo Once the frontend server is ready, your browser will open automatically or you can go to:
echo http://localhost:5173
echo.
pause
