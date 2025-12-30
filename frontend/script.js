import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// --- GLOBAL VARIABLES ---
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let moveHistory = []; 
let scrambleLogHeader = ""; 
let validationTimeout = null;

// 1. SCENE SETUP
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
const HOME_POS = new THREE.Vector3(6, 5, 8);
camera.position.copy(HOME_POS);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setClearColor( 0x000000, 0 ); 
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 4;
controls.maxDistance = 20;

scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
dirLight.position.set(5, 10, 7);
scene.add(dirLight);
const backLight = new THREE.DirectionalLight(0x00d4ff, 1.0);
backLight.position.set(-5, 0, -5);
scene.add(backLight);

// 2. CUBE GENERATION
const cubeGroup = new THREE.Group();
scene.add(cubeGroup);
const animationPivot = new THREE.Object3D();
scene.add(animationPivot);

const plasticMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.3 });
const colorsConfig = {
    'U': { hex: 0xffffff, name: "White", vec: new THREE.Vector3(0,1,0) },
    'D': { hex: 0xffd500, name: "Yellow", vec: new THREE.Vector3(0,-1,0) },
    'R': { hex: 0xff3b3b, name: "Red",    vec: new THREE.Vector3(1,0,0) },
    'L': { hex: 0xff8800, name: "Orange", vec: new THREE.Vector3(-1,0,0) },
    'F': { hex: 0x00e640, name: "Green",  vec: new THREE.Vector3(0,0,1) },
    'B': { hex: 0x0066ff, name: "Blue",   vec: new THREE.Vector3(0,0,-1) }
};

const colorCycle = [0xffffff, 0x00e640, 0xffd500, 0x0066ff, 0xff3b3b, 0xff8800];

const flipContainer = document.getElementById('flip-controls');
['U', 'D', 'F', 'B', 'R', 'L'].forEach(key => {
    const conf = colorsConfig[key];
    const btn = document.createElement('div');
    btn.className = 'flip-btn';
    btn.style.backgroundColor = '#' + conf.hex.toString(16).padStart(6,'0');
    btn.title = conf.name;
    btn.addEventListener('click', () => snapFaceToTop(key));
    flipContainer.appendChild(btn);
});

const cubies = [];
const geometry = new RoundedBoxGeometry(0.96, 0.96, 0.96, 2, 0.08); 
const stickerGeo = new THREE.PlaneGeometry(0.88, 0.88);

function createStickerMaterial(hex) {
    return new THREE.MeshStandardMaterial({
        color: hex, 
        roughness: 0.2, 
        metalness: 0.1, 
        emissive: hex,
        emissiveIntensity: 0.1,
        polygonOffset: true, 
        polygonOffsetFactor: -1
    });
}

for(let x=-1; x<=1; x++) {
    for(let y=-1; y<=1; y++) {
        for(let z=-1; z<=1; z++) {
            const mesh = new THREE.Mesh(geometry, plasticMat);
            mesh.position.set(x, y, z);
            mesh.userData = { initialPos: new THREE.Vector3(x,y,z) };
            
            const addSticker = (key, rx, ry, rz, px, py, pz) => {
                const sticker = new THREE.Mesh(stickerGeo, createStickerMaterial(colorsConfig[key].hex));
                sticker.position.set(px, py, pz);
                sticker.rotation.set(rx, ry, rz);
                sticker.userData = { isSticker: true }; 
                mesh.add(sticker);
            };

            if (x === 1)  addSticker('R', 0, Math.PI/2, 0, 0.481, 0, 0);
            if (x === -1) addSticker('L', 0, -Math.PI/2, 0, -0.481, 0, 0);
            if (y === 1)  addSticker('U', -Math.PI/2, 0, 0, 0, 0.481, 0);
            if (y === -1) addSticker('D', Math.PI/2, 0, 0, 0, -0.481, 0);
            if (z === 1)  addSticker('F', 0, 0, 0, 0, 0, 0.481);
            if (z === -1) addSticker('B', 0, Math.PI, 0, 0, 0, -0.481);

            cubeGroup.add(mesh);
            cubies.push(mesh);
        }
    }
}

