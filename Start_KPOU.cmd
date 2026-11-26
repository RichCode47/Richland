@echo off
setlocal
cd /d "C:\Users\gaspe\Downloads\CV_Collection_2026-10-27\Richland"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not available. Install a supported Node.js version first.
  pause
  exit /b 1
)
echo Starting KPOU from your Windows session.
echo Open http://127.0.0.1:3000 in your browser once the startup message appears.
echo Keep this window open. Press Ctrl+C to stop the site.
echo.
node server.js
if errorlevel 1 (
  echo.
  echo KPOU could not start. Review the error above.
  pause
)
endlocal