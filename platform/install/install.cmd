@echo off
rem Double-click to install or update Health Rider. Right-click > Run as administrator also opens the firewall port.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
pause