// 3. LOGIC STATE
const MOVES = {
    'U': { e: [0, 1, 2, 3], c: [0, 1, 2, 3], eo: 0, co: [0,0,0,0] },
    'D': { e: [10, 11, 8, 9], c: [6, 7, 4, 5], eo: 0, co: [0,0,0,0] },
    'F': { e: [2, 6, 10, 7], c: [3, 2, 6, 7], eo: 1, co: [1,2,1,2] },
    'B': { e: [0, 4, 8, 5], c: [1, 0, 4, 5], eo: 1, co: [1,2,1,2] },
    'L': { e: [3, 7, 11, 4], c: [3, 7, 4, 0], eo: 0, co: [2,1,2,1] },
    'R': { e: [1, 5, 9, 6], c: [2, 1, 5, 6], eo: 0, co: [2,1,2,1] }
};

const logicState = {
    corners: Array.from({length: 8}, (_, i) => ({id: i, ori: 0})),
    edges: Array.from({length: 12}, (_, i) => ({id: i, ori: 0})),
};

// --- MASTER STATE SYNC FUNCTION ---
function setGlobalState(isSolved) {
    const statusEl = document.getElementById('status');
    const btnSolve = document.getElementById('btn-solve');

    if (isSolved) {
        statusEl.innerText = "SOLVED";
        statusEl.style.color = "var(--success)";
        btnSolve.disabled = true; // FORCE DISABLE
    } else {
        statusEl.innerText = "MIXED";
        statusEl.style.color = "#ffaa00";
        btnSolve.disabled = false; // FORCE ENABLE
    }
}

// --- HELPER: CHECK IF CUBE IS VISUALLY SOLVED ---
function checkIsSolved() {
    const currentString = scanVisualCube();
    const solvedPattern = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
    return (currentString === solvedPattern);
}

// --- MOVE TRACKING ---
function formatNotation(face, dir) {
    if (Math.abs(dir) === 2) return face + "2";
    if (dir === -1) return face + "'";
    return face;
}

function logMoveSTM(face, dir) {
    const lastMove = moveHistory[moveHistory.length - 1];

    if (lastMove && lastMove.face === face && lastMove.dir === dir && Math.abs(lastMove.dir) === 1) {
        lastMove.dir *= 2; 
        lastMove.notation = formatNotation(face, lastMove.dir);
    } else {
        moveHistory.push({
            face: face,
            dir: dir,
            notation: formatNotation(face, dir)
        });
    }

    const logEl = document.getElementById('move-log');
    const movesText = moveHistory.map(m => m.notation).join(" ");
    logEl.innerText = scrambleLogHeader + movesText;
    logEl.scrollTop = logEl.scrollHeight;

    document.getElementById('moveCount').innerText = moveHistory.length;
}

// --- LIVE VALIDATION ---
async function validateAndGenerateScramble() {
    const visualState = scanVisualCube();
    const btnSolve = document.getElementById('btn-solve');
    const logEl = document.getElementById('move-log');
    
    if (validationTimeout) clearTimeout(validationTimeout);

    try {
        const res = await fetch('http://127.0.0.1:5002/solve', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ cubeString: visualState })
        });
        
        const data = await res.json();
        
        if (data.error) {
            // INVALID STATE: Force Grey Out
            btnSolve.disabled = true; 
            logEl.innerHTML = `<span class="msg-error">INVALID STATE:</span> ${data.error}<br>Fix stickers to enable solving.`;
        } else {
            // VALID STATE
            const solved = checkIsSolved();
            setGlobalState(solved); // Sync Button/Text immediately

            if (!solved) {
                // If it is valid BUT NOT SOLVED, allow scramble gen
                const scramble = generateScrambleFromSolution(data.solution);
                scrambleLogHeader = `SCRAMBLE:\n${scramble}\n\nSOLUTION:\n`;
                logEl.innerHTML = `<span class="msg-success">VALID STATE DETECTED!</span><br>Scramble generated.`;
                
                validationTimeout = setTimeout(() => {
                    logEl.innerText = scrambleLogHeader;
                }, 5000);
            } else {
                // IT IS SOLVED
                logEl.innerHTML = `<span class="msg-success">CUBE IS SOLVED!</span>`;
            }
        }
    } catch (e) {
        console.error("Validation error:", e);
    }
}

