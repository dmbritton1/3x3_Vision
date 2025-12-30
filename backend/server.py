import os
import sys
import json
import random
import subprocess
import webbrowser
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import kociemba

# --- PATH CONFIGURATION ---
# Locates the 'frontend' folder relative to this script's location
base_dir = os.path.dirname(os.path.abspath(__file__))
frontend_path = os.path.abspath(os.path.join(base_dir, '..', 'frontend'))

app = Flask(__name__, 
            template_folder=frontend_path, 
            static_folder=frontend_path, 
            static_url_path='')
CORS(app)

# --- CUBE LOGIC ---

def apply_move(s, move):
    """Applies a Rubik's move to the 54-character string representation."""
    chars = list(s)
    base = move[0]
    
    def rot_face(idx):
        c = [chars[idx + i] for i in range(9)]
        new_c = [c[6], c[3], c[0], c[7], c[4], c[1], c[8], c[5], c[2]]
        for i in range(9): chars[idx + i] = new_c[i]

    def cycle(inds):
        temp = [chars[i] for i in inds[-1]]
        for i in range(len(inds)-1, 0, -1):
            for j in range(len(inds[i])): chars[inds[i][j]] = chars[inds[i-1][j]]
        for j in range(len(inds[0])): chars[inds[0][j]] = temp[j]

    times = 3 if "'" in move else (2 if "2" in move else 1)
    for _ in range(times):
        if base == 'U':
            rot_face(0)
            cycle([range(18,21), range(36,39), range(45,48), range(9,12)])
        elif base == 'D':
            rot_face(27)
            cycle([range(24,27), range(15,18), range(51,54), range(42,45)])
        elif base == 'F':
            rot_face(18)
            cycle([[6,7,8], [9,12,15], [29,28,27], [44,41,38]])
        elif base == 'B':
            rot_face(45)
            cycle([[2,1,0], [36,39,42], [33,34,35], [17,14,11]])
        elif base == 'L':
            rot_face(36)
            cycle([[0,3,6], [18,21,24], [27,30,33], [53,50,47]])
        elif base == 'R':
            rot_face(9)
            cycle([[8,5,2], [45,48,51], [35,32,29], [26,23,20]])
    return "".join(chars)

# --- ROUTES ---

@app.route('/')
def index():
    """Serves the main interface."""
    if not os.path.exists(os.path.join(frontend_path, 'main.html')):
        return f"Backend Error: Could not find main.html in {frontend_path}", 404
    return send_from_directory(frontend_path, 'main.html')

@app.route('/scan_cube', methods=['POST'])
def run_scan():
    """Triggers the OpenCV scanner script."""
    try:
        script_path = os.path.join(base_dir, 'scanner.py')
        result = subprocess.run([sys.executable, script_path], capture_output=True, text=True)
        
        if result.returncode != 0:
            return jsonify({"error": f"Scanner failed: {result.stderr}"}), 500
            
        output_lines = result.stdout.strip().split('\n')
        state = json.loads(output_lines[-1])
        
        def mirror_face(f):
            rows = [f[i:i+3] for i in range(0, 9, 3)]
            return "".join("".join(r[::-1]) for r in rows)

        color_str = (mirror_face(state['WHITE']) + mirror_face(state['RED']) + 
                     mirror_face(state['GREEN']) + mirror_face(state['YELLOW']) + 
                     mirror_face(state['ORANGE']) + mirror_face(state['BLUE']))
        
        return jsonify({"colorString": color_str})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/solve', methods=['POST'])
def solve():
    """Calculates solution using Kociemba algorithm."""
    try:
        data = request.get_json()
        cube_str = data.get('cubeString')
        solution = kociemba.solve(cube_str)
        return jsonify({"solution": solution})
    except Exception as e:
        return jsonify({"error": "Invalid Cube State"}), 400

@app.route('/scramble', methods=['GET'])
def scramble():
    """Generates a professional WCA-style random-state scramble."""
    try:
        # 1. Start with a solved cube
        moves_list = ['U','D','L','R','F','B']
        current_state = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB"
        
        # 2. Shuffle it into a random state (100 moves ensures high entropy)
        # This creates a "random state" rather than just a "random path"
        for _ in range(100):
            m = random.choice(moves_list) + random.choice(["", "'", "2"])
            current_state = apply_move(current_state, m)
        
        # 3. Use Kociemba to "solve" this random state.
        # The result is an optimal, clean move sequence (no R R2 R')
        scramble_moves = kociemba.solve(current_state)
        
        return jsonify({"scramble": scramble_moves})
    except Exception as e:
        return jsonify({"error": "Scramble generation failed"}), 500

# --- EXECUTION ---

if __name__ == '__main__':
    if not os.environ.get("WERKZEUG_RUN_MAIN"):
        print(f"Serving frontend from: {frontend_path}")
        webbrowser.open("http://127.0.0.1:5002")
    
    app.run(port=5002, debug=True)