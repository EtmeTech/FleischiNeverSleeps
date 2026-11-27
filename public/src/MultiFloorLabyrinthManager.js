import { milanMode } from './MilanModeManager.js';
import * as THREE from 'three';
if (typeof window !== 'undefined') { window.THREE = THREE; }
import { FleischiMonster } from './FleischiMonster.js';

export class MultiFloorLabyrinthManager {
    constructor(scene, camera, player, audio, physics, onVictoryCallback, onCaughtCallback) {
    if (typeof window !== 'undefined') { setTimeout(() => window.StickerSystem && window.StickerSystem.notifyLevelActive('mega_labyrinth', this), 200); }
        this.scene = scene;
        this.camera = camera;
        this.player = player;
        this.audio = audio;
        this.physics = physics;
        this.onVictoryCallback = onVictoryCallback;
        this.onCaughtCallback = onCaughtCallback;

        this.group = new THREE.Group();
        this.scene.add(this.group);

        // 16x16 Gitter à 8m = 128m x 128m pro Stockwerk (3 Ebenen)!
        this.gridCount = 16;
        this.cellSize = 8.0;
        this.halfSize = 64.0;

        this.floorHeights = {
            '-1': -4.5,
            '0': 0.0,
            '1': 4.5
        };

        this.isEnteringWalk = true;
        this.enterWalkProgress = 0;
        this.entranceDoorClosing = false;
        this.entranceDoorAngle = Math.PI * 0.58;
        this.hasWalkedInside = false;

        // Spawn-Schutz-Timer verhindert Dauer-Kills nach dem Respawn!
        this.spawnGraceTimer = 3.5;

        this.staticWallsByFloor = { '-1': [], '0': [], '1': [] };
        this.stairs = [];
        this.fleischis = [];
        this.exitPos = this.cellCenter(15, 0);
        this.time = 0;

        this.minimapContainer = document.getElementById('minimap-container');
        this.minimapHeader = document.getElementById('minimap-header');
        this.minimapCanvas = document.getElementById('minimap-canvas');
        this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

        this.initMaterials();
        this.buildMassiveHardLabyrinth();
    }

    cellCenter(cx, cz) {
        return new THREE.Vector3(
            -60.0 + cx * 8.0,
            0.0,
            -60.0 + cz * 8.0
        );
    }

    // Prüft, ob eine Position in der geschützten Start-Ecke (Zellen 0..2, 13..15 auf Ebene 0) liegt
    isInSpawnSafeZone(floorKey, x, z) {
        return floorKey === '0' && x < -38.0 && z > 38.0;
    }

    // 1. AUFWENDIGE 1024x1024 LABYRINTH-WANDTEXTUR (Viktorianische Damast-Tapete, Holz-Kassetten, Risse & Goldrahmen-Fleischi-Porträts!)
    createElaborateLabyrinthWallMaterial(theme = '0', portraitSrc = 'assets/textures/fleischi_face.png') {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');

        // Einheitlicher Viktorianischer Haunted-Mansion-Look (keine verwirrenden 3 grellen Etagenfarben!)
        const palettes = {
            '-1': { bg: '#190f11', stripe: '#231417', motif: 'rgba(148, 108, 62, 0.18)', wainscot: '#160b07', panel: '#0e0603', trim: '#52321b', gold: '#b98f40' },
            '0':  { bg: '#211114', stripe: '#2d161b', motif: 'rgba(168, 122, 66, 0.20)', wainscot: '#190c07', panel: '#100704', trim: '#5e391e', gold: '#c99d45' },
            '1':  { bg: '#1a1417', stripe: '#251c21', motif: 'rgba(155, 118, 72, 0.18)', wainscot: '#170c07', panel: '#0f0603', trim: '#56351d', gold: '#be9546' }
        };
        const pal = palettes[theme] || palettes['0'];

        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, 0, 1024, 1024);

        // Barocke Seiden-Damasttapete mit feinen Gold-Nadelstreifen & Fleur-de-Lis-Ornamenten
        for (let x = 0; x < 1024; x += 64) {
            ctx.fillStyle = (x / 64) % 2 === 0 ? pal.stripe : pal.bg;
            ctx.fillRect(x, 0, 32, 668);

            ctx.strokeStyle = 'rgba(205, 160, 82, 0.14)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x + 3, 44); ctx.lineTo(x + 3, 668);
            ctx.moveTo(x + 29, 44); ctx.lineTo(x + 29, 668);
            ctx.stroke();

            for (let y = 84; y < 650; y += 92) {
                const cx = x + 16;
                ctx.fillStyle = pal.motif;
                ctx.beginPath();
                ctx.moveTo(cx, y - 26);
                ctx.quadraticCurveTo(cx + 19, y - 6, cx + 11, y + 6);
                ctx.quadraticCurveTo(cx + 4, y + 19, cx, y + 26);
                ctx.quadraticCurveTo(cx - 4, y + 19, cx - 11, y + 6);
                ctx.quadraticCurveTo(cx - 19, y - 6, cx, y - 26);
                ctx.fill();

                ctx.strokeStyle = 'rgba(220, 175, 95, 0.14)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.arc(cx, y, 7, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Gewebte Textil-Struktur
        for (let y = 46; y < 668; y += 4) {
            ctx.fillStyle = y % 8 === 0 ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 225, 180, 0.025)';
            ctx.fillRect(0, y, 1024, 1);
        }

        // Tiefen-Schatten unter der Decke
        const topShade = ctx.createLinearGradient(0, 36, 0, 230);
        topShade.addColorStop(0, 'rgba(0, 0, 0, 0.80)');
        topShade.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = topShade;
        ctx.fillRect(0, 36, 1024, 194);

        // Profilierte Decken-Stuckleiste mit Zahnschnitt
        ctx.fillStyle = '#0c0503';
        ctx.fillRect(0, 0, 1024, 30);
        ctx.fillStyle = pal.trim;
        ctx.fillRect(0, 30, 1024, 16);
        ctx.fillStyle = '#200f07';
        for (let dx = 4; dx < 1024; dx += 24) {
            ctx.fillRect(dx, 33, 12, 10);
        }

        // Untere schwere Mahagoni-Wandvertäfelung (Wainscoting, y = 668..1024)
        ctx.fillStyle = pal.wainscot;
        ctx.fillRect(0, 668, 1024, 356);
        for (let i = 0; i < 320; i++) {
            const wy = 682 + Math.random() * 315;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 0, 0, 0.30)' : 'rgba(145, 82, 38, 0.09)';
            ctx.fillRect(0, wy, 1024, 1.5 + Math.random() * 2.5);
        }

        // Chair Rail mit gedämpfter Goldkante
        ctx.fillStyle = pal.trim;
        ctx.fillRect(0, 658, 1024, 22);
        ctx.fillStyle = 'rgba(218, 172, 86, 0.34)';
        ctx.fillRect(0, 661, 1024, 3);
        ctx.fillStyle = '#060201';
        ctx.fillRect(0, 680, 1024, 8);

        // 8 tief gefräste Herrenhaus-Holzkassetten mit 3D-Lichtfase & Schatten
        for (let x = 18; x < 1024; x += 128) {
            ctx.fillStyle = pal.panel;
            ctx.fillRect(x, 706, 92, 256);
            ctx.strokeStyle = pal.trim;
            ctx.lineWidth = 6;
            ctx.strokeRect(x + 3, 709, 86, 250);
            ctx.strokeStyle = 'rgba(220, 170, 95, 0.22)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 12, 948); ctx.lineTo(x + 12, 718); ctx.lineTo(x + 80, 718);
            ctx.stroke();
            ctx.strokeStyle = '#040100';
            ctx.lineWidth = 4;
            ctx.strokeRect(x + 14, 720, 64, 228);
            ctx.fillStyle = '#1b0d07';
            ctx.fillRect(x + 22, 728, 48, 212);
        }