// --- RIGHT CLICK EDIT ---
window.addEventListener('contextmenu', (event) => {
    event.preventDefault(); 
    if (isAnimating || isFlipping) return;

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    
    const intersects = raycaster.intersectObjects(cubeGroup.children, true);
    if (intersects.length > 0) {
        const hit = intersects[0].object;
        if (hit.userData.isSticker) {
            const currentHex = hit.material.color.getHex();
            let idx = colorCycle.indexOf(currentHex);
            if (idx === -1) idx = 0;
            const nextColor = colorCycle[(idx + 1) % colorCycle.length];
            hit.material.color.setHex(nextColor);
            hit.material.emissive.setHex(nextColor); 
            
            // Re-validate immediately
            validateAndGenerateScramble();
        }
    }
});

function getOpposite(f) { return {U:'D', D:'U', L:'R', R:'L', F:'B', B:'F'}[f]; }

function getOrientationMapping() {
    const currentAxes = {};
    Object.entries(colorsConfig).forEach(([key, conf]) => {
        currentAxes[key] = conf.vec.clone().applyQuaternion(cubeGroup.quaternion).normalize();
    });

    const viewerVec = camera.position.clone().normalize();
    let vf = 'F'; let maxDot = -Infinity;
    for(let key in currentAxes) {
        const dot = currentAxes[key].dot(viewerVec);
        if(dot > maxDot) { maxDot = dot; vf = key; }
    }

    const screenUpVec = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    let vu = 'U'; maxDot = -Infinity;
    const vfOpp = getOpposite(vf);
    for(let key in currentAxes) {
        if(key === vf || key === vfOpp) continue;
        const dot = currentAxes[key].dot(screenUpVec);
        if(dot > maxDot) { maxDot = dot; vu = key; }
    }

    const screenRightVec = new THREE.Vector3().crossVectors(currentAxes[vu], currentAxes[vf]).normalize();
    let vr = 'R'; maxDot = -Infinity;
    for(let key in currentAxes) {
        const dot = currentAxes[key].dot(screenRightVec);
        if(dot > maxDot) { maxDot = dot; vr = key; }
    }

    return { F: vf, U: vu, R: vr, D: getOpposite(vu), L: getOpposite(vr), B: getOpposite(vf) };
}

function updateOrientationUI() {
    const map = getOrientationMapping();
    const setUI = (id, face) => {
        const c = colorsConfig[face];
        const el = document.getElementById(`dot-${id}`);
        el.style.backgroundColor = '#' + c.hex.toString(16).padStart(6,'0');
        el.style.boxShadow = `0 0 8px #${c.hex.toString(16).padStart(6,'0')}`;
        document.getElementById(`txt-${id}`).innerText = c.name;
    };
    setUI('F', map.F);
    setUI('U', map.U);
}

// 5. ANIMATION & TURNING
let isAnimating = false;
let animationSpeed = 0.15;
let isFlipping = false;
let flipStartTime = 0;
const flipDuration = 600;

const startQuat = new THREE.Quaternion();
const targetQuat = new THREE.Quaternion();
const startCamPos = new THREE.Vector3();
const targetCamPos = new THREE.Vector3();

function snapFaceToTop(targetColorKey) {
    if (isFlipping || isAnimating) return;
    isFlipping = true;
    flipStartTime = performance.now();
    startQuat.copy(cubeGroup.quaternion);
    startCamPos.copy(camera.position);
    targetCamPos.copy(HOME_POS);

    const currentVec = colorsConfig[targetColorKey].vec.clone().applyQuaternion(cubeGroup.quaternion).normalize();
    const targetUp = new THREE.Vector3(0, 1, 0);
    
    const q1 = new THREE.Quaternion().setFromUnitVectors(currentVec, targetUp);
    const tempQuat = startQuat.clone().premultiply(q1);
    
    const worldFront = new THREE.Vector3(0, 0, 1);
    let bestFrontKey = 'F';
    let maxDot = -Infinity;

    Object.entries(colorsConfig).forEach(([key, conf]) => {
        if (key === targetColorKey || key === getOpposite(targetColorKey)) return;
        const vecAfterQ1 = conf.vec.clone().applyQuaternion(tempQuat).normalize();
        const dot = vecAfterQ1.dot(worldFront);
        if (dot > maxDot) { maxDot = dot; bestFrontKey = key; }
    });

    const frontVecAfterQ1 = colorsConfig[bestFrontKey].vec.clone().applyQuaternion(tempQuat).normalize();
    const q2 = new THREE.Quaternion().setFromUnitVectors(frontVecAfterQ1, worldFront);
    
    targetQuat.copy(startQuat).premultiply(q1).premultiply(q2);
}

