@echo off
setlocal
title Artificial Empire
cd /d "%~dp0"

rem Artificial Empire launcher. Node is the only requirement.
rem No npm install, nothing downloaded, Ollama optional.
rem Labels instead of parenthesised blocks: paths with spaces or
rem parentheses, like Program Files (x86), cannot break the parse.

set "NODE="
for /f "delims=" %%n in ('where node 2^>nul') do if not defined NODE set "NODE=%%n"
if defined NODE goto havenode
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if defined NODE goto havenode
if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE=%ProgramFiles(x86)%\nodejs\node.exe"
if defined NODE goto havenode
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if defined NODE goto havenode

echo.
echo   Artificial Empire needs Node, and Node was not found on this PC.
echo   PATH and the usual install folders were both checked.
echo.
echo   1. Go to https://nodejs.org
echo   2. Install the LTS version with the default options.
echo   3. Double click this file again.
echo.
echo   Nothing else is required. Ollama is optional: without it the
echo   built in governors play the full game.
echo.
pause
exit /b 1

:havenode
set "NODEMAJOR="
for /f "tokens=1 delims=." %%v in ('call "%NODE%" --version') do set "NODEMAJOR=%%v"
set "NODEMAJOR=%NODEMAJOR:v=%"
if not defined NODEMAJOR goto badnode
set /a NODECHECK=%NODEMAJOR% 2>nul
if not "%NODECHECK%"=="%NODEMAJOR%" goto badnode
if %NODEMAJOR% LSS 18 goto oldnode
goto nodeok

:oldnode
echo.
echo   Your Node is version %NODEMAJOR%. Artificial Empire needs 18 or newer.
echo   Install the LTS from https://nodejs.org and run this again.
echo.
pause
exit /b 1

:badnode
echo.
echo   Node was found at "%NODE%" but did not report a usable version.
echo   Reinstall the LTS from https://nodejs.org and run this again.
echo.
pause
exit /b 1

:nodeok
if exist empire.js goto run
echo.
echo   empire.js is missing. Keep the whole artificial-empire folder
echo   together and run this file from inside it. Unzip first: running
echo   from inside the zip preview will not work.
echo.
pause
exit /b 1

:run
echo.
echo   ARTIFICIAL EMPIRE
echo   Your browser should open at http://127.0.0.1:8768
echo   If it does not, open that address yourself.
echo   Keep this window open while you play. Close it to stop the game.
echo.
"%NODE%" empire.js
if not errorlevel 1 goto done
echo.
echo   The game stopped with the message above.
echo   If the port is busy, the game is probably already running:
echo   open http://127.0.0.1:8768, or close the old window and retry.
echo   README.txt has a troubleshooting section.
echo.
pause
:done
endlocal
