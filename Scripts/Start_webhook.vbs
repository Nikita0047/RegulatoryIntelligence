Set WshShell = CreateObject("WScript.Shell")
' Hidden window. Log is webhook.log in the cdsco-monitor folder.
WshShell.Run "cmd /c cd /d E:\RegIntel\Agents\cdsco-monitor && .\venv\Scripts\python.exe -u retrieval_webhook.py > webhook.log 2>&1", 0, False