function updateLogicalState(face, dir) {
    const move = MOVES[face];
    const times = dir === 1 ? 1 : 3;
    for(let t=0; t<times; t++) {
        let tempE = logicState.edges[move.e[3]];
        for(let i=3; i>0; i--) logicState.edges[move.e[i]] = logicState.edges[move.e[i-1]];
        logicState.edges[move.e[0]] = tempE;
        if(move.eo) move.e.forEach(i => logicState.edges[i].ori ^= 1);
        
        let tempC = logicState.corners[move.c[3]];
        for(let i=3; i>0; i--) logicState.corners[move.c[i]] = logicState.corners[move.c[i-1]];
        logicState.corners[move.c[0]] = tempC;
        for(let i=0; i<4; i++) {
            let idx = move.c[i];
            logicState.corners[idx].ori = (logicState.corners[idx].ori + move.co[i]) % 3;
        }
    }
    
    // --- FORCE SYNC HERE ---
    const solved = checkIsSolved();
    setGlobalState(solved);
}

function turnFace(userFace, direction, isAbsolute = false, updateUI = true, onComplete = null, recordStats = true) {
    if (isAnimating || isFlipping) return;
    
    let logicFace = userFace;
    if (!isAbsolute) {
        const mapping = getOrientationMapping();
        logicFace = mapping[userFace];
    }

    if (updateUI) {
        logMoveSTM(logicFace, direction);

        const displayEl = document.getElementById('last-move-val');
        const notation = formatNotation(logicFace, direction);
        displayEl.innerText = notation;
        displayEl.style.color = colorsConfig[logicFace].hex === 0xffffff ? '#ccc' : '#' + colorsConfig[logicFace].hex.toString(16).padStart(6,'0');
    }

    const centerVec = colorsConfig[logicFace].vec.clone().applyQuaternion(cubeGroup.quaternion);
    let axisName = ''; 
    if (Math.abs(centerVec.x) > 0.9) axisName = 'x';
    else if (Math.abs(centerVec.y) > 0.9) axisName = 'y';
    else axisName = 'z';

    const worldAxis = new THREE.Vector3();
    worldAxis[axisName] = Math.sign(centerVec[axisName]);

    isAnimating = true;
    const activeCubies = [];
    
    cubies.forEach(c => {
        const wPos = new THREE.Vector3();
        c.getWorldPosition(wPos);
        if (wPos.dot(worldAxis) > 0.5) activeCubies.push(c);
    });

    animationPivot.rotation.set(0,0,0);
    animationPivot.position.set(0,0,0);
    activeCubies.forEach(c => {
        scene.attach(c);
        animationPivot.attach(c);
    });

    const finalTarget = (Math.PI / 2) * -direction;
    const startTime = performance.now();

    function animateTurn(time) {
        const elapsed = (time - startTime) / 1000;
        const t = Math.min(elapsed / animationSpeed, 1);
        const ease = t < .5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

        animationPivot.rotation[axisName] = finalTarget * ease * worldAxis[axisName];

        if (t < 1) {
            requestAnimationFrame(animateTurn);
        } else {
            animationPivot.rotation[axisName] = finalTarget * worldAxis[axisName];
            animationPivot.updateMatrixWorld();
            activeCubies.forEach(c => {
                scene.attach(c);
                c.position.set(Math.round(c.position.x), Math.round(c.position.y), Math.round(c.position.z));
                c.rotation.set(
                    Math.round(c.rotation.x / (Math.PI/2)) * (Math.PI/2),
                    Math.round(c.rotation.y / (Math.PI/2)) * (Math.PI/2),
                    Math.round(c.rotation.z / (Math.PI/2)) * (Math.PI/2)
                );
                c.updateMatrixWorld();
                cubeGroup.attach(c);
            });
            animationPivot.rotation.set(0,0,0);
            updateLogicalState(logicFace, direction);
            isAnimating = false;
            
            if(onComplete) onComplete();
        }
        renderer.render(scene, camera);
    }
    requestAnimationFrame(animateTurn);
}

