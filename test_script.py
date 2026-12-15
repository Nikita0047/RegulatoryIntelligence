import pyodbc

# Update the Server name to match what you see in SSMS
DB_CONNECTION = (
    "Driver={ODBC Driver 17 for SQL Server};"
    "Server=localhost\\SQLEXPRESS;" 
    "Database=ClinimindsRegIntel;"
    "Trusted_Connection=yes;"
)

try:
    print("Attempting to connect...")
    conn = pyodbc.connect(DB_CONNECTION, timeout=5)
    print("✅ SUCCESS! Connected to the database.")
    
    # Let's verify we can query the table we made earlier
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM SourceRegistry")
    row = cursor.fetchone()
    print(f"Found {row[0]} records in the SourceRegistry table.")
    
    conn.close()
except Exception as e:
    print("❌ CONNECTION FAILED.")
    print(f"Error details: {e}")