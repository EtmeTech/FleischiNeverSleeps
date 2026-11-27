import { milanMode } from './MilanModeManager.js';
import * as THREE from 'three';
if (typeof window !== 'undefined') { window.THREE = THREE; }
import { FleischiMonster } from './FleischiMonster.js';

export class WhisperLibraryManager {
    constructor(scene, camera, player, audio, physics, onVictoryCallback, onCaughtCallback) {
    if (typeof window !== 'undefined') { setTimeout(() => window.StickerSystem && window.StickerSystem.notifyLevelActive('bibliothek', this), 200); }
        this.scene = scene;
        this.camera = camera;
        this.player = player;
        this.audio = audio;
        this.physics = physics;
        this.onVictoryCallback = onVictoryCallback;
        this.onCaughtCallback = onCaughtCallback;

        this.group = new THREE.Group();
        this.scene.add(this.group);

        // DEUTLICH GRÖSSERE BIBLIOTHEK: 12 Spalten x 16 Reihen (40.8m x 54.4m) mit 5 Sektoren & 5 Geheimgängen!
        this.cols = 12;
        this.rows = 16;
        this.cellSize = 3.4;
        this.shelfHeight = 5.4;
        this.originX = -(this.cols * this.cellSize) / 2; // -20.4m bis +20.4m
        this.originZ = 0.0;                              // 0.0m bis -54.4m

        this.isEnteringWalk = true;
        this.enterWalkProgress = 0;
        this.entranceDoorClosing = false;
        this.entranceDoorAngle = Math.PI * 0.58;
        this.hasWalkedInside = false;

        this.staticWalls = [];
        this.secretBookcases = [];
        this.sconceLevers = [];
        this.sconceHitMeshes = [];
        this.glassPatches = [];
        this.candleFlames = [];
        this.floatingCursedBooks = [];
        this.libraryFleischis = [];

        this.glassSoundCooldown = 0;
        this.spawnGraceTimer = 2.0;
        this.time = 0;

        this.lastCheckpointPos = new THREE.Vector3(this.cellCenterX(5), 0.0, this.cellCenterZ(0));
        this.exitPortalPos = null;

        this.minimapContainer = document.getElementById('minimap-container');
        this.minimapHeader = document.getElementById('minimap-header');
        this.minimapLegend = document.getElementById('minimap-legend');
        this.minimapCanvas = document.getElementById('minimap-canvas');
        this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

        this.initMaterials();
        this.buildWhisperLibrary();
    }

    gridVertexX(gx) {
        return this.originX + gx * this.cellSize;
    }

    gridVertexZ(gz) {
        return this.originZ - gz * this.cellSize;
    }

    cellCenterX(cx) {
        return this.originX + (cx + 0.5) * this.cellSize;
    }

    cellCenterZ(cz) {
        return this.originZ - (cz + 0.5) * this.cellSize;
    }

    initMaterials() {
        const bookCanvas = document.createElement('canvas');
        bookCanvas.width = 1024;
        bookCanvas.height = 1024;
        const bctx = bookCanvas.getContext('2d');

        bctx.fillStyle = '#0a0403';
        bctx.fillRect(0, 0, 1024, 1024);

        const numShelves = 6;
        const shelfH = Math.floor(1024 / numShelves);
        const bookColors = [
            '#3d110e', '#1b2e1e', '#182338', '#422a14',
            '#2e152b', '#4d1914', '#261c14', '#162929', '#382c1e'
        ];

        for (let s = 0; s < numShelves; s++) {
            const topY = s * shelfH;
            const shelfBoardY = topY + shelfH - 22;

            const backGrad = bctx.createLinearGradient(0, topY, 0, shelfBoardY);
            backGrad.addColorStop(0, '#040101');
            backGrad.addColorStop(0.25, '#140905');
            backGrad.addColorStop(1, '#070201');
            bctx.fillStyle = backGrad;
            bctx.fillRect(16, topY + 6, 992, shelfH - 28);

            let x = 20;
            while (x < 995) {
                const bw = Math.floor(Math.random() * 22) + 18;
                if (x + bw > 1002) break;
                const bh = Math.floor(Math.random() * 26) + (shelfH - 58);
                const by = shelfBoardY - bh;

                const baseColor = bookColors[Math.floor(Math.random() * bookColors.length)];
                bctx.fillStyle = baseColor;
                bctx.fillRect(x, by, bw - 2, bh);

                const spineGrad = bctx.createLinearGradient(x, 0, x + bw - 2, 0);
                spineGrad.addColorStop(0, 'rgba(0,0,0,0.6)');
                spineGrad.addColorStop(0.35, 'rgba(255,220,180,0.12)');
                spineGrad.addColorStop(0.7, 'rgba(0,0,0,0.15)');
                spineGrad.addColorStop(1, 'rgba(0,0,0,0.7)');
                bctx.fillStyle = spineGrad;
                bctx.fillRect(x, by, bw - 2, bh);

                bctx.fillStyle = 'rgba(212, 175, 55, 0.75)';
                bctx.fillRect(x + 3, by + 14, bw - 8, 3);
                bctx.fillRect(x + 3, by + bh - 18, bw - 8, 3);

                x += bw;
            }

            const topShadow = bctx.createLinearGradient(0, topY, 0, topY + 28);
            topShadow.addColorStop(0, 'rgba(0,0,0,0.92)');
            topShadow.addColorStop(1, 'rgba(0,0,0,0.0)');
            bctx.fillStyle = topShadow;
            bctx.fillRect(16, topY, 992, 28);

            bctx.fillStyle = '#281309';
            bctx.fillRect(0, shelfBoardY, 1024, 22);
            bctx.fillStyle = '#422010';
            bctx.fillRect(0, shelfBoardY + 2, 1024, 5);
            bctx.fillStyle = '#100603';
            bctx.fillRect(0, shelfBoardY + 18, 1024, 4);
        }

        bctx.fillStyle = '#210e06';
        bctx.fillRect(0, 0, 18, 1024);
        bctx.fillRect(1006, 0, 18, 1024);

        const bookTex = new THREE.CanvasTexture(bookCanvas);
        bookTex.colorSpace = THREE.SRGBColorSpace;
        bookTex.wrapS = THREE.RepeatWrapping;
        bookTex.wrapT = THREE.RepeatWrapping;

        const faceImg = new Image();
        faceImg.src = "assets/textures/fleischi_face.png";
        faceImg.onload = () => {
            for (let s = 0; s < numShelves; s++) {
                const shelfBoardY = (s + 1) * shelfH - 22;
                let bxPos = 22;
                while (bxPos < 985) {
                    const iconW = 20;
                    const iconH = 26;
                    const iconX = bxPos + 2;
                    const iconY = shelfBoardY - 78;

                    bctx.fillStyle = "rgba(212, 175, 55, 0.85)";
                    bctx.fillRect(iconX - 1, iconY - 1, iconW + 2, iconH + 2);
                    bctx.drawImage(faceImg, iconX, iconY, iconW, iconH);

                    bctx.fillStyle = "rgba(0, 0, 0, 0.25)";
                    bctx.fillRect(iconX, iconY, 3, iconH);
                    bctx.fillRect(iconX + iconW - 3, iconY, 3, iconH);

                    bxPos += 28;
                }
            }
            bookTex.needsUpdate = true;
        };

        this.bookshelfMat = new THREE.MeshStandardMaterial({
            map: bookTex,
            bumpMap: bookTex,
            bumpScale: 0.035,
            roughness: 0.68,
            metalness: 0.08
        });

        this.secretShelfMat = new THREE.MeshStandardMaterial({
            map: bookTex,
            bumpMap: bookTex,
            bumpScale: 0.035,
            color: 0xffd2bb,
            roughness: 0.58,
            metalness: 0.12
        });

        // Hochdetaillierte dunkle Eichenholz-Textur für 3D-Regalbretter, Pfeiler & Kassettendecke
        const woodCanvas = document.createElement('canvas');
        woodCanvas.width = 512;
        woodCanvas.height = 512;
        const wctx = woodCanvas.getContext('2d');
        wctx.fillStyle = '#241208';
        wctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 420; i++) {
            const x = Math.random() * 512;
            const w = 1.5 + Math.random() * 4;
            wctx.fillStyle = i % 2 === 0 ? 'rgba(8, 3, 1, 0.34)' : 'rgba(130, 74, 34, 0.14)';
            wctx.fillRect(x, 0, w, 512);
        }
        wctx.strokeStyle = '#3d2010';
        wctx.lineWidth = 10;
        wctx.strokeRect(14, 14, 484, 484);
        wctx.strokeStyle = '#0e0602';
        wctx.lineWidth = 5;
        wctx.strokeRect(28, 28, 456, 456);
        const woodTex = new THREE.CanvasTexture(woodCanvas);
        woodTex.colorSpace = THREE.SRGBColorSpace;
        this.pillarWoodMat = new THREE.MeshStandardMaterial({
            map: woodTex,
            bumpMap: woodTex,
            bumpScale: 0.026,
            roughness: 0.56,
            metalness: 0.08
        });

