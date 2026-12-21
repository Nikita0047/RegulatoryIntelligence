@echo off
chcp 65001 >nul
cd /d E:\RegIntel\Agents\cdsco-monitor
call venv\Scripts\activate.bat

echo [%date% %time%] Starting Weekly Discovery and Sync... >> pipeline.log
python orchestrator.py >> pipeline.log 2>&1
echo [%date% %time%] Pipeline Finished. >> pipeline.log