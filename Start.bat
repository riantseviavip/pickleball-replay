@echo off
cd /d "%~dp0"
py -3 start.py --gpt
if errorlevel 1 pause