function loop() {
    requestAnimationFrame(loop);
    if (isFlipping) {
        const now = performance.now();
        const progress = Math.min((now - flipStartTime) / flipDuration, 1);
        const ease = 1 - Math.pow(1 - progress, 3);
        cubeGroup.quaternion.slerpQuaternions(startQuat, targetQuat, ease);
        camera.position.lerpVectors(startCamPos, targetCamPos, ease);
        camera.lookAt(0, 0, 0); 
        if (progress >= 1) isFlipping = false;
    } else {
        controls.update();
    }
    updateOrientationUI();
    if (!isAnimating) renderer.render(scene, camera);
}
loop();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

document.querySelectorAll('.btn-move').forEach(btn => {
    btn.addEventListener('click', () => turnFace(btn.dataset.move, parseInt(btn.dataset.dir), false, true));
});

function getScanOrder() {
    const order = [];
    for(let z=-1; z<=1; z++) for(let x=-1; x<=1; x++) order.push({pos:[x,1,z], norm:[0,1,0]});
    for(let y=1; y>=-1; y--) for(let z=1; z>=-1; z--) order.push({pos:[1,y,z], norm:[1,0,0]});
    for(let y=1; y>=-1; y--) for(let x=-1; x<=1; x++) order.push({pos:[x,y,1], norm:[0,0,1]});
    for(let z=1; z>=-1; z--) for(let x=-1; x<=1; x++) order.push({pos:[x,-1,z], norm:[0,-1,0]});
    for(let y=1; y>=-1; y--) for(let z=-1; z<=1; z++) order.push({pos:[-1,y,z], norm:[-1,0,0]});
    for(let y=1; y>=-1; y--) for(let x=1; x>=-1; x--) order.push({pos:[x,y,-1], norm:[0,0,-1]});
    return order;
}

function scanVisualCube() {
    const order = getScanOrder();
    let resultString = "";
    
    const hexToChar = {};
    hexToChar[colorsConfig.U.hex] = 'U'; hexToChar[colorsConfig.D.hex] = 'D';
    hexToChar[colorsConfig.R.hex] = 'R'; hexToChar[colorsConfig.L.hex] = 'L';
    hexToChar[colorsConfig.F.hex] = 'F'; hexToChar[colorsConfig.B.hex] = 'B';

    order.forEach(target => {
        const tPos = new THREE.Vector3(...target.pos);
        const foundCubie = cubies.find(c => c.position.distanceTo(tPos) < 0.1);
        if(!foundCubie) { resultString += "?"; return; }

        const tNorm = new THREE.Vector3(...target.norm);
        const quat = new THREE.Quaternion().setFromEuler(foundCubie.rotation);
        quat.invert(); 
        const localDir = tNorm.applyQuaternion(quat);

        let stickerColor = "?";
        foundCubie.children.forEach(child => {
            const childPos = child.position.clone().normalize();
            if (childPos.dot(localDir) > 0.9) {
                const hex = child.material.color.getHex();
                stickerColor = hexToChar[hex] || "?";
            }
        });
        resultString += stickerColor;
    });
    return resultString;
}

const charToHex = {
    'W': colorsConfig.U.hex, 'Y': colorsConfig.D.hex, 'R': colorsConfig.R.hex, 'U': colorsConfig.U.hex, 'D': colorsConfig.D.hex,
    'O': colorsConfig.L.hex, 'G': colorsConfig.F.hex, 'B': colorsConfig.B.hex, 'L': colorsConfig.L.hex, 'F': colorsConfig.F.hex
};

function paintCubeState(colorString) {
    const targetOrder = getScanOrder();
    if (colorString.length !== 54) { console.error("Invalid color string length"); return; }
    targetOrder.forEach((target, index) => {
        const colorChar = colorString[index];
        const newColorHex = charToHex[colorChar];
        if (newColorHex === undefined) return; 

        const tPos = new THREE.Vector3(...target.pos);
        const foundCubie = cubies.find(c => c.position.distanceTo(tPos) < 0.1);
        if (foundCubie) {
            const tNorm = new THREE.Vector3(...target.norm);
            const quat = new THREE.Quaternion().setFromEuler(foundCubie.rotation);
            quat.invert();
            const localDir = tNorm.applyQuaternion(quat);
            foundCubie.children.forEach(child => {
                const childPos = child.position.clone().normalize();
                if (childPos.dot(localDir) > 0.9) {
                    child.material.color.setHex(newColorHex);
                    child.material.emissive.setHex(newColorHex); 
                }
            });
        }
    });
}