        // Separates dunkles Regal-Holzmaterial (horizontale Maserung)
        const shelfCanvas = document.createElement('canvas');
        shelfCanvas.width = 512;
        shelfCanvas.height = 256;
        const shctx = shelfCanvas.getContext('2d');
        shctx.fillStyle = '#2b160a';
        shctx.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 240; i++) {
            shctx.fillStyle = i % 2 === 0 ? 'rgba(10, 4, 1, 0.32)' : 'rgba(145, 86, 40, 0.14)';
            shctx.fillRect(0, Math.random() * 256, 512, 2 + Math.random() * 4);
        }
        shctx.strokeStyle = '#120803';
        shctx.lineWidth = 6;
        shctx.strokeRect(3, 3, 506, 250);
        const shelfTex = new THREE.CanvasTexture(shelfCanvas);
        shelfTex.colorSpace = THREE.SRGBColorSpace;
        this.shelfWoodMat = new THREE.MeshStandardMaterial({
            map: shelfTex,
            bumpMap: shelfTex,
            bumpScale: 0.024,
            roughness: 0.58,
            metalness: 0.08
        });

        // 3D-Buch-Einband-Material (wird per InstancedMesh-InstanceColor pro Buch variiert!)
        const spineCanvas = document.createElement('canvas');
        spineCanvas.width = 256;
        spineCanvas.height = 512;
        const spctx = spineCanvas.getContext('2d');
        spctx.fillStyle = '#d8cfc0';
        spctx.fillRect(0, 0, 256, 512);
        // Ledernarbung
        for (let i = 0; i < 500; i++) {
            spctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.06)';
            spctx.fillRect(Math.random() * 256, Math.random() * 512, 4, 4);
        }
        // Klassische Buchrücken-Bünde & Bibliothek-Signaturschild unten!
        spctx.fillStyle = 'rgba(218, 180, 72, 0.72)';
        spctx.fillRect(10, 54, 236, 12);
        spctx.fillRect(10, 82, 236, 8);
        spctx.fillRect(10, 395, 236, 10);
        // Schulbibliothek-Signatur-Etikett unten am Buchrücken
        spctx.fillStyle = '#e5dcc6';
        spctx.fillRect(42, 424, 172, 54);
        spctx.fillStyle = '#1d1a16';
        spctx.fillRect(58, 438, 140, 8);
        spctx.fillRect(72, 456, 112, 7);
        const spineTex = new THREE.CanvasTexture(spineCanvas);
        spineTex.colorSpace = THREE.SRGBColorSpace;
        this.book3DMat = new THREE.MeshStandardMaterial({
            map: spineTex,
            bumpMap: spineTex,
            bumpScale: 0.022,
            roughness: 0.58,
            metalness: 0.10
        });

        // Pergament-/Buchseiten-Textur für die vertieften Papierblöcke innerhalb der Hardcover-Deckel
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = 128;
        pageCanvas.height = 256;
        const pctx2 = pageCanvas.getContext('2d');
        pctx2.fillStyle = '#ddd2b8';
        pctx2.fillRect(0, 0, 128, 256);
        for (let x = 0; x < 128; x += 4) {
            pctx2.fillStyle = x % 8 === 0 ? 'rgba(95, 75, 48, 0.28)' : 'rgba(255, 250, 235, 0.22)';
            pctx2.fillRect(x, 0, 2, 256);
        }
        for (let y = 0; y < 256; y += 3) {
            pctx2.fillStyle = 'rgba(70, 52, 30, 0.09)';
            pctx2.fillRect(0, y, 128, 1);
        }
        const pageTex = new THREE.CanvasTexture(pageCanvas);
        pageTex.colorSpace = THREE.SRGBColorSpace;
        this.bookPagesMat = new THREE.MeshStandardMaterial({
            map: pageTex,
            bumpMap: pageTex,
            bumpScale: 0.012,
            roughness: 0.88,
            metalness: 0.02
        });

        // Hochauflösender alter Schulbibliotheks-Fischgrätparkett-Boden (1024x1024 mit Zetteln & Staub)
        const floorCanvas = document.createElement('canvas');
        floorCanvas.width = 1024;
        floorCanvas.height = 1024;
        const fctx = floorCanvas.getContext('2d');
        fctx.fillStyle = '#150c07';
        fctx.fillRect(0, 0, 1024, 1024);
        for (let y = 0; y < 1024; y += 32) {
            const off = ((y / 32) % 2) * 64;
            for (let x = -64; x < 1024; x += 128) {
                const s = 22 + Math.floor(Math.random() * 14);
                fctx.fillStyle = `rgb(${s + 15}, ${Math.floor(s * 0.65) + 4}, ${Math.floor(s * 0.35)})`;
                fctx.fillRect(x + off + 2, y + 2, 124, 28);
                fctx.fillStyle = 'rgba(6, 2, 1, 0.32)';
                fctx.fillRect(x + off + 3, y + 10, 122, 2);
                fctx.fillStyle = 'rgba(180, 128, 74, 0.08)';
                fctx.fillRect(x + off + 3, y + 20, 122, 2);
            }
        }
        // Verstreute, alte Staub- & Tintenflecken + vergilbter Zettel
        for (let i = 0; i < 65; i++) {
            const gx = Math.random() * 1024;
            const gy = Math.random() * 1024;
            const gr = 20 + Math.random() * 75;
            const g = fctx.createRadialGradient(gx, gy, 3, gx, gy, gr);
            g.addColorStop(0, i % 5 === 0 ? 'rgba(16, 22, 34, 0.45)' : 'rgba(6, 3, 2, 0.52)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            fctx.fillStyle = g;
            fctx.beginPath();
            fctx.arc(gx, gy, gr, 0, Math.PI * 2);
            fctx.fill();
        }
        const floorTex = new THREE.CanvasTexture(floorCanvas);
        floorTex.colorSpace = THREE.SRGBColorSpace;
        floorTex.wrapS = THREE.RepeatWrapping;
        floorTex.wrapT = THREE.RepeatWrapping;
        floorTex.repeat.set(16, 22);
        this.floorMat = new THREE.MeshStandardMaterial({
            map: floorTex,
            bumpMap: floorTex,
            bumpScale: 0.032,
            roughness: 0.58,
            metalness: 0.08
        });

        // Kassetten-Bibliotheksdecke mit dunklem Stuck & Staub
        const ceilCanvas = document.createElement('canvas');
        ceilCanvas.width = 512;
        ceilCanvas.height = 512;
        const cctx = ceilCanvas.getContext('2d');
        cctx.fillStyle = '#0c0604';
        cctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 256) {
            for (let x = 0; x < 512; x += 256) {
                cctx.fillStyle = '#170c07';
                cctx.fillRect(x + 12, y + 12, 232, 232);
                cctx.strokeStyle = '#331b0d';
                cctx.lineWidth = 10;
                cctx.strokeRect(x + 14, y + 14, 228, 228);
                cctx.strokeStyle = '#070301';
                cctx.lineWidth = 5;
                cctx.strokeRect(x + 30, y + 30, 196, 196);
            }
        }
        const ceilTex = new THREE.CanvasTexture(ceilCanvas);
        ceilTex.colorSpace = THREE.SRGBColorSpace;
        ceilTex.wrapS = THREE.RepeatWrapping;
        ceilTex.wrapT = THREE.RepeatWrapping;
        ceilTex.repeat.set(12, 16);
        this.ceilingMat = new THREE.MeshStandardMaterial({
            map: ceilTex,
            bumpMap: ceilTex,
            bumpScale: 0.028,
            roughness: 0.84
        });

        // Realistisches klares & dunkelgrünes Flaschenglas (ohne blaues Neon-Leuchten!)
        this.glassMat = new THREE.MeshStandardMaterial({
            color: 0xc2cfc6,
            emissive: 0x0b100d,
            roughness: 0.08,
            metalness: 0.72,
            transparent: true,
            opacity: 0.78,
            side: THREE.DoubleSide
        });

        this.bottleGlassMat = new THREE.MeshStandardMaterial({
            color: 0x264a2e,
            emissive: 0x051008,
            roughness: 0.10,
            metalness: 0.58,
            transparent: true,
            opacity: 0.88,
            side: THREE.DoubleSide
        });

        this.amberGlassMat = new THREE.MeshStandardMaterial({
            color: 0x6b3a16,
            emissive: 0x100702,
            roughness: 0.12,
            metalness: 0.52,
            transparent: true,
            opacity: 0.86,
            side: THREE.DoubleSide
        });

        // Organische dunkle Wein-/Tinten-Pfütze statt greller blauer Strahlen-Scheibe
        const puddleCanvas = document.createElement('canvas');
        puddleCanvas.width = 256;
        puddleCanvas.height = 256;
        const pctx = puddleCanvas.getContext('2d');
        for (let b = 0; b < 9; b++) {
            const ang = (b / 9) * Math.PI * 2 + Math.random() * 0.4;
            const d = b === 0 ? 0 : 20 + Math.random() * 42;
            const r = b === 0 ? 78 : 26 + Math.random() * 44;
            const cx = 128 + Math.cos(ang) * d;
            const cy = 128 + Math.sin(ang) * d;
            const g = pctx.createRadialGradient(cx, cy, 4, cx, cy, r);
            g.addColorStop(0.0, 'rgba(26, 6, 6, 0.78)');
            g.addColorStop(0.6, 'rgba(18, 5, 5, 0.48)');
            g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
            pctx.fillStyle = g;
            pctx.beginPath();
            pctx.arc(cx, cy, r, 0, Math.PI * 2);
            pctx.fill();
        }
        const puddleTex = new THREE.CanvasTexture(puddleCanvas);
        this.circularSpillMat = new THREE.MeshStandardMaterial({
            map: puddleTex,
            transparent: true,
            roughness: 0.12,
            metalness: 0.25,
            depthWrite: false
        });

        const webCanvas = document.createElement('canvas');
        webCanvas.width = 512;
        webCanvas.height = 512;
        const wbCtx = webCanvas.getContext('2d');
        wbCtx.strokeStyle = 'rgba(220, 220, 230, 0.38)';
        wbCtx.lineWidth = 1.8;
        for (let i = 0; i <= 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            wbCtx.beginPath();
            wbCtx.moveTo(256, 256);
            wbCtx.lineTo(256 + Math.cos(ang) * 250, 256 + Math.sin(ang) * 250);
            wbCtx.stroke();
        }
        for (let r = 28; r < 250; r += 28) {
            wbCtx.beginPath();
            wbCtx.arc(256, 256, r, 0, Math.PI * 2);
            wbCtx.stroke();
        }
        const webTex = new THREE.CanvasTexture(webCanvas);
        this.cobwebMat = new THREE.MeshBasicMaterial({
            map: webTex,
            transparent: true,
            alphaTest: 0.04,
            side: THREE.DoubleSide,
            depthWrite: false
        });

        this.brassMat = new THREE.MeshStandardMaterial({
            color: 0xd4af37,
            emissive: 0x332200,
            roughness: 0.25,
            metalness: 0.88
        });

        this.darkIronMat = new THREE.MeshStandardMaterial({
            color: 0x1c1c20,
            roughness: 0.45,
            metalness: 0.8
        });
    }

    edgeKey(c1, r1, c2, r2) {
        if (c1 < c2 || (c1 === c2 && r1 < r2)) {
            return `${c1},${r1}-${c2},${r2}`;
        }
        return `${c2},${r2}-${c1},${r1}`;
    }

    addPathChain(edgeSet, cells) {
        for (let i = 0; i < cells.length - 1; i++) {
            const [c1, r1] = cells[i];
            const [c2, r2] = cells[i + 1];
            edgeSet.add(this.edgeKey(c1, r1, c2, r2));
        }
    }

    buildWhisperLibrary() {
        const minX = this.originX - 0.3;
        const maxX = -this.originX + 0.3;
        const minZ = this.originZ - this.rows * this.cellSize - 0.3;
        const maxZ = this.originZ + 2.5;

        this.physics.setMode('library', { minX, maxX, minZ, maxZ });
        this.scene.fog = new THREE.FogExp2(0x070404, 0.056);

        if (this.minimapContainer) {
            this.minimapContainer.style.display = 'block';
        }
        if (this.minimapHeader) {
            this.minimapHeader.innerText = 'Bibliothek';
        }
        if (this.minimapLegend) {
            this.minimapLegend.innerHTML = `
        <span style="color:#ffaa00; display:inline-flex; align-items:center; gap:4px;"><svg width="10" height="10"><rect width="10" height="10" fill="#ffaa00"/></svg>Geheimwand</span>
        <span style="color:#66ccff; display:inline-flex; align-items:center; gap:4px;"><svg width="10" height="10"><circle cx="5" cy="5" r="5" fill="#66ccff"/></svg>Scherben</span>
        <span style="color:#ff3333; display:inline-flex; align-items:center; gap:4px;"><svg width="10" height="10"><circle cx="5" cy="5" r="5" fill="#ff3333"/></svg>Fleischi</span>
    `;
        }

        const startX = this.cellCenterX(5);
        this.player.groundY = 0.0;
        this.player.footY = 0.0;
        this.player.waterPenalty = 1.0;
        this.player.position.set(startX, 1.6, 1.8);
        this.camera.position.set(startX, 1.6, 1.8);

        const ambLight = new THREE.AmbientLight(0x281a14, 0.50);
        this.group.add(ambLight);

        this.playerLight = new THREE.PointLight(0xff9944, 1.8, 12.0);
        this.group.add(this.playerLight);

        const totalW = this.cols * this.cellSize;
        const totalD = this.rows * this.cellSize;
        const centerZ = -totalD / 2;

        const floor = new THREE.Mesh(new THREE.PlaneGeometry(totalW + 4, totalD + 6), this.floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(0, 0.0, centerZ);
        this.group.add(floor);
        this.physics.addRamp(minX - 2, maxX + 2, minZ - 2, maxZ + 2, 0.0, 0.0, 'z');

        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(totalW + 4, totalD + 6), this.ceilingMat);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.set(0, this.shelfHeight, centerZ);
        this.group.add(ceiling);

        const openEdges = new Set();

        // Sektor 1 (Reihen 0..3):
        this.addPathChain(openEdges, [[5,0], [4,0], [3,0], [2,0], [1,0], [0,0], [0,1], [0,2], [1,2], [2,2], [3,2], [4,2], [5,2], [5,1], [5,0]]);
        this.addPathChain(openEdges, [[2,0], [2,1], [3,1], [4,1]]);
        this.addPathChain(openEdges, [[5,1], [6,1], [7,1], [7,0], [8,0], [9,0], [10,0], [11,0], [11,1], [11,2], [10,2], [9,2], [8,2], [7,2], [6,2], [5,2]]);
        this.addPathChain(openEdges, [[9,0], [9,1], [10,1]]);

        // Sektor 2 (Reihen 3..6):
        this.addPathChain(openEdges, [[9,3], [10,3], [11,3], [11,4], [11,5], [10,5], [9,5], [8,5], [8,4], [9,4], [9,3]]);
        this.addPathChain(openEdges, [[8,4], [7,4], [6,4], [6,3], [5,3], [4,3], [4,4], [5,4], [5,5], [6,5], [7,5], [8,5]]);
        this.addPathChain(openEdges, [[4,4], [3,4], [2,4], [2,3], [1,3], [0,3], [0,4], [0,5], [1,5], [2,5], [3,5], [4,5], [4,4]]);
        this.addPathChain(openEdges, [[1,3], [1,4], [2,4]]);

        // Sektor 3 (Reihen 6..9):
        this.addPathChain(openEdges, [[2,6], [1,6], [0,6], [0,7], [0,8], [1,8], [2,8], [3,8], [3,7], [2,7], [2,6]]);
        this.addPathChain(openEdges, [[3,7], [4,7], [4,6], [5,6], [6,6], [6,7], [5,7], [5,8], [4,8], [3,8]]);
        this.addPathChain(openEdges, [[6,7], [7,7], [7,6], [8,6], [9,6], [10,6], [11,6], [11,7], [11,8], [10,8], [9,8], [8,8], [7,8], [7,7]]);
        this.addPathChain(openEdges, [[9,6], [9,7], [10,7]]);

        // Sektor 4 (Reihen 9..12):
        this.addPathChain(openEdges, [[8,9], [9,9], [10,9], [11,9], [11,10], [11,11], [10,11], [9,11], [8,11], [8,10], [8,9]]);
        this.addPathChain(openEdges, [[8,10], [7,10], [6,10], [6,9], [5,9], [4,9], [4,10], [5,10], [5,11], [6,11], [7,11], [8,11]]);
        this.addPathChain(openEdges, [[4,10], [3,10], [2,10], [2,9], [1,9], [0,9], [0,10], [0,11], [1,11], [2,11], [3,11], [4,11], [4,10]]);
        this.addPathChain(openEdges, [[9,10], [10,10], [10,11]]);

        // Sektor 5 (Reihen 12..15):
        this.addPathChain(openEdges, [[3,12], [2,12], [1,12], [0,12], [0,13], [0,14], [0,15], [1,15], [2,15], [3,15], [3,14], [3,13], [3,12]]);
        this.addPathChain(openEdges, [[1,13], [2,13], [2,14], [1,14], [1,13]]);
        this.addPathChain(openEdges, [[3,14], [4,14], [4,13], [4,12], [5,12], [6,12], [6,13], [6,14], [6,15], [5,15], [4,15], [4,14]]);
        this.addPathChain(openEdges, [[6,13], [7,13], [7,12], [8,12], [9,12], [10,12], [11,12], [11,13], [11,14], [11,15], [10,15], [9,15], [8,15], [7,15], [7,14], [7,13]]);
        this.addPathChain(openEdges, [[8,13], [9,13], [10,13], [10,14], [9,14], [8,14], [8,13]]);
        this.addPathChain(openEdges, [[9,14], [9,15]]);

        const secretDoorMap = new Map();
        secretDoorMap.set(this.edgeKey(9, 2, 9, 3), { id: 1, slideAxis: 'x', slideDist: -2.75 });
        secretDoorMap.set(this.edgeKey(2, 5, 2, 6), { id: 2, slideAxis: 'x', slideDist: 2.75 });
        secretDoorMap.set(this.edgeKey(8, 8, 8, 9), { id: 3, slideAxis: 'x', slideDist: -2.75 });
        secretDoorMap.set(this.edgeKey(3, 11, 3, 12), { id: 4, slideAxis: 'x', slideDist: 2.75 });

        this.buildNonOverlappingBookshelfMaze(openEdges, secretDoorMap);
        this.buildEntranceDoorway(startX);
        this.buildSecretExitBookcase(this.cellCenterX(9), this.gridVertexZ(16));

        this.addSecretWallChandelierAndSconce(
            this.gridVertexX(10), this.gridVertexZ(3) + 0.29,
            this.cellCenterX(9), this.gridVertexZ(3) + 1.15,
            0, 1, "GEHEIMGANG 1/5 GEÖFFNET!"
        );
        this.addSecretWallChandelierAndSconce(
            this.gridVertexX(2), this.gridVertexZ(6) + 0.29,
            this.cellCenterX(2), this.gridVertexZ(6) + 1.15,
            0, 2, "GEHEIMGANG 2/5 GEÖFFNET!"
        );
        this.addSecretWallChandelierAndSconce(
            this.gridVertexX(9), this.gridVertexZ(9) + 0.29,
            this.cellCenterX(8), this.gridVertexZ(9) + 1.15,
            0, 3, "GEHEIMGANG 3/5 GEÖFFNET!"
        );
        this.addSecretWallChandelierAndSconce(
            this.gridVertexX(3), this.gridVertexZ(12) + 0.29,
            this.cellCenterX(3), this.gridVertexZ(12) + 1.15,
            0, 4, "GEHEIMGANG 4/5 GEÖFFNET!"
        );
        this.addSecretWallChandelierAndSconce(
            this.gridVertexX(10), this.gridVertexZ(16) + 0.29,
            this.cellCenterX(9), this.gridVertexZ(16) + 1.15,
            0, 5, "DAS FINALE AUSGANGS-REGAL 5/5 IST OFFEN!"
        );

        const shardCells = [
            [2, 0], [0, 2], [7, 1], [10, 2],
            [10, 4], [6, 4], [4, 4], [1, 5],
            [1, 7], [4, 7], [9, 6], [10, 8],
            [10, 10], [6, 10], [2, 10], [1, 11],
            [1, 14], [5, 13], [8, 13], [10, 14]
        ];
        for (const [scx, scz] of shardCells) {
            this.addCircularBottleShardField(this.cellCenterX(scx), this.cellCenterZ(scz));
        }

        this.buildLibraryCobwebsAndCursedBooks();
        this.spawnWhisperFleischis();
    }

    // ECHTE 3D-DURCHSICHTS-BÜCHERREGALE VIA INSTANCEDMESH (Unterschiedliche Buchhöhen, Lücken zum Durchschauen!)
    buildNonOverlappingBookshelfMaze(openEdges, secretDoorMap) {
        const H = this.shelfHeight;
        const pillarSize = 0.56;
        const wallLen = this.cellSize - pillarSize;
        const wallThick = 0.50;

        // Deterministischer RNG für reproduzierbare, natürlich wirkende Buchlücken
        let seed = 47119;
        const rand = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };

        const pillarPositions = [];
        for (let gx = 0; gx <= this.cols; gx++) {
            for (let gz = 0; gz <= this.rows; gz++) {
                const px = this.gridVertexX(gx);
                const pz = this.gridVertexZ(gz);
                pillarPositions.push([px, pz]);
                this.physics.addObstacle(px - pillarSize / 2, px + pillarSize / 2, pz - pillarSize / 2, pz + pillarSize / 2, -1, H + 1);
            }
        }

        // Profilierte 3D-Holzpfeiler (Schaft + Sockel + Kapitell + Messing-Zierband) als InstancedMesh!
        const dummy = new THREE.Object3D();
        const pCount = pillarPositions.length;
        const pShaft = new THREE.InstancedMesh(new THREE.BoxGeometry(pillarSize, H, pillarSize), this.pillarWoodMat, pCount);
        const pBase = new THREE.InstancedMesh(new THREE.BoxGeometry(pillarSize + 0.14, 0.34, pillarSize + 0.14), this.pillarWoodMat, pCount);
        const pCap = new THREE.InstancedMesh(new THREE.BoxGeometry(pillarSize + 0.18, 0.28, pillarSize + 0.18), this.pillarWoodMat, pCount);
        const pBrass = new THREE.InstancedMesh(new THREE.BoxGeometry(pillarSize + 0.08, 0.06, pillarSize + 0.08), this.brassMat, pCount);
        pillarPositions.forEach(([px, pz], i) => {
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.position.set(px, H / 2, pz); dummy.updateMatrix(); pShaft.setMatrixAt(i, dummy.matrix);
            dummy.position.set(px, 0.17, pz); dummy.updateMatrix(); pBase.setMatrixAt(i, dummy.matrix);
            dummy.position.set(px, H - 0.14, pz); dummy.updateMatrix(); pCap.setMatrixAt(i, dummy.matrix);
            dummy.position.set(px, H - 0.36, pz); dummy.updateMatrix(); pBrass.setMatrixAt(i, dummy.matrix);
        });
        this.group.add(pShaft, pBase, pCap, pBrass);

        // 3D-Deckenbalken entlang aller Rasterlinien für echten Schulbibliothek-Gewölbe-Look
        const beamTransforms = [];
        const totalW = this.cols * this.cellSize;
        const totalD = this.rows * this.cellSize;
        for (let gx = 0; gx <= this.cols; gx += 2) {
            beamTransforms.push({ x: this.gridVertexX(gx), y: H - 0.12, z: -totalD / 2, sx: 0.28, sy: 0.24, sz: totalD });
        }
        for (let gz = 0; gz <= this.rows; gz += 2) {
            beamTransforms.push({ x: 0, y: H - 0.12, z: this.gridVertexZ(gz), sx: totalW, sy: 0.24, sz: 0.28 });
        }
        const beamInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.pillarWoodMat, beamTransforms.length);
        beamTransforms.forEach((b, i) => {
            dummy.position.set(b.x, b.y, b.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(b.sx, b.sy, b.sz);
            dummy.updateMatrix();
            beamInst.setMatrixAt(i, dummy.matrix);
        });
        this.group.add(beamInst);

        // Alle statischen Regale sammeln & als OFFENE 3D-Regalbretter + 3D-Bücher mit echten Durchblick-Lücken bauen!
        const shelfBoards = [];
        const outerBackPanels = [];
        const bookInstances = [];
        const bookPalette = [
            0x6a1d19, 0x26422c, 0x1f314d, 0x6b451e,
            0x4a2042, 0x7d2922, 0x3b2c1f, 0x1e4040,
            0x5c472e, 0x8a6532, 0x2f2521, 0x451818
        ];
        const shelfYs = [0.22, 1.04, 1.86, 2.68, 3.50, 4.32, 5.14]; // 6 offene Regalfächer übereinander!

        const collectBookshelf = (wx, wz, isHoriz, isOuter) => {
            const len = wallLen;
            const thick = wallThick;

            // Sockel & Krone + alle 7 Fachbretter
            for (let sIdx = 0; sIdx < shelfYs.length; sIdx++) {
                const sy = shelfYs[sIdx];
                const bh = (sIdx === 0) ? 0.22 : (sIdx === shelfYs.length - 1 ? 0.26 : 0.065);
                const yPos = (sIdx === 0) ? 0.11 : (sIdx === shelfYs.length - 1 ? H - 0.13 : sy);
                shelfBoards.push({
                    x: wx, y: yPos, z: wz,
                    sx: isHoriz ? len : thick,
                    sy: bh,
                    sz: isHoriz ? thick : len
                });
            }
            // Mittlere vertikale Trennwand (dünn) für echte Regal-Statik
            shelfBoards.push({
                x: wx, y: H / 2, z: wz,
                sx: isHoriz ? 0.06 : thick * 0.92,
                sy: H - 0.2,
                sz: isHoriz ? thick * 0.92 : 0.06
            });

            // Nur Außenwände bekommen eine geschlossene Holz-Rückwand — ALLE INNENREGALE SIND OFFEN & DURCHSCHAUBAR!
            if (isOuter) {
                outerBackPanels.push({
                    x: wx, y: H / 2, z: wz,
                    sx: isHoriz ? len : 0.06,
                    sy: H,
                    sz: isHoriz ? 0.06 : len
                });
            }

            // RANDVOLL GEPACKTE 3D-BÜCHERREIHEN (KEINE seitlichen Lücken — Durchblick NUR oben durch unterschiedliche Buchhöhen!)
            for (let f = 0; f < shelfYs.length - 1; f++) {
                const floorY = (f === 0) ? 0.22 : shelfYs[f] + 0.033;
                const maxSlotH = (shelfYs[f + 1] - floorY) - 0.04;
                const isEyeLevel = (f === 1 || f === 2);

                for (const half of [-1, 1]) {
                    const startOff = half === -1 ? (-len / 2 + 0.03) : 0.035;
                    const endOff = half === -1 ? -0.035 : (len / 2 - 0.03);
                    let cursor = startOff;

                    // Sanfte Höhen-Gruppen (z.B. mehrere kleinere Taschenbücher nebeneinander -> freier Spalt darüber!)
                    let groupRemaining = 0;
                    let groupShortMode = false;

                    while (cursor < endOff - 0.032) {
                        if (groupRemaining <= 0) {
                            groupRemaining = 2 + Math.floor(rand() * 5);
                            // Auf Augenhöhe öfter niedrigere Buchreihen, damit man oben drüber durchschauen kann!
                            groupShortMode = rand() < (isEyeLevel ? 0.52 : 0.36);
                        }
                        groupRemaining--;

                        const remaining = endOff - cursor;
                        let bw = 0.042 + rand() * 0.046;
                        if (remaining < bw + 0.035) {
                            bw = remaining; // Letztes Buch füllt bündig bis zur Regalwand!
                        }

                        // Stark variierende Höhen (niedrige Reihe: 38%-58%, hohe Reihe: 68%-92%)
                        const heightFactor = groupShortMode
                            ? (0.38 + rand() * 0.20)
                            : (0.68 + rand() * 0.24);
                        const bh = Math.min(maxSlotH * 0.93, Math.max(0.24, maxSlotH * heightFactor));
                        const bd = thick * (0.68 + rand() * 0.24);

                        const posAlong = cursor + bw / 2;
                        const depthJitter = (rand() - 0.5) * (thick - bd) * 0.55;

                        const bx = isHoriz ? (wx + posAlong) : (wx + depthJitter);
                        const bz = isHoriz ? (wz + depthJitter) : (wz + posAlong);

                        bookInstances.push({
                            x: bx,
                            y: floorY + bh / 2,
                            z: bz,
                            sx: bw,
                            sy: bh,
                            sz: bd,
                            rotX: 0,
                            rotY: isHoriz ? 0 : Math.PI / 2,
                            rotZ: 0,
                            color: bookPalette[Math.floor(rand() * bookPalette.length)]
                        });
                        cursor += bw + 0.0015;
                    }
                }
            }
        };

        for (let gz = 0; gz <= this.rows; gz++) {
            for (let cx = 0; cx < this.cols; cx++) {
                if (gz === 0 && cx === 5) continue;
                if (gz === this.rows && cx === 9) continue;

                const isOuter = (gz === 0 || gz === this.rows);
                const key = this.edgeKey(cx, gz - 1, cx, gz);
                const isOpen = !isOuter && openEdges.has(key);

                if (!isOpen) {
                    const wx = this.cellCenterX(cx);
                    const wz = this.gridVertexZ(gz);
                    const secretInfo = secretDoorMap.get(key);

                    if (secretInfo) {
                        this.createSlidingSecretBookcase(wx, wz, wallLen, H, wallThick, secretInfo);
                    } else {
                        collectBookshelf(wx, wz, true, isOuter);
                        this.registerStaticWall(wx, wz, wallLen, wallThick, H);
                    }
                }
            }
        }

        for (let gx = 0; gx <= this.cols; gx++) {
            for (let cz = 0; cz < this.rows; cz++) {
                const isOuter = (gx === 0 || gx === this.cols);
                const key = this.edgeKey(gx - 1, cz, gx, cz);
                const isOpen = !isOuter && openEdges.has(key);

                if (!isOpen) {
                    const wx = this.gridVertexX(gx);
                    const wz = this.cellCenterZ(cz);
                    const secretInfo = secretDoorMap.get(key);

                    if (secretInfo) {
                        this.createSlidingSecretBookcase(wx, wz, wallThick, H, wallLen, secretInfo);
                    } else {
                        collectBookshelf(wx, wz, false, isOuter);
                        this.registerStaticWall(wx, wz, wallThick, wallLen, H);
                    }
                }
            }
        }

        if (shelfBoards.length > 0) {
            const sbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.shelfWoodMat, shelfBoards.length);
            shelfBoards.forEach((b, i) => {
                dummy.position.set(b.x, b.y, b.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(b.sx, b.sy, b.sz);
                dummy.updateMatrix();
                sbInst.setMatrixAt(i, dummy.matrix);
            });
            this.group.add(sbInst);
        }

        if (outerBackPanels.length > 0) {
            const backInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.pillarWoodMat, outerBackPanels.length);
            outerBackPanels.forEach((b, i) => {
                dummy.position.set(b.x, b.y, b.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(b.sx, b.sy, b.sz);
                dummy.updateMatrix();
                backInst.setMatrixAt(i, dummy.matrix);
            });
            this.group.add(backInst);
        }

        // HOCHDETAILLIERTE 3D-HARDCOVER-BÜCHER: Gerundete Buchrücken + erhabene Bünde + vorstehende Deckel + vertiefter Seitenblock!
        if (bookInstances.length > 0) {
            if (!this._sculptedBookGeos) this._sculptedBookGeos = this.createSculptedBookGeometries();
            const { coverGeo, pagesGeo } = this._sculptedBookGeos;
            const coverInst = new THREE.InstancedMesh(coverGeo, this.book3DMat, bookInstances.length);
            const pagesInst = new THREE.InstancedMesh(pagesGeo, this.bookPagesMat, bookInstances.length);
            const tmpColor = new THREE.Color();

            bookInstances.forEach((bk, i) => {
                dummy.position.set(bk.x, bk.y, bk.z);
                dummy.rotation.order = 'YXZ';
                dummy.rotation.set(bk.rotX, bk.rotY, bk.rotZ);
                dummy.scale.set(bk.sx, bk.sy, bk.sz);
                dummy.updateMatrix();
                coverInst.setMatrixAt(i, dummy.matrix);
                pagesInst.setMatrixAt(i, dummy.matrix);
                tmpColor.setHex(bk.color);
                coverInst.setColorAt(i, tmpColor);
            });
            coverInst.instanceColor.needsUpdate = true;
            this.group.add(coverInst, pagesInst);
        }
    }

    // Erstellt hochdetaillierte, skulpturierte Einheits-Buchgeometrie (Hardcover mit gewölbtem Rücken, Bünden & Deckeln + vertieftem Papierblock)
    createSculptedBookGeometries() {
        const mergeGeos = (geos) => {
            let totalVerts = 0;
            const nonIndexed = geos.map(g => g.index ? g.toNonIndexed() : g);
            for (const g of nonIndexed) totalVerts += g.attributes.position.count;
            const pos = new Float32Array(totalVerts * 3);
            const norm = new Float32Array(totalVerts * 3);
            const uv = new Float32Array(totalVerts * 2);
            let offset = 0;
            for (const g of nonIndexed) {
                const c = g.attributes.position.count;
                pos.set(g.attributes.position.array, offset * 3);
                norm.set(g.attributes.normal.array, offset * 3);
                if (g.attributes.uv) uv.set(g.attributes.uv.array, offset * 2);
                offset += c;
            }
            const merged = new THREE.BufferGeometry();
            merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
            merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
            return merged;
        };

        const parts = [];
        // Linker & rechter vorstehender Hardcover-Buchdeckel (X = -0.44 und +0.44)
        const boardL = new THREE.BoxGeometry(0.14, 1.0, 0.96);
        boardL.translate(-0.43, 0, 0);
        const boardR = new THREE.BoxGeometry(0.14, 1.0, 0.96);
        boardR.translate(0.43, 0, 0);
        parts.push(boardL, boardR);

        // Gewölbter Buchrücken vorne (+Z) und hinten (-Z) damit offene Durchsichtsregale von beiden Gangseiten echt aussehen!
        const spineF = new THREE.CylinderGeometry(0.50, 0.50, 1.0, 10, 1, false, -Math.PI / 2, Math.PI);
        spineF.scale(1.0, 1.0, 0.24);
        spineF.translate(0, 0, 0.44);
        parts.push(spineF);

        const spineB = new THREE.CylinderGeometry(0.50, 0.50, 1.0, 10, 1, false, Math.PI / 2, Math.PI);
        spineB.scale(1.0, 1.0, 0.24);
        spineB.translate(0, 0, -0.44);
        parts.push(spineB);

        // 4 erhabene Buchrücken-Bünde (Raised Spine Ribs) auf beiden Seiten!
        for (const ry of [-0.34, -0.14, 0.14, 0.34]) {
            const ribF = new THREE.CylinderGeometry(0.54, 0.54, 0.042, 10, 1, false, -Math.PI / 2, Math.PI);
            ribF.scale(1.0, 1.0, 0.28);
            ribF.translate(0, ry, 0.45);
            const ribB = new THREE.CylinderGeometry(0.54, 0.54, 0.042, 10, 1, false, Math.PI / 2, Math.PI);
            ribB.scale(1.0, 1.0, 0.28);
            ribB.translate(0, ry, -0.45);
            parts.push(ribF, ribB);
        }

        // Vertiefter Pergament-Seitenblock (leicht kleiner als Hardcover-Deckel -> sichtbare Buchkante oben/unten!)
        const pagesGeo = new THREE.BoxGeometry(0.74, 0.91, 0.88);

        return { coverGeo: mergeGeos(parts), pagesGeo };
    }

    registerStaticWall(x, z, w, d, h) {
        const minX = x - w / 2;
        const maxX = x + w / 2;
        const minZ = z - d / 2;
        const maxZ = z + d / 2;
        const obs = this.physics.addObstacle(minX, maxX, minZ, maxZ, -1, h + 1);
        this.staticWalls.push({ x, z, w, d, minX, maxX, minZ, maxZ, obs });
    }

    // Verschiebbares Geheimregal: exakt die gleichen skulpturierten 3D-Bücher & randvolle Reihen (kein Low-Poly-Unterschied!)
    createSlidingSecretBookcase(x, z, w, h, d, secretInfo) {
        const group = new THREE.Group();
        group.position.set(x, h / 2, z);

        if (!this._sculptedBookGeos) {
            this._sculptedBookGeos = this.createSculptedBookGeometries();
        }
        const { coverGeo, pagesGeo } = this._sculptedBookGeos;

        const isHoriz = w >= d;
        const len = isHoriz ? w : d;
        const thick = (isHoriz ? d : w) - 0.04;

        const shelfYs = [-h / 2 + 0.11, -h / 2 + 1.04, -h / 2 + 1.86, -h / 2 + 2.68, -h / 2 + 3.50, -h / 2 + 4.32, h / 2 - 0.13];
        for (let i = 0; i < shelfYs.length; i++) {
            const bh = (i === 0 || i === shelfYs.length - 1) ? 0.22 : 0.065;
            const board = new THREE.Mesh(
                new THREE.BoxGeometry(isHoriz ? len : thick, bh, isHoriz ? thick : len),
                this.shelfWoodMat
            );
            board.position.y = shelfYs[i];
            group.add(board);
        }
        // Seitenwangen + dünne Mittelstrebe
        for (const off of [-len / 2 + 0.04, 0, len / 2 - 0.04]) {
            const post = new THREE.Mesh(
                new THREE.BoxGeometry(isHoriz ? 0.06 : thick * 0.92, h - 0.12, isHoriz ? thick * 0.92 : 0.06),
                this.shelfWoodMat
            );
            if (isHoriz) post.position.x = off;
            else post.position.z = off;
            group.add(post);
        }
        // Dezente antike Messingleiste am oberen Kranz
        const brassTrim = new THREE.Mesh(
            new THREE.BoxGeometry(isHoriz ? len - 0.04 : thick + 0.03, 0.045, isHoriz ? thick + 0.03 : len - 0.04),
            this.brassMat
        );
        brassTrim.position.y = h / 2 - 0.25;
        group.add(brassTrim);

        // Skulpturierte 3D-Bücher randvoll ohne seitliche Lücken (via InstancedMesh im Geheimregal!)
        let sSeed = 9103 + (secretInfo.id || 1) * 733;
        const sRand = () => { sSeed = (sSeed * 16807) % 2147483647; return (sSeed - 1) / 2147483646; };
        const colors = [0x6a1d19, 0x26422c, 0x1f314d, 0x6b451e, 0x4a2042, 0x7d2922, 0x3b2c1f, 0x1e4040, 0x5c472e];
        const books = [];

        for (let f = 0; f < shelfYs.length - 1; f++) {
            const floorY = (f === 0 ? -h / 2 + 0.22 : shelfYs[f] + 0.033);
            const maxSlotH = (shelfYs[f + 1] - floorY) - 0.04;
            for (const half of [-1, 1]) {
                const startOff = half === -1 ? (-len / 2 + 0.075) : 0.035;
                const endOff = half === -1 ? -0.035 : (len / 2 - 0.075);
                let cursor = startOff;
                let grp = 0;
                let shortMode = false;
                while (cursor < endOff - 0.032) {
                    if (grp <= 0) { grp = 2 + Math.floor(sRand() * 5); shortMode = sRand() < 0.45; }
                    grp--;
                    const rem = endOff - cursor;
                    let bw = 0.044 + sRand() * 0.046;
                    if (rem < bw + 0.035) bw = rem;
                    const hf = shortMode ? (0.40 + sRand() * 0.20) : (0.68 + sRand() * 0.24);
                    const bh = Math.min(maxSlotH * 0.93, Math.max(0.24, maxSlotH * hf));
                    const bd = thick * (0.68 + sRand() * 0.24);
                    const posAlong = cursor + bw / 2;
                    books.push({
                        x: isHoriz ? posAlong : 0,
                        y: floorY + bh / 2,
                        z: isHoriz ? 0 : posAlong,
                        sx: bw, sy: bh, sz: bd,
                        rotY: isHoriz ? 0 : Math.PI / 2,
                        color: colors[Math.floor(sRand() * colors.length)]
                    });
                    cursor += bw + 0.0015;
                }
            }
        }

        if (books.length > 0) {
            const dummy = new THREE.Object3D();
            const tmpC = new THREE.Color();
            const cInst = new THREE.InstancedMesh(coverGeo, this.book3DMat, books.length);
            const pInst = new THREE.InstancedMesh(pagesGeo, this.bookPagesMat, books.length);
            books.forEach((bk, i) => {
                dummy.position.set(bk.x, bk.y, bk.z);
                dummy.rotation.set(0, bk.rotY, 0);
                dummy.scale.set(bk.sx, bk.sy, bk.sz);
                dummy.updateMatrix();
                cInst.setMatrixAt(i, dummy.matrix);
                pInst.setMatrixAt(i, dummy.matrix);
                tmpC.setHex(bk.color);
                cInst.setColorAt(i, tmpC);
            });
            cInst.instanceColor.needsUpdate = true;
            group.add(cInst, pInst);
        }

        this.group.add(group);
        const obs = this.physics.addObstacle(x - w / 2, x + w / 2, z - d / 2, z + d / 2, -1, h + 1);

        this.secretBookcases.push({
            id: secretInfo.id,
            mesh: group,
            obs,
            baseX: x,
            baseZ: z,
            currentX: x,
            currentZ: z,
            w,
            d,
            slideAxis: secretInfo.slideAxis,
            slideDist: secretInfo.slideDist,
            isOpen: false,
            progress: 0
        });
    }

    buildEntranceDoorway(startX) {
        const topShelf = new THREE.Mesh(new THREE.BoxGeometry(2.84, 2.9, 0.50), this.bookshelfMat);
        topShelf.position.set(startX, 3.95, 0.0);
        this.group.add(topShelf);

        const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.5, 0.52), this.pillarWoodMat);
        jambL.position.set(startX - 1.05, 1.25, 0.0);
        const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.5, 0.52), this.pillarWoodMat);
        jambR.position.set(startX + 1.05, 1.25, 0.0);
        this.group.add(jambL, jambR);

        this.physics.addObstacle(startX - 1.6, startX + 1.6, -0.25, 0.35, -1, 5);

        this.entranceDoorHinge = new THREE.Group();
        this.entranceDoorHinge.position.set(startX - 0.65, 0, -0.05);
        this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;

        const doorPanel = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 2.48, 0.10),
            new THREE.MeshStandardMaterial({ color: 0x361a0c, roughness: 0.55 })
        );
        doorPanel.position.set(0.65, 1.24, 0);
        this.entranceDoorHinge.add(doorPanel);
        this.group.add(this.entranceDoorHinge);
    }

    buildSecretExitBookcase(exitX, exitZ) {
        const portalAlcove = new THREE.Mesh(
            new THREE.BoxGeometry(2.8, 3.8, 1.2),
            new THREE.MeshBasicMaterial({ color: 0x031408, side: THREE.BackSide })
        );
        portalAlcove.position.set(exitX, 1.9, exitZ - 0.6);
        this.group.add(portalAlcove);

        const portalPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(2.6, 3.6),
            new THREE.MeshBasicMaterial({ color: 0x00ff66, side: THREE.DoubleSide })
        );
        portalPlane.position.set(exitX, 1.8, exitZ - 0.35);
        this.group.add(portalPlane);

        const portalLight = new THREE.PointLight(0x00ff66, 5.0, 14);
        portalLight.position.set(exitX, 2.4, exitZ + 0.6);
        this.group.add(portalLight);

        this.createSlidingSecretBookcase(exitX, exitZ, 2.84, this.shelfHeight, 0.50, {
            id: 5,
            slideAxis: 'x',
            slideDist: -2.75
        });

        this.exitPortalPos = new THREE.Vector3(exitX, 0.0, exitZ - 0.15);
    }

    // HOCHDETAILLIERTER SCHMIEDEEISEN-KRONLEUCHTER & BAROCKER WANDLEUCHTER-HEBEL
    addSecretWallChandelierAndSconce(sconceX, sconceZ, chandelierX, chandelierZ, rotY, targetSecretId, hudMessage) {
        const waxMat = new THREE.MeshStandardMaterial({ color: 0xe6d8be, roughness: 0.72, metalness: 0.04 });
        const wickMat = new THREE.MeshBasicMaterial({ color: 0x161210 });
        const antiqueBrass = new THREE.MeshStandardMaterial({ color: 0x9e7a2b, roughness: 0.36, metalness: 0.84 });

        const buildTeardropFlame = (scale = 1.0) => {
            const fg = new THREE.Group();
            const outerMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.88 });
            const outerGeo = new THREE.SphereGeometry(0.026 * scale, 10, 10);
            outerGeo.scale(0.85, 2.1, 0.85);
            const outer = new THREE.Mesh(outerGeo, outerMat);
            const coreGeo = new THREE.SphereGeometry(0.014 * scale, 8, 8);
            coreGeo.scale(0.8, 1.8, 0.8);
            const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: 0xfff5c0 }));
            core.position.y = -0.012 * scale;
            fg.add(outer, core);
            return { fg, outerMat };
        };

        // 1. GOTISCHER 6-ARMIGER KRONLEUCHTER MIT KETTENGLIEDERN, GESCHWUNGENEN ARMEN & TROPF-KERZEN
        const chandGroup = new THREE.Group();
        chandGroup.position.set(chandelierX, this.shelfHeight - 1.18, chandelierZ);

        // Deckenrosette + echte 3D-Kettenglieder
        const ceilingCanopy = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.07, 0.14, 14), this.darkIronMat);
        ceilingCanopy.position.y = 1.12;
        chandGroup.add(ceilingCanopy);
        for (let li = 0; li < 8; li++) {
            const link = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.009, 6, 12), this.darkIronMat);
            link.position.y = 0.26 + li * 0.105;
            link.rotation.y = (li % 2) * (Math.PI / 2);
            chandGroup.add(link);
        }

        // Profilierte zentrale Spindel + unterer Abschlussknauf
        const hubTop = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.12, 0.24, 14), antiqueBrass);
        hubTop.position.y = 0.14;
        const hubBall = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 14), this.darkIronMat);
        hubBall.position.y = -0.04;
        const hubFinial = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 12), antiqueBrass);
        hubFinial.rotation.x = Math.PI;
        hubFinial.position.y = -0.24;
        chandGroup.add(hubTop, hubBall, hubFinial);

        // Hauptreif + dekorativer Innenreif
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.032, 12, 32), this.darkIronMat);
        ring.rotation.x = Math.PI / 2;
        const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 10, 24), antiqueBrass);
        innerRing.rotation.x = Math.PI / 2;
        innerRing.position.y = 0.08;
        chandGroup.add(ring, innerRing);

        const chandFlames = [];
        for (let c = 0; c < 6; c++) {
            const ang = (c / 6) * Math.PI * 2;
            const cosA = Math.cos(ang);
            const sinA = Math.sin(ang);

            // Geschwungener S-Kurven-Schmiedeeisenarm vom Zentrum zum Kerzenteller
            const armCurve = new THREE.CatmullRomCurve3([
                new THREE.Vector3(cosA * 0.10, -0.04, sinA * 0.10),
                new THREE.Vector3(cosA * 0.30, -0.14, sinA * 0.30),
                new THREE.Vector3(cosA * 0.50, -0.02, sinA * 0.50),
                new THREE.Vector3(cosA * 0.58, 0.06, sinA * 0.58)
            ]);
            const scrollArm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 12, 0.014, 8, false), this.darkIronMat);
            chandGroup.add(scrollArm);

            const cx = cosA * 0.58;
            const cz = sinA * 0.58;

            // Kerzenteller (Bobeche) + geschmolzene Wachskerze + Tropf-Kerzenflamme
            const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.032, 0.035, 14), antiqueBrass);
            saucer.position.set(cx, 0.075, cz);
            chandGroup.add(saucer);

            const candleH = 0.16 + (c % 3) * 0.035;
            const candleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, candleH, 12), waxMat);
            candleMesh.position.set(cx, 0.09 + candleH / 2, cz);
            const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.022, 6), wickMat);
            wick.position.set(cx, 0.09 + candleH + 0.01, cz);
            chandGroup.add(candleMesh, wick);

            const { fg, outerMat } = buildTeardropFlame(0.92);
            fg.position.set(cx, 0.09 + candleH + 0.055, cz);
            chandGroup.add(fg);
            this.candleFlames.push(fg);
            chandFlames.push(outerMat);
        }

        const chandLight = new THREE.PointLight(0xff8c28, 2.6, 13.5);
        chandLight.position.y = -0.18;
        chandGroup.add(chandLight);
        this.group.add(chandGroup);

        // 2. BAROCKER WANDLEUCHTER-HEBEL (Profiliertes Schild, geschwungener S-Arm, Tropfteller & echte Kerze!)
        const sconceGroup = new THREE.Group();
        sconceGroup.position.set(sconceX, 1.50, sconceZ);
        sconceGroup.rotation.y = rotY;

        // Profilierte Wappen-Wandplatte mit dunklem Eisenrahmen & 2 Ziernieten
        const plateBase = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.032, 16), this.darkIronMat);
        plateBase.scale.set(0.82, 1.0, 1.38);
        plateBase.rotation.x = Math.PI / 2;
        plateBase.position.z = 0.016;
        const backPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.038, 16), antiqueBrass);
        backPlate.scale.set(0.80, 1.0, 1.32);
        backPlate.rotation.x = Math.PI / 2;
        backPlate.position.z = 0.022;
        sconceGroup.add(plateBase, backPlate);

        for (const ry of [-0.14, 0.14]) {
            const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), antiqueBrass);
            rivet.position.set(0, ry, 0.042);
            sconceGroup.add(rivet);
        }

        const leverPivot = new THREE.Group();
        leverPivot.position.set(0, -0.02, 0.04);
        sconceGroup.add(leverPivot);

        // Geschwungener S-Kurven-Leuchterarm
        const sconceCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0.0, 0.0),
            new THREE.Vector3(0, -0.06, 0.11),
            new THREE.Vector3(0, 0.06, 0.21),
            new THREE.Vector3(0, 0.18, 0.25)
        ]);
        const arm = new THREE.Mesh(new THREE.TubeGeometry(sconceCurve, 14, 0.018, 10, false), antiqueBrass);
        leverPivot.add(arm);

        // Dekorative Manschette + geschwungener Wachs-Tropfteller
        const collar = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), this.darkIronMat);
        collar.position.set(0, 0.0, 0.02);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.038, 0.042, 16), antiqueBrass);
        cup.position.set(0, 0.19, 0.25);
        const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.080, 0.009, 8, 18), this.darkIronMat);
        cupRim.rotation.x = Math.PI / 2;
        cupRim.position.set(0, 0.21, 0.25);
        leverPivot.add(collar, cup, cupRim);

        // Geschmolzene Kerze mit Wachs-Tropfen & schwarzem Docht
        const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.035, 0.21, 14), waxMat);
        candle.position.set(0, 0.31, 0.25);
        leverPivot.add(candle);

        for (let d = 0; d < 4; d++) {
            const dang = (d / 4) * Math.PI * 2 + 0.4;
            const dripLen = 0.05 + (d % 2) * 0.04;
            const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, dripLen, 6), waxMat);
            drip.position.set(Math.cos(dang) * 0.031, 0.40 - dripLen / 2, 0.25 + Math.sin(dang) * 0.031);
            leverPivot.add(drip);
        }
        const sWick = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.025, 6), wickMat);
        sWick.position.set(0, 0.425, 0.25);
        leverPivot.add(sWick);

        const { fg: flame, outerMat: flameMat } = buildTeardropFlame(1.12);
        flame.position.set(0, 0.48, 0.25);
        leverPivot.add(flame);
        this.candleFlames.push(flame);

        const sconceLight = new THREE.PointLight(0xff8a22, 2.2, 8.5);
        sconceLight.position.set(0, 0.54, 0.30);
        leverPivot.add(sconceLight);

        const hitBox = new THREE.Mesh(
            new THREE.BoxGeometry(0.65, 0.85, 0.65),
            new THREE.MeshBasicMaterial({ visible: false })
        );
        hitBox.position.set(0, 0.20, 0.18);
        sconceGroup.add(hitBox);

        const chandHitBox = new THREE.Mesh(
            new THREE.CylinderGeometry(0.75, 0.75, 1.4, 12),
            new THREE.MeshBasicMaterial({ visible: false })
        );
        chandGroup.add(chandHitBox);

        const checkpointPos = new THREE.Vector3(chandelierX, 0.0, chandelierZ);

        const sconceData = {
            id: targetSecretId,
            x: sconceX,
            z: sconceZ,
            group: sconceGroup,
            leverPivot,
            flameMat,
            chandFlames,
            sconceLight,
            chandLight,
            checkpointPos,
            hudMessage,
            pulled: false,
            pullProgress: 0
        };

        hitBox.userData.sconceData = sconceData;
        chandHitBox.userData.sconceData = sconceData;
        backPlate.userData.sconceData = sconceData;
        arm.userData.sconceData = sconceData;
        candle.userData.sconceData = sconceData;
        ring.userData.sconceData = sconceData;

        this.group.add(sconceGroup);
        this.sconceLevers.push(sconceData);
        this.sconceHitMeshes.push(hitBox, chandHitBox, backPlate, arm, candle, ring);
    }

    // REALISTISCHE ZERBROCHENE GLASFLASCHEN-SCHERBEN (Scharfe flache Glassplitter + dunkle Lache, KEIN blaues UFO-Licht!)
    addCircularBottleShardField(x, z) {
        const radius = 1.05;
        const patchGroup = new THREE.Group();
        patchGroup.position.set(x, 0.008, z);

        // Organische dunkle Wein-/Tintenpfütze auf dem Parkett
        const spillCircle = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.92, 24), this.circularSpillMat);
        spillCircle.rotation.x = -Math.PI / 2;
        spillCircle.rotation.z = Math.random() * Math.PI * 2;
        spillCircle.position.y = 0.002;
        patchGroup.add(spillCircle);

        // Zerbrochene dunkelgrüne/bernsteinfarbene Flaschenhälfte + Hals + Korken
        const bMat = ((Math.round(x + z)) % 2 === 0) ? this.bottleGlassMat : this.amberGlassMat;
        const bottleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.17, 14, 1, true), bMat);
        bottleBase.rotation.z = Math.PI / 2.05;
        bottleBase.rotation.y = Math.random() * Math.PI * 2;
        bottleBase.position.set(0.08, 0.065, -0.05);
        patchGroup.add(bottleBase);

        const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.058, 0.14, 12, 1, true), bMat);
        bottleNeck.rotation.x = Math.PI / 2.08;
        bottleNeck.rotation.z = 0.6;
        bottleNeck.position.set(-0.16, 0.038, 0.11);
        patchGroup.add(bottleNeck);

        const cork = new THREE.Mesh(
            new THREE.CylinderGeometry(0.019, 0.017, 0.048, 8),
            new THREE.MeshStandardMaterial({ color: 0x6b4b2a, roughness: 0.92 })
        );
        cork.rotation.z = Math.PI / 2;
        cork.rotation.y = 1.1;
        cork.position.set(-0.26, 0.02, 0.22);
        patchGroup.add(cork);

        // 3 verschiedene scharfe, dünne 3D-Glassplitter-Formen (flache Extrude-Polygone statt dicker Kegel!)
        if (!this._shardGeos) {
            const makeShard = (pts) => {
                const sh = new THREE.Shape();
                sh.moveTo(pts[0][0], pts[0][1]);
                for (let k = 1; k < pts.length; k++) sh.lineTo(pts[k][0], pts[k][1]);
                sh.closePath();
                const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false });
                geo.rotateX(-Math.PI / 2);
                return geo;
            };
            this._shardGeos = [
                makeShard([[0, 0], [0.11, 0.02], [0.03, 0.09]]),
                makeShard([[0, 0], [0.09, -0.02], [0.13, 0.05], [0.02, 0.07]]),
                makeShard([[-0.04, 0], [0.08, 0.015], [0.01, 0.12]])
            ];
        }

        const shardMats = [this.bottleGlassMat, this.glassMat, bMat];
        for (let i = 0; i < 42; i++) {
            const angle = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
            const dist = Math.pow(Math.random(), 0.72) * (radius - 0.06);
            const rx = Math.cos(angle) * dist;
            const rz = Math.sin(angle) * dist;

            const geo = this._shardGeos[i % this._shardGeos.length];
            const shard = new THREE.Mesh(geo, shardMats[i % shardMats.length]);
            shard.position.set(rx, 0.006 + Math.random() * 0.005, rz);
            shard.rotation.y = Math.random() * Math.PI * 2;
            shard.rotation.x = (Math.random() - 0.5) * 0.28;
            shard.rotation.z = (Math.random() - 0.5) * 0.28;
            const sc = 0.55 + Math.random() * 0.95;
            shard.scale.set(sc, 1.0, sc);
            patchGroup.add(shard);
        }

        // Sehr dezenter warmer Reflexions-Schimmer (damit Scherben im Kerzenschein glitzern, ohne blau zu leuchten!)
        const glintLight = new THREE.PointLight(0xffe6cc, 0.28, 2.2);
        glintLight.position.set(0, 0.24, 0);
        patchGroup.add(glintLight);

        this.group.add(patchGroup);
        this.glassPatches.push({ x, z, radius: 1.02 });
    }

    buildLibraryCobwebsAndCursedBooks() {
        for (let cx = 0; cx < this.cols; cx += 2) {
            for (let cz = 0; cz < this.rows; cz += 2) {
                const wx = this.cellCenterX(cx);
                const wz = this.cellCenterZ(cz);
                const web = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.2), this.cobwebMat);
                web.position.set(wx, 4.15, wz);
                web.rotation.y = (cx + cz) % 4 === 0 ? Math.PI / 4 : -Math.PI / 4;
                web.rotation.x = 0.25;
                // cobweb removed
            }
        }

        const bookCoverMat = new THREE.MeshStandardMaterial({ color: 0x3a0606, emissive: 0x220000, roughness: 0.5 });
        const pageMat = new THREE.MeshBasicMaterial({ color: 0xe8dac0 });
        const cursedSpots = [
            [1, 1], [8, 1], [5, 4], [1, 8], [10, 7], [5, 10], [1, 13], [9, 13]
        ];

        for (const [bx, bz] of cursedSpots) {
            const bookGroup = new THREE.Group();
            const px = this.cellCenterX(bx);
            const pz = this.cellCenterZ(bz);
            bookGroup.position.set(px, 2.25, pz);

            const coverL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.38), bookCoverMat);
            coverL.position.x = -0.13;
            coverL.rotation.z = 0.35;
            const coverR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.38), bookCoverMat);
            coverR.position.x = 0.13;
            coverR.rotation.z = -0.35;
            const pages = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.34), pageMat);
            pages.position.y = 0.02;
            bookGroup.add(coverL, coverR, pages);

            const redGlow = new THREE.PointLight(0xff1100, 1.4, 6.5);
            redGlow.position.y = -0.15;
            bookGroup.add(redGlow);

            this.group.add(bookGroup);
            this.floatingCursedBooks.push({
                group: bookGroup,
                baseY: 2.25,
                phase: Math.random() * Math.PI * 2
            });
        }
    }

    spawnWhisperFleischis() {
        const patrolConfigs = [
            {
                minZ: this.gridVertexZ(3),
                maxZ: this.gridVertexZ(0),
                waypoints: [
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(0)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(0)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(2)),
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(2))
                ]
            },
            {
                minZ: this.gridVertexZ(6),
                maxZ: this.gridVertexZ(3),
                waypoints: [
                    new THREE.Vector3(this.cellCenterX(4), 0, this.cellCenterZ(3)),
                    new THREE.Vector3(this.cellCenterX(6), 0, this.cellCenterZ(3)),
                    new THREE.Vector3(this.cellCenterX(6), 0, this.cellCenterZ(5)),
                    new THREE.Vector3(this.cellCenterX(4), 0, this.cellCenterZ(5))
                ]
            },
            {
                minZ: this.gridVertexZ(9),
                maxZ: this.gridVertexZ(6),
                waypoints: [
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(6)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(6)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(8)),
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(8))
                ]
            },
            {
                minZ: this.gridVertexZ(12),
                maxZ: this.gridVertexZ(9),
                waypoints: [
                    new THREE.Vector3(this.cellCenterX(4), 0, this.cellCenterZ(9)),
                    new THREE.Vector3(this.cellCenterX(6), 0, this.cellCenterZ(9)),
                    new THREE.Vector3(this.cellCenterX(6), 0, this.cellCenterZ(11)),
                    new THREE.Vector3(this.cellCenterX(4), 0, this.cellCenterZ(11))
                ]
            },
            {
                minZ: this.gridVertexZ(16),
                maxZ: this.gridVertexZ(12),
                waypoints: [
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(12)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(12)),
                    new THREE.Vector3(this.cellCenterX(11), 0, this.cellCenterZ(15)),
                    new THREE.Vector3(this.cellCenterX(7), 0, this.cellCenterZ(15))
                ]
            }
        ];

        for (const cfg of patrolConfigs) {
            const entity = new FleischiMonster();
            const mGroup = entity.group;
            mGroup.position.copy(cfg.waypoints[0]);

            const warnLight = new THREE.PointLight(0xff2200, 2.8, 9.5);
            warnLight.position.set(0, 2.2, 0.4);
            mGroup.add(warnLight);

            this.group.add(mGroup);
            this.libraryFleischis.push({
                minZ: cfg.minZ,
                maxZ: cfg.maxZ,
                entity,
                group: mGroup,
                spawnPos: cfg.waypoints[0].clone(),
                waypoints: cfg.waypoints,
                wpIndex: 1,
                alertTarget: null,
                alertTimer: 0,
                patrolSpeed: 2.4,
                chaseSpeed: 4.6
            });
        }
    }

    hasLineOfSight(x1, z1, x2, z2) {
        const steps = 16;
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const px = x1 + (x2 - x1) * t;
            const pz = z1 + (z2 - z1) * t;

            for (const w of this.staticWalls) {
                if (px >= w.minX - 0.15 && px <= w.maxX + 0.15 && pz >= w.minZ - 0.15 && pz <= w.maxZ + 0.15) {
                    return false;
                }
            }
            for (const sb of this.secretBookcases) {
                if (!sb.isOpen) {
                    if (
                        px >= sb.obs.minX - 0.15 && px <= sb.obs.maxX + 0.15 &&
                        pz >= sb.obs.minZ - 0.15 && pz <= sb.obs.maxZ + 0.15
                    ) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    getHoveredInteraction(raycaster) {
        const hits = raycaster.intersectObjects(this.sconceHitMeshes, false);
        if (hits.length > 0 && hits[0].distance < 3.8) {
            const sData = hits[0].object.userData.sconceData;
            if (sData && !sData.pulled) {
                return {
                    type: 'sconce',
                    data: sData,
                    prompt: '[E] Leuchter ziehen'
                };
            }
        }
        return null;
    }

    tryInteract(raycaster) {
        const hit = this.getHoveredInteraction(raycaster);
        if (hit && hit.type === 'sconce') {
            this.pullWallSconce(hit.data);
            return true;
        }
        return false;
    }

    pullWallSconce(sData) {
        if (sData.pulled) return;
        sData.pulled = true;
        this.lastCheckpointPos.copy(sData.checkpointPos);

        this.audio.playKeyPickup();
        this.audio.playSecretWallSlide();

        sData.flameMat.color.setHex(0x00ff66);
        sData.sconceLight.color.setHex(0x00ff66);
        sData.chandLight.color.setHex(0x00ff66);
        for (const cf of sData.chandFlames) {
            cf.color.setHex(0x00ff66);
        }

        for (const sb of this.secretBookcases) {
            if (sb.id === sData.id) {
                sb.isOpen = true;
            }
        }

        const hud = document.getElementById('hud-message');
        if (hud) {
            hud.innerText = sData.hudMessage;
            hud.style.color = '#00ff88';
            hud.style.display = 'block';
            setTimeout(() => { hud.style.display = 'none'; }, 2800);
        }
    }

    alertFleischisToGlassSound(soundX, soundZ) {
        this.audio.playGlassCrunch();

        const hud = document.getElementById('hud-message');
        if (hud) {
            hud.innerText = "KLIRR! DU BIST AUF DIE FLASCHENSCHERBEN GETRETEN – FLEISCHI HAT DICH GEHÖRT!";
            hud.style.color = '#ff3333';
            hud.style.display = 'block';
            setTimeout(() => { hud.style.display = 'none'; }, 2200);
        }

        for (const lf of this.libraryFleischis) {
            if (soundZ >= lf.minZ - 5.0 && soundZ <= lf.maxZ + 5.0) {
                lf.alertTarget = new THREE.Vector3(soundX, 0, soundZ);
                lf.alertTimer = 6.0;
            }
        }
    }

    resetOnCatch() {
        this.spawnGraceTimer = 5.0;
        const cp = this.lastCheckpointPos;
        this.player.groundY = 0.0;
        this.player.footY = 0.0;
        this.player.position.set(cp.x, 1.6, cp.z);
        this.camera.position.set(cp.x, 1.6, cp.z);

        this.relocateFleischisAwayFrom(cp.x, cp.z);
        if (typeof window !== 'undefined' && typeof window.__fnsBroadcastLibraryReset === 'function') {
            window.__fnsBroadcastLibraryReset(cp.x, cp.z);
        }
    }

    relocateFleischisAwayFrom(safeX, safeZ) {
        for (const lf of this.libraryFleischis) {
            lf.alertTarget = null;
            lf.alertTimer = 0;
            lf.entity.resetPose();
            // Wähle den Wegpunkt, der am weitesten vom Respawn-Punkt entfernt ist!
            let bestWp = lf.spawnPos;
            let maxDist = -1;
            if (Array.isArray(lf.waypoints)) {
                lf.waypoints.forEach((wp, idx) => {
                    const d = Math.hypot(wp.x - safeX, wp.z - safeZ);
                    if (d > maxDist) {
                        maxDist = d;
                        bestWp = wp;
                        lf.wpIndex = (idx + 1) % lf.waypoints.length;
                    }
                });
            }
            lf.group.position.copy(bestWp);
        }
    }

    drawMinimap() {
        if (!this.minimapCtx) return;
        const ctx = this.minimapCtx;
        const W = 244;
        const H = 244;

        ctx.fillStyle = '#080402';
        ctx.fillRect(0, 0, W, H);

        const toMapX = (x) => ((x + 28.0) / 56.0) * W;
        const toMapZ = (z) => ((z + 55.0) / 56.0) * H;
        const toScale = (len) => (len / 56.0) * W;

        ctx.fillStyle = '#7a5230';
        for (const w of this.staticWalls) {
            ctx.fillRect(
                toMapX(w.minX),
                toMapZ(w.minZ),
                Math.max(2.0, toScale(w.w)),
                Math.max(2.0, toScale(w.d))
            );
        }

        ctx.fillStyle = 'rgba(100, 210, 255, 0.5)';
        for (const gp of this.glassPatches) {
            ctx.beginPath();
            ctx.arc(toMapX(gp.x), toMapZ(gp.z), Math.max(2.8, toScale(gp.radius)), 0, Math.PI * 2);
            ctx.fill();
        }

        for (const sb of this.secretBookcases) {
            ctx.fillStyle = sb.isOpen ? '#00ff66' : '#ffaa00';
            ctx.fillRect(
                toMapX(sb.currentX - sb.w / 2),
                toMapZ(sb.currentZ - sb.d / 2),
                Math.max(4, toScale(sb.w)),
                Math.max(4, toScale(sb.d))
            );
        }

        if (this.exitPortalPos) {
            const ex = toMapX(this.exitPortalPos.x);
            const ez = toMapZ(this.exitPortalPos.z);
            ctx.fillStyle = '#00ff66';
            ctx.beginPath();
            ctx.arc(ex, ez, 5.0 + Math.sin(this.time * 6) * 1.5, 0, Math.PI * 2);
            ctx.fill();
        }

        for (const lf of this.libraryFleischis) {
            const fx = toMapX(lf.group.position.x);
            const fz = toMapZ(lf.group.position.z);
            ctx.fillStyle = '#ff2222';
            ctx.beginPath();
            ctx.arc(fx, fz, 4.2, 0, Math.PI * 2);
            ctx.fill();
        }

        const px = toMapX(this.player.position.x);
        const pz = toMapZ(this.player.position.z);
        const lookDir = new THREE.Vector3();
        this.camera.getWorldDirection(lookDir);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, pz);
        ctx.lineTo(px + lookDir.x * 10, pz + lookDir.z * 10);
        ctx.stroke();

        ctx.fillStyle = '#00ffcc';
        ctx.beginPath();
        ctx.arc(px, pz, 3.8, 0, Math.PI * 2);
        ctx.fill();
    }

    update(delta) {
        this.time += delta;
        if (this.spawnGraceTimer > 0) this.spawnGraceTimer -= delta;
        if (this.glassSoundCooldown > 0) this.glassSoundCooldown -= delta;

        if (this.isEnteringWalk) {
            this.enterWalkProgress += delta * 1.45;
            const p = Math.min(1.0, this.enterWalkProgress);

            const startX = this.cellCenterX(5);
            const walkZ = 1.8 - p * 3.5;
            const bobY = Math.sin(p * Math.PI * 4.0) * 0.045;
            this.player.position.set(startX, 1.6, walkZ);
            this.camera.position.set(startX, 1.6 + bobY, walkZ);

            if (p >= 1.0) {
                this.isEnteringWalk = false;
                this.entranceDoorClosing = true;
            }
        }

        if (this.entranceDoorClosing && this.entranceDoorHinge) {
            this.entranceDoorAngle -= delta * 3.8;
            if (this.entranceDoorAngle <= 0) {
                this.entranceDoorAngle = 0;
                this.entranceDoorHinge.rotation.y = 0;
                this.entranceDoorClosing = false;
                this.hasWalkedInside = true;
                this.audio.playDoorSlam();

                const hud = document.getElementById('hud-message');
                if (hud) {
                    hud.innerText = "FINDE DIE 5 KRONLEUCHTER-GEHEIMGÄNGE [E]! WEICHE DEN RUNDEN SCHERBEN-KREISEN AUS!";
                    hud.style.color = '#ffaa00';
                    hud.style.display = 'block';
                    setTimeout(() => { hud.style.display = 'none'; }, 5000);
                }
            } else {
                this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;
            }
        }

        const pPos = this.player.position;
        this.playerLight.position.set(pPos.x, pPos.y + 0.6, pPos.z);

        for (let i = 0; i < this.candleFlames.length; i++) {
            const fl = this.candleFlames[i];
            const s = 0.9 + Math.sin(this.time * 16.0 + i * 3.1) * 0.18;
            fl.scale.set(s, 1.0 + Math.cos(this.time * 19.0 + i) * 0.2, s);
        }

        for (const cb of this.floatingCursedBooks) {
            cb.group.position.y = cb.baseY + Math.sin(this.time * 3.2 + cb.phase) * 0.16;
            cb.group.rotation.y += delta * 1.4;
            cb.group.rotation.z = Math.sin(this.time * 9.0 + cb.phase) * 0.12;
        }

        for (const sl of this.sconceLevers) {
            if (sl.pulled && sl.pullProgress < 1.0) {
                sl.pullProgress = Math.min(1.0, sl.pullProgress + delta * 3.2);
                sl.leverPivot.rotation.x = sl.pullProgress * 0.84;
            }
        }

        for (const sb of this.secretBookcases) {
            if (sb.isOpen && sb.progress < 1.0) {
                sb.progress = Math.min(1.0, sb.progress + delta * 1.15);
                const smooth = 1.0 - Math.pow(1.0 - sb.progress, 3);

                if (sb.slideAxis === 'x') {
                    sb.currentX = sb.baseX + sb.slideDist * smooth;
                } else {
                    sb.currentZ = sb.baseZ + sb.slideDist * smooth;
                }
                sb.mesh.position.set(sb.currentX, this.shelfHeight / 2, sb.currentZ);

                sb.obs.minX = sb.currentX - sb.w / 2;
                sb.obs.maxX = sb.currentX + sb.w / 2;
                sb.obs.minZ = sb.currentZ - sb.d / 2;
                sb.obs.maxZ = sb.currentZ + sb.d / 2;
            }
        }

        if (this.exitPortalPos) {
            const distToExit = Math.hypot(pPos.x - this.exitPortalPos.x, pPos.z - this.exitPortalPos.z);
            if (distToExit < 1.55) {
                if (this.minimapContainer) this.minimapContainer.style.display = 'none';
                this.audio.playKeyPickup();
                if (typeof window !== "undefined" && window.startGymBossFight) { window.startGymBossFight(); } else if (this.onVictoryCallback) { this.onVictoryCallback(); }
                return;
            }
        }

        const isMoving = this.player.keys.w || this.player.keys.a || this.player.keys.s || this.player.keys.d;
        if (this.hasWalkedInside && this.player.isGrounded && !this.player.keys.ctrl && isMoving && this.glassSoundCooldown <= 0) {
            for (const gp of this.glassPatches) {
                const dist = Math.hypot(pPos.x - gp.x, pPos.z - gp.z);
                if (dist < gp.radius) {
                    this.glassSoundCooldown = 1.8;
                    this.alertFleischisToGlassSound(gp.x, gp.z);
                    break;
                }
            }
        }

        if (this.hasWalkedInside) {
            const isMpClient = !!(window.__fnsMultiplayerActive && typeof window.__fnsIsMpAuthority === 'function' && !window.__fnsIsMpAuthority());
            if (isMpClient && typeof window.__fnsApplyClientMonsters === 'function') {
                window.__fnsApplyClientMonsters('library', this.libraryFleischis, delta);
                if (this.spawnGraceTimer <= 0) {
                    for (const lf of this.libraryFleischis) {
                        const horizDist = Math.hypot(pPos.x - lf.group.position.x, pPos.z - lf.group.position.z);
                        if (this.spawnGraceTimer <= 0 && horizDist <= 1.15) {
                            this.audio.playJumpscareSound();
                            if (this.onCaughtCallback) this.onCaughtCallback(lf.entity, lf.group);
                            return;
                        }
                    }
                }
                this.drawMinimap();
                return;
            }
            const allPlayers = (typeof window.__fnsGetAllPlayersInStage === 'function')
                ? window.__fnsGetAllPlayersInStage('library', pPos, '0', this.spawnGraceTimer > 0)
                : [{ x: pPos.x, z: pPos.z, inSafeZone: this.spawnGraceTimer > 0 }];

            for (const lf of this.libraryFleischis) {
                lf.group.visible = true;
                const mPos = lf.group.position;
                const horizDist = Math.hypot(pPos.x - mPos.x, pPos.z - mPos.z);

                let seenTarget = null;
                let bestDist = 11.5;
                for (const pl of allPlayers) {
                    if (pl.inSafeZone) continue;
                    const inSec = pl.z >= lf.minZ - 3.5 && pl.z <= lf.maxZ + 3.5;
                    const d = Math.hypot(pl.x - mPos.x, pl.z - mPos.z);
                    if (inSec && d < bestDist && this.hasLineOfSight(mPos.x, mPos.z, pl.x, pl.z)) {
                        bestDist = d;
                        seenTarget = pl;
                    }
                }
                const canSeePlayer = (seenTarget !== null);

                if (canSeePlayer && seenTarget) {
                    lf.alertTarget = new THREE.Vector3(seenTarget.x, 0, seenTarget.z);
                    lf.alertTimer = 4.0;
                }

                if (lf.alertTimer > 0) {
                    lf.alertTimer -= delta;
                } else {
                    lf.alertTarget = null;
                }

                const isChasing = lf.alertTarget !== null;
                lf.entity.animate(delta, isChasing, true);

                let targetPos;
                let moveSpeed;
                if (isChasing) {
                    targetPos = (canSeePlayer && seenTarget) ? new THREE.Vector3(seenTarget.x, 0, seenTarget.z) : lf.alertTarget;
                    moveSpeed = lf.chaseSpeed;
                } else {
                    targetPos = lf.waypoints[lf.wpIndex];
                    moveSpeed = lf.patrolSpeed;
                    if (Math.hypot(targetPos.x - mPos.x, targetPos.z - mPos.z) < 0.45) {
                        lf.wpIndex = (lf.wpIndex + 1) % lf.waypoints.length;
                        targetPos = lf.waypoints[lf.wpIndex];
                    }
                }

                const dir = new THREE.Vector3(targetPos.x - mPos.x, 0, targetPos.z - mPos.z);
                if (dir.lengthSq() > 0.001) {
                    dir.normalize();
                    const desiredPos = mPos.clone().addScaledVector(dir, moveSpeed * delta);
                    const resolvedPos = this.physics.resolveMovement(mPos, desiredPos, 0.38, 0.0);
                    mPos.x = resolvedPos.x;
                    mPos.z = resolvedPos.z;
                    lf.group.lookAt(targetPos.x, 0, targetPos.z);
                }

                if (this.spawnGraceTimer <= 0 && horizDist <= 1.15) {
                    this.audio.playJumpscareSound();
                    if (this.onCaughtCallback) {
                        this.onCaughtCallback(lf.entity, lf.group);
                    }
                    return;
                }
            }
        }

        this.drawMinimap();
    }
}


/* === FNS STICKER HOOK === */
if (typeof window !== 'undefined' && typeof WhisperLibraryManager !== 'undefined') {
  window.__FNS_REGISTER_LEVEL_CLASS__ = window.__FNS_REGISTER_LEVEL_CLASS__ || [];
  window.__FNS_REGISTER_LEVEL_CLASS__.push({ key: 'bibliothek', cls: WhisperLibraryManager });
  if (window.StickerSystem && window.StickerSystem.hookLevelClass) {
    window.StickerSystem.hookLevelClass('bibliothek', WhisperLibraryManager);
  }
}


// [MILAN_MODE_HOOK_B2]

(() => {
    const cls = (typeof WhisperLibraryManager !== 'undefined') ? WhisperLibraryManager : null;
    if (!cls || !cls.prototype) return;
    const proto = cls.prototype;

    for (const method of Object.getOwnPropertyNames(proto)) {
        if (method === 'constructor' || typeof proto[method] !== 'function') continue;
        const orig = proto[method];
        proto[method] = function(...args) {
            milanMode.registerLevelManager('WhisperLibrary', this);
            if (milanMode.isMilan && (method.toLowerCase().includes('update') || method.toLowerCase().includes('tick'))) {
                if (args.length > 0 && typeof args[0] === 'number' && args[0] < 0.5) {
                    args[0] = args[0] * 1.55;
                }
            }
            return orig.apply(this, args);
        };
    }
})();


if (typeof window !== "undefined" && typeof milanMode !== "undefined") { window.milanMode = milanMode; }
