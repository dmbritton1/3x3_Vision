import subprocess
import os
import sys
import webbrowser
import time

def main():
    # 1. Get the root directory (where launcher.py lives)
    root_dir = os.path.dirname(os.path.abspath(__file__))
    backend_dir = os.path.join(root_dir, 'backend')
    req_file = os.path.join(root_dir, 'requirements.txt')

    print("🚀 --- Rubik's Solver Launcher --- 🚀")

    # 2. Automatically install dependencies
    if os.path.exists(req_file):
        print("📦 Installing/Checking dependencies...")
        subprocess.run([sys.executable, "-m", "pip", "install", "-r", req_file, "--quiet"])
    else:
        print("⚠️ Warning: requirements.txt not found. Skipping auto-install.")

    # 3. Verify backend exists
    if not os.path.exists(backend_dir):
        print(f"❌ Error: Could not find 'backend' folder at {backend_dir}")
        return

    # 4. Run the server
    print(f"🏃 Starting server from {backend_dir}...")
    
    # We use cwd=backend_dir so Flask knows where its relative paths start
    try:
        # Launching the server as a subprocess
        subprocess.run([sys.executable, "server.py"], cwd=backend_dir)
    except KeyboardInterrupt:
        print("\n👋 Server shut down by user.")
    except Exception as e:
        print(f"❌ Failed to start server: {e}")

if __name__ == "__main__":
    main()