function clearValidationUI() {
    if (validationTimeout) clearTimeout(validationTimeout);
    document.getElementById('btn-solve').disabled = false;
    scrambleLogHeader = ""; 
    document.getElementById('move-log').innerText = "";
}

function resetCubeState() {
    cubies.forEach(c => {
        scene.attach(c); 
        c.position.copy(c.userData.initialPos); 
        c.rotation.set(0,0,0); 
        cubeGroup.attach(c);
    });
    cubeGroup.quaternion.identity();
    camera.position.copy(HOME_POS);
    logicState.corners = Array.from({length: 8}, (_, i) => ({id: i, ori: 0}));
    logicState.edges = Array.from({length: 12}, (_, i) => ({id: i, ori: 0}));
    
    moveHistory = [];
    clearValidationUI();
    
    document.getElementById('moveCount').innerText = '0';
    document.getElementById('last-move-val').innerText = '-';
    document.getElementById('last-move-val').style.color = '#fff';
    
    const solvedColors = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
    paintCubeState(solvedColors);
    
    // Explicitly sync state
    setGlobalState(true);
}

document.getElementById('btn-reset').addEventListener('click', () => {
    if(isAnimating) return;
    resetCubeState();
});

// --- SCRAMBLE LOGIC ---
document.getElementById('btn-scramble').addEventListener('click', async () => {
    if(isAnimating) return;
    
    const btn = document.getElementById('btn-scramble');
    const originalText = btn.innerText;
    btn.innerText = "Generating...";
    
    resetCubeState();

    try {
        const res = await fetch('http://127.0.0.1:5002/scramble');
        const data = await res.json();
        
        if (data.error) {
            alert("Scramble Error: " + data.error);
            btn.innerText = originalText;
            return;
        }
        
        const scrambleMoves = data.scramble.split(' ');
        
        scrambleLogHeader = "SCRAMBLE:\n" + data.scramble + "\n\n";
        document.getElementById('move-log').innerText = scrambleLogHeader;

        btn.innerText = "Scrambling...";
        
        let i = 0;
        const oldSpeed = animationSpeed;
        animationSpeed = 0.08; 

        function playNextScrambleMove() {
            if (i >= scrambleMoves.length) {
                animationSpeed = oldSpeed;
                btn.innerText = originalText;
                
                scrambleLogHeader += "SOLUTION:\n";
                document.getElementById('move-log').innerText = scrambleLogHeader;
                
                moveHistory = [];
                document.getElementById('moveCount').innerText = "0";
                
                // FORCE RE-CHECK TO ENABLE BUTTON
                setGlobalState(checkIsSolved());
                return;
            }

            let moveStr = scrambleMoves[i];
            
            const displayEl = document.getElementById('last-move-val');
            displayEl.innerText = moveStr;
            const faceChar = moveStr[0];
            const faceHex = colorsConfig[faceChar].hex;
            displayEl.style.color = faceHex === 0xffffff ? '#ccc' : '#' + faceHex.toString(16).padStart(6,'0');

            let face = moveStr[0];
            let dir = 1;
            let count = 1;
            if (moveStr.includes("'")) dir = -1;
            if (moveStr.includes("2")) count = 2;

            i++;
            
            function doTurn(c) {
                turnFace(face, dir, true, false, () => {
                    if (c > 1) doTurn(c - 1);
                    else playNextScrambleMove();
                }, false);
            }
            doTurn(count);
        }
        
        playNextScrambleMove();

    } catch (e) {
        console.error(e);
        alert("Server connection failed.");
        btn.innerText = originalText;
    }
});

// --- SOLVE LOGIC ---
function invertMove(move) {
    if (move.includes("'")) return move.replace("'", "");
    if (move.includes("2")) return move;
    return move + "'";
}

