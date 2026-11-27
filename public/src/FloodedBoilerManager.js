import { milanMode } from './MilanModeManager.js';
import * as THREE from 'three';
if (typeof window !== 'undefined') { window.THREE = THREE; }
import { FleischiMonster } from './FleischiMonster.js';

export class FloodedBoilerManager {
    constructor(scene, camera, player, audio, physics, onVictoryCallback, onCaughtCallback) {
    if (typeof window !== 'undefined') { setTimeout(() => window.StickerSystem && window.StickerSystem.notifyLevelActive('heizungskeller', this), 200); }
        this.scene = scene;
        this.camera = camera;
        this.player = player;
        this.audio = audio;
        this.physics = physics;
        this.onVictoryCallback = onVictoryCallback;
        this.onCaughtCallback = onCaughtCallback;

        this.group = new THREE.Group();
        this.scene.add(this.group);

        this.waterSurfaceY = 0.48;
        this.wasInWater = false;
        this.waterSplashCooldown = 0;
        this.waterExposureTimer = 0; // Verhindert Durchrennen im Wasser!
        this.spawnGraceTimer = 2.0;
        this.time = 0;

        this.isEnteringWalk = true;
        this.enterWalkProgress = 0;
        this.entranceDoorClosing = false;
        this.entranceDoorAngle = Math.PI * 0.58;
        this.hasWalkedInside = false;

        this.staticCrates = [];
        this.floatingLogs = [];
        this.movingPlatforms = [];
        this.flickeringLights = [];
        this.steamClouds = [];
        this.waterFleischis = [];

        this.valves = [];
        this.valvesTurned = 0;
        this.totalValves = 3;
        this.lastCheckpointPos = new THREE.Vector3(0, 1.15, -1.0);
        this.exitPortalPos = null;

        this.initMaterials();
        this.buildHardcoreBoilerCourse();
    }

    initMaterials() {
        // 1. Hochdetaillierte nasse Keller-Ziegelwand mit Mörtelfugen, Rostläufern & Algen-Wasserlinie
        const wallCanvas = document.createElement('canvas');
        wallCanvas.width = 1024;
        wallCanvas.height = 1024;
        const wctx = wallCanvas.getContext('2d');

        wctx.fillStyle = '#0c0908';
        wctx.fillRect(0, 0, 1024, 1024);

        for (let y = 0; y < 1024; y += 32) {
            const offset = (y / 32) % 2 === 0 ? 0 : 32;
            for (let x = -32; x < 1024; x += 64) {
                const shade = Math.floor(Math.random() * 18) + 22;
                const redTint = Math.floor(Math.random() * 14);
                wctx.fillStyle = `rgb(${shade + 12 + redTint}, ${shade + 2}, ${Math.max(8, shade - 3)})`;
                wctx.fillRect(x + offset + 3, y + 3, 58, 26);

                // Ziegel-Kantenhighlight & Verwitterung
                wctx.fillStyle = 'rgba(255, 180, 140, 0.06)';
                wctx.fillRect(x + offset + 3, y + 3, 58, 3);
                wctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
                wctx.fillRect(x + offset + 3, y + 25, 58, 4);
            }
        }

        // Rost-, Kalk- & Feuchtigkeitsläufer von den Deckenrohren
        for (let i = 0; i < 110; i++) {
            const rx = Math.random() * 1024;
            const ry = Math.random() * 480;
            const rw = Math.random() * 16 + 4;
            const rh = Math.random() * 460 + 140;
            const rustGrad = wctx.createLinearGradient(0, ry, 0, ry + rh);
            rustGrad.addColorStop(0, i % 3 === 0 ? 'rgba(85, 28, 10, 0.58)' : 'rgba(18, 28, 22, 0.45)');
            rustGrad.addColorStop(0.5, 'rgba(35, 14, 6, 0.32)');
            rustGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
            wctx.fillStyle = rustGrad;
            wctx.fillRect(rx, ry, rw, rh);
        }

        // Dunkle nasse Wasserlinie & Moos im unteren Drittel
        const wetGrad = wctx.createLinearGradient(0, 640, 0, 1024);
        wetGrad.addColorStop(0, 'rgba(0,0,0,0)');
        wetGrad.addColorStop(0.4, 'rgba(8, 18, 14, 0.55)');
        wetGrad.addColorStop(1, 'rgba(2, 6, 5, 0.96)');
        wctx.fillStyle = wetGrad;
        wctx.fillRect(0, 640, 1024, 384);

        const wallTex = new THREE.CanvasTexture(wallCanvas);
        wallTex.colorSpace = THREE.SRGBColorSpace;
        wallTex.wrapS = THREE.RepeatWrapping;
        wallTex.wrapT = THREE.RepeatWrapping;
        wallTex.repeat.set(14, 1);
        this.wallMat = new THREE.MeshStandardMaterial({
            map: wallTex,
            bumpMap: wallTex,
            bumpScale: 0.048,
            roughness: 0.84,
            metalness: 0.12
        });

        // 2. Genietete Stahlträger- & Wellblech-Kellerdecke
        const ceilCanvas = document.createElement('canvas');
        ceilCanvas.width = 512;
        ceilCanvas.height = 512;
        const cctx2 = ceilCanvas.getContext('2d');
        cctx2.fillStyle = '#0c0b0b';
        cctx2.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y += 16) {
            cctx2.fillStyle = y % 32 === 0 ? '#1c1816' : '#0f0c0b';
            cctx2.fillRect(0, y, 512, 12);
        }
        cctx2.strokeStyle = '#050404';
        cctx2.lineWidth = 10;
        cctx2.strokeRect(5, 5, 502, 502);
        const ceilTex = new THREE.CanvasTexture(ceilCanvas);
        ceilTex.colorSpace = THREE.SRGBColorSpace;
        ceilTex.wrapS = THREE.RepeatWrapping;
        ceilTex.wrapT = THREE.RepeatWrapping;
        ceilTex.repeat.set(8, 26);
        this.ceilingMat = new THREE.MeshStandardMaterial({
            map: ceilTex,
            bumpMap: ceilTex,
            bumpScale: 0.03,
            roughness: 0.78,
            metalness: 0.38
        });

        // 3. INDUSTRIE-STAHL-RIFFELBLECH & GITTERROST FÜR CATWALK-PLATTFORMEN (Kein glatter gelber Klotz mehr!)
        const catCanvas = document.createElement('canvas');
        catCanvas.width = 512;
        catCanvas.height = 512;
        const catCtx = catCanvas.getContext('2d');
        catCtx.fillStyle = '#1b1f24';
        catCtx.fillRect(0, 0, 512, 512);

        // Stahlgitter-Raster + Riffelblech-Diamanten
        for (let y = 0; y < 512; y += 32) {
            for (let x = 0; x < 512; x += 32) {
                catCtx.fillStyle = '#101316';
                catCtx.fillRect(x + 4, y + 4, 24, 24);
                catCtx.strokeStyle = '#333a42';
                catCtx.lineWidth = 3;
                catCtx.strokeRect(x + 2, y + 2, 28, 28);
                // Riffel-Noppe in der Mitte
                catCtx.fillStyle = '#47505a';
                catCtx.fillRect(x + 12, y + 14, 8, 4);
            }
        }
        // Rost- & Ölflecken auf dem Stahlsteg
        for (let i = 0; i < 36; i++) {
            const gx = Math.random() * 512;
            const gy = Math.random() * 512;
            const gr = 18 + Math.random() * 62;
            const g = catCtx.createRadialGradient(gx, gy, 2, gx, gy, gr);
            g.addColorStop(0, i % 2 === 0 ? 'rgba(82, 32, 12, 0.52)' : 'rgba(6, 8, 10, 0.65)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            catCtx.fillStyle = g;
            catCtx.beginPath();
            catCtx.arc(gx, gy, gr, 0, Math.PI * 2);
            catCtx.fill();
        }
        // Bolzen-Plattenstöße
        catCtx.strokeStyle = '#090b0d';
        catCtx.lineWidth = 8;
        catCtx.strokeRect(4, 4, 504, 504);

        const catTex = new THREE.CanvasTexture(catCanvas);
        catTex.colorSpace = THREE.SRGBColorSpace;
        catTex.wrapS = THREE.RepeatWrapping;
        catTex.wrapT = THREE.RepeatWrapping;
        catTex.repeat.set(3, 3);
        this.catwalkMat = new THREE.MeshStandardMaterial({
            map: catTex,
            bumpMap: catTex,
            bumpScale: 0.042,
            roughness: 0.56,
            metalness: 0.68
        });

        // Abgenutzte schwarz-gelbe Industrie-Warnstreifen-Kante für Catwalks
        const hazCanvas = document.createElement('canvas');
        hazCanvas.width = 512;
        hazCanvas.height = 64;
        const hctx = hazCanvas.getContext('2d');
        hctx.fillStyle = '#8c6210';
        hctx.fillRect(0, 0, 512, 64);
        hctx.fillStyle = '#111214';
        for (let x = -64; x < 576; x += 64) {
            hctx.beginPath();
            hctx.moveTo(x, 0); hctx.lineTo(x + 32, 0);
            hctx.lineTo(x + 12, 64); hctx.lineTo(x - 20, 64);
            hctx.closePath();
            hctx.fill();
        }
        for (let i = 0; i < 40; i++) {
            hctx.fillStyle = 'rgba(20, 14, 10, 0.45)';
            hctx.fillRect(Math.random() * 512, Math.random() * 64, 18, 12);
        }
        const hazTex = new THREE.CanvasTexture(hazCanvas);
        hazTex.colorSpace = THREE.SRGBColorSpace;
        hazTex.wrapS = THREE.RepeatWrapping;
        hazTex.repeat.set(4, 1);
        this.catwalkTrimMat = new THREE.MeshStandardMaterial({
            map: hazTex,
            bumpMap: hazTex,
            bumpScale: 0.02,
            roughness: 0.62,
            metalness: 0.42
        });

        // 4. ROSTIGE, GENIETETE INDUSTRIE-ROHR- & KESSEL-TEXTUR
        const rustCanvas = document.createElement('canvas');
        rustCanvas.width = 512;
        rustCanvas.height = 512;
        const rctx2 = rustCanvas.getContext('2d');
        rctx2.fillStyle = '#331c15';
        rctx2.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 600; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            rctx2.fillStyle = i % 3 === 0 ? 'rgba(115, 42, 14, 0.38)' : (i % 2 === 0 ? 'rgba(18, 12, 10, 0.42)' : 'rgba(72, 76, 82, 0.22)');
            rctx2.fillRect(x, y, 6 + Math.random() * 26, 4 + Math.random() * 22);
        }
        // Schweißnähte & Nietenreihen
        rctx2.strokeStyle = '#140b08';
        rctx2.lineWidth = 6;
        for (const ny of [128, 384]) {
            rctx2.beginPath(); rctx2.moveTo(0, ny); rctx2.lineTo(512, ny); rctx2.stroke();
            rctx2.fillStyle = '#4e352a';
            for (let nx = 16; nx < 512; nx += 32) {
                rctx2.beginPath(); rctx2.arc(nx, ny - 12, 4, 0, Math.PI * 2); rctx2.fill();
                rctx2.beginPath(); rctx2.arc(nx, ny + 12, 4, 0, Math.PI * 2); rctx2.fill();
            }
        }
        const rustTex = new THREE.CanvasTexture(rustCanvas);
        rustTex.colorSpace = THREE.SRGBColorSpace;
        rustTex.wrapS = THREE.RepeatWrapping;
        rustTex.wrapT = THREE.RepeatWrapping;
        this.overheadPipeMat = new THREE.MeshStandardMaterial({
            map: rustTex,
            bumpMap: rustTex,
            bumpScale: 0.035,
            roughness: 0.58,
            metalness: 0.68
        });

        this.pipeFlangeMat = new THREE.MeshStandardMaterial({
            color: 0x26201e,
            bumpMap: rustTex,
            bumpScale: 0.025,
            roughness: 0.50,
            metalness: 0.82
        });

        this.boilerBodyMat = new THREE.MeshStandardMaterial({
            map: rustTex,
            bumpMap: rustTex,
            bumpScale: 0.04,
            color: 0x8a7268,
            roughness: 0.55,
            metalness: 0.72
        });

        // Glühende Kohle-Textur für die Ofentüren der Heizkessel
        const emberCanvas = document.createElement('canvas');
        emberCanvas.width = 256;
        emberCanvas.height = 256;
        const ectx = emberCanvas.getContext('2d');
        ectx.fillStyle = '#180300';
        ectx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 90; i++) {
            const ex = Math.random() * 256;
            const ey = Math.random() * 256;
            const er = 8 + Math.random() * 26;
            const eg = ectx.createRadialGradient(ex, ey, 1, ex, ey, er);
            eg.addColorStop(0, i % 3 === 0 ? '#ffdd55' : '#ff4400');
            eg.addColorStop(0.5, '#aa1400');
            eg.addColorStop(1, 'rgba(20, 2, 0, 0)');
            ectx.fillStyle = eg;
            ectx.beginPath(); ectx.arc(ex, ey, er, 0, Math.PI * 2); ectx.fill();
        }
        const emberTex = new THREE.CanvasTexture(emberCanvas);
        emberTex.colorSpace = THREE.SRGBColorSpace;
        this.emberGrateMat = new THREE.MeshBasicMaterial({ map: emberTex });

        // 5. WEICHE, RUNDE DAMPFWOLKEN-TEXTUR (KEINE GRAUEN PIXEL-QUADRATE MEHR!)
        const steamCanvas = document.createElement('canvas');
        steamCanvas.width = 128;
        steamCanvas.height = 128;
        const sctx = steamCanvas.getContext('2d');
        const sg = sctx.createRadialGradient(64, 64, 4, 64, 64, 60);
        sg.addColorStop(0.0, 'rgba(210, 220, 224, 0.72)');
        sg.addColorStop(0.45, 'rgba(165, 175, 180, 0.30)');
        sg.addColorStop(1.0, 'rgba(120, 130, 135, 0.0)');
        sctx.fillStyle = sg;
        sctx.fillRect(0, 0, 128, 128);
        this.steamSoftTex = new THREE.CanvasTexture(steamCanvas);

        // 6. REALISTISCHE, VERWITTERTE HOLZKISTEN- & FLOSSPLANKEN-TEXTUR (Mit Bump-Map & dezent eingebranntem Stempel)
        const createWeatheredWoodCanvas = () => {
            const c = document.createElement('canvas');
            c.width = 512;
            c.height = 512;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#362111';
            ctx.fillRect(0, 0, 512, 512);
            for (let y = 0; y < 512; y += 64) {
                const sh = 38 + Math.floor(Math.random() * 18);
                ctx.fillStyle = `rgb(${sh + 16}, ${Math.floor(sh * 0.65)}, ${Math.floor(sh * 0.32)})`;
                ctx.fillRect(2, y + 2, 508, 60);
                for (let g = 0; g < 38; g++) {
                    ctx.fillStyle = g % 2 === 0 ? 'rgba(10, 4, 1, 0.30)' : 'rgba(135, 86, 42, 0.14)';
                    ctx.fillRect(4, y + 4 + Math.random() * 54, 504, 1.5 + Math.random() * 3);
                }
                ctx.fillStyle = '#0e0602';
                ctx.fillRect(0, y, 512, 4);
            }
            for (let i = 0; i < 32; i++) {
                const gx = Math.random() * 512;
                const gy = Math.random() * 512;
                const gr = 18 + Math.random() * 65;
                const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
                g.addColorStop(0, i % 3 === 0 ? 'rgba(14, 24, 14, 0.42)' : 'rgba(8, 5, 3, 0.55)');
                g.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
            }
            return { c, ctx };
        };

        const crateObj = createWeatheredWoodCanvas();
        const crateTex = new THREE.CanvasTexture(crateObj.c);
        crateTex.colorSpace = THREE.SRGBColorSpace;
        this.crateMat = new THREE.MeshStandardMaterial({
            map: crateTex,
            bumpMap: crateTex,
            bumpScale: 0.036,
            roughness: 0.76,
            metalness: 0.06
        });

        const raftObj = createWeatheredWoodCanvas();
        const raftTex = new THREE.CanvasTexture(raftObj.c);
        raftTex.colorSpace = THREE.SRGBColorSpace;
        this.plankMat = new THREE.MeshStandardMaterial({
            map: raftTex,
            bumpMap: raftTex,
            bumpScale: 0.036,
            roughness: 0.78,
            metalness: 0.06
        });

        // Subtiler, verwitterter Brandstempel statt knalligem Comic-Aufkleber
        const boilerFaceImg = new Image();
        boilerFaceImg.src = 'assets/textures/fleischi_face.png';
        boilerFaceImg.onload = () => {
            for (const [obj, tx] of [[crateObj, crateTex], [raftObj, raftTex]]) {
                obj.ctx.save();
                obj.ctx.globalCompositeOperation = 'multiply';
                obj.ctx.globalAlpha = 0.42;
                obj.ctx.drawImage(boilerFaceImg, 96, 96, 320, 320);
                obj.ctx.restore();
                tx.needsUpdate = true;
            }
        };

        // 7. REALISTISCHE BAUMRINDEN- & JAHRESRING-TEXTUR FÜR DIE HOLZSTÄMME
        const barkCanvas = document.createElement('canvas');
        barkCanvas.width = 512;
        barkCanvas.height = 512;
        const bctx2 = barkCanvas.getContext('2d');
        bctx2.fillStyle = '#26150b';
        bctx2.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 520; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            bctx2.fillStyle = i % 2 === 0 ? '#140a04' : '#3d2413';
            bctx2.fillRect(x, y, Math.random() * 9 + 2, Math.random() * 88 + 26);
        }
        for (let i = 0; i < 48; i++) {
            bctx2.fillStyle = 'rgba(22, 48, 22, 0.36)';
            bctx2.beginPath();
            bctx2.arc(Math.random() * 512, Math.random() * 512, Math.random() * 26 + 8, 0, Math.PI * 2);
            bctx2.fill();
        }
        const barkTex = new THREE.CanvasTexture(barkCanvas);
        barkTex.colorSpace = THREE.SRGBColorSpace;
        barkTex.wrapS = THREE.RepeatWrapping;
        barkTex.wrapT = THREE.RepeatWrapping;
        barkTex.repeat.set(2, 4);
        this.logBarkMat = new THREE.MeshStandardMaterial({
            map: barkTex,
            bumpMap: barkTex,
            bumpScale: 0.055,
            roughness: 0.90,
            metalness: 0.04
        });

        const ringCanvas = document.createElement('canvas');
        ringCanvas.width = 256;
        ringCanvas.height = 256;
        const rctx = ringCanvas.getContext('2d');
        rctx.fillStyle = '#7c5630';
        rctx.fillRect(0, 0, 256, 256);
        for (let r = 10; r < 120; r += 9) {
            rctx.strokeStyle = r % 18 === 0 ? '#4e3116' : '#664322';
            rctx.lineWidth = 3;
            rctx.beginPath(); rctx.arc(128, 128, r, 0, Math.PI * 2); rctx.stroke();
        }
        rctx.strokeStyle = '#24140a';
        rctx.lineWidth = 14;
        rctx.beginPath(); rctx.arc(128, 128, 121, 0, Math.PI * 2); rctx.stroke();
        const ringTex = new THREE.CanvasTexture(ringCanvas);
        ringTex.colorSpace = THREE.SRGBColorSpace;
        this.logEndMat = new THREE.MeshStandardMaterial({ map: ringTex, bumpMap: ringTex, bumpScale: 0.02, roughness: 0.8 });

        // 8. Rostige Ölfässer mit Schmutz & Beulen
        const barrelCanvas = document.createElement('canvas');
        barrelCanvas.width = 256;
        barrelCanvas.height = 256;
        const bctx = barrelCanvas.getContext('2d');
        bctx.fillStyle = '#5c2b12';
        bctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#181412';
        bctx.fillRect(0, 48, 256, 28);
        bctx.fillRect(0, 180, 256, 28);
        for (let i = 0; i < 180; i++) {
            bctx.fillStyle = i % 2 === 0 ? 'rgba(95, 34, 10, 0.35)' : 'rgba(10, 8, 6, 0.35)';
            bctx.fillRect(Math.random() * 256, Math.random() * 256, 16, 12);
        }
        const barrelTex = new THREE.CanvasTexture(barrelCanvas);
        barrelTex.colorSpace = THREE.SRGBColorSpace;
        this.barrelMat = new THREE.MeshStandardMaterial({
            map: barrelTex,
            bumpMap: barrelTex,
            bumpScale: 0.03,
            metalness: 0.58,
            roughness: 0.48
        });

        // 9. Dunkle Kellerwasser-Wellen-Bump-Map (Ölfilm-Reflexion)
        const watCanvas = document.createElement('canvas');
        watCanvas.width = 512;
        watCanvas.height = 512;
        const wtctx = watCanvas.getContext('2d');
        wtctx.fillStyle = '#101618';
        wtctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 240; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            const rx = 18 + Math.random() * 64;
            const ry = 4 + Math.random() * 14;
            wtctx.fillStyle = i % 2 === 0 ? 'rgba(60, 82, 90, 0.22)' : 'rgba(4, 8, 10, 0.45)';
            wtctx.beginPath(); wtctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); wtctx.fill();
        }
        this.waterBumpTex = new THREE.CanvasTexture(watCanvas);
        this.waterBumpTex.wrapS = THREE.RepeatWrapping;
        this.waterBumpTex.wrapT = THREE.RepeatWrapping;
        this.waterBumpTex.repeat.set(8, 28);

        this.hazardMat = new THREE.MeshStandardMaterial({
            color: 0xcc1808,
            emissive: 0x330500,
            metalness: 0.65,
            roughness: 0.35
        });
    }

    buildHardcoreBoilerCourse() {
        this.physics.setMode('boiler', { minX: -13.2, maxX: 13.2, minZ: -113.5, maxZ: 2.5 });

        this.scene.fog = new THREE.FogExp2(0x050101, 0.052);

        this.player.groundY = 1.15;
        this.player.footY = 1.15;
        this.player.waterPenalty = 1.0;
        this.player.position.set(0, 1.15 + 1.6, 2.2);
        this.camera.position.set(0, 1.15 + 1.6, 2.2);

        const ambLight = new THREE.AmbientLight(0x1a0c0a, 0.38);
        this.group.add(ambLight);

        this.playerLight = new THREE.PointLight(0xffbb77, 1.9, 15.0);
        this.group.add(this.playerLight);

        // =========================================================================
        // 1. KELLER-ARCHITEKTUR & SCHWARZES WASSER
        // =========================================================================
        const subFloor = new THREE.Mesh(
            new THREE.PlaneGeometry(30, 120),
            new THREE.MeshStandardMaterial({ color: 0x020304, roughness: 0.95 })
        );
        subFloor.rotation.x = -Math.PI / 2;
        subFloor.position.set(0, 0.0, -56);
        this.group.add(subFloor);
        this.physics.addRamp(-15, 15, -116, 4, 0.0, 0.0, 'z');

        this.waterGeo = new THREE.PlaneGeometry(30, 120, 48, 100);
        const waterMat = new THREE.MeshStandardMaterial({
            color: 0x050a0c,
            emissive: 0x020405,
            bumpMap: this.waterBumpTex,
            bumpScale: 0.045,
            roughness: 0.14,
            metalness: 0.88,
            transparent: true,
            opacity: 0.94
        });
        this.waterMesh = new THREE.Mesh(this.waterGeo, waterMat);
        this.waterMesh.rotation.x = -Math.PI / 2;
        this.waterMesh.position.set(0, this.waterSurfaceY, -56);
        this.group.add(this.waterMesh);

        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(30, 120), this.ceilingMat);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.set(0, 5.4, -56);
        this.group.add(ceiling);

        const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6.0, 120), this.wallMat);
        wallL.position.set(-14.0, 2.8, -56);
        const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6.0, 120), this.wallMat);
        wallR.position.set(14.0, 2.8, -56);
        const wallBack = new THREE.Mesh(new THREE.BoxGeometry(30, 6.0, 0.8), this.wallMat);
        wallBack.position.set(0, 2.8, -114.5);
        this.group.add(wallL, wallR, wallBack);

        this.buildOverheadPipeNetworkAndHorrorLights();
        this.buildCreepyCobwebsAndHorrorProps();
        this.buildIndustrialBoilersAlongWalls();

        // =========================================================================
        // 2. START-PLATTFORM & EINGANGSTÜR
        // =========================================================================
        this.buildCatwalkPlatform(0, 1.15, -0.5, 6.5, 6.0);
        this.buildEntranceDoorOnStartPlatform();

        // =========================================================================
        // 3. SEKTION 1 (Z = -5 bis -33): HOLZSTÄMME, KISTEN & FLOSS ZU VENTIL 1/3
        // =========================================================================
        this.addStaticCrate(0.0, -6.2, 2.3, 2.3, 1.10);
        this.addStaticCrate(0.0, -9.8, 2.3, 2.3, 1.12);

        // Schwimmender Baumstamm (Holzstamm mit Rinde & Jahresringen!)
        this.addFloatingWoodLog(0.0, -15.0, 6.0, 1.14, 'z');

        // Seitlich fahrendes Fass-Floß
        this.addMovingBarrelRaft(0.0, -21.2, 2.6, 2.6, 1.15, 'x', 2.8, 1.4, 0.0);

        this.addStaticCrate(-2.3, -25.0, 2.3, 2.3, 1.18);
        this.addStaticCrate(2.3, -25.0, 2.3, 2.3, 1.18);
        this.addStaticCrate(0.0, -28.6, 2.4, 2.4, 1.20);

        // Plattform 1 (Z = -33.0) mit hochdetailliertem DRUCK-VENTIL 1/3
        this.buildCatwalkPlatform(0, 1.25, -33.0, 6.4, 4.4);
        this.addPressureValve(0, 1.25, -33.0, 1);

        // =========================================================================
        // 4. SEKTION 2 (Z = -36 bis -69): DOPPEL-HOLZSTÄMME & FLÖSSE ZU VENTIL 2/3
        // =========================================================================
        this.addMovingBarrelRaft(0.0, -38.2, 2.6, 2.6, 1.22, 'x', 3.2, 1.5, 0.0);
        this.addMovingBarrelRaft(0.0, -42.6, 2.6, 2.6, 1.25, 'x', 3.2, 1.5, Math.PI);

        this.addStaticCrate(0.0, -46.8, 2.4, 2.4, 1.25);

        // Zwei parallele dicke Holzstämme links & rechts
        this.addFloatingWoodLog(-2.6, -52.5, 6.8, 1.26, 'z');
        this.addFloatingWoodLog(2.6, -52.5, 6.8, 1.26, 'z');

        this.addStaticCrate(-1.8, -58.2, 2.3, 2.3, 1.28);
        this.addStaticCrate(1.8, -61.5, 2.3, 2.3, 1.30);
        this.addStaticCrate(-1.2, -64.8, 2.3, 2.3, 1.32);

        // Plattform 2 (Z = -69.0) mit hochdetailliertem DRUCK-VENTIL 2/3
        this.buildCatwalkPlatform(0, 1.35, -69.0, 6.4, 4.4);
        this.addPressureValve(0, 1.35, -69.0, 2);

        // =========================================================================
        // 5. SEKTION 3 (Z = -72 bis -108): ENDSPURT ZUM HAUPTVENTIL 3/3
        // =========================================================================
        this.addStaticCrate(0.0, -74.0, 2.4, 2.4, 1.32);
        this.addMovingBarrelRaft(0.0, -78.6, 2.6, 2.6, 1.32, 'x', 3.2, 1.55, 0.5);

        // Langer Baumstamm über das tiefe Becken
        this.addFloatingWoodLog(0.0, -86.5, 8.0, 1.34, 'z');

        this.addStaticCrate(-2.0, -93.2, 2.3, 2.3, 1.35);
        this.addStaticCrate(2.0, -96.6, 2.3, 2.3, 1.38);
        this.addMovingBarrelRaft(0.0, -100.5, 2.6, 2.6, 1.40, 'x', 3.0, 1.55, 1.2);

        // End-Plattform (Z = -108.5) mit HAUPTVENTIL 3/3 & Schleusentür
        this.buildCatwalkPlatform(0, 1.42, -108.5, 9.5, 9.0);
        this.addPressureValve(0, 1.42, -106.5, 3);
        this.buildExitDoorway();

        // =========================================================================
        // 6. UNTERWASSER-FLEISCHIS (TÖTEN BEIM DURCHRENNEN IM WASSER!)
        // =========================================================================
        this.spawnHorrorWaterFleischis();
    }

    
    createCobwebMaterial() {
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, 512, 512);

        ctx.strokeStyle = "rgba(220, 225, 230, 0.42)";
        ctx.lineWidth = 2.0;

        // Radiale Spinnennetz-Fäden aus der Ecke (0,0) und Mitte
        for (let i = 0; i <= 18; i++) {
            const ang = (i / 18) * (Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(ang) * 700, Math.sin(ang) * 700);
            ctx.stroke();
        }

        // Konzentrische durchhängende Klebefäden
        for (let r = 36; r < 680; r += 34) {
            ctx.lineWidth = r % 68 === 0 ? 2.2 : 1.2;
            ctx.strokeStyle = "rgba(210, 215, 220, " + (0.48 - (r / 1600)).toFixed(2) + ")";
            ctx.beginPath();
            for (let a = 0; a <= 18; a++) {
                const ang = (a / 18) * (Math.PI / 2);
                const sag = (a % 2 === 0) ? 1.0 : 0.94;
                const px = Math.cos(ang) * r * sag;
                const py = Math.sin(ang) * r * sag;
                if (a === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.stroke();
        }

        const tex = new THREE.CanvasTexture(canvas);
        return new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            alphaTest: 0.04,
            side: THREE.DoubleSide,
            depthWrite: false
        });
    }

    buildCreepyCobwebsAndHorrorProps() {
        const webMat = this.createCobwebMaterial();
        const hookMat = new THREE.MeshStandardMaterial({ color: 0x3a140c, metalness: 0.85, roughness: 0.4 });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });

        for (let z = -3; z >= -111; z -= 6) {
            // 1. Große Eck-Spinnenweben links und rechts zwischen Deckenrohren, Kesseln und Wänden
            for (const side of [-1, 1]) {
                const cornerWeb = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.4), webMat);
                cornerWeb.position.set(side * 12.1, 4.1, z);
                cornerWeb.rotation.y = side * 0.35;
                cornerWeb.rotation.z = side > 0 ? Math.PI / 2 : 0;
                // cobweb removed

                // Tiefe Hänge-Spinnenweben über dem schwarzen Wasser am Rand
                const lowWeb = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.4), webMat);
                lowWeb.position.set(side * 9.8, 1.8, z - 2.5);
                lowWeb.rotation.y = Math.PI / 2 + side * 0.25;
                // cobweb removed
            }

            // 2. Spinnenweben quer zwischen den oberen Haupt-Dampfrohren
            if (Math.abs(z) % 12 === 3) {
                const centerWeb = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 2.2), webMat);
                centerWeb.position.set((z % 24 === 0 ? -2.5 : 2.5), 4.2, z);
                centerWeb.rotation.y = 0.4;
                // cobweb removed

                // Rostige Fleischerhaken an Ketten über dem Parkour
                const hookGroup = new THREE.Group();
                hookGroup.position.set((z % 24 === 0 ? 1.8 : -1.8), 3.3, z - 1.5);
                const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), hookMat);
                chain.position.y = 0.8;
                const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 14), hookMat);
                ring.position.y = -0.35;
                hookGroup.add(chain, ring);
                this.group.add(hookGroup);
            }

            // 3. Unheimlich glühende rote Augenpaare in den stockdunklen Nischen hinter den Heizkesseln!
            if (Math.abs(z) % 18 === 9) {
                for (const side of [-1, 1]) {
                    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
                    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
                    eyeL.position.set(side * 13.1, 1.35, z - 0.14);
                    eyeR.position.set(side * 13.1, 1.35, z + 0.14);
                    this.group.add(eyeL, eyeR);
                }
            }
        }
    }

    buildOverheadPipeNetworkAndHorrorLights() {
        const mainPipeX = [-8.5, -3.2, 3.2, 8.5];
        for (const px of mainPipeX) {
            const mainGeo = new THREE.CylinderGeometry(0.32, 0.32, 118, 16);
            mainGeo.rotateX(Math.PI / 2);
            const mainPipe = new THREE.Mesh(mainGeo, this.overheadPipeMat);
            mainPipe.position.set(px, 4.85, -56);
            this.group.add(mainPipe);
        }

        const chainMat = new THREE.MeshStandardMaterial({ color: 0x2a2422, metalness: 0.85, roughness: 0.4 });
        const cageBulbMat = new THREE.MeshBasicMaterial({ color: 0xff5522 });

        for (let z = -4; z >= -110; z -= 8) {
            const crossGeo = new THREE.CylinderGeometry(0.24, 0.24, 28, 14);
            crossGeo.rotateZ(Math.PI / 2);
            const crossPipe = new THREE.Mesh(crossGeo, this.overheadPipeMat);
            crossPipe.position.set(0, 4.55, z);
            this.group.add(crossPipe);
            // 3D-Rohrschellen & Flanschringe an den Hauptrohren
            for (const fx of [-8.5, -3.2, 3.2, 8.5]) {
                const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.20, 14), this.pipeFlangeMat);
                collar.rotation.x = Math.PI / 2;
                collar.position.set(fx, 4.85, z);
                this.group.add(collar);
            }

            for (const side of [-1, 1]) {
                const downPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 5.2, 12), this.overheadPipeMat);
                downPipe.position.set(side * 13.3, 2.5, z);
                this.group.add(downPipe);

                const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 12), this.pipeFlangeMat);
                flange.position.set(side * 13.3, 3.2, z);
                this.group.add(flange);

                const chainLen = 1.6 + (Math.abs(z) % 3) * 0.35;
                const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, chainLen, 6), chainMat);
                chain.position.set(side * 5.8, 4.55 - chainLen / 2, z);
                this.group.add(chain);
            }

            if (Math.abs(z) % 16 === 4) {
                const lampGroup = new THREE.Group();
                lampGroup.position.set(0, 4.35, z);

                const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.28, 8), this.pipeFlangeMat);
                const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), cageBulbMat.clone());
                bulb.position.y = -0.06;
                lampGroup.add(cage, bulb);
                this.group.add(lampGroup);

                const isRedEmergency = (Math.abs(z) % 32 === 4);
                const lightColor = isRedEmergency ? 0xff2200 : 0xff7722;
                const baseInt = isRedEmergency ? 1.8 : 1.5;

                const pLight = new THREE.PointLight(lightColor, baseInt, 15.0);
                pLight.position.set(0, 4.15, z);
                this.group.add(pLight);

                this.flickeringLights.push({
                    light: pLight,
                    bulbMesh: bulb,
                    baseIntensity: baseInt,
                    seed: Math.random() * 100
                });

                const steamGeo = new THREE.BufferGeometry();
                const sPos = new Float32Array(25 * 3);
                for (let s = 0; s < 25; s++) {
                    sPos[s * 3] = (Math.random() - 0.5) * 0.8;
                    sPos[s * 3 + 1] = -Math.random() * 1.8;
                    sPos[s * 3 + 2] = (Math.random() - 0.5) * 0.8;
                }
                steamGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
                const steamMat = new THREE.PointsMaterial({
                    map: this.steamSoftTex,
                    color: 0xbecad0,
                    size: 0.95,
                    transparent: true,
                    opacity: 0.34,
                    blending: THREE.NormalBlending,
                    depthWrite: false
                });
                const steamMesh = new THREE.Points(steamGeo, steamMat);
                steamMesh.position.set((Math.random() < 0.5 ? -3.2 : 3.2), 4.5, z);
                this.group.add(steamMesh);
                this.steamClouds.push(steamMesh);
            }
        }
    }

    buildIndustrialBoilersAlongWalls() {
        for (let bz = -12; bz >= -102; bz -= 18) {
            for (const side of [-1, 1]) {
                const bGroup = new THREE.Group();
                bGroup.position.set(side * 11.8, 0, bz);

                const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.18, 5.0, 24), this.boilerBodyMat);
                tank.position.y = 2.5;
                bGroup.add(tank);

                // 3D-Stahlspannringe & Kessel-Kuppeldach
                for (const ry of [0.85, 2.5, 4.15]) {
                    const band = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.22, 0.16, 24), this.pipeFlangeMat);
                    band.position.y = ry;
                    bGroup.add(band);
                }
                const dome = new THREE.Mesh(new THREE.SphereGeometry(2.08, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.pipeFlangeMat);
                dome.position.y = 4.95;
                dome.scale.set(1, 0.35, 1);
                bGroup.add(dome);

                const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.8, 14), this.overheadPipeMat);
                exhaustPipe.position.set(side * -1.2, 4.6, 0);
                exhaustPipe.rotation.z = side * 0.45;
                bGroup.add(exhaustPipe);

                // 3D-Ofentür-Rahmen + glühende Kohle + 5 vertikale Gusseisen-Gitterstäbe!
                const furnaceGroup = new THREE.Group();
                furnaceGroup.position.set(side * -2.14, 1.45, 0);
                furnaceGroup.rotation.y = side * -Math.PI / 2;

                const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.12, 0.16), this.pipeFlangeMat);
                furnaceGroup.add(frameOuter);

                const firebox = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.86), this.emberGrateMat);
                firebox.position.z = 0.085;
                furnaceGroup.add(firebox);

                for (let gx = -0.56; gx <= 0.57; gx += 0.28) {
                    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.90, 8), this.pipeFlangeMat);
                    bar.position.set(gx, 0, 0.11);
                    furnaceGroup.add(bar);
                }
                bGroup.add(furnaceGroup);

                const fLight = new THREE.PointLight(0xdd2808, 1.6, 12);
                fLight.position.set(side * -2.9, 1.65, 0);
                bGroup.add(fLight);

                this.group.add(bGroup);
                this.physics.addObstacle(side * 11.8 - 2.2, side * 11.8 + 2.2, bz - 2.2, bz + 2.2, -2, 6);
            }
        }
    }

    buildEntranceDoorOnStartPlatform() {
        const wallS1 = new THREE.Mesh(new THREE.BoxGeometry(14.0, 6.0, 0.6), this.wallMat);
        wallS1.position.set(-7.8, 3.0, 3.0);
        const wallS2 = new THREE.Mesh(new THREE.BoxGeometry(14.0, 6.0, 0.6), this.wallMat);
        wallS2.position.set(7.8, 3.0, 3.0);
        const wallTop = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.0, 0.6), this.wallMat);
        wallTop.position.set(0, 4.5, 3.0);
        this.group.add(wallS1, wallS2, wallTop);

        this.entranceDoorHinge = new THREE.Group();
        this.entranceDoorHinge.position.set(-0.65, 1.15, 2.95);
        this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;

        const doorPanel = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 2.45, 0.1),
            this.boilerBodyMat
        );
        doorPanel.position.set(0.65, 1.225, 0);
        this.entranceDoorHinge.add(doorPanel);
        this.group.add(this.entranceDoorHinge);
    }

    // HOCHDETAILLIERTE 3D-INDUSTRIE-CATWALK-PLATTFORM (Gitterrost, I-Träger, Stützpfeiler, Warnkante & Stahlgeländer!)
    buildCatwalkPlatform(x, y, z, w, d) {
        const pGroup = new THREE.Group();
        pGroup.position.set(x, 0, z);

        // Haupt-Gitterrost-Deck (dunkler Stahl-Gitterrost oben sauber sichtbar!)
        const deckH = 0.22;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, deckH, d), this.catwalkMat);
        deck.position.y = y - deckH / 2;
        pGroup.add(deck);

        // 4 separate schmale Außenkanten-Balken mit abgenutzten Warnstreifen (verdecken NICHT den Boden!)
        const rimThick = 0.09;
        const rimH = 0.14;
        const rimY = y - rimH / 2 - 0.015;
        const rimFront = new THREE.Mesh(new THREE.BoxGeometry(w + rimThick * 2, rimH, rimThick), this.catwalkTrimMat);
        rimFront.position.set(0, rimY, d / 2 + rimThick / 2);
        const rimBack = new THREE.Mesh(new THREE.BoxGeometry(w + rimThick * 2, rimH, rimThick), this.catwalkTrimMat);
        rimBack.position.set(0, rimY, -d / 2 - rimThick / 2);
        const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(rimThick, rimH, d), this.catwalkTrimMat);
        rimLeft.position.set(-w / 2 - rimThick / 2, rimY, 0);
        const rimRight = new THREE.Mesh(new THREE.BoxGeometry(rimThick, rimH, d), this.catwalkTrimMat);
        rimRight.position.set(w / 2 + rimThick / 2, rimY, 0);
        pGroup.add(rimFront, rimBack, rimLeft, rimRight);

        const underFrame = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.18, d - 0.14), this.pipeFlangeMat);
        underFrame.position.y = y - deckH - 0.09;
        pGroup.add(underFrame);

        // 4 massive Stahl-Stützpfeiler bis ins dunkle Kellerwasser + Querstreben
        const legH = y + 0.25;
        for (const lx of [-w / 2 + 0.35, w / 2 - 0.35]) {
            for (const lz of [-d / 2 + 0.35, d / 2 - 0.35]) {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, legH, 10), this.pipeFlangeMat);
                leg.position.set(lx, legH / 2 - 0.25, lz);
                pGroup.add(leg);

                const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10), this.overheadPipeMat);
                collar.position.set(lx, this.waterSurfaceY + 0.06, lz);
                pGroup.add(collar);
            }
        }

        // 3D-Stahlrohr-Geländer an der linken & rechten Seite der Plattform (Vorder-/Rückseite bleibt offen zum Springen!)
        const railH = 1.02;
        for (const side of [-1, 1]) {
            const rx = side * (w / 2 - 0.12);
            const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, d - 0.24, 8), this.pipeFlangeMat);
            topBar.rotation.x = Math.PI / 2;
            topBar.position.set(rx, y + railH, 0);
            const midBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, d - 0.24, 8), this.pipeFlangeMat);
            midBar.rotation.x = Math.PI / 2;
            midBar.position.set(rx, y + railH * 0.52, 0);
            pGroup.add(topBar, midBar);

            const numPosts = Math.max(2, Math.round(d / 2.2) + 1);
            for (let pi = 0; pi < numPosts; pi++) {
                const pz = -d / 2 + 0.16 + (pi / Math.max(1, numPosts - 1)) * (d - 0.32);
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, railH, 8), this.pipeFlangeMat);
                post.position.set(rx, y + railH / 2, pz);
                pGroup.add(post);
            }
        }

        this.group.add(pGroup);
        this.physics.addRamp(x - (w / 2 + 0.12), x + (w / 2 + 0.12), z - (d / 2 + 0.12), z + (d / 2 + 0.12), y, y, 'z');
    }

    // HOCHDETAILLIERTE 3D-HOLZKISTE MIT ECKBALKEN, RAHMEN & EISENBESCHLÄGEN (Kein einfacher Würfel!)
    addStaticCrate(x, z, w = 2.3, d = 2.3, topY = 1.10) {
        const h = 0.78;
        const cGroup = new THREE.Group();
        cGroup.position.set(x, topY - h / 2, z);

        const core = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, h - 0.08, d - 0.10), this.crateMat);
        cGroup.add(core);

        // 4 vertikale Eckpfosten + obere/untere Rahmenleisten
        const postGeo = new THREE.BoxGeometry(0.16, h + 0.02, 0.16);
        for (const px of [-w / 2 + 0.08, w / 2 - 0.08]) {
            for (const pz of [-d / 2 + 0.08, d / 2 - 0.08]) {
                const post = new THREE.Mesh(postGeo, this.logBarkMat);
                post.position.set(px, 0, pz);
                cGroup.add(post);
                // Metall-Eckwinkel oben
                const corner = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.10, 0.19), this.pipeFlangeMat);
                corner.position.set(px, h / 2 - 0.03, pz);
                cGroup.add(corner);
            }
        }
        for (const py of [-h / 2 + 0.07, h / 2 - 0.07]) {
            for (const sz of [-d / 2 + 0.05, d / 2 - 0.05]) {
                const barX = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, 0.10), this.logBarkMat);
                barX.position.set(0, py, sz);
                cGroup.add(barX);
            }
            for (const sx of [-w / 2 + 0.05, w / 2 - 0.05]) {
                const barZ = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.11, d), this.logBarkMat);
                barZ.position.set(sx, py, 0);
                cGroup.add(barZ);
            }
        }

        this.group.add(cGroup);
        this.physics.addRamp(x - (w / 2 + 0.16), x + (w / 2 + 0.16), z - (d / 2 + 0.16), z + (d / 2 + 0.16), topY, topY, 'z');
        this.staticCrates.push({ mesh: cGroup, baseY: topY - h / 2, phase: Math.random() * Math.PI * 2 });
    }

    // ECHTER 3D-HOLZSTAMM MIT BAUMRINDE, ASTSTUMPFEN & JAHRESRINGEN!
    addFloatingWoodLog(x, zCenter, length, topY = 1.18, axis = 'z') {
        const radius = 0.54;
        const logGroup = new THREE.Group();
        const baseY = topY - radius * 0.85;
        logGroup.position.set(x, baseY, zCenter);

        // Multi-Material Cylinder: Index 0 = Mantel (Baumrinde), Index 1 & 2 = Schnittflächen (Jahresringe)
        const cylGeo = new THREE.CylinderGeometry(radius, radius, length, 24, 1, false);
        if (axis === 'z') {
            cylGeo.rotateX(Math.PI / 2);
        } else {
            cylGeo.rotateZ(Math.PI / 2);
        }
        const logMesh = new THREE.Mesh(cylGeo, [this.logBarkMat, this.logEndMat, this.logEndMat]);
        logGroup.add(logMesh);

        // Kleine seitliche Aststümpfe für echten Baumstamm-Look
        const numKnots = Math.max(2, Math.floor(length / 2.2));
        for (let i = 0; i < numKnots; i++) {
            const side = i % 2 === 0 ? 1 : -1;
            const offset = -length / 2 + 1.0 + i * 2.0;
            const knot = new THREE.Mesh(
                new THREE.CylinderGeometry(0.10, 0.15, 0.28, 10),
                [this.logBarkMat, this.logEndMat, this.logEndMat]
            );
            if (axis === 'z') {
                knot.rotation.z = side * -Math.PI / 2.3;
                knot.position.set(side * (radius + 0.05), 0.05, offset);
            } else {
                knot.rotation.x = side * Math.PI / 2.3;
                knot.position.set(offset, 0.05, side * (radius + 0.05));
            }
            logGroup.add(knot);
        }

        this.group.add(logGroup);
        this.floatingLogs.push({ group: logGroup, baseY, phase: Math.random() * Math.PI * 2 });

        if (axis === 'z') {
            this.physics.addRamp(
                x - 0.72, x + 0.72,
                zCenter - (length / 2 + 0.18), zCenter + (length / 2 + 0.18),
                topY, topY, 'z'
            );
        } else {
            this.physics.addRamp(
                x - (length / 2 + 0.18), x + (length / 2 + 0.18),
                zCenter - 0.72, zCenter + 0.72,
                topY, topY, 'x'
            );
        }
    }

    addMovingBarrelRaft(baseX, baseZ, w, d, topY, axis, amplitude, speed, phase) {
        const raftGroup = new THREE.Group();
        raftGroup.position.set(baseX, topY - 0.35, baseZ);

        for (const bx of [-0.68, 0.68]) {
            for (const bz of [-0.68, 0.68]) {
                const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.22, 18), this.barrelMat);
                barrel.rotation.z = Math.PI / 2;
                barrel.position.set(bx, -0.06, bz);
                raftGroup.add(barrel);
                // 3D-Spannringe um jedes Ölfass
                for (const hx of [-0.36, 0.36]) {
                    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.024, 6, 18), this.pipeFlangeMat);
                    hoop.rotation.y = Math.PI / 2;
                    hoop.position.set(bx + hx, -0.06, bz);
                    raftGroup.add(hoop);
                }
            }
        }

        // Querbalken unter dem Planken-Deck
        for (const qx of [-w * 0.34, w * 0.34]) {
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, d - 0.12), this.logBarkMat);
            beam.position.set(qx, 0.18, 0);
            raftGroup.add(beam);
        }

        // 7 einzelne 3D-Holzplanken mit echten Fugen statt einer einzigen flachen Box!
        const numPlanks = 7;
        const plankD = (d - 0.18) / numPlanks;
        for (let pi = 0; pi < numPlanks; pi++) {
            const pz = -d / 2 + 0.09 + (pi + 0.5) * plankD;
            const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, plankD - 0.04), this.plankMat);
            plank.position.set(0, 0.295, pz);
            raftGroup.add(plank);
        }

        this.group.add(raftGroup);

        const ramp = this.physics.addRamp(
            baseX - (w / 2 + 0.18), baseX + (w / 2 + 0.18),
            baseZ - (d / 2 + 0.18), baseZ + (d / 2 + 0.18),
            topY, topY, 'z'
        );

        this.movingPlatforms.push({
            group: raftGroup,
            ramp,
            baseX,
            baseZ,
            currentX: baseX,
            currentZ: baseZ,
            w,
            d,
            topY,
            axis,
            amplitude,
            speed,
            phase
        });
    }

    // HOCHDETAILLIERTES, VERWITTERTES 3D-INDUSTRIE-DRUCKVENTIL (Abgeblätterter Lack, Skalen-Manometer, Flansch-Schrauben!)
    addPressureValve(x, platformY, z, index) {
        const valveAssembly = new THREE.Group();
        valveAssembly.position.set(x, platformY, z);

        // Prozedurale abgeblätterte rote Rost-Lack-Textur für das Handrad (kein glattes Plastik-Rot!)
        if (!this.valveWheelTex) {
            const vc = document.createElement('canvas');
            vc.width = 256; vc.height = 256;
            const vctx = vc.getContext('2d');
            vctx.fillStyle = '#7d1c12';
            vctx.fillRect(0, 0, 256, 256);
            for (let i = 0; i < 420; i++) {
                vctx.fillStyle = i % 3 === 0 ? 'rgba(32, 18, 12, 0.55)' : (i % 2 === 0 ? 'rgba(130, 46, 16, 0.42)' : 'rgba(180, 52, 34, 0.25)');
                vctx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 18, 4 + Math.random() * 14);
            }
            this.valveWheelTex = new THREE.CanvasTexture(vc);
            this.valveWheelTex.colorSpace = THREE.SRGBColorSpace;
        }

        // Prozedurales Industrie-Manometer-Zifferblatt (Skala, Zahlen, roter Gefahrenbereich, Glas-Patina!)
        if (!this.gaugeDialTex) {
            const gc = document.createElement('canvas');
            gc.width = 256; gc.height = 256;
            const gctx = gc.getContext('2d');
            const bg = gctx.createRadialGradient(128, 128, 12, 128, 128, 126);
            bg.addColorStop(0, '#cfc4a8');
            bg.addColorStop(0.75, '#9d9074');
            bg.addColorStop(1, '#4b402f');
            gctx.fillStyle = bg;
            gctx.fillRect(0, 0, 256, 256);

            // Roter Überdruck-Sektor
            gctx.strokeStyle = '#9e1910';
            gctx.lineWidth = 14;
            gctx.beginPath();
            gctx.arc(128, 128, 92, -0.35, 0.72);
            gctx.stroke();

            // Skalenstriche
            for (let t = 0; t <= 20; t++) {
                const ang = Math.PI * 0.75 + (t / 20) * Math.PI * 1.5;
                const major = t % 5 === 0;
                const r1 = major ? 74 : 84;
                const r2 = 104;
                gctx.strokeStyle = t >= 15 ? '#8c140c' : '#1b1712';
                gctx.lineWidth = major ? 4 : 2;
                gctx.beginPath();
                gctx.moveTo(128 + Math.cos(ang) * r1, 128 + Math.sin(ang) * r1);
                gctx.lineTo(128 + Math.cos(ang) * r2, 128 + Math.sin(ang) * r2);
                gctx.stroke();
            }
            gctx.fillStyle = '#1b1712';
            gctx.font = 'bold 20px Courier New, monospace';
            gctx.textAlign = 'center';
            gctx.fillText('BAR', 128, 184);
            gctx.font = 'bold 14px Courier New, monospace';
            gctx.fillText('DRUCK', 128, 88);

            // Schmutz & Glassprung
            gctx.strokeStyle = 'rgba(20, 15, 10, 0.45)';
            gctx.lineWidth = 2;
            gctx.beginPath();
            gctx.moveTo(58, 42); gctx.lineTo(148, 118); gctx.lineTo(192, 178);
            gctx.stroke();

            this.gaugeDialTex = new THREE.CanvasTexture(gc);
            this.gaugeDialTex.colorSpace = THREE.SRGBColorSpace;
        }

        const brassMat = new THREE.MeshStandardMaterial({ color: 0x7c5c26, bumpMap: this.valveWheelTex, bumpScale: 0.015, metalness: 0.78, roughness: 0.44 });
        const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, bumpMap: this.valveWheelTex, bumpScale: 0.015, metalness: 0.84, roughness: 0.42 });
        const wheelPaintMat = new THREE.MeshStandardMaterial({
            map: this.valveWheelTex,
            bumpMap: this.valveWheelTex,
            bumpScale: 0.028,
            color: 0xcc3322,
            emissive: 0x1e0400,
            metalness: 0.32,
            roughness: 0.62
        });

        // 1. Schwere Boden-Flanschplatte mit 6 sichtbaren Sechskant-Schrauben
        const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.08, 20), this.pipeFlangeMat);
        basePlate.position.y = 0.04;
        valveAssembly.add(basePlate);
        for (let b = 0; b < 6; b++) {
            const ang = (b / 6) * Math.PI * 2;
            const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 6), darkSteelMat);
            bolt.position.set(Math.cos(ang) * 0.27, 0.095, Math.sin(ang) * 0.27);
            valveAssembly.add(bolt);
        }

        // 2. Vertikales Dampf-Standrohr + 2 verschraubte Flanschringe
        const standPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 1.32, 20), this.overheadPipeMat);
        standPipe.position.y = 0.68;
        valveAssembly.add(standPipe);

        for (const fy of [0.42, 0.94]) {
            const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 18), this.pipeFlangeMat);
            ring.position.y = fy;
            valveAssembly.add(ring);
            for (let b = 0; b < 6; b++) {
                const ang = (b / 6) * Math.PI * 2;
                const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 6), darkSteelMat);
                bolt.position.set(Math.cos(ang) * 0.175, fy, Math.sin(ang) * 0.175);
                valveAssembly.add(bolt);
            }
        }

        // 3. Gusseisernes T-Stück-Ventilgehäuse + Seitenabgang + Überdruckkappe
        const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.42, 18), this.pipeFlangeMat);
        valveBody.rotation.z = Math.PI / 2;
        valveBody.position.set(0, 1.32, 0);
        valveAssembly.add(valveBody);

        const topBonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.20, 14), brassMat);
        topBonnet.position.set(0, 1.54, 0);
        valveAssembly.add(topBonnet);

        const sidePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 16), this.overheadPipeMat);
        sidePipe.rotation.z = Math.PI / 2;
        sidePipe.position.set(-0.34, 1.32, 0);
        const sideFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 16), this.pipeFlangeMat);
        sideFlange.rotation.z = Math.PI / 2;
        sideFlange.position.set(-0.62, 1.32, 0);
        valveAssembly.add(sidePipe, sideFlange);

        // 4. Detailliertes Industrie-Manometer mit Skalen-Textur, Messing-Lünette & roter Nadel
        const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 8), brassMat);
        gaugeStem.rotation.z = -Math.PI / 4;
        gaugeStem.position.set(0.19, 1.50, 0);
        valveAssembly.add(gaugeStem);

        const gaugeCase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 20), brassMat);
        gaugeCase.rotation.x = Math.PI / 2;
        gaugeCase.position.set(0.30, 1.61, 0);
        valveAssembly.add(gaugeCase);

        const gaugeBezel = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.018, 10, 24), darkSteelMat);
        gaugeBezel.position.set(0.30, 1.61, 0.036);
        valveAssembly.add(gaugeBezel);

        const gaugeFace = new THREE.Mesh(
            new THREE.CircleGeometry(0.122, 22),
            new THREE.MeshStandardMaterial({ map: this.gaugeDialTex, roughness: 0.45, metalness: 0.1 })
        );
        gaugeFace.position.set(0.30, 1.61, 0.037);
        valveAssembly.add(gaugeFace);

        const gaugeNeedle = new THREE.Mesh(
            new THREE.BoxGeometry(0.014, 0.088, 0.01),
            new THREE.MeshStandardMaterial({ color: 0x1a0806, roughness: 0.4 })
        );
        gaugeNeedle.position.set(0.32, 1.63, 0.042);
        gaugeNeedle.rotation.z = -0.75;
        valveAssembly.add(gaugeNeedle);

        // 5. Stopfbuchse & Stahl-Gewindespindel nach vorne ins Handrad
        const stemCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 0.18, 8), brassMat);
        stemCollar.rotation.x = Math.PI / 2;
        stemCollar.position.set(0, 1.32, 0.16);
        valveAssembly.add(stemCollar);

        const spindleShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.30, 14), darkSteelMat);
        spindleShaft.rotation.x = Math.PI / 2;
        spindleShaft.position.set(0, 1.32, 0.28);
        valveAssembly.add(spindleShaft);

        // 6. VERWITTERTES GUSSEISEN-HANDRAD MIT 6 SPEICHEN, GRIFFRIPPEN & SECHSKANTMUTTER
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(0, 1.32, 0.38);

        const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.044, 16, 36), wheelPaintMat);
        wheelGroup.add(wheelRim);

        // Kleine gusseiserne Griff-Noppen rund um den Handrad-Ring
        for (let g = 0; g < 12; g++) {
            const ang = (g / 12) * Math.PI * 2;
            const grip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), wheelPaintMat);
            grip.position.set(Math.cos(ang) * 0.425, Math.sin(ang) * 0.425, 0);
            wheelGroup.add(grip);
        }

        const centerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.09, 16), wheelPaintMat);
        centerHub.rotation.x = Math.PI / 2;
        wheelGroup.add(centerHub);

        const centerNut = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.13, 6), darkSteelMat);
        centerNut.rotation.x = Math.PI / 2;
        wheelGroup.add(centerNut);

        for (let s = 0; s < 3; s++) {
            const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.78, 10), wheelPaintMat);
            spoke.rotation.z = (s / 3) * Math.PI;
            wheelGroup.add(spoke);
        }

        const handleKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.15, 12), darkSteelMat);
        handleKnob.rotation.x = Math.PI / 2;
        handleKnob.position.set(0, 0.40, 0.08);
        wheelGroup.add(handleKnob);

        const hitDisc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.48, 0.48, 0.18, 16),
            new THREE.MeshBasicMaterial({ visible: false })
        );
        hitDisc.rotation.x = Math.PI / 2;
        wheelGroup.add(hitDisc);

        valveAssembly.add(wheelGroup);
        this.group.add(valveAssembly);

        const light = new THREE.PointLight(0xff9933, 2.0, 12);
        light.position.set(x, platformY + 2.4, z);
        this.group.add(light);

        const valveData = {
            index,
            wheelGroup: wheelGroup,
            paintMat: wheelPaintMat,
            hitMeshes: [wheelRim, centerHub, hitDisc],
            light,
            worldPos: new THREE.Vector3(x, platformY + 1.32, z),
            checkpointPos: new THREE.Vector3(x, platformY, z + 1.2),
            activated: false
        };

        wheelRim.userData.valveData = valveData;
        centerHub.userData.valveData = valveData;
        hitDisc.userData.valveData = valveData;
        this.valves.push(valveData);
    }

    buildExitDoorway() {
        this.exitDoorContainer = new THREE.Group();
        this.exitDoorContainer.position.set(0, 1.42, -112.8);

        const alcove = new THREE.Mesh(
            new THREE.PlaneGeometry(1.8, 2.7),
            new THREE.MeshBasicMaterial({ color: 0x050000 })
        );
        alcove.position.set(0, 1.35, 0.02);
        this.exitDoorContainer.add(alcove);
        this.exitAlcove = alcove;

        this.exitDoorHinge = new THREE.Group();
        this.exitDoorHinge.position.set(-0.85, 0, 0.06);
        const doorMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 2.7, 0.12),
            this.boilerBodyMat
        );
        doorMesh.position.set(0.85, 1.35, 0);
        this.exitDoorHinge.add(doorMesh);
        this.exitDoorContainer.add(this.exitDoorHinge);

        this.group.add(this.exitDoorContainer);
    }

    spawnHorrorWaterFleischis() {
        const configs = [
            {
                id: 1,
                minZ: -32.0,
                maxZ: -5.0,
                spawnPos: new THREE.Vector3(-5.5, -1.05, -18.0),
                patrolPoints: [
                    new THREE.Vector3(-5.0, -1.05, -10.0),
                    new THREE.Vector3(5.0, -1.05, -18.0),
                    new THREE.Vector3(-5.0, -1.05, -27.0),
                    new THREE.Vector3(5.0, -1.05, -27.0)
                ]
            },
            {
                id: 2,
                minZ: -68.0,
                maxZ: -35.0,
                spawnPos: new THREE.Vector3(5.5, -1.05, -52.0),
                patrolPoints: [
                    new THREE.Vector3(5.0, -1.05, -40.0),
                    new THREE.Vector3(-5.0, -1.05, -48.0),
                    new THREE.Vector3(5.0, -1.05, -60.0),
                    new THREE.Vector3(-5.0, -1.05, -62.0)
                ]
            },
            {
                id: 3,
                minZ: -105.0,
                maxZ: -71.0,
                spawnPos: new THREE.Vector3(-5.5, -1.05, -88.0),
                patrolPoints: [
                    new THREE.Vector3(-5.0, -1.05, -76.0),
                    new THREE.Vector3(5.0, -1.05, -84.0),
                    new THREE.Vector3(-5.0, -1.05, -96.0),
                    new THREE.Vector3(5.0, -1.05, -98.0)
                ]
            }
        ];

        const wakeRingGeo = new THREE.RingGeometry(0.38, 0.65, 24);
        wakeRingGeo.rotateX(-Math.PI / 2);

        for (const cfg of configs) {
            const entity = new FleischiMonster();
            const mGroup = entity.group;
            mGroup.position.copy(cfg.spawnPos);

            const waterGlow = new THREE.PointLight(0xff1100, 3.6, 11.0);
            waterGlow.position.set(0, 1.9, 0.4);
            mGroup.add(waterGlow);

            const wakeRings = [];
            for (let r = 0; r < 3; r++) {
                const rMat = new THREE.MeshBasicMaterial({
                    color: 0xff4422,
                    transparent: true,
                    opacity: 0.45,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                const rMesh = new THREE.Mesh(wakeRingGeo, rMat);
                rMesh.position.set(cfg.spawnPos.x, this.waterSurfaceY + 0.02, cfg.spawnPos.z);
                this.group.add(rMesh);
                wakeRings.push({ mesh: rMesh, mat: rMat, phase: r / 3 });
            }

            const splashCount = 45;
            const splashGeo = new THREE.BufferGeometry();
            const positions = new Float32Array(splashCount * 3);
            const velocities = [];
            for (let i = 0; i < splashCount; i++) {
                positions[i * 3] = 0;
                positions[i * 3 + 1] = Math.random() * 0.8;
                positions[i * 3 + 2] = 0;
                velocities.push({
                    vx: (Math.random() - 0.5) * 2.4,
                    vy: Math.random() * 3.2 + 1.5,
                    vz: (Math.random() - 0.5) * 2.4,
                    life: Math.random()
                });
            }
            splashGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            const splashMat = new THREE.PointsMaterial({
                color: 0xddaaaa,
                size: 0.14,
                transparent: true,
                opacity: 0.8
            });
            const splashPoints = new THREE.Points(splashGeo, splashMat);
            splashPoints.position.set(cfg.spawnPos.x, this.waterSurfaceY, cfg.spawnPos.z);
            this.group.add(splashPoints);

            this.group.add(mGroup);
            this.waterFleischis.push({
                id: cfg.id,
                minZ: cfg.minZ,
                maxZ: cfg.maxZ,
                entity,
                group: mGroup,
                spawnPos: cfg.spawnPos.clone(),
                patrolPoints: cfg.patrolPoints,
                wpIndex: 0,
                wakeRings,
                splashPoints,
                splashVelocities: velocities,
                wasCharging: false,
                stalkSpeed: 1.85,
                // Schnell genug im Wasser (8.8 m/s), dass man NIEMALS einfach durchs Wasser rennen kann!
                chargeSpeed: 8.80
            });
        }
    }

    getHoveredInteraction(raycaster) {
        const hitList = [];
        for (const v of this.valves) {
            if (!v.activated) hitList.push(...v.hitMeshes);
        }
        if (hitList.length > 0) {
            const hits = raycaster.intersectObjects(hitList, false);
            if (hits.length > 0 && hits[0].distance < 3.8) {
                const vData = hits[0].object.userData.valveData;
                if (vData) {
                    return {
                        type: 'valve',
                        data: vData,
                        prompt: `[E] Druck-Ventil ${this.valvesTurned + 1}/${this.totalValves} aufdrehen`
                    };
                }
            }
        }
        return null;
    }

    tryInteract(raycaster) {
        const hit = this.getHoveredInteraction(raycaster);
        if (hit && hit.type === 'valve') {
            this.activateValve(hit.data);
            return true;
        }
        return false;
    }

    activateValve(vData) {
        if (vData.activated) return;
        vData.activated = true;
        this.valvesTurned++;
        this.lastCheckpointPos.copy(vData.checkpointPos);

        this.audio.playDrawerSlide();
        this.audio.playKeyPickup();

        vData.paintMat.color.setHex(0x00ff66);
        vData.paintMat.emissive.setHex(0x004411);
        vData.light.color.setHex(0x00ff66);

        let rot = 0;
        const spin = () => {
            if (rot < Math.PI * 2) {
                rot += 0.16;
                vData.wheelGroup.rotation.z = rot;
                requestAnimationFrame(spin);
            }
        };
        spin();

        const hud = document.getElementById('hud-message');
        if (this.valvesTurned >= this.totalValves) {
            this.unlockExitDoor();
        } else if (hud) {
            hud.innerText = `VENTIL ${this.valvesTurned}/${this.totalValves} AKTIVIERT (CHECKPOINT GESPEICHERT)!`;
            hud.style.color = '#00ff88';
            hud.style.display = 'block';
            setTimeout(() => { hud.style.display = 'none'; }, 2500);
        }
    }

    unlockExitDoor() {
        this.audio.playMidnightGong();

        let rot = 0;
        const openDoor = () => {
            if (rot < Math.PI * 0.62) {
                rot += 0.05;
                this.exitDoorHinge.rotation.y = -rot;
                requestAnimationFrame(openDoor);
            }
        };
        openDoor();

        if (this.exitAlcove) this.exitAlcove.visible = false;
        const portalMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.75, 2.68),
            new THREE.MeshBasicMaterial({ color: 0x00ff66, side: THREE.DoubleSide })
        );
        portalMesh.position.set(0, 1.35, 0.02);
        this.exitDoorContainer.add(portalMesh);

        const portalLight = new THREE.PointLight(0x00ff66, 6.0, 16);
        portalLight.position.set(0, 2.0, 1.0);
        this.exitDoorContainer.add(portalLight);

        this.exitPortalPos = new THREE.Vector3(0, 1.42, -112.6);

        const hud = document.getElementById('hud-message');
        if (hud) {
            hud.innerText = "ALLE 3 VENTILE OFFEN! LAUF DURCH DAS GRÜNE PORTAL!";
            hud.style.color = '#00ff66';
            hud.style.display = 'block';
            setTimeout(() => { hud.style.display = 'none'; }, 3000);
        }
    }

    resetOnCatch() {
        this.player.waterPenalty = 1.0;
        this.wasInWater = false;
        this.waterExposureTimer = 0;
        this.spawnGraceTimer = 2.0;

        const cp = this.lastCheckpointPos;
        this.player.groundY = cp.y;
        this.player.footY = cp.y;
        this.player.position.set(cp.x, cp.y + 1.6, cp.z);
        this.camera.position.set(cp.x, cp.y + 1.6, cp.z);

        const isMpClient = !!(window.__fnsMultiplayerActive && typeof window.__fnsIsMpAuthority === 'function' && !window.__fnsIsMpAuthority());
        if (isMpClient && typeof window.__fnsApplyClientMonsters === 'function') {
            window.__fnsApplyClientMonsters('boiler', this.waterFleischis, delta);
        }
        for (const wf of this.waterFleischis) {
            if (isMpClient) {
                const hDist = Math.hypot(pPos.x - wf.group.position.x, pPos.z - wf.group.position.z);
                if (inWater && this.spawnGraceTimer <= 0 && hDist <= 1.25) {
                    this.audio.playJumpscareSound();
                    if (this.onCaughtCallback) this.onCaughtCallback(wf.entity, wf.group);
                    return;
                }
                continue;
            }
            wf.group.position.copy(wf.spawnPos);
            wf.wasCharging = false;
            wf.entity.resetPose();
        }
    }

    update(delta) {
        this.time += delta;
        if (this.spawnGraceTimer > 0) {
            this.spawnGraceTimer -= delta;
        }

        if (this.isEnteringWalk) {
            this.enterWalkProgress += delta * 1.45;
            const p = Math.min(1.0, this.enterWalkProgress);

            const walkZ = 2.2 - p * 3.2;
            const bobY = Math.sin(p * Math.PI * 4.0) * 0.045;
            this.player.groundY = 1.15;
            this.player.footY = 1.15;
            this.player.position.set(0, 1.15 + 1.6, walkZ);
            this.camera.position.set(0, 1.15 + 1.6 + bobY, walkZ);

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
                    hud.innerText = "DREHE DIE 3 VENTILE [E] AUF! SPRING ÜBER DIE KISTEN & HOLZSTÄMME – IM WASSER PACKT DICH FLEISCHI!";
                    hud.style.color = '#ff4422';
                    hud.style.display = 'block';
                    setTimeout(() => { hud.style.display = 'none'; }, 5000);
                }
            } else {
                this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;
            }
        }

        const pPos = this.player.position;
        this.playerLight.position.set(pPos.x, pPos.y + 0.8, pPos.z);

        for (const fl of this.flickeringLights) {
            const flicker = Math.sin(this.time * 14.0 + fl.seed) * Math.cos(this.time * 23.0 + fl.seed);
            if (flicker < -0.65) {
                fl.light.intensity = fl.baseIntensity * 0.15;
                fl.bulbMesh.material.color.setHex(0x330800);
            } else {
                fl.light.intensity = fl.baseIntensity * (0.9 + flicker * 0.2);
                fl.bulbMesh.material.color.setHex(0xff5522);
            }
        }

        for (const sc of this.steamClouds) {
            const posAttr = sc.geometry.attributes.position;
            for (let i = 0; i < posAttr.count; i++) {
                let y = posAttr.getY(i) - delta * 0.85;
                if (y < -2.2) y = 0;
                posAttr.setY(i, y);
            }
            posAttr.needsUpdate = true;
        }

        if (this.exitPortalPos) {
            const distToExit = Math.hypot(pPos.x - this.exitPortalPos.x, pPos.z - this.exitPortalPos.z);
            if (distToExit < 1.8) {
                this.player.waterPenalty = 1.0;
                this.audio.playKeyPickup();
                this.onVictoryCallback();
                return;
            }
        }

        const wPos = this.waterGeo.attributes.position;
        for (let i = 0; i < wPos.count; i++) {
            const vx = wPos.getX(i);
            const vy = wPos.getY(i);
            const wave = Math.sin(vx * 0.5 + this.time * 2.2) * 0.045 + Math.cos(vy * 0.4 + this.time * 1.8) * 0.045;
            wPos.setZ(i, wave);
        }
        wPos.needsUpdate = true;

        for (const c of this.staticCrates) {
            c.mesh.position.y = c.baseY + Math.sin(this.time * 2.0 + c.phase) * 0.02;
        }

        for (const lg of this.floatingLogs) {
            lg.group.position.y = lg.baseY + Math.sin(this.time * 1.8 + lg.phase) * 0.02;
            lg.group.rotation.z = Math.cos(this.time * 1.4 + lg.phase) * 0.025;
        }

        for (const mp of this.movingPlatforms) {
            const prevX = mp.currentX;
            const prevZ = mp.currentZ;
            const offset = Math.sin(this.time * mp.speed + mp.phase) * mp.amplitude;

            if (mp.axis === 'x') {
                mp.currentX = mp.baseX + offset;
            } else {
                mp.currentZ = mp.baseZ + offset;
            }

            const dx = mp.currentX - prevX;
            const dz = mp.currentZ - prevZ;

            mp.group.position.set(mp.currentX, mp.topY - 0.35, mp.currentZ);
            mp.ramp.minX = mp.currentX - (mp.w / 2 + 0.18);
            mp.ramp.maxX = mp.currentX + (mp.w / 2 + 0.18);
            mp.ramp.minZ = mp.currentZ - (mp.d / 2 + 0.18);
            mp.ramp.maxZ = mp.currentZ + (mp.d / 2 + 0.18);

            if (
                this.player.isGrounded &&
                pPos.x >= mp.ramp.minX && pPos.x <= mp.ramp.maxX &&
                pPos.z >= mp.ramp.minZ && pPos.z <= mp.ramp.maxZ &&
                Math.abs(this.player.footY - mp.topY) < 0.35
            ) {
                this.player.position.x += dx;
                this.player.position.z += dz;
            }
        }

        // WASSER-CHECK: Im Wasser bist du langsam UND nach 1.8s im Wasser taucht Fleischi direkt vor dir auf und packt dich!
        const playerInWater = this.player.footY < 0.50;
        this.player.waterPenalty = playerInWater ? 0.55 : 1.0;

        if (playerInWater) {
            if (!this.wasInWater) {
                this.audio.playWaterSplash(0.95);
            }
            this.waterExposureTimer += delta;
        } else {
            this.waterExposureTimer = Math.max(0, this.waterExposureTimer - delta * 2.5);
        }
        this.wasInWater = playerInWater;

        if (this.waterSplashCooldown > 0) this.waterSplashCooldown -= delta;
        if (playerInWater && this.waterSplashCooldown <= 0 && (this.player.keys.w || this.player.keys.a || this.player.keys.s || this.player.keys.d)) {
            this.waterSplashCooldown = 0.45;
            this.audio.playWaterSplash(0.4);
        }

        if (this.hasWalkedInside && this.spawnGraceTimer <= 0) {
            // Findet den nächsten Fleischi für den Fall, dass der Spieler versucht, im Wasser durchzurennen!
            let closestWf = this.waterFleischis[0];
            let minWfDist = Infinity;

            for (const wf of this.waterFleischis) {
                const mPos = wf.group.position;
                const d = Math.hypot(pPos.x - mPos.x, pPos.z - mPos.z);
                if (d < minWfDist) {
                    minWfDist = d;
                    closestWf = wf;
                }

                const inSector = pPos.z >= wf.minZ - 6.0 && pPos.z <= wf.maxZ + 6.0;
                const isCharging = playerInWater && (inSector || d < 22.0);

                if (isCharging && !wf.wasCharging) {
                    this.audio.playJumpscareSound();
                    // Wenn er noch weit weg war, taucht er in 5.5m Entfernung vor dir im Wasser auf!
                    if (d > 6.5) {
                        const lookDir = new THREE.Vector3();
                        this.camera.getWorldDirection(lookDir);
                        lookDir.y = 0;
                        lookDir.normalize();
                        mPos.x = Math.max(-11.0, Math.min(11.0, pPos.x + lookDir.x * 5.2));
                        mPos.z = pPos.z + lookDir.z * 5.2;
                    }
                }
                wf.wasCharging = isCharging;

                const targetSubmergeY = isCharging ? -0.15 : -0.95;
                mPos.y += (targetSubmergeY - mPos.y) * Math.min(1.0, delta * 6.0);

                wf.entity.animateWaterStalk(delta, isCharging);

                if (isCharging) {
                    const dir = new THREE.Vector3(pPos.x - mPos.x, 0, pPos.z - mPos.z).normalize();
                    mPos.addScaledVector(dir, wf.chargeSpeed * delta);
                    wf.group.lookAt(pPos.x, mPos.y, pPos.z);
                } else {
                    const targetWp = wf.patrolPoints[wf.wpIndex];
                    const dir = new THREE.Vector3(targetWp.x - mPos.x, 0, targetWp.z - mPos.z);
                    if (dir.length() < 0.6) {
                        wf.wpIndex = (wf.wpIndex + 1) % wf.patrolPoints.length;
                    } else {
                        dir.normalize();
                        mPos.addScaledVector(dir, wf.stalkSpeed * delta);
                    }
                    if (inSector) {
                        wf.group.lookAt(pPos.x, mPos.y, pPos.z);
                    } else {
                        wf.group.lookAt(targetWp.x, mPos.y, targetWp.z);
                    }
                }

                for (const ring of wf.wakeRings) {
                    ring.phase = (ring.phase + delta * (isCharging ? 2.2 : 0.85)) % 1.0;
                    const scale = 0.8 + ring.phase * (isCharging ? 4.2 : 2.3);
                    ring.mesh.position.set(mPos.x, this.waterSurfaceY + 0.02, mPos.z);
                    ring.mesh.scale.set(scale, scale, 1);
                    ring.mat.opacity = (1.0 - ring.phase) * (isCharging ? 0.8 : 0.4);
                }

                wf.splashPoints.position.set(mPos.x, this.waterSurfaceY, mPos.z);
                const sAttr = wf.splashPoints.geometry.attributes.position;
                const splashSpeedMult = isCharging ? 2.0 : 0.65;
                for (let i = 0; i < wf.splashVelocities.length; i++) {
                    const v = wf.splashVelocities[i];
                    v.life += delta * splashSpeedMult;
                    if (v.life >= 1.0) {
                        v.life = 0;
                        sAttr.setXYZ(i, (Math.random() - 0.5) * 0.9, 0.05, (Math.random() - 0.5) * 0.9);
                    } else {
                        const px = v.vx * v.life * (isCharging ? 1.25 : 0.45);
                        const py = v.vy * v.life - 4.8 * v.life * v.life;
                        const pz = v.vz * v.life * (isCharging ? 1.25 : 0.45);
                        sAttr.setXYZ(i, px, Math.max(0, py), pz);
                    }
                }
                sAttr.needsUpdate = true;

                const newDist = Math.hypot(pPos.x - mPos.x, pPos.z - mPos.z);
                if (playerInWater && newDist <= 1.45) {
                    this.audio.playWaterSplash(1.0);
                    this.audio.playJumpscareSound();
                    if (this.onCaughtCallback) {
                        this.onCaughtCallback(wf.entity, wf.group);
                    }
                    return;
                }
            }

            // Wenn der Spieler länger als 1.8 Sekunden im Wasser bleibt (Versuch durchzurennen),
            // schießt Fleischi direkt vor ihm aus dem Wasser hoch und packt ihn garantiert!
            if (playerInWater && this.waterExposureTimer >= 1.8 && closestWf) {
                this.audio.playWaterSplash(1.0);
                this.audio.playJumpscareSound();
                if (this.onCaughtCallback) {
                    this.onCaughtCallback(closestWf.entity, closestWf.group);
                }
                return;
            }
        }
    }
}


/* === FNS STICKER HOOK === */
if (typeof window !== 'undefined' && typeof FloodedBoilerManager !== 'undefined') {
  window.__FNS_REGISTER_LEVEL_CLASS__ = window.__FNS_REGISTER_LEVEL_CLASS__ || [];
  window.__FNS_REGISTER_LEVEL_CLASS__.push({ key: 'heizungskeller', cls: FloodedBoilerManager });
  if (window.StickerSystem && window.StickerSystem.hookLevelClass) {
    window.StickerSystem.hookLevelClass('heizungskeller', FloodedBoilerManager);
  }
}


// [MILAN_MODE_HOOK_B2]

(() => {
    const cls = (typeof FloodedBoilerManager !== 'undefined') ? FloodedBoilerManager : null;
    if (!cls || !cls.prototype) return;
    const proto = cls.prototype;

    for (const method of Object.getOwnPropertyNames(proto)) {
        if (method === 'constructor' || typeof proto[method] !== 'function') continue;
        const orig = proto[method];
        proto[method] = function(...args) {
            milanMode.registerLevelManager('FloodedBoiler', this);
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