        ctx.fillStyle = '#0a0402';
        ctx.fillRect(0, 976, 1024, 48);
        ctx.fillStyle = pal.trim;
        ctx.fillRect(0, 976, 1024, 6);

        // Gealterte Feuchtigkeits-Patina & feine Tapetenrisse
        for (let i = 0; i < 55; i++) {
            const gx = Math.random() * 1024;
            const gy = Math.random() * 960;
            const gr = 28 + Math.random() * 90;
            const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
            g.addColorStop(0, i % 4 === 0 ? 'rgba(42, 6, 4, 0.34)' : 'rgba(5, 3, 2, 0.48)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(gx, gy, gr, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.strokeStyle = 'rgba(6, 3, 2, 0.58)';
        ctx.lineWidth = 2;
        for (let c = 0; c < 6; c++) {
            let cx = Math.random() * 1024;
            let cy = 60 + Math.random() * 480;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            for (let s = 0; s < 5; s++) {
                cx += (Math.random() - 0.5) * 44;
                cy += 15 + Math.random() * 35;
                ctx.lineTo(cx, cy);
            }
            ctx.stroke();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;

        const img = new Image();
        img.src = portraitSrc;
        img.onload = () => {
            // Statt lose schwebender Köpfe: 4 prunkvolle gerahmte Gemälde / Medaillons mit Glas-Schattierung in der Tapete!
            const frames = [
                { x: 512, y: 360, w: 380, h: 500, oval: false }
            ];

            for (const fr of frames) {
                ctx.save();
                ctx.translate(fr.x, fr.y);

                // Schlagschatten des Bilderrahmens auf der Tapete
                ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
                if (fr.oval) {
                    ctx.beginPath();
                    ctx.ellipse(6, 8, fr.w / 2 + 14, fr.h / 2 + 14, 0, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    ctx.fillRect(-fr.w / 2 - 10, -fr.h / 2 - 8, fr.w + 26, fr.h + 26);
                }

                // Äußerer Barock-/Goldrahmen
                ctx.fillStyle = pal.gold;
                ctx.strokeStyle = '#1a0d04';
                ctx.lineWidth = 6;
                if (fr.oval) {
                    ctx.beginPath();
                    ctx.ellipse(0, 0, fr.w / 2 + 12, fr.h / 2 + 12, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                } else {
                    ctx.fillRect(-fr.w / 2 - 12, -fr.h / 2 - 12, fr.w + 24, fr.h + 24);
                    ctx.strokeRect(-fr.w / 2 - 12, -fr.h / 2 - 12, fr.w + 24, fr.h + 24);
                }

                // Dunkler Gemälde-Hintergrund + Fleischi-Porträt
                ctx.fillStyle = '#120804';
                ctx.beginPath();
                if (fr.oval) {
                    ctx.ellipse(0, 0, fr.w / 2, fr.h / 2, 0, 0, Math.PI * 2);
                } else {
                    ctx.rect(-fr.w / 2, -fr.h / 2, fr.w, fr.h);
                }
                ctx.fill();
                ctx.clip();

                ctx.globalAlpha = 0.88;
                const sc = Math.max(fr.w / img.width, fr.h / img.height);
                ctx.drawImage(img, -img.width * sc / 2, -img.height * sc / 2, img.width * sc, img.height * sc);

                // Gealterte Gemälde-Vignette & Firnis-Risse über dem Porträt
                const vig = ctx.createRadialGradient(0, 0, fr.w * 0.15, 0, 0, fr.w * 0.65);
                vig.addColorStop(0, 'rgba(40, 20, 5, 0.05)');
                vig.addColorStop(1, 'rgba(5, 2, 0, 0.78)');
                ctx.fillStyle = vig;
                ctx.fillRect(-fr.w / 2, -fr.h / 2, fr.w, fr.h);

                ctx.restore();
            }

            tex.needsUpdate = true;
        };

        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.032,
            roughness: 0.72,
            metalness: 0.10
        });
    }

    // 2. NAHTLOSE ANTIKE HERRENHAUS-EICHENDIELEN (Lange Holzdielen ohne 4-Eck-Kacheln!)
    createElaborateLabyrinthFloorMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#140a05';
        ctx.fillRect(0, 0, 1024, 1024);

        const numRows = 12;
        const plankH = 1024 / numRows;

        for (let row = 0; row < numRows; row++) {
            const y = row * plankH;
            // Versetzte Stöße für durchgehende lange Landhausdielen
            const joint1 = ((row * 317 + 110) % 720) + 140;
            const segments = [
                { x: 0, w: joint1 },
                { x: joint1, w: 1024 - joint1 }
            ];

            for (const seg of segments) {
                const tone = 30 + Math.floor(Math.random() * 18);
                const r = tone + 22;
                const g = Math.floor(tone * 0.68) + 6;
                const b = Math.max(6, Math.floor(tone * 0.34));

                ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
                ctx.fillRect(seg.x + 1, y + 2, seg.w - 2, plankH - 4);

                // Feine, fließende Holzmaserung entlang der gesamten Diele
                for (let i = 0; i < 42; i++) {
                    const gy = y + 3 + Math.random() * (plankH - 6);
                    const gh = 0.8 + Math.random() * 2.2;
                    ctx.fillStyle = i % 2 === 0 ? 'rgba(9, 4, 1, 0.28)' : 'rgba(165, 110, 58, 0.10)';
                    ctx.fillRect(seg.x + 2, gy, seg.w - 4, gh);
                }

                // Gelegentliche natürliche Astlöcher im Eichenholz
                if (Math.random() < 0.45 && seg.w > 180) {
                    const kx = seg.x + 55 + Math.random() * (seg.w - 110);
                    const ky = y + 18 + Math.random() * (plankH - 36);
                    const kr = 5 + Math.random() * 7;
                    const kg = ctx.createRadialGradient(kx, ky, 1, kx, ky, kr * 2.4);
                    kg.addColorStop(0, '#090301');
                    kg.addColorStop(0.55, '#210f06');
                    kg.addColorStop(1, 'rgba(30, 14, 5, 0)');
                    ctx.fillStyle = kg;
                    ctx.beginPath();
                    ctx.ellipse(kx, ky, kr * 2.4, kr * 0.85, 0, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Sanfte Lichtkante oben & dunkle Nut-Fuge unten
                ctx.fillStyle = 'rgba(210, 155, 95, 0.08)';
                ctx.fillRect(seg.x + 2, y + 2, seg.w - 4, 2);
                ctx.fillStyle = '#070301';
                ctx.fillRect(seg.x, y + plankH - 3, seg.w, 3);
                ctx.fillRect(seg.x, y, 3, plankH);

                // Dezente geschmiedete Dielennägel an den Endstößen
                ctx.fillStyle = '#0a0502';
                for (const ny of [y + 16, y + plankH - 16]) {
                    ctx.beginPath();
                    ctx.arc(seg.x + 12, ny, 2.5, 0, Math.PI * 2);
                    ctx.arc(seg.x + seg.w - 12, ny, 2.5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        // Realistische gealterte Laufspuren, Staub & Patina
        for (let i = 0; i < 75; i++) {
            const x = Math.random() * 1024;
            const y = Math.random() * 1024;
            const r = 28 + Math.random() * 95;
            const g = ctx.createRadialGradient(x, y, 2, x, y, r);
            g.addColorStop(0, i % 5 === 0 ? 'rgba(38, 6, 5, 0.28)' : 'rgba(6, 3, 1, 0.42)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;

        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.032,
            roughness: 0.48,
            metalness: 0.10
        });
    }

    createMansionCeilingMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0e0704';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 256) {
            for (let x = 0; x < 512; x += 256) {
                ctx.fillStyle = '#180d07';
                ctx.fillRect(x + 14, y + 14, 228, 228);
                ctx.strokeStyle = '#3a2011';
                ctx.lineWidth = 10;
                ctx.strokeRect(x + 16, y + 16, 224, 224);
                ctx.strokeStyle = '#070301';
                ctx.lineWidth = 6;
                ctx.strokeRect(x + 34, y + 34, 188, 188);
                ctx.strokeStyle = 'rgba(185, 140, 66, 0.25)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(x + 128, y + 128, 36, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.03, roughness: 0.78, metalness: 0.08 });
    }

    // 3. HERRENHAUS-PRUNKTREPPE (Mahagoni-Stufen + Burgunder-Teppichläufer + Messingstangen)
    createElaborateStairMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#210f08';
        ctx.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 90; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.3)' : 'rgba(145,82,36,0.12)';
            ctx.fillRect(0, Math.random() * 256, 512, 3);
        }

        ctx.fillStyle = '#480a0e';
        ctx.fillRect(68, 0, 376, 256);
        ctx.fillStyle = '#9a712b';
        ctx.fillRect(80, 0, 12, 256);
        ctx.fillRect(420, 0, 12, 256);
        for (let y = 0; y < 256; y += 6) {
            ctx.fillStyle = y % 12 === 0 ? 'rgba(0,0,0,0.24)' : 'rgba(255,195,140,0.05)';
            ctx.fillRect(68, y, 376, 2);
        }

        ctx.fillStyle = '#b98d36';
        ctx.fillRect(0, 0, 512, 14);
        ctx.fillRect(0, 242, 512, 14);
        ctx.fillStyle = '#ecd07c';
        ctx.fillRect(0, 3, 512, 4);
        ctx.fillRect(0, 245, 512, 4);

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.028,
            emissive: 0x160a04,
            roughness: 0.54,
            metalness: 0.24
        });
    }

    initMaterials() {
        this.wallMaterials = {
            '-1': this.createElaborateLabyrinthWallMaterial('-1'),
            '0': this.createElaborateLabyrinthWallMaterial('0'),
            '1': this.createElaborateLabyrinthWallMaterial('1')
        };
        this.wallMaterialsNoel = {
            '-1': this.createElaborateLabyrinthWallMaterial('-1', 'assets/textures/noel.png'),
            '0': this.createElaborateLabyrinthWallMaterial('0', 'assets/textures/noel.png'),
            '1': this.createElaborateLabyrinthWallMaterial('1', 'assets/textures/noel.png')
        };
        this.floorMat = this.createElaborateLabyrinthFloorMaterial();
        this.ceilingMat = this.createMansionCeilingMaterial();
        this.stairMat = this.createElaborateStairMaterial();
        this.darkTrimWoodMat = new THREE.MeshStandardMaterial({ color: 0x241108, roughness: 0.52, metalness: 0.12 });
        this.brassAccentMat = new THREE.MeshStandardMaterial({ color: 0xb98d36, roughness: 0.28, metalness: 0.84 });
    }

    seededRandom(seed) {
        let s = seed % 2147483647;
        if (s <= 0) s += 2147483646;
        return () => {
            s = (s * 16807) % 2147483647;
            return (s - 1) / 2147483646;
        };
    }

    getSectorId(floorKey, cx, cz) {
        if (floorKey === '0') {
            const east = cx >= 8 ? 1 : 0;
            const north = cz < 8 ? 2 : 0;
            return east + north;
        } else if (floorKey === '-1') {
            if (cx < 7) return 10;
            if (cz >= 9) return 11;
            return 12;
        } else {
            if (cz < 7 && cx < 11) return 20;
            if (cz >= 7 && cx < 9) return 21;
            return 22;
        }
    }

    buildLabyrinthEntranceDoor() {
        const doorContainer = new THREE.Group();
        doorContainer.position.set(-60.0, 0.0, 63.72);

        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a0805, roughness: 0.5 });
        const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.35), frameMat);
        frameL.position.set(-0.68, 1.27, 0);
        const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.55, 0.35), frameMat);
        frameR.position.set(0.68, 1.27, 0);
        const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.16, 0.35), frameMat);
        frameTop.position.set(0, 2.50, 0);
        doorContainer.add(frameL, frameR, frameTop);

        this.entranceDoorHinge = new THREE.Group();
        this.entranceDoorHinge.position.set(-0.6, 0, -0.05);
        this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;

        const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x2e150a, roughness: 0.46, metalness: 0.12 });
        const doorInsetMat = new THREE.MeshStandardMaterial({ color: 0x1c0b05, roughness: 0.54, metalness: 0.08 });
        const handleMat = new THREE.MeshStandardMaterial({ color: 0xd4a843, emissive: 0x241604, metalness: 0.9, roughness: 0.22 });

        // Profilierte 3D-Herrenhaus-Kassettentür mit 4 vertieften Holzfeldern & Messing-Klinke
        const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.22, 2.46, 0.10), doorWoodMat);
        doorPanel.position.set(0.61, 1.23, 0);
        this.entranceDoorHinge.add(doorPanel);

        for (const [px, py, pw, ph] of [[0.34, 1.82, 0.38, 0.84], [0.88, 1.82, 0.38, 0.84], [0.34, 0.68, 0.38, 0.92], [0.88, 0.68, 0.38, 0.92]]) {
            const trimOuter = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.06, ph + 0.06, 0.13), this.darkTrimWoodMat);
            trimOuter.position.set(px, py, 0);
            const inset = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.02, ph - 0.02, 0.14), doorInsetMat);
            inset.position.set(px, py, 0);
            this.entranceDoorHinge.add(trimOuter, inset);
        }
        // Messing-Türschild + echte Klinke
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.13), handleMat);
        plate.position.set(1.06, 1.12, 0);
        const handleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10), handleMat);
        handleNeck.rotation.x = Math.PI / 2;
        handleNeck.position.set(1.06, 1.15, 0);
        const handleLever = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.028), handleMat);
        handleLever.position.set(1.00, 1.15, -0.09);
        this.entranceDoorHinge.add(plate, handleNeck, handleLever);

        doorContainer.add(this.entranceDoorHinge);
        this.group.add(doorContainer);
    }

    buildMassiveHardLabyrinth() {
        this.physics.setMode('labyrinth', { minX: -63.3, maxX: 63.3, minZ: -63.3, maxZ: 63.3 });

        const startPos = this.cellCenter(0, 15);
        this.player.groundY = 0.0;
        this.player.position.set(startPos.x, 1.6, 63.1);
        this.camera.position.set(startPos.x, 1.6, 63.1);

        if (this.minimapContainer) {
            this.minimapContainer.style.display = 'block';
        }

        const ambLight = new THREE.AmbientLight(0xd8b282, 0.68);
        this.group.add(ambLight);

        this.playerLight = new THREE.PointLight(0xffcc88, 3.0, 24);
        this.group.add(this.playerLight);

        this.buildLabyrinthEntranceDoor();

        const stairDefs = [
            { cx: 2, cz: 12, fromFloor: '0', toFloor: '-1', enterSide: 'S', exitSide: 'N' },
            { cx: 5, cz: 10, fromFloor: '0', toFloor: '-1', enterSide: 'S', exitSide: 'N' },
            { cx: 4, cz: 13, fromFloor: '0', toFloor: '1', enterSide: 'W', exitSide: 'E' },
            { cx: 6, cz: 14, fromFloor: '0', toFloor: '-1', enterSide: 'W', exitSide: 'E' },

            { cx: 2, cz: 5, fromFloor: '-1', toFloor: '0', enterSide: 'S', exitSide: 'N' },
            { cx: 5, cz: 3, fromFloor: '-1', toFloor: '0', enterSide: 'S', exitSide: 'N' },

            { cx: 3, cz: 2, fromFloor: '0', toFloor: '1', enterSide: 'W', exitSide: 'E' },
            { cx: 6, cz: 5, fromFloor: '0', toFloor: '1', enterSide: 'W', exitSide: 'E' },

            { cx: 8, cz: 6, fromFloor: '1', toFloor: '0', enterSide: 'N', exitSide: 'S' },
            { cx: 8, cz: 11, fromFloor: '1', toFloor: '0', enterSide: 'W', exitSide: 'E' },
            { cx: 10, cz: 13, fromFloor: '-1', toFloor: '0', enterSide: 'W', exitSide: 'E' },

            { cx: 12, cz: 9, fromFloor: '0', toFloor: '-1', enterSide: 'S', exitSide: 'N' },
            { cx: 14, cz: 11, fromFloor: '0', toFloor: '1', enterSide: 'S', exitSide: 'N' },

            { cx: 10, cz: 4, fromFloor: '-1', toFloor: '0', enterSide: 'S', exitSide: 'N' },
            { cx: 12, cz: 5, fromFloor: '1', toFloor: '0', enterSide: 'S', exitSide: 'N' },
            { cx: 14, cz: 3, fromFloor: '1', toFloor: '0', enterSide: 'S', exitSide: 'N' }
        ];

        const stairCellLookup = new Map();
        for (const sd of stairDefs) {
            stairCellLookup.set(`${sd.cx},${sd.cz}`, sd);
            this.buildWalkableStaircase(sd);
        }

        for (let cx = 0; cx < this.gridCount; cx++) {
            for (let cz = 0; cz < this.gridCount; cz++) {
                const key = `${cx},${cz}`;
                const sd = stairCellLookup.get(key);
                const center = this.cellCenter(cx, cz);

                for (const fk of ['-1', '0', '1']) {
                    const fy = this.floorHeights[fk];
                    if (sd && (sd.fromFloor === fk || sd.toFloor === fk)) {
                        continue;
                    }

                    const slab = new THREE.Mesh(this.createWorldScaledBoxGeometry(8.0, 0.3, 8.0, 4.0), this.floorMat);
                    slab.position.set(center.x, fy - 0.15, center.z);
                    this.group.add(slab);
                    this.physics.addRamp(center.x - 4.0, center.x + 4.0, center.z - 4.0, center.z + 4.0, fy, fy, 'z');
                }
            }
        }

        const roof = new THREE.Mesh(this.createWorldScaledBoxGeometry(128.0, 0.3, 128.0, 4.0), this.ceilingMat);
        roof.position.set(0, 9.0, 0);
        this.group.add(roof);

        this.buildMazeWallsForFloor('0', this.generateSectorMazeEdges('0', stairCellLookup, 101));
        this.buildMazeWallsForFloor('-1', this.generateSectorMazeEdges('-1', stairCellLookup, 202));
        this.buildMazeWallsForFloor('1', this.generateSectorMazeEdges('1', stairCellLookup, 303));
        this.buildMansionArchitecturalDetails(stairCellLookup);

        this.buildFinalExitOnMiddleFloor();
        this.spawnHardFleischis();

        const hud = document.getElementById('hud-message');
        if (hud) {
            hud.innerText = "FINDE DEN WEG ÜBER DIE 3 EBENEN ZUM AUSGANG IM NORDOSTEN!";
            hud.style.color = '#ffaa00';
            hud.style.display = 'block';
            setTimeout(() => { hud.style.display = 'none'; }, 4500);
        }
    }

    edgeKey(c1, r1, c2, r2) {
        if (c1 < c2 || (c1 === c2 && r1 < r2)) {
            return `${c1},${r1}-${c2},${r2}`;
        }
        return `${c2},${r2}-${c1},${r1}`;
    }

    generateSectorMazeEdges(floorKey, stairCellLookup, seed) {
        const rand = this.seededRandom(seed);
        const edges = new Set();
        const N = this.gridCount;

        const isStairCell = (cx, cz) => stairCellLookup.has(`${cx},${cz}`);

        for (const sd of stairCellLookup.values()) {
            let openSide = null;
            if (sd.fromFloor === floorKey) openSide = sd.enterSide;
            else if (sd.toFloor === floorKey) openSide = sd.exitSide;

            if (openSide) {
                let nx = sd.cx;
                let nz = sd.cz;
                if (openSide === 'N') nz--;
                else if (openSide === 'S') nz++;
                else if (openSide === 'W') nx--;
                else if (openSide === 'E') nx++;

                if (nx >= 0 && nx < N && nz >= 0 && nz < N) {
                    edges.add(this.edgeKey(sd.cx, sd.cz, nx, nz));
                }
            }
        }

        const visited = Array.from({ length: N }, () => Array(N).fill(false));

        for (let startX = 0; startX < N; startX++) {
            for (let startZ = 0; startZ < N; startZ++) {
                if (visited[startX][startZ] || isStairCell(startX, startZ)) continue;

                const sector = this.getSectorId(floorKey, startX, startZ);
                const stack = [[startX, startZ]];
                visited[startX][startZ] = true;

                while (stack.length > 0) {
                    const [cx, cz] = stack[stack.length - 1];
                    const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];

                    for (let i = dirs.length - 1; i > 0; i--) {
                        const j = Math.floor(rand() * (i + 1));
                        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
                    }

                    let moved = false;
                    for (const [dx, dz] of dirs) {
                        const nx = cx + dx;
                        const nz = cz + dz;
                        if (
                            nx >= 0 && nx < N && nz >= 0 && nz < N &&
                            !visited[nx][nz] &&
                            !isStairCell(nx, nz) &&
                            this.getSectorId(floorKey, nx, nz) === sector
                        ) {
                            visited[nx][nz] = true;
                            edges.add(this.edgeKey(cx, cz, nx, nz));
                            stack.push([nx, nz]);
                            moved = true;
                            break;
                        }
                    }
                    if (!moved) {
                        stack.pop();
                    }
                }
            }
        }

        for (let cx = 0; cx < N; cx++) {
            for (let cz = 0; cz < N; cz++) {
                if (isStairCell(cx, cz)) continue;
                const sector = this.getSectorId(floorKey, cx, cz);
                const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];

                let openCount = 0;
                const closedValidNeighbors = [];

                for (const [dx, dz] of dirs) {
                    const nx = cx + dx;
                    const nz = cz + dz;
                    if (nx >= 0 && nx < N && nz >= 0 && nz < N) {
                        if (edges.has(this.edgeKey(cx, cz, nx, nz))) {
                            openCount++;
                        } else if (!isStairCell(nx, nz) && this.getSectorId(floorKey, nx, nz) === sector) {
                            closedValidNeighbors.push([nx, nz]);
                        }
                    }
                }

                if (openCount <= 1 && closedValidNeighbors.length > 0) {
                    const pick = closedValidNeighbors[Math.floor(rand() * closedValidNeighbors.length)];
                    edges.add(this.edgeKey(cx, cz, pick[0], pick[1]));
                }
            }
        }

        return edges;
    }

    buildWalkableStaircase(sd) {
        const center = this.cellCenter(sd.cx, sd.cz);
        const yFrom = this.floorHeights[sd.fromFloor];
        const yTo = this.floorHeights[sd.toFloor];

        let axis = 'z';
        let startY = yFrom;
        let endY = yTo;

        if (sd.enterSide === 'N' && sd.exitSide === 'S') {
            axis = 'z';
            startY = yFrom;
            endY = yTo;
        } else if (sd.enterSide === 'S' && sd.exitSide === 'N') {
            axis = 'z';
            startY = yTo;
            endY = yFrom;
        } else if (sd.enterSide === 'W' && sd.exitSide === 'E') {
            axis = 'x';
            startY = yFrom;
            endY = yTo;
        } else if (sd.enterSide === 'E' && sd.exitSide === 'W') {
            axis = 'x';
            startY = yTo;
            endY = yFrom;
        }

        const margin = 0.65;
        const rampSpan = 8.0 - 2 * margin;
        const numSteps = 20;

        if (axis === 'z') {
            const padN = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, margin + 0.2), this.stairMat);
            padN.position.set(center.x, startY - 0.15, center.z - 4.0 + margin / 2);
            const padS = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.3, margin + 0.2), this.stairMat);
            padS.position.set(center.x, endY - 0.15, center.z + 4.0 - margin / 2);
            this.group.add(padN, padS);

            for (let i = 0; i < numSteps; i++) {
                const t = (i + 0.5) / numSteps;
                const sy = startY + t * (endY - startY);
                const sz = (center.z - 4.0 + margin) + t * rampSpan;
                const step = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.28, (rampSpan / numSteps) + 0.08), this.stairMat);
                step.position.set(center.x, sy - 0.12, sz);
                this.group.add(step);
            }
        } else {
            const padW = new THREE.Mesh(new THREE.BoxGeometry(margin + 0.2, 0.3, 7.6), this.stairMat);
            padW.position.set(center.x - 4.0 + margin / 2, startY - 0.15, center.z);
            const padE = new THREE.Mesh(new THREE.BoxGeometry(margin + 0.2, 0.3, 7.6), this.stairMat);
            padE.position.set(center.x + 4.0 - margin / 2, endY - 0.15, center.z);
            this.group.add(padW, padE);

            for (let i = 0; i < numSteps; i++) {
                const t = (i + 0.5) / numSteps;
                const sy = startY + t * (endY - startY);
                const sx = (center.x - 4.0 + margin) + t * rampSpan;
                const step = new THREE.Mesh(new THREE.BoxGeometry((rampSpan / numSteps) + 0.08, 0.28, 7.4), this.stairMat);
                step.position.set(sx, sy - 0.12, center.z);
                this.group.add(step);
            }
        }

        // Profilierte 3D-Mahagoni-Treppenwangen & Handläufe links/rechts der Prunktreppe
        const railLen = Math.hypot(rampSpan, endY - startY);
        const pitch = Math.atan2(endY - startY, rampSpan);
        const midY = (startY + endY) / 2;
        for (const side of [-3.58, 3.58]) {
            const rail = new THREE.Mesh(
                new THREE.BoxGeometry(axis === 'z' ? 0.16 : railLen, 0.14, axis === 'z' ? railLen : 0.16),
                this.darkTrimWoodMat
            );
            if (axis === 'z') {
                rail.position.set(center.x + side, midY + 0.92, center.z);
                rail.rotation.x = -pitch;
            } else {
                rail.position.set(center.x, midY + 0.92, center.z + side);
                rail.rotation.z = pitch;
            }
            this.group.add(rail);

            for (const endOff of [-3.1, 0, 3.1]) {
                const tP = (endOff + 3.4) / 6.8;
                const py = startY + tP * (endY - startY);
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 0.18), this.darkTrimWoodMat);
                const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), this.brassAccentMat);
                if (axis === 'z') {
                    post.position.set(center.x + side, py + 0.45, center.z + endOff);
                    finial.position.set(center.x + side, py + 1.04, center.z + endOff);
                } else {
                    post.position.set(center.x + endOff, py + 0.45, center.z + side);
                    finial.position.set(center.x + endOff, py + 1.04, center.z + side);
                }
                this.group.add(post, finial);
            }
        }

        const stairLight = new THREE.PointLight(0xffb454, 2.5, 15);
        stairLight.position.set(center.x, Math.max(yFrom, yTo) + 2.8, center.z);
        this.group.add(stairLight);

        this.physics.addRamp(
            center.x - 4.0, center.x + 4.0,
            center.z - 4.0, center.z + 4.0,
            startY, endY, axis, null, margin
        );

        this.stairs.push({
            cx: sd.cx,
            cz: sd.cz,
            x: center.x,
            z: center.z,
            fromFloor: sd.fromFloor,
            toFloor: sd.toFloor
        });
    }

    buildMazeWallsForFloor(floorKey, openEdges) {
        const fy = this.floorHeights[floorKey];
        const wallH = 4.35;
        const wallY = fy + wallH / 2 - 0.1;
        const mat = this.wallMaterials[floorKey];
        const noelMat = this.wallMaterialsNoel[floorKey];
        const N = this.gridCount;

        this.addWallSegment(0, wallY, -64.0, 128.5, wallH, 0.5, mat, floorKey, fy);
        this.addWallSegment(0, wallY, 64.0, 128.5, wallH, 0.5, mat, floorKey, fy);
        this.addWallSegment(-64.0, wallY, 0, 0.5, wallH, 128.5, mat, floorKey, fy);
        this.addWallSegment(64.0, wallY, 0, 0.5, wallH, 128.5, mat, floorKey, fy);

        for (let cx = 0; cx < N - 1; cx++) {
            for (let cz = 0; cz < N; cz++) {
                if (!openEdges.has(this.edgeKey(cx, cz, cx + 1, cz))) {
                    const wx = -56.0 + cx * 8.0;
                    const wz = -60.0 + cz * 8.0;
                    this.addWallSegment(wx, wallY, wz, 0.5, wallH, 8.2, ((cx * 7 + cz * 3) % 3 === 0) ? noelMat : mat, floorKey, fy);
                }
            }
        }

        for (let cx = 0; cx < N; cx++) {
            for (let cz = 0; cz < N - 1; cz++) {
                if (!openEdges.has(this.edgeKey(cx, cz, cx, cz + 1))) {
                    const wx = -60.0 + cx * 8.0;
                    const wz = -56.0 + cz * 8.0;
                    this.addWallSegment(wx, wallY, wz, 8.2, wallH, 0.5, ((cx * 5 + cz * 2) % 3 === 0) ? noelMat : mat, floorKey, fy);
                }
            }
        }
    }

    addWallSegment(x, y, z, w, h, d, mat, floorKey, fy) {
        const mesh = new THREE.Mesh(this.createWorldScaledBoxGeometry(w, h, d, 4.0), mat);
        mesh.position.set(x, y, z);
        this.group.add(mesh);

        const obs = this.physics.addObstacle(x - w / 2, x + w / 2, z - d / 2, z + d / 2, fy + 0.15, fy + 3.85);
        this.staticWallsByFloor[floorKey].push({
            x, z, w, d,
            minX: x - w / 2, maxX: x + w / 2,
            minZ: z - d / 2, maxZ: z + d / 2
        });
        return obs;
    }

    // ECHTE 3D-HERRENHAUS-ARCHITEKTUR VIA INSTANCEDMESH (60 FPS): Eck-Pilaster, Kapitelle, Sockel & Deckenbalken!
    buildMansionArchitecturalDetails(stairCellLookup = new Map()) {
        const pilasterPositions = [];
        const beamPositions = [];
        const wallTrimTransforms = [];
        const N = this.gridCount;

        // Prüft, ob Zelle (cx, cz) auf Stockwerk fk ein offener Treppenschacht ist (Decke darf dort KEINE Balken haben!)
        const isStairOpeningAtCeiling = (fk, cx, cz) => {
            const sd = stairCellLookup.get(`${cx},${cz}`);
            if (!sd) return false;
            // Treppe zwischen fk und dem Stockwerk direkt darüber schneidet die Decke von fk auf!
            if (fk === '-1' && (sd.fromFloor === '-1' || sd.toFloor === '-1')) return true;
            if (fk === '0' && ((sd.fromFloor === '0' && sd.toFloor === '1') || (sd.fromFloor === '1' && sd.toFloor === '0') || sd.fromFloor === '-1' || sd.toFloor === '-1')) return true;
            if (fk === '1' && (sd.fromFloor === '1' || sd.toFloor === '1')) return true;
            return false;
        };

        for (const fk of ['-1', '0', '1']) {
            const fy = this.floorHeights[fk];
            for (let gx = 0; gx <= N; gx++) {
                for (let gz = 0; gz <= N; gz++) {
                    if ((gx + gz) % 2 !== 0) continue;
                    const px = -64.0 + gx * 8.0;
                    const pz = -64.0 + gz * 8.0;
                    const hasWall = this.staticWallsByFloor[fk].some(w =>
                        Math.abs(w.x - px) < 4.5 && Math.abs(w.z - pz) < 4.5
                    );
                    if (hasWall) {
                        pilasterPositions.push([px, fy, pz]);
                    }
                }
            }

            // 3D-Sockel- & Decken-Stuckleisten an jeder Innenwand
            for (const w of this.staticWallsByFloor[fk]) {
                if (w.w > 12 || w.d > 12) continue;
                wallTrimTransforms.push({ x: w.x, y: fy + 0.14, z: w.z, sx: w.w + 0.14, sy: 0.28, sz: w.d + 0.14 });
                wallTrimTransforms.push({ x: w.x, y: fy + 4.18, z: w.z, sx: w.w + 0.18, sy: 0.22, sz: w.d + 0.18 });
            }

            // Schwere 3D-Deckenbalken pro Zelle — TREPPENSCHÄCHTE WERDEN SAUBER AUSGESPART!
            for (let cx = 0; cx < N; cx++) {
                for (let cz = 0; cz < N; cz++) {
                    if (isStairOpeningAtCeiling(fk, cx, cz)) continue;
                    const c = this.cellCenter(cx, cz);
                    if (cx % 2 === 0) {
                        beamPositions.push({ x: c.x, y: fy + 4.24, z: c.z, sx: 0.30, sy: 0.22, sz: 8.0 });
                    }
                    if (cz % 2 === 0) {
                        beamPositions.push({ x: c.x, y: fy + 4.24, z: c.z, sx: 8.0, sy: 0.22, sz: 0.30 });
                    }
                }
            }
        }

        const dummy = new THREE.Object3D();

        if (pilasterPositions.length > 0) {
            const shaftMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 4.35, 0.72), this.darkTrimWoodMat, pilasterPositions.length);
            const capMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 0.26, 0.92), this.darkTrimWoodMat, pilasterPositions.length);
            const baseMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 0.34, 0.92), this.darkTrimWoodMat, pilasterPositions.length);
            const goldBandMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.84, 0.08, 0.84), this.brassAccentMat, pilasterPositions.length);

            pilasterPositions.forEach(([px, fy, pz], idx) => {
                dummy.position.set(px, fy + 2.17, pz);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                shaftMesh.setMatrixAt(idx, dummy.matrix);

                dummy.position.set(px, fy + 4.18, pz);
                dummy.updateMatrix();
                capMesh.setMatrixAt(idx, dummy.matrix);

                dummy.position.set(px, fy + 0.17, pz);
                dummy.updateMatrix();
                baseMesh.setMatrixAt(idx, dummy.matrix);

                dummy.position.set(px, fy + 3.96, pz);
                dummy.updateMatrix();
                goldBandMesh.setMatrixAt(idx, dummy.matrix);
            });
            this.group.add(shaftMesh, capMesh, baseMesh, goldBandMesh);
        }

        if (wallTrimTransforms.length > 0) {
            const trimMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.darkTrimWoodMat, wallTrimTransforms.length);
            wallTrimTransforms.forEach((t, idx) => {
                dummy.position.set(t.x, t.y, t.z);
                dummy.scale.set(t.sx, t.sy, t.sz);
                dummy.updateMatrix();
                trimMesh.setMatrixAt(idx, dummy.matrix);
            });
            this.group.add(trimMesh);
        }

        if (beamPositions.length > 0) {
            const beamMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.darkTrimWoodMat, beamPositions.length);
            beamPositions.forEach((b, idx) => {
                dummy.position.set(b.x, b.y, b.z);
                dummy.scale.set(b.sx, b.sy, b.sz);
                dummy.updateMatrix();
                beamMesh.setMatrixAt(idx, dummy.matrix);
            });
            this.group.add(beamMesh);
        }
    }

    buildFinalExitOnMiddleFloor() {
        // RIESIGE OFFENE 3D-DOPPELTÜR AM ENDE DES LABYRINTHS (Zelle 15,0 an der Nordwand!)
        const giantDoorGroup = new THREE.Group();
        this.exitPos.set(60.0, 0.0, -62.8);
        giantDoorGroup.position.set(60.0, 0.0, -63.65);

        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e0d06, roughness: 0.5, metalness: 0.3 });
        const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a1c0e, roughness: 0.55, metalness: 0.15 });
        const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0x553b00, metalness: 0.9, roughness: 0.2 });

        // Massiver 4.6m breiter und 4.2m hoher Türrahmen
        const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.2, 0.45), frameMat);
        pillarL.position.set(-2.15, 2.1, 0);
        const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.2, 0.45), frameMat);
        pillarR.position.set(2.15, 2.1, 0);
        const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.38, 0.5), frameMat);
        lintelTop.position.set(0, 4.05, 0);
        giantDoorGroup.add(pillarL, pillarR, lintelTop);

        // Leuchtendes Ausgangs-Portal tief im offenen Riesen-Türrahmen
        const exitPortal = new THREE.Mesh(
            new THREE.PlaneGeometry(3.95, 3.85),
            new THREE.MeshBasicMaterial({ color: 0x00ff66, side: THREE.DoubleSide })
        );
        exitPortal.position.set(0, 1.95, -0.05);
        giantDoorGroup.add(exitPortal);

        // Linker riesiger Türflügel (weit nach innen in den Raum aufgeschwungen!)
        const leftHinge = new THREE.Group();
        leftHinge.position.set(-1.98, 0, 0.12);
        leftHinge.rotation.y = -Math.PI * 0.62;
        const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 3.85, 0.16), doorWoodMat);
        leftWing.position.set(0.99, 1.925, 0);
        const leftHandle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), goldMat);
        leftHandle.position.set(1.72, 1.75, 0.14);
        leftWing.add(leftHandle);
        leftHinge.add(leftWing);
        giantDoorGroup.add(leftHinge);

        // Rechter riesiger Türflügel (weit nach innen in den Raum aufgeschwungen!)
        const rightHinge = new THREE.Group();
        rightHinge.position.set(1.98, 0, 0.12);
        rightHinge.rotation.y = Math.PI * 0.62;
        const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.98, 3.85, 0.16), doorWoodMat);
        rightWing.position.set(-0.99, 1.925, 0);
        const rightHandle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), goldMat);
        rightHandle.position.set(-1.72, 1.75, 0.14);
        rightWing.add(rightHandle);
        rightHinge.add(rightWing);
        giantDoorGroup.add(rightHinge);

        const exitLight = new THREE.PointLight(0x00ff66, 6.0, 24);
        exitLight.position.set(0, 2.8, 1.5);
        giantDoorGroup.add(exitLight);

        this.group.add(giantDoorGroup);
    }

    spawnHardFleischis() {
        const patrolConfigs = [
            // Weit weg vom Spieler-Spawn (0, 15) platziert!
            { floorKey: '0', startCell: [6, 12], dir: [1, 0] },
            { floorKey: '0', startCell: [7, 9], dir: [0, -1] },
            { floorKey: '0', startCell: [1, 4], dir: [1, 0] },
            { floorKey: '0', startCell: [5, 1], dir: [0, 1] },
            { floorKey: '0', startCell: [11, 12], dir: [1, 0] },
            { floorKey: '0', startCell: [13, 2], dir: [0, 1] },

            { floorKey: '-1', startCell: [1, 10], dir: [0, -1] },
            { floorKey: '-1', startCell: [4, 7], dir: [0, 1] },
            { floorKey: '-1', startCell: [3, 1], dir: [1, 0] },
            { floorKey: '-1', startCell: [9, 14], dir: [1, 0] },
            { floorKey: '-1', startCell: [13, 12], dir: [0, -1] },
            { floorKey: '-1', startCell: [11, 5], dir: [1, 0] },

            { floorKey: '1', startCell: [2, 12], dir: [1, 0] },
            { floorKey: '1', startCell: [6, 11], dir: [0, 1] },
            { floorKey: '1', startCell: [4, 4], dir: [1, 0] },
            { floorKey: '1', startCell: [8, 2], dir: [0, 1] },
            { floorKey: '1', startCell: [12, 8], dir: [0, -1] },
            { floorKey: '1', startCell: [14, 4], dir: [-1, 0] }
        ];

        for (const cfg of patrolConfigs) {
            const fy = this.floorHeights[cfg.floorKey];
            const c = this.cellCenter(cfg.startCell[0], cfg.startCell[1]);

            const entity = new FleischiMonster();
            const mGroup = entity.group;
            mGroup.position.set(c.x, fy, c.z);

            const warnLight = new THREE.PointLight(0xff2200, 3.2, 11.0);
            warnLight.position.set(0, 2.2, 0.4);
            mGroup.add(warnLight);

            const initDir = new THREE.Vector3(cfg.dir[0], 0, cfg.dir[1]).normalize();

            this.group.add(mGroup);
            this.fleischis.push({
                floorKey: cfg.floorKey,
                groundY: fy,
                entity,
                group: mGroup,
                spawnPos: new THREE.Vector3(c.x, fy, c.z),
                initialDir: initDir.clone(),
                moveDir: initDir.clone(),
                patrolSpeed: 4.3,
                chaseSpeed: 5.8
            });
        }
    }

    hasLineOfSight(floorKey, x1, z1, x2, z2) {
        const walls = this.staticWallsByFloor[floorKey] || [];
        const steps = 20;
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const px = x1 + (x2 - x1) * t;
            const pz = z1 + (z2 - z1) * t;

            for (const w of walls) {
                if (px >= w.minX - 0.2 && px <= w.maxX + 0.2 && pz >= w.minZ - 0.2 && pz <= w.maxZ + 0.2) {
                    return false;
                }
            }
        }
        return true;
    }

    getCurrentFloorKey() {
        const y = this.player.groundY;
        if (y < -2.25) return '-1';
        if (y > 2.25) return '1';
        return '0';
    }

    // WICHTIG: Setzt bei Tod ALLE Fleischis auf ihre ursprünglichen Startpunkte zurück + aktiviert 3.5s Spawn-Schutz!
    resetOnCatch() {
        const startPos = this.cellCenter(0, 15);
        this.player.groundY = 0.0;
        this.player.position.set(startPos.x, 1.6, startPos.z);
        this.camera.position.set(startPos.x, 1.6, startPos.z);
        this.spawnGraceTimer = 3.5;

        for (const f of this.fleischis) {
            f.group.position.copy(f.spawnPos);
            f.moveDir.copy(f.initialDir);
            f.entity.resetPose();
        }
    }

    drawMinimap(currentFloorKey) {
        if (!this.minimapCtx) return;
        const ctx = this.minimapCtx;
        const W = 244;
        const H = 244;

        if (this.minimapHeader) {
            this.minimapHeader.innerText = `Ebene ${currentFloorKey}`;
        }

        ctx.fillStyle = '#080402';
        ctx.fillRect(0, 0, W, H);

        const toMap = (val) => ((val + 64.0) / 128.0) * W;
        const toScale = (len) => (len / 128.0) * W;

        ctx.fillStyle = '#7a6040';
        const walls = this.staticWallsByFloor[currentFloorKey] || [];
        for (const w of walls) {
            ctx.fillRect(
                toMap(w.x - w.w / 2),
                toMap(w.z - w.d / 2),
                Math.max(1.5, toScale(w.w)),
                Math.max(1.5, toScale(w.d))
            );
        }

        for (const st of this.stairs) {
            if (st.fromFloor === currentFloorKey || st.toFloor === currentFloorKey) {
                const targetFloor = st.fromFloor === currentFloorKey ? st.toFloor : st.fromFloor;
                const sx = toMap(st.x - 3.6);
                const sz = toMap(st.z - 3.6);
                const sw = toScale(7.2);

                ctx.fillStyle = 'rgba(0, 200, 255, 0.5)';
                ctx.strokeStyle = '#00eeff';
                ctx.lineWidth = 1.2;
                ctx.fillRect(sx, sz, sw, sw);
                ctx.strokeRect(sx, sz, sw, sw);

                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 9px monospace';
                ctx.textAlign = 'center';
                ctx.fillText(targetFloor, toMap(st.x), toMap(st.z) + 3);
            }
        }

        const ex = toMap(this.exitPos.x);
        const ez = toMap(this.exitPos.z);
        if (currentFloorKey === '0') {
            ctx.fillStyle = '#00ff66';
            ctx.beginPath();
            ctx.arc(ex, ez, 5.5 + Math.sin(this.time * 6) * 1.5, 0, Math.PI * 2);
            ctx.fill();
        } else {
            ctx.strokeStyle = 'rgba(0, 255, 100, 0.45)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(ex, ez, 4.5, 0, Math.PI * 2);
            ctx.stroke();
        }

        for (const f of this.fleischis) {
            if (f.floorKey === currentFloorKey) {
                const fx = toMap(f.group.position.x);
                const fz = toMap(f.group.position.z);
                ctx.fillStyle = '#ff2222';
                ctx.beginPath();
                ctx.arc(fx, fz, 4.0, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        const px = toMap(this.player.position.x);
        const pz = toMap(this.player.position.z);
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
        if (this.spawnGraceTimer > 0) {
            this.spawnGraceTimer -= delta;
        }

        if (this.isEnteringWalk) {
            this.enterWalkProgress += delta * 1.45;
            const p = Math.min(1.0, this.enterWalkProgress);

            const walkZ = 63.1 - p * 3.1;
            const bobY = Math.sin(p * Math.PI * 4.0) * 0.045;
            this.player.position.set(-60.0, 1.6, walkZ);
            this.camera.position.set(-60.0, 1.6 + bobY, walkZ);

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
            } else {
                this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;
            }
        }

        const pPos = this.player.position;
        this.playerLight.position.set(pPos.x, pPos.y + 1.2, pPos.z);

        const currentFloorKey = this.getCurrentFloorKey();

        if (currentFloorKey === '0') {
            const distToExit = Math.hypot(pPos.x - this.exitPos.x, pPos.z - this.exitPos.z);
            if (distToExit < 2.6) {
                if (this.minimapContainer) this.minimapContainer.style.display = 'none';
                this.audio.playKeyPickup();
                this.onVictoryCallback();
                return;
            }
        }

        const playerInSafeSpawn = this.isInSpawnSafeZone(currentFloorKey, pPos.x, pPos.z) || this.spawnGraceTimer > 0;

        if (this.hasWalkedInside) {
            const isMpClient = !!(window.__fnsMultiplayerActive && typeof window.__fnsIsMpAuthority === 'function' && !window.__fnsIsMpAuthority());
            if (isMpClient && typeof window.__fnsApplyClientMonsters === 'function') {
                window.__fnsApplyClientMonsters('labyrinth', this.fleischis, delta);
                for (const f of this.fleischis) {
                    const sameFloor = (f.floorKey === currentFloorKey);
                    const horizDist = Math.hypot(pPos.x - f.group.position.x, pPos.z - f.group.position.z);
                    if (!playerInSafeSpawn && sameFloor && horizDist < 1.05) {
                        this.audio.playJumpscareSound();
                        if (this.onCaughtCallback) this.onCaughtCallback(f.entity, f.group);
                        return;
                    }
                }
                this.drawMinimap(currentFloorKey);
                return;
            }
            const allPlayers = (typeof window.__fnsGetAllPlayersInStage === 'function')
                ? window.__fnsGetAllPlayersInStage('labyrinth', pPos, currentFloorKey, playerInSafeSpawn)
                : [{ x: pPos.x, z: pPos.z, floorKey: currentFloorKey, inSafeZone: playerInSafeSpawn }];

            for (const f of this.fleischis) {
                const mPos = f.group.position;
                const sameFloor = (f.floorKey === currentFloorKey);
                const horizDist = Math.hypot(pPos.x - mPos.x, pPos.z - mPos.z);

                let chaseTarget = null;
                let bestDist = 14.5;
                for (const pl of allPlayers) {
                    if (pl.inSafeZone || pl.floorKey !== f.floorKey) continue;
                    const d = Math.hypot(pl.x - mPos.x, pl.z - mPos.z);
                    if (d < bestDist && this.hasLineOfSight(f.floorKey, mPos.x, mPos.z, pl.x, pl.z)) {
                        bestDist = d;
                        chaseTarget = pl;
                    }
                }
                const canSeePlayer = (chaseTarget !== null);

                f.entity.animate(delta, canSeePlayer, true);

                let speed = canSeePlayer ? f.chaseSpeed : f.patrolSpeed;
                if (canSeePlayer && chaseTarget) {
                    f.moveDir.set(chaseTarget.x - mPos.x, 0, chaseTarget.z - mPos.z).normalize();
                }

                const desiredPos = mPos.clone().addScaledVector(f.moveDir, speed * delta);

                // Fleischis dürfen niemals in die geschützte Start-Ecke (Spawn Safe-Zone) laufen!
                if (this.isInSpawnSafeZone(f.floorKey, desiredPos.x, desiredPos.z)) {
                    f.moveDir.negate();
                    continue;
                }

                const resolvedPos = this.physics.resolveMovement(mPos, desiredPos, 0.45, f.groundY);
                const movedDist = Math.hypot(resolvedPos.x - mPos.x, resolvedPos.z - mPos.z);

                mPos.x = resolvedPos.x;
                mPos.z = resolvedPos.z;

                if (movedDist < speed * delta * 0.35) {
                    const cardinalDirs = [
                        new THREE.Vector3(1, 0, 0),
                        new THREE.Vector3(-1, 0, 0),
                        new THREE.Vector3(0, 0, 1),
                        new THREE.Vector3(0, 0, -1)
                    ];
                    const validDirs = cardinalDirs.filter(d => {
                        const testTarget = mPos.clone().addScaledVector(d, 0.9);
                        if (this.isInSpawnSafeZone(f.floorKey, testTarget.x, testTarget.z)) return false;
                        const testRes = this.physics.resolveMovement(mPos, testTarget, 0.45, f.groundY);
                        return Math.hypot(testRes.x - mPos.x, testRes.z - mPos.z) > 0.6;
                    });

                    if (validDirs.length > 0) {
                        f.moveDir.copy(validDirs[Math.floor(Math.random() * validDirs.length)]);
                    } else {
                        f.moveDir.negate();
                    }
                }

                f.group.lookAt(mPos.x + f.moveDir.x, mPos.y, mPos.z + f.moveDir.z);

                if (!playerInSafeSpawn && sameFloor && horizDist < 1.05) {
                    this.audio.playJumpscareSound();
                    if (this.onCaughtCallback) {
                        this.onCaughtCallback(f.entity, f.group);
                    }
                    return;
                }
            }
        }

        this.drawMinimap(currentFloorKey);
    }
}

MultiFloorLabyrinthManager.prototype.createWorldScaledBoxGeometry = function(w, h, d, tileSize = 4.0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    const norm = geo.attributes.normal;
    const pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        const nz = Math.abs(norm.getZ(i));
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        if (ny > 0.5) {
            uv.setXY(i, (px + w / 2) / tileSize, (pz + d / 2) / tileSize);
        } else if (nx > 0.5) {
            uv.setXY(i, (pz + d / 2) / tileSize, (py + h / 2) / h);
        } else if (nz > 0.5) {
            uv.setXY(i, (px + w / 2) / tileSize, (py + h / 2) / h);
        }
    }
    uv.needsUpdate = true;
    return geo;
};


/* === FNS STICKER HOOK === */
if (typeof window !== 'undefined' && typeof MultiFloorLabyrinthManager !== 'undefined') {
  window.__FNS_REGISTER_LEVEL_CLASS__ = window.__FNS_REGISTER_LEVEL_CLASS__ || [];
  window.__FNS_REGISTER_LEVEL_CLASS__.push({ key: 'mega_labyrinth', cls: MultiFloorLabyrinthManager });
  if (window.StickerSystem && window.StickerSystem.hookLevelClass) {
    window.StickerSystem.hookLevelClass('mega_labyrinth', MultiFloorLabyrinthManager);
  }
}


// [MILAN_MODE_HOOK]

(() => {
    const cls = (typeof MultiFloorLabyrinthManager !== 'undefined') ? MultiFloorLabyrinthManager : null;
    if (!cls || !cls.prototype) return;
    const proto = cls.prototype;

    for (const method of Object.getOwnPropertyNames(proto)) {
        if (method === 'constructor' || typeof proto[method] !== 'function') continue;
        const orig = proto[method];
        proto[method] = function(...args) {
            milanMode.registerLevelManager('MultiFloorLabyrinth', this);
            if (milanMode.isMilan && (method.toLowerCase().includes('update') || method.toLowerCase().includes('tick'))) {
                if (args.length > 0 && typeof args[0] === 'number' && args[0] < 0.5) {
                    args[0] = args[0] * 1.45;
                }
            }
            return orig.apply(this, args);
        };
    }
})();


if (typeof window !== "undefined" && typeof milanMode !== "undefined") { window.milanMode = milanMode; }