function generateScrambleFromSolution(solution) {
    const moves = solution.trim().split(/\s+/);
    const inverted = moves.reverse().map(invertMove);
    return inverted.join(" ");
}

async function tryGenerateScramble() {
    const visualState = scanVisualCube();
    const logEl = document.getElementById('move-log');
    const btnSolve = document.getElementById('btn-solve');
    
    if (validationTimeout) clearTimeout(validationTimeout);

    const solveRes = await fetch('http://127.0.0.1:5002/solve', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ cubeString: visualState })
    });
    
    const solveData = await solveRes.json();
    
    if (solveData.solution) {
        const scramble = generateScrambleFromSolution(solveData.solution);
        scrambleLogHeader = "SCRAMBLE:\n" + scramble + "\n\nSOLUTION:\n";
        logEl.innerText = scrambleLogHeader;
        
        // Final Sync
        const isSolved = checkIsSolved();
        setGlobalState(isSolved);
    } else {
        logEl.innerHTML = `<span class="msg-error">INVALID SCAN:</span> ${solveData.error || "Unknown Error"}<br>Fix stickers to enable.`;
        btnSolve.disabled = true;
    }
}

document.getElementById('btn-webcam').addEventListener('click', async () => {
    if(isAnimating) return;
    const btn = document.getElementById('btn-webcam');
    const originalText = btn.innerText;
    btn.innerText = "Check App...";
    
    clearValidationUI();
    cubies.forEach(c => { 
        c.position.copy(c.userData.initialPos); 
        c.rotation.set(0,0,0); 
    });
    cubeGroup.quaternion.identity();
    camera.position.copy(HOME_POS);

    try {
        const res = await fetch('http://127.0.0.1:5002/scan_cube', { method: 'POST' });
        const data = await res.json();
        if (data.error) { alert("Scan Error: " + data.error); btn.innerText = originalText; return; }
        
        paintCubeState(data.colorString);
        await tryGenerateScramble(); 

        btn.innerText = "Done";
        setTimeout(() => btn.innerText = originalText, 2000);
    } catch (e) {
        console.error(e);
        alert("Connection failed. Is server.py running?");
        btn.innerText = originalText;
    }
});

window.addEventListener('keydown', (e) => {
    if(isAnimating) return;
    const k = e.key.toUpperCase();
    const map = {'U':'U', 'D':'D', 'L':'L', 'R':'R', 'F':'F', 'B':'B'};
    if(map[k]) turnFace(map[k], e.shiftKey ? -1 : 1, false, true);
});

document.getElementById('btn-solve').addEventListener('click', async () => {
    if(isAnimating) return;
    const btn = document.getElementById('btn-solve');
    const originalText = btn.innerText;
    
    btn.innerText = "Scanning...";
    const cubeStr = scanVisualCube();
    
    try {
        btn.innerText = "Thinking...";
        const res = await fetch('http://127.0.0.1:5002/solve', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ cubeString: cubeStr })
        });
        
        const data = await res.json();
        if(data.error) {
            alert("Solver Error: " + data.error);
            btn.innerText = originalText;
            return;
        }

        btn.innerText = "Playing...";
        const moves = data.solution.split(' ');
        
        let i = 0;
        const oldSpeed = animationSpeed;
        animationSpeed = 0.1; 

        function doTurn(face, dir, count, callback) {
            turnFace(face, dir, true, true, () => {
                if (count > 1) {
                    setTimeout(() => doTurn(face, dir, count - 1, callback), 50); 
                } else {
                    callback();
                }
            });
        }

        function playNextSolveMove() {
            if (i >= moves.length) {
                animationSpeed = oldSpeed;
                btn.innerText = originalText;
                if(validationTimeout) clearTimeout(validationTimeout);
                return;
            }
            
            let move = moves[i];
            if(!move) { i++; playNextSolveMove(); return; }

            let face = move[0];
            let dir = 1;
            let count = 1;
            if (move.includes("'")) dir = -1;
            if (move.includes("2")) count = 2;

            i++;
            doTurn(face, dir, count, playNextSolveMove);
        }
        playNextSolveMove();

    } catch(e) {
        console.error(e);
        alert("Connection error.");
        btn.innerText = originalText;
    }
});

// STARTUP: Ensure button is greyed out on load
resetCubeState();