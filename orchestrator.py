import subprocess
import sys
import time

def run_step(script_name):
    print(f"\n{'='*50}")
    print(f"🚀 STARTING: {script_name}")
    print(f"{'='*50}")
    
    result = subprocess.run([sys.executable, script_name], check=False)
    
    if result.returncode != 0:
        print(f"❌ ERROR: {script_name} failed with exit code {result.returncode}")
        return False
    
    print(f"✅ FINISHED: {script_name}")
    return True

if __name__ == "__main__":
    print("Starting Weekly Regulatory Pipeline...")
    
    # Step 1: Crawl the hubs and find new PDF links
    if not run_step("crawler_discovery.py"):
        print("Aborting pipeline due to Discovery Agent failure.")
        exit(1)
        
    time.sleep(2) # Delay for DB commits
    
    # Step 2: Push new links from SQL Server to changedetection.io
    if not run_step("sync_sql_registry.py"):
        print("Aborting pipeline due to Sync Agent failure.")
        exit(1)
        
    time.sleep(2)
    
    # Step 3: Ensure all existing watches have the correct XPath filter
    if not run_step("update_filters.py"): # <-- Rename your filter script to this
        print("Aborting pipeline due to Filter Update failure.")
        exit(1)
        
    print("🎉 All systems go! Changedetection.io is monitoring the new sources.")