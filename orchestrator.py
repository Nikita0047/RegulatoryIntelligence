import subprocess
import sys
import time
import os

# Force UTF-8 for the orchestrator
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")

# Environment for child processes
env = os.environ.copy()
env["PYTHONIOENCODING"] = "utf-8"

def run_step(script_name):
    print(f"\n{'='*50}")
    print(f"STARTING: {script_name}")
    print(f"{'='*50}")
    
    result = subprocess.run(
        [sys.executable, script_name],
        check=False,
        env=env,
        stdout=sys.stdout,
        stderr=sys.stderr
    )
    
    if result.returncode != 0:
        print(f"ERROR: {script_name} failed with exit code {result.returncode}")
        return False
    
    print(f"FINISHED: {script_name}")
    return True

if __name__ == "__main__":
    print("Starting Weekly Regulatory Pipeline...")
    
    if not run_step("crawler_discovery.py"):
        print("Aborting pipeline due to Discovery Agent failure.")
        exit(1)
        
    time.sleep(2)
    
    if not run_step("sync_sql_registry.py"):
        print("Aborting pipeline due to Sync Agent failure.")
        exit(1)

    
    if not run_step("fix_filters.py"):
        print("Aborting pipeline due to Filter Update failure.")
        exit(1)
    print("All systems go! Changedetection.io is monitoring the new sources.")