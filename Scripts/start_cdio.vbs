Set WshShell = CreateObject("WScript.Shell")

    ' Start ChromeDriver (hidden)
    WshShell.Run "C:\tools\chromedriver\chromedriver-win64\chromedriver.exe --port=9515", 0, False
    
    ' Give it a moment to start
    WScript.Sleep 2000
    
    ' Start changedetection.io (hidden) with both env vars
    WshShell.Run "cmd /c set ""ALLOW_IANA_RESTRICTED_ADDRESSES=true"" && set ""WEBDRIVER_URL=http://127.0.0.1:9515"" && set ""CHROME_OPTIONS=--headless=new"" && cd /d E:\RegIntel\Agents\cdsco-monitor && .\.venv-cdio\Scripts\changedetection.io.exe -d E:\RegIntel\Agents\cdsco-monitor\data -p 5000 > cdio.log 2>&1", 0, False