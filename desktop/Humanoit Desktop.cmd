@echo off
rem Opens Humanoit in its Neutralinojs desktop window. Requires Node.js 22.12+
rem and dependencies installed with npm ci. See docs/desktop.md.
cd /d "%~dp0.."
node desktop\launch.mjs %*
if errorlevel 1 pause
