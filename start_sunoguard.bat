@echo off
setlocal EnableExtensions

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

echo ============================================================
echo   SunoGuard AI - Starting Full-Stack Platform
echo   Backend:  http://127.0.0.1:8000 (WSL2 FastAPI + ONNX)
echo   Frontend: http://localhost:5173 (Vite + /api Proxy)
echo ============================================================
echo.

if exist "%ROOT_DIR%\backend\.env" goto :check_frontend_env
echo [Setup] Creating backend\.env from .env.example...
copy /Y "%ROOT_DIR%\backend\.env.example" "%ROOT_DIR%\backend\.env" >nul
powershell -NoProfile -Command "$p='%ROOT_DIR%\backend\.env'; $c=Get-Content $p; $c -replace 'postgresql\+asyncpg://sunoguard:sunoguard@localhost:5432/sunoguard','sqlite+aiosqlite:///./sunoguard_local.db' | Set-Content $p"

:check_frontend_env
if exist "%ROOT_DIR%\frontend\.env" goto :check_node_modules
echo [Setup] Creating frontend\.env from .env.example...
copy /Y "%ROOT_DIR%\frontend\.env.example" "%ROOT_DIR%\frontend\.env" >nul

:check_node_modules
if exist "%ROOT_DIR%\frontend\node_modules" goto :resolve_wsl
echo [Setup] Installing frontend dependencies (npm install)...
pushd "%ROOT_DIR%\frontend"
call npm install
if errorlevel 1 goto :npm_failed
popd

:resolve_wsl
if not exist "%ROOT_DIR%\sunoguard-ml\artifacts\release\v1.0.0\CHECKSUMS.sha256" (
    echo [Error] Missing released model artifacts at sunoguard-ml\artifacts\release\v1.0.0\.
    echo         Download/copy the v1.0.0 release bundle or see README.md "Obtaining Model Artifacts".
    pause
    exit /b 1
)
if not exist "%ROOT_DIR%\sunoguard-ml\artifacts\release\v1.1.0-pump\CHECKSUMS.sha256" (
    echo [Notice] Optional v1.1.0-pump bundle not found; starting with v1.0.0 fan/slider models only.
)

for /f "delims=" %%I in ('wsl wslpath -a "%ROOT_DIR%"') do set "WSL_ROOT=%%I"
if "%WSL_ROOT%"=="" goto :wsl_failed

wsl bash -lc "test -f ~/.venvs/sunoguard/bin/activate" >nul 2>&1
if errorlevel 1 (
    echo [Error] WSL2 Python venv ~/.venvs/sunoguard was not found.
    echo         Run: wsl bash -lc "cd '%WSL_ROOT%' && bash sunoguard-ml/scripts/wsl_setup.sh"
    pause
    exit /b 1
)

echo [1/3] Launching FastAPI backend (Alembic + Uvicorn on :8000)...
start "SunoGuard Backend (:8000)" cmd /k wsl bash -c "cd '%WSL_ROOT%/backend' && source ~/.venvs/sunoguard/bin/activate && alembic -c alembic.ini upgrade head && uvicorn sunoguard_api.main:get_app --factory --host 127.0.0.1 --port 8000"

echo [2/3] Launching React frontend (Vite dev server on :5173)...
start "SunoGuard Frontend (:5173)" cmd /k "cd /d "%ROOT_DIR%\frontend" && npm run dev"

echo [3/3] Waiting for backend models and frontend proxy to become ready...
powershell -NoProfile -Command "$ready=$false; for($i=0;$i -lt 30;$i++){ try{ $b=Invoke-RestMethod -Uri 'http://127.0.0.1:8000/v1/ready' -TimeoutSec 2; $f=Invoke-WebRequest -Uri 'http://127.0.0.1:5173' -TimeoutSec 2 -UseBasicParsing; if($b.status -eq 'ready' -and $f.StatusCode -eq 200){ $ready=$true; break } } catch{}; Start-Sleep -Seconds 1 }; if($ready){ Write-Host '[Ready] Backend and Frontend are connected!' -ForegroundColor Green } else { Write-Host '[Notice] Services are still starting; opening browser...' -ForegroundColor Yellow }"

start "" "http://localhost:5173"

echo.
echo Both servers are running in separate windows:
echo   - SunoGuard Backend  (http://127.0.0.1:8000/docs)
echo   - SunoGuard Frontend (http://localhost:5173)
echo Close those two windows when you want to stop the servers.
endlocal
exit /b 0

:npm_failed
echo [Error] npm install failed.
popd
pause
exit /b 1

:wsl_failed
echo [Error] Could not resolve WSL2 path. Ensure WSL2 is installed and running.
pause
exit /b 1
