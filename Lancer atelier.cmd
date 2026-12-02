@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Installer Node.js pour lancer la console locale. & pause & exit /b 1)
if not exist "node_modules\peer\package.json" (
  call npm ci --no-fund --no-audit
  if errorlevel 1 (pause & exit /b 1)
)
start "" "http://localhost:8787"
node atelier.cjs
pause

