import { milanMode } from './MilanModeManager.js';
import * as THREE from 'three';
if (typeof window !== 'undefined') { window.THREE = THREE; }
import { FleischiMonster } from './FleischiMonster.js';

export class GymBossManager {
    constructor(scene, camera, player, audio, physics, onVictoryCallback, onCaughtCallback) {
        this.scene = scene;
        this.camera = camera;
        this.player = player;
        this.audio = audio;
        this.physics = physics;
        this.onVictoryCallback = onVictoryCallback;
        this.onCaughtCallback = onCaughtCallback;

        this.hiddenSceneObjects = [];
        this.scene.children.forEach((child) => {
            if (child !== this.camera && child.visible) {
                this.hiddenSceneObjects.push(child);
                child.visible = false;
            }
        });

        if (this.camera.parent !== this.scene) {
            this.scene.add(this.camera);
        }
        this.hiddenCameraChildren = [];
        this.camera.children.forEach((c) => {
            if (c.visible) {
                this.hiddenCameraChildren.push(c);
                c.visible = false;
            }
        });

        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(0, 0, 0);
        this.camera.quaternion.setFromEuler(this.camera.rotation);

        this.group = new THREE.Group();
        this.scene.add(this.group);

        this.isEnteringWalk = true;
        this.enterWalkProgress = 0;
        this.entranceDoorClosing = false;
        this.entranceDoorAngle = Math.PI * 0.58;
        this.hasWalkedInside = false;

        this.time = 0;
        this.flickeringLights = [];
        this.hangingRopes = [];
        this.obstaclesBoxes = [];
        this.dustParticles = null;

        const diffCfg = (typeof window !== 'undefined' && window.DifficultyManager)
            ? window.DifficultyManager.getConfig()
            : { id: 'praeti', speedMult: 1.0 };

        this.diffId = diffCfg.id || 'praeti';
        this.maxBossHp = this.diffId === 'mats' ? 2200 : (this.diffId === 'milan' ? 4400 : 3200);
        this.bossHp = this.maxBossHp;
        this.bossPhase = 1;
        this.bossDead = false;
        this.bossDeathTimer = 0;

        this.maxPlayerShield = 100;
        this.playerShield = 100;
        this.timeSincePlayerDamaged = 5.0;
        this.sonicWaveDamage = this.diffId === 'mats' ? 16 : (this.diffId === 'milan' ? 26 : 21);
        this.matsProjectileDamage = this.diffId === 'mats' ? 13 : (this.diffId === 'milan' ? 22 : 17);
        this.miniMatsDamage = this.diffId === 'mats' ? 10 : (this.diffId === 'milan' ? 18 : 14);
        this.shockwaveDamage = this.diffId === 'mats' ? 18 : (this.diffId === 'milan' ? 28 : 22);
        this.playerHitCooldown = 0;
        this.spawnGraceTimer = 3.2;
        this.damageShake = 0;
        this.damageFlash = 0;
        this.damageTiltDir = 1;
        this.baseCameraFov = this.camera.fov || 75;

        this.baseWardenSpeed = this.diffId === 'mats' ? 3.9 : (this.diffId === 'milan' ? 5.1 : 4.4);
        this.wardenSpeed = this.baseWardenSpeed;
        this.stepSoundTimer = 0;
        this.timeSinceBossHit = 0;

        // Schallwellen & geschossene Mats-Scheiben entfernt -> stattdessen regelmäßige Boden-Schockwellen & schnelle Mini-Mats!
        this.matsSummonTimer = 5.5;
        this.miniMatsList = [];
        this.maxMiniMats = this.diffId === 'mats' ? 4 : (this.diffId === 'milan' ? 7 : 5);
        this.shockwaves = [];
        this.slamTimer = 3.2;
        this.pendingSecondWaveTimer = -1;

        this.dashTimer = 10.0;
        this.isChargingDash = false;
        this.dashChargeTime = 0;
        this.isDashing = false;
        this.dashTime = 0;
        this.dashDir = new THREE.Vector3(0, 0, 1);

        this.passiveRegenRate = this.diffId === 'mats' ? 5.0 : (this.diffId === 'milan' ? 12.0 : 8.0);
        this.activeRegenRate = this.diffId === 'mats' ? 26.0 : (this.diffId === 'milan' ? 58.0 : 42.0);
        this.isRegenerating = false;
        this.regenDuration = 0;
        this.regenMaxDuration = 8.5;
        this.regenCooldown = 19.0;
        this.regenCrystals = [];
        this.bossStunTimer = 0;
        this.phase2Triggered = false;
        this.phase3Triggered = false;
        this.statusBannerText = '';
        this.statusBannerTimer = 0;

        this.projectiles = [];
        this.floatingDamageTexts = [];
        this.particleBursts = [];
        this.shootCooldown = 0;
        this.gunRecoil = 0;
        this.currentGunNumber = this.pickNextGunNumber();

        this.exitPortalPos = null;

        this.initMaterials();
        this.buildHorrorGymHall();
        this.buildGymEquipmentFull();
        this.buildWardenFleischiBoss();
        this.buildNumberPistolOnCamera();
        this.createBossHealthBarHUD();
        this.setupGunInputListeners();
    }

    pickNextGunNumber() {
        const pool = ['7', '13', '42', '64', '128', '256', '512', '9', '3.14', '0', '1', '88'];
        return pool[Math.floor(Math.random() * pool.length)];
    }

    setStatusBanner(text, duration = 3.2) {
        this.statusBannerText = text;
        this.statusBannerTimer = duration;
        this.updateBossHUD();
    }

    createVaultWoodMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#5a391b';
        ctx.fillRect(0, 0, 512, 512);

        for (let i = 0; i < 480; i++) {
            const y = Math.random() * 512;
            const h = 1.5 + Math.random() * 5;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 13, 4, 0.34)' : 'rgba(145, 98, 48, 0.20)';
            ctx.fillRect(0, y, 512, h);
        }

        ctx.fillStyle = '#291407';
        for (let y = 0; y < 512; y += 32) {
            ctx.fillRect(0, y, 22, 16);
            ctx.fillRect(490, y + 16, 22, 16);
        }

        ctx.fillStyle = 'rgba(20, 12, 6, 0.45)';
        ctx.font = 'bold 42px Courier New, monospace';
        ctx.fillText('SP-04', 190, 270);

        ctx.strokeStyle = '#180a02';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, 506, 506);

        for (let i = 0; i < 32; i++) {
            const gx = Math.random() * 512;
            const gy = Math.random() * 512;
            const gr = 16 + Math.random() * 58;
            const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
            g.addColorStop(0, i % 4 === 0 ? 'rgba(58, 7, 5, 0.48)' : 'rgba(18, 16, 12, 0.45)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(gx, gy, gr, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.028,
            roughness: 0.62,
            metalness: 0.06
        });
    }

    createVintageLeatherMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');

        const bgGrad = ctx.createRadialGradient(256, 256, 40, 256, 256, 340);
        bgGrad.addColorStop(0, '#552b16');
        bgGrad.addColorStop(1, '#241007');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 512, 512);

        for (let i = 0; i < 720; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(14, 5, 2, 0.42)' : 'rgba(130, 72, 38, 0.18)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 26);
            ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(12, 5, 2, 0.72)';
        ctx.lineWidth = 2.2;
        for (let c = 0; c < 12; c++) {
            let cx = 60 + Math.random() * 390;
            let cy = 60 + Math.random() * 390;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            for (let s = 0; s < 5; s++) {
                cx += (Math.random() - 0.5) * 32;
                cy += (Math.random() - 0.5) * 32;
                ctx.lineTo(cx, cy);
            }
            ctx.stroke();
        }

        ctx.strokeStyle = '#926940';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(22, 22, 468, 468);
        ctx.setLineDash([]);

        for (let i = 0; i < 24; i++) {
            const cx = 50 + Math.random() * 410;
            const cy = 50 + Math.random() * 410;
            const r = 18 + Math.random() * 52;
            const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
            g.addColorStop(0, i % 3 === 0 ? 'rgba(215, 212, 200, 0.24)' : 'rgba(42, 6, 4, 0.48)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.032,
            roughness: 0.50,
            metalness: 0.10
        });
    }

    createGymMatMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#12324c';
        ctx.fillRect(0, 0, 512, 512);

        ctx.strokeStyle = 'rgba(5, 16, 28, 0.48)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 512; i += 5) {
            ctx.beginPath();
            ctx.moveTo(i, 0); ctx.lineTo(i, 512);
            ctx.moveTo(0, i); ctx.lineTo(512, i);
            ctx.stroke();
        }

        ctx.fillStyle = '#0e1116';
        const cSize = 76;
        ctx.fillRect(0, 0, cSize, cSize);
        ctx.fillRect(512 - cSize, 0, cSize, cSize);
        ctx.fillRect(0, 512 - cSize, cSize, cSize);
        ctx.fillRect(512 - cSize, 512 - cSize, cSize, cSize);

        ctx.strokeStyle = '#071422';
        ctx.lineWidth = 10;
        ctx.strokeRect(14, 14, 484, 484);

        ctx.fillStyle = 'rgba(130, 134, 138, 0.55)';
        ctx.save();
        ctx.translate(310, 175);
        ctx.rotate(-0.35);
        ctx.fillRect(-52, -14, 104, 28);
        ctx.restore();

        for (let i = 0; i < 38; i++) {
            const x = Math.random() * 512;
            const y = Math.random() * 512;
            const r = 16 + Math.random() * 68;
            const g = ctx.createRadialGradient(x, y, 3, x, y, r);
            g.addColorStop(0, i % 4 === 0 ? 'rgba(58, 6, 6, 0.48)' : (i % 2 === 0 ? 'rgba(160, 155, 142, 0.16)' : 'rgba(6, 10, 14, 0.55)'));
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.03,
            roughness: 0.72,
            metalness: 0.05
        });
    }

    createBrushedSteelMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#2d3238';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 240; i++) {
            ctx.fillStyle = i % 3 === 0 ? 'rgba(92, 34, 14, 0.36)' : 'rgba(14, 17, 22, 0.38)';
            ctx.fillRect(Math.random() * 256, Math.random() * 256, 20 + Math.random() * 34, 3 + Math.random() * 4);
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.018,
            roughness: 0.44,
            metalness: 0.76
        });
    }

    createBackboardMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 384;
        const ctx = canvas.getContext('2d');

        const grad = ctx.createLinearGradient(0, 0, 0, 384);
        grad.addColorStop(0, '#c6bfb0');
        grad.addColorStop(1, '#9e9686');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 384);

        ctx.strokeStyle = '#a81c14';
        ctx.lineWidth = 14;
        ctx.strokeRect(18, 18, 476, 348);
        ctx.lineWidth = 12;
        ctx.strokeRect(176, 170, 160, 128);

        ctx.strokeStyle = 'rgba(25, 20, 18, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(90, 40); ctx.lineTo(135, 118); ctx.lineTo(118, 195);
        ctx.moveTo(410, 290); ctx.lineTo(360, 240);
        ctx.stroke();

        for (let i = 0; i < 45; i++) {
            ctx.fillStyle = 'rgba(22, 18, 14, 0.22)';
            ctx.beginPath();
            ctx.arc(Math.random() * 512, Math.random() * 384, 8 + Math.random() * 38, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.015,
            roughness: 0.48,
            metalness: 0.08
        });
    }

    createBasketballMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#8b3e14';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 900; i++) {
            ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 12, 4, 0.35)' : 'rgba(180, 110, 60, 0.16)';
            ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
        }
        ctx.strokeStyle = '#120b08';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 128); ctx.lineTo(256, 128);
        ctx.moveTo(128, 0); ctx.lineTo(128, 256);
        ctx.arc(128, 128, 72, 0, Math.PI * 2);
        ctx.stroke();
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.02, roughness: 0.78 });
    }

    createGymCeilingMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#141517';
        ctx.fillRect(0, 0, 1024, 1024);

        const tile = 128;
        for (let y = 0; y < 1024; y += tile) {
            for (let x = 0; x < 1024; x += tile) {
                const missing = ((x * 3 + y * 7) % 19 === 0);
                if (missing) {
                    ctx.fillStyle = '#050506';
                    ctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
                } else {
                    const shade = 24 + Math.floor(Math.random() * 10);
                    ctx.fillStyle = `rgb(${shade + 2}, ${shade + 1}, ${shade - 2})`;
                    ctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
                    ctx.fillStyle = 'rgba(0,0,0,0.28)';
                    for (let py = y + 14; py < y + tile - 10; py += 14) {
                        for (let px = x + 14; px < x + tile - 10; px += 14) {
                            ctx.fillRect(px, py, 3, 3);
                        }
                    }
                }
                ctx.strokeStyle = '#090a0c';
                ctx.lineWidth = 6;
                ctx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
            }
        }

        for (let i = 0; i < 40; i++) {
            const gx = Math.random() * 1024;
            const gy = Math.random() * 1024;
            const gr = 35 + Math.random() * 110;
            const g = ctx.createRadialGradient(gx, gy, 5, gx, gy, gr);
            g.addColorStop(0, 'rgba(38, 28, 16, 0.45)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(gx, gy, gr, 0, Math.PI * 2);
            ctx.fill();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(4, 6);
        return new THREE.MeshStandardMaterial({
            map: tex,
            bumpMap: tex,
            bumpScale: 0.03,
            roughness: 0.92,
            metalness: 0.05
        });
    }

    createScoreboardMaterial() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0a0c0e';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#2d333a';
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, 500, 244);

        ctx.fillStyle = '#8b9096';
        ctx.font = 'bold 26px Courier New, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('HEIM', 110, 52);
        ctx.fillText('GAST', 402, 52);
        ctx.fillText('ZEIT', 256, 52);

        ctx.fillStyle = '#180505';
        ctx.fillRect(36, 72, 148, 110);
        ctx.fillRect(328, 72, 148, 110);
        ctx.fillRect(198, 72, 116, 68);

        ctx.fillStyle = '#cc2211';
        ctx.font = 'bold 74px Courier New, monospace';
        ctx.fillText('00', 110, 152);
        ctx.fillText('99', 402, 152);
        ctx.font = 'bold 34px Courier New, monospace';
        ctx.fillStyle = '#ff9922';
        ctx.fillText('00:00', 256, 118);

        ctx.fillStyle = 'rgba(200, 200, 200, 0.14)';
        ctx.font = 'bold 18px Courier New, monospace';
        ctx.fillText('GYMNASIUM SPORTHALLE II', 256, 222);

        ctx.strokeStyle = 'rgba(220, 235, 245, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(140, 20); ctx.lineTo(220, 130); ctx.lineTo(185, 235);
        ctx.moveTo(220, 130); ctx.lineTo(310, 165);
        ctx.stroke();

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({
            map: tex,
            emissive: 0x220402,
            emissiveMap: tex,
            emissiveIntensity: 0.55,
            roughness: 0.35,
            metalness: 0.4
        });
    }

    initMaterials() {
        const floorCanvas = document.createElement('canvas');
        floorCanvas.width = 2048;
        floorCanvas.height = 2048;
        const fctx = floorCanvas.getContext('2d');

        fctx.fillStyle = '#332213';
        fctx.fillRect(0, 0, 2048, 2048);

        for (let y = 0; y < 2048; y += 24) {
            const rowOff = ((y / 24) % 3) * 52;
            for (let x = -128; x < 2048; x += 156) {
                const shade = 48 + Math.floor(Math.random() * 24);
                const r = shade + 24;
                const g = shade + 6;
                const b = Math.max(12, shade - 18);
                fctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
                fctx.fillRect(x + rowOff + 1, y + 1, 154, 22);

                fctx.fillStyle = 'rgba(18, 9, 3, 0.22)';
                fctx.fillRect(x + rowOff + 2, y + 5 + Math.random() * 12, 150, 2);
                fctx.fillStyle = 'rgba(210, 165, 105, 0.08)';
                fctx.fillRect(x + rowOff + 2, y + 2, 150, 2);
            }
        }

        for (let i = 0; i < 150; i++) {
            const gx = Math.random() * 2048;
            const gy = Math.random() * 2048;
            const gr = 35 + Math.random() * 145;
            const grad = fctx.createRadialGradient(gx, gy, 5, gx, gy, gr);
            if (i % 5 === 0) {
                grad.addColorStop(0, 'rgba(65, 8, 6, 0.45)');
            } else if (i % 3 === 0) {
                grad.addColorStop(0, 'rgba(130, 126, 114, 0.22)');
            } else {
                grad.addColorStop(0, 'rgba(10, 7, 4, 0.52)');
            }
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            fctx.fillStyle = grad;
            fctx.beginPath();
            fctx.arc(gx, gy, gr, 0, Math.PI * 2);
            fctx.fill();
        }

        fctx.strokeStyle = 'rgba(12, 10, 8, 0.36)';
        fctx.lineWidth = 4;
        for (let s = 0; s < 140; s++) {
            const sx = 120 + Math.random() * 1808;
            const sy = 120 + Math.random() * 1808;
            const ang = Math.random() * Math.PI * 2;
            const len = 18 + Math.random() * 48;
            fctx.beginPath();
            fctx.moveTo(sx, sy);
            fctx.quadraticCurveTo(sx + Math.cos(ang) * len * 0.5 + 8, sy + Math.sin(ang) * len * 0.5 - 6, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
            fctx.stroke();
        }

        fctx.strokeStyle = 'rgba(218, 212, 192, 0.56)';
        fctx.lineWidth = 18;
        fctx.strokeRect(140, 140, 1768, 1768);
        fctx.beginPath();
        fctx.moveTo(140, 1024);
        fctx.lineTo(1908, 1024);
        fctx.stroke();
        fctx.beginPath();
        fctx.arc(1024, 1024, 240, 0, Math.PI * 2);
        fctx.stroke();
        fctx.beginPath();
        fctx.arc(1024, 1024, 72, 0, Math.PI * 2);
        fctx.stroke();

        fctx.strokeStyle = 'rgba(165, 38, 28, 0.45)';
        fctx.lineWidth = 14;
        fctx.beginPath();
        fctx.arc(1024, 140, 420, 0, Math.PI);
        fctx.stroke();
        fctx.beginPath();
        fctx.arc(1024, 1908, 420, Math.PI, Math.PI * 2);
        fctx.stroke();

        fctx.strokeStyle = 'rgba(204, 158, 38, 0.42)';
        fctx.lineWidth = 12;
        fctx.strokeRect(584, 140, 880, 400);
        fctx.strokeRect(584, 1508, 880, 400);
        fctx.strokeRect(320, 420, 1408, 1208);

        const edgeDust = fctx.createRadialGradient(1024, 1024, 640, 1024, 1024, 1340);
        edgeDust.addColorStop(0, 'rgba(0,0,0,0)');
        edgeDust.addColorStop(1, 'rgba(12, 10, 8, 0.72)');
        fctx.fillStyle = edgeDust;
        fctx.fillRect(0, 0, 2048, 2048);

        const floorTex = new THREE.CanvasTexture(floorCanvas);
        floorTex.colorSpace = THREE.SRGBColorSpace;
        this.gymFloorMat = new THREE.MeshStandardMaterial({
            map: floorTex,
            bumpMap: floorTex,
            bumpScale: 0.026,
            roughness: 0.48,
            metalness: 0.12
        });

        const wallCanvas = document.createElement('canvas');
        wallCanvas.width = 1024;
        wallCanvas.height = 1024;
        const wctx = wallCanvas.getContext('2d');

        wctx.fillStyle = '#2a2d2b';
        wctx.fillRect(0, 0, 1024, 560);

        wctx.strokeStyle = 'rgba(12, 14, 14, 0.42)';
        wctx.lineWidth = 3;
        for (let y = 0; y < 560; y += 70) {
            wctx.beginPath();
            wctx.moveTo(0, y); wctx.lineTo(1024, y);
            wctx.stroke();
            const off = ((y / 70) % 2) * 80;
            for (let x = off; x < 1024; x += 160) {
                wctx.beginPath();
                wctx.moveTo(x, y); wctx.lineTo(x, y + 70);
                wctx.stroke();
            }
        }

        for (let i = 0; i < 65; i++) {
            const px = Math.random() * 1024;
            const py = Math.random() * 540;
            const pr = 25 + Math.random() * 80;
            const g = wctx.createRadialGradient(px, py, 3, px, py, pr);
            g.addColorStop(0, i % 2 === 0 ? 'rgba(14, 16, 15, 0.55)' : 'rgba(72, 74, 62, 0.25)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            wctx.fillStyle = g;
            wctx.beginPath();
            wctx.arc(px, py, pr, 0, Math.PI * 2);
            wctx.fill();
        }

        wctx.fillStyle = '#181a1c';
        wctx.fillRect(0, 550, 1024, 24);
        wctx.fillStyle = '#3b4045';
        wctx.fillRect(0, 552, 1024, 5);

        wctx.fillStyle = '#47331e';
        wctx.fillRect(0, 574, 1024, 450);

        for (let x = 0; x < 1024; x += 32) {
            const shade = 52 + Math.floor(Math.random() * 18);
            wctx.fillStyle = `rgb(${shade + 22}, ${shade + 4}, ${Math.max(12, shade - 18)})`;
            wctx.fillRect(x + 2, 578, 28, 412);

            wctx.fillStyle = 'rgba(20, 10, 4, 0.25)';
            wctx.fillRect(x + 9, 578, 3, 412);
            wctx.fillRect(x + 20, 578, 2, 412);

            wctx.fillStyle = '#120a05';
            wctx.fillRect(x, 574, 3, 420);
        }

        wctx.fillStyle = '#1a0f08';
        wctx.fillRect(0, 770, 1024, 8);
        wctx.fillRect(0, 990, 1024, 34);

        for (const vx of [180, 690]) {
            wctx.fillStyle = '#16191c';
            wctx.fillRect(vx, 895, 148, 72);
            wctx.strokeStyle = '#32383e';
            wctx.lineWidth = 4;
            wctx.strokeRect(vx, 895, 148, 72);
            wctx.fillStyle = '#070809';
            for (let ly = 906; ly < 960; ly += 10) {
                wctx.fillRect(vx + 10, ly, 128, 5);
            }
        }

        for (let i = 0; i < 75; i++) {
            const rx = Math.random() * 1024;
            const ry = Math.random() * 780;
            const rh = 110 + Math.random() * 280;
            const g = wctx.createLinearGradient(0, ry, 0, ry + rh);
            g.addColorStop(0, i % 4 === 0 ? 'rgba(58, 10, 7, 0.48)' : 'rgba(8, 9, 8, 0.62)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            wctx.fillStyle = g;
            wctx.fillRect(rx, ry, 10 + Math.random() * 22, rh);
        }

        const wallTex = new THREE.CanvasTexture(wallCanvas);
        wallTex.colorSpace = THREE.SRGBColorSpace;
        wallTex.wrapS = THREE.RepeatWrapping;
        wallTex.wrapT = THREE.RepeatWrapping;
        wallTex.repeat.set(6, 1);

        this.gymWallMat = new THREE.MeshStandardMaterial({
            map: wallTex,
            bumpMap: wallTex,
            bumpScale: 0.036,
            roughness: 0.82,
            metalness: 0.08
        });

        this.gymCeilingMat = this.createGymCeilingMaterial();
        this.boxWoodMat = this.createVaultWoodMaterial();
        this.leatherMat = this.createVintageLeatherMaterial();
        this.blueMatMaterial = this.createGymMatMaterial();
        this.steelMat = this.createBrushedSteelMaterial();
        this.backboardMat = this.createBackboardMaterial();
        this.basketballMat = this.createBasketballMaterial();
        this.scoreboardMat = this.createScoreboardMaterial();
        this.ropeMat = new THREE.MeshStandardMaterial({ color: 0x7c6a4d, roughness: 0.95, metalness: 0.02 });
        this.coneMat = new THREE.MeshStandardMaterial({ color: 0xb83a14, roughness: 0.55, metalness: 0.05 });

        const texLoader = new THREE.TextureLoader();
        this.matsTex = texLoader.load('assets/textures/Mats.png');
        this.matsTex.colorSpace = THREE.SRGBColorSpace;
        this.matsSpriteMat = new THREE.SpriteMaterial({
            map: this.matsTex,
            transparent: true
        });
        this.matsDiscMat = new THREE.MeshBasicMaterial({
            map: this.matsTex,
            transparent: true,
            side: THREE.DoubleSide
        });
    }

    addColliderBox(x, y, z, w, h, d, meshMat = null, climbable = false) {
        let mesh = null;
        if (meshMat) {
            mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), meshMat);
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.group.add(mesh);
        }
        const minX = x - w / 2;
        const maxX = x + w / 2;
        const minZ = z - d / 2;
        const maxZ = z + d / 2;

        if (climbable) {
            this.physics.addRamp(minX - 0.1, maxX + 0.1, minZ - 0.1, maxZ + 0.1, y + h / 2, y + h / 2, 'z');
        } else {
            this.physics.addObstacle(minX, maxX, minZ, maxZ, y - h / 2, y + h / 2);
            this.obstaclesBoxes.push({ minX, maxX, minZ, maxZ });
        }
        return mesh;
    }

    buildHorrorGymHall() {
        this.physics.setMode('school', null);
        this.scene.fog = new THREE.FogExp2(0x09080a, 0.026);

        this.player.isHiddenInLocker = false;
        this.player.groundY = 0;
        this.player.footY = 0;
        this.player.waterPenalty = 1.0;
        this.player.position.set(0, 1.6, 2.2);
        this.camera.position.set(0, 1.6, 2.2);

        const amb = new THREE.AmbientLight(0x282b34, 0.72);
        this.group.add(amb);

        const hemi = new THREE.HemisphereLight(0x3a4858, 0x1b120c, 0.45);
        this.group.add(hemi);

        const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 54), this.gymFloorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(0, 0.01, -22);
        floor.receiveShadow = true;
        this.group.add(floor);
        this.physics.addRamp(-18, 18, -49, 5, 0, 0, 'z');

        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(36, 54), this.gymCeilingMat);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.set(0, 9.0, -22);
        this.group.add(ceiling);

        this.addColliderBox(-18.2, 4.5, -22, 0.6, 9.0, 54, this.gymWallMat, false);
        this.addColliderBox(18.2, 4.5, -22, 0.6, 9.0, 54, this.gymWallMat, false);
        this.addColliderBox(0, 4.5, -48.8, 36.8, 9.0, 0.6, this.gymWallMat, false);

        this.addColliderBox(-9.5, 4.5, 4.2, 17.4, 9.0, 0.6, this.gymWallMat, false);
        this.addColliderBox(9.5, 4.5, 4.2, 17.4, 9.0, 0.6, this.gymWallMat, false);
        const topWall = new THREE.Mesh(new THREE.BoxGeometry(2.0, 6.4, 0.6), this.gymWallMat);
        topWall.position.set(0, 5.8, 4.2);
        this.group.add(topWall);

        const windowGlassMat = new THREE.MeshBasicMaterial({
            color: 0x3b4d5e,
            transparent: true,
            opacity: 0.45
        });
        for (const side of [-1, 1]) {
            const wx = side * 17.85;
            for (let wz = -6; wz >= -42; wz -= 9) {
                const wGroup = new THREE.Group();
                wGroup.position.set(wx, 6.9, wz);
                wGroup.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

                const frame = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 0.14), this.steelMat);
                const pane = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.85), windowGlassMat);
                pane.position.z = 0.08;
                wGroup.add(frame, pane);

                for (const mx of [-1.7, 0, 1.7]) {
                    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 0.16), this.steelMat);
                    mullion.position.set(mx, 0, 0.04);
                    wGroup.add(mullion);
                }
                const horizBar = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.08, 0.16), this.steelMat);
                horizBar.position.set(0, 0, 0.04);
                wGroup.add(horizBar);
                this.group.add(wGroup);
            }
        }

        const scoreboard = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.4, 0.25), this.scoreboardMat);
        scoreboard.position.set(0, 7.1, -48.35);
        this.group.add(scoreboard);

        const storageGroup = new THREE.Group();
        storageGroup.position.set(-17.8, 0, -24.0);
        storageGroup.rotation.y = Math.PI / 2;
        const darkRecess = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.2), new THREE.MeshBasicMaterial({ color: 0x030304 }));
        darkRecess.position.set(0, 1.6, 0.02);
        storageGroup.add(darkRecess);
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.65, 0.12), this.steelMat);
        shutter.position.set(0, 2.45, 0.06);
        shutter.rotation.z = 0.04;
        storageGroup.add(shutter);
        for (const sx of [-2.2, 2.2]) {
            const track = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.35, 0.18), this.steelMat);
            track.position.set(sx, 1.68, 0.05);
            storageGroup.add(track);
        }
        this.group.add(storageGroup);

        this.entranceDoorHinge = new THREE.Group();
        this.entranceDoorHinge.position.set(-0.7, 0, 4.15);
        this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;
        const doorMesh = new THREE.Mesh(
            new THREE.BoxGeometry(1.4, 2.6, 0.1),
            new THREE.MeshStandardMaterial({ color: 0x3b1f14, roughness: 0.55, metalness: 0.15 })
        );
        doorMesh.position.set(0.7, 1.3, 0);
        this.entranceDoorHinge.add(doorMesh);
        this.group.add(this.entranceDoorHinge);

        this.exitDoorGroup = new THREE.Group();
        this.exitDoorGroup.position.set(0, 0, -48.4);
        this.exitDoorHinge = new THREE.Group();
        this.exitDoorHinge.position.set(-1.1, 0, 0.08);
        const exitPanel = new THREE.Mesh(
            new THREE.BoxGeometry(2.2, 3.0, 0.14),
            new THREE.MeshStandardMaterial({ color: 0x2c1410, metalness: 0.55, roughness: 0.45 })
        );
        exitPanel.position.set(1.1, 1.5, 0);
        this.exitDoorHinge.add(exitPanel);
        this.exitDoorGroup.add(this.exitDoorHinge);

        const exitSign = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.32, 0.08),
            new THREE.MeshBasicMaterial({ color: 0x168838 })
        );
        exitSign.position.set(0, 3.35, 0.1);
        this.exitDoorGroup.add(exitSign);
        this.group.add(this.exitDoorGroup);

        for (let z = -2; z >= -44; z -= 8.5) {
            const topChord = new THREE.Mesh(new THREE.BoxGeometry(35.6, 0.22, 0.28), this.steelMat);
            topChord.position.set(0, 8.85, z);
            const botChord = new THREE.Mesh(new THREE.BoxGeometry(35.6, 0.18, 0.24), this.steelMat);
            botChord.position.set(0, 7.95, z);
            this.group.add(topChord, botChord);

            for (let bx = -16; bx <= 16; bx += 4) {
                const strut = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.05, 0.10), this.steelMat);
                strut.position.set(bx, 8.40, z);
                strut.rotation.z = (bx % 8 === 0) ? 0.52 : -0.52;
                this.group.add(strut);
            }

            for (const lx of [-10.0, 0, 10.0]) {
                const hash = Math.abs(Math.round(z)) + Math.abs(Math.round(lx));
                const isDead = (hash % 7 === 0);
                const isRed = (!isDead && hash % 4 === 0);

                const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.56), this.steelMat);
                lampHousing.position.set(lx, 7.82, z);
                const bulbColor = isDead ? 0x1b1e20 : (isRed ? 0xff2211 : 0xb8d4c8);
                const bulbMat = new THREE.MeshBasicMaterial({ color: bulbColor });
                const bulb = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.40), bulbMat);
                bulb.rotation.x = Math.PI / 2;
                bulb.position.y = -0.09;
                lampHousing.add(bulb);
                this.group.add(lampHousing);

                if (!isDead) {
                    const baseInt = isRed ? 1.85 : 1.55;
                    const pLight = new THREE.PointLight(isRed ? 0xff2211 : 0xa8c8be, baseInt, 23);
                    pLight.position.set(lx, 7.45, z);
                    this.group.add(pLight);

                    this.flickeringLights.push({
                        light: pLight,
                        bulbMat,
                        isRed,
                        baseInt,
                        seed: Math.random() * 100
                    });
                }
            }
        }

        const dustCount = 260;
        const dustPos = new Float32Array(dustCount * 3);
        for (let i = 0; i < dustCount; i++) {
            dustPos[i * 3] = (Math.random() - 0.5) * 34;
            dustPos[i * 3 + 1] = 0.6 + Math.random() * 7.6;
            dustPos[i * 3 + 2] = -47 + Math.random() * 50;
        }
        const dustGeo = new THREE.BufferGeometry();
        dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
        const dustMat = new THREE.PointsMaterial({
            color: 0xc8c2b2,
            size: 0.085,
            transparent: true,
            opacity: 0.34,
            depthWrite: false
        });
        this.dustParticles = new THREE.Points(dustGeo, dustMat);
        this.group.add(this.dustParticles);
    }

    // REALISTISCHES SCHUL-SPORTHALLEN-LAYOUT (Wie ein abgebrochener Geräte-Zirkel — KEIN zufälliges Chaos!)
    buildGymEquipmentFull() {
        // 1. Basketballkörbe sauber an den regulären Hallen-Positionen
        this.buildBasketballHoop(0, 5.2, -48.1, 0, false);
        this.buildBasketballHoop(-17.5, 5.2, -16.0, Math.PI / 2, true);
        this.buildBasketballHoop(17.5, 5.2, -16.0, -Math.PI / 2, false);
        this.buildBasketballHoop(-17.5, 5.2, -32.0, Math.PI / 2, false);
        this.buildBasketballHoop(17.5, 5.2, -32.0, -Math.PI / 2, false);

        // 2. Sprossenwände & 3D-Rippenheizkörper ordentlich entlang der Wände
        for (let z = -6; z >= -42; z -= 9) {
            if (Math.abs(z + 24) < 3) continue; // Freiraum fürs Geräteraum-Tor links
            this.buildWallBars(-17.65, z, Math.PI / 2);
            if (z < -31 || z > -16) {
                this.buildWallBars(17.65, z, -Math.PI / 2);
            }
        }
        this.buildWallRadiators();

        // 3. Holz-Tribüne ordentlich an der rechten Längswand
        this.buildAbandonedBleachers(15.6, -24.0, 12.0);

        // 4. Klettertaue & Turnringe in einer geraden Reihe an der linken/rechten Trainingsseite
        this.buildHangingRopesAndRings();

        // =====================================================================
        // 5. LOGISCHE TURN-STATIONEN EINER ECHTEN SPORTSTUNDE (Mitte bleibt sauber!)
        // =====================================================================

        // STATION A (Links vorne, Z = -13): Sprungkasten-Bahn (Anlauf -> Sprungbrett -> Kasten -> Weichbodenmatte exakt dahinter!)
        this.buildVaultingBox(-9.5, -13.0, 0.0, false, true);
        this.buildDetailedGymMat(-9.5, -15.4, 3.2, 2.2);

        // STATION B (Rechts vorne, Z = -13): Parallelbarren exakt parallel zur Hallenwand + 2 saubere Landematten + Magnesia-Ständer
        this.buildParallelBars(10.0, -13.5);
        this.buildDetailedGymMat(10.0, -10.8, 2.8, 1.9);
        this.buildDetailedGymMat(10.0, -16.2, 2.8, 1.9);
        this.buildChalkStand(12.2, -13.5);

        // STATION C (Links hinten, Z = -34): Pauschenpferd-Station sauber ausgerichtet mit Sicherheitsmatte & kleinem Kasten
        this.buildPommelHorse(-9.5, -34.5, 0.0);
        this.buildDetailedGymMat(-9.5, -36.8, 3.2, 2.2);
        this.buildVaultingBox(-12.2, -34.5, Math.PI / 2, false, false);

        // STATION D (Rechts hinten, Z = -35): Zweite Sprungstation für die zweite Gruppen-Hälfte
        this.buildVaultingBox(9.5, -34.5, 0.0, true, true);
        this.buildDetailedGymMat(9.5, -37.0, 3.2, 2.2);

        // =====================================================================
        // 6. RANDZONE & GERÄTERAUM (Glaubwürdig verlassen, nicht random verstreut!)
        // =====================================================================

        // 2 Turnbänke sauber in einer Flucht an der rechten Seitenlinie (vordere leicht schräg verschoben)
        this.buildGymBench(14.0, -7.2, 4.4, false);
        this.buildGymBench(13.6, -34.5, 4.4, false);
        // 1 umgestoßene Turnbank beim Geräteraum (einziges klares Zeichen überstürzter Flucht!)
        this.buildGymBench(-14.6, -21.0, 4.4, true);

        // Ordentlicher 3er-Mattenstapel direkt neben dem halb offenen Geräteraum
        this.buildGymMatStack(-15.4, -27.2, 2.8, 2.0, 3);

        // Draht-Ballwagen ordentlich an der Stirnwand-Ecke neben dem Geräteraum — nur 2 Bälle sind herausgerollt!
        this.buildBallCart(-15.2, -43.5);
        const realisticBalls = [
            [-13.4, -42.6, true],
            [-14.1, -40.8, true],
            [0.8, -44.2, false] // 1 einzelner vergessener Basketball unterm Hauptkorb
        ];
        for (let i = 0; i < realisticBalls.length; i++) {
            const [bx, bz, isBball] = realisticBalls[i];
            const ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 18), isBball ? this.basketballMat : this.leatherMat);
            ball.position.set(bx, 0.24, bz);
            ball.rotation.set(i * 1.1, i * 0.7, 0);
            ball.castShadow = true;
            this.group.add(ball);
        }

        // 4 sauber in einer geraden Linie aufgestellte Slalom-Hütchen für die Aufwärmbahn (nur das letzte umgekippt!)
        const coneLine = [
            [-4.2, -8.5, false],
            [-4.2, -12.0, false],
            [-4.2, -15.5, false],
            [-4.2, -19.0, true]
        ];
        for (const [cx, cz, tipped] of coneLine) {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 12), this.coneMat);
            if (tipped) {
                cone.position.set(cx + 0.15, 0.16, cz);
                cone.rotation.z = Math.PI / 2 - 0.18;
                cone.rotation.y = 0.6;
            } else {
                cone.position.set(cx, 0.21, cz);
            }
            this.group.add(cone);
        }
    }

    buildChalkStand(x, z) {
        const g = new THREE.Group();
        g.position.set(x, 0, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.0, 10), this.steelMat);
        pole.position.y = 0.5;
        g.add(pole);
        for (let a = 0; a < 3; a++) {
            const ang = (a / 3) * Math.PI * 2;
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 8), this.steelMat);
            leg.position.set(Math.cos(ang) * 0.18, 0.12, Math.sin(ang) * 0.18);
            leg.rotation.z = -Math.cos(ang) * 0.85;
            leg.rotation.x = Math.sin(ang) * 0.85;
            g.add(leg);
        }
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.22, 16), this.steelMat);
        bowl.position.y = 1.05;
        const chalk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.20, 0.20, 0.05, 14),
            new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.95 })
        );
        chalk.position.y = 1.14;
        g.add(bowl, chalk);
        this.group.add(g);
    }

    buildGymMatStack(mx, mz, mw, md, count = 3) {
        for (let i = 0; i < count; i++) {
            const matMesh = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.30, md), this.blueMatMaterial);
            matMesh.position.set(mx + (i === 2 ? 0.08 : 0), 0.15 + i * 0.305, mz);
            matMesh.rotation.y = (i === 2 ? 0.06 : 0);
            this.group.add(matMesh);
        }
        const topH = count * 0.305;
        this.physics.addRamp(mx - mw / 2, mx + mw / 2, mz - md / 2, mz + md / 2, topH, topH, 'z');
    }

    buildWallRadiators() {
        const radMat = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.55, metalness: 0.65 });
        for (const side of [-1, 1]) {
            for (const rz of [-10.5, -37.5]) {
                const rg = new THREE.Group();
                rg.position.set(side * 17.65, 0.65, rz);
                rg.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
                for (let rx = -1.2; rx <= 1.25; rx += 0.18) {
                    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.18), radMat);
                    fin.position.x = rx;
                    rg.add(fin);
                }
                const topPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.65, 8), radMat);
                topPipe.rotation.z = Math.PI / 2;
                topPipe.position.y = 0.34;
                const botPipe = topPipe.clone();
                botPipe.position.y = -0.34;
                rg.add(topPipe, botPipe);
                this.group.add(rg);
            }
        }
    }

    buildAbandonedBleachers(x, z, len) {
        const bGroup = new THREE.Group();
        bGroup.position.set(x, 0, z);
        for (let tier = 0; tier < 3; tier++) {
            const tx = tier * 0.72;
            const ty = 0.48 + tier * 0.52;
            const plank = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, len), this.boxWoodMat);
            plank.position.set(tx, ty, 0);
            bGroup.add(plank);

            for (let sz = -len / 2 + 0.8; sz <= len / 2 - 0.8; sz += 2.6) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, ty, 0.10), this.steelMat);
                post.position.set(tx, ty / 2, sz);
                bGroup.add(post);
            }
        }
        this.group.add(bGroup);
        this.physics.addObstacle(x - 0.5, x + 2.2, z - len / 2, z + len / 2, 0, 2.2);
    }

    buildHangingRopesAndRings() {
        const ropeSpots = [[-11.5, -10.5], [-11.5, -12.2], [-11.5, -13.9]];
        for (let i = 0; i < ropeSpots.length; i++) {
            const [rx, rz] = ropeSpots[i];
            const pivot = new THREE.Group();
            pivot.position.set(rx, 8.0, rz);
            const len = 5.4 + (i % 2) * 0.6;
            const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, len, 8), this.ropeMat);
            rope.position.y = -len / 2;
            pivot.add(rope);
            const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), this.ropeMat);
            knot.position.y = -len;
            pivot.add(knot);
            this.group.add(pivot);
            this.hangingRopes.push({ pivot, phase: i * 1.4, amp: 0.035 });
        }

        for (const [rx, rz] of [[11.0, -27.5], [11.0, -28.6]]) {
            const pivot = new THREE.Group();
            pivot.position.set(rx, 8.0, rz);
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 4.9, 6), this.steelMat);
            cable.position.y = -2.45;
            pivot.add(cable);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), this.boxWoodMat);
            ring.position.y = -5.02;
            pivot.add(ring);
            this.group.add(pivot);
            this.hangingRopes.push({ pivot, phase: rz * 0.5, amp: 0.045 });
        }
    }

    buildBallCart(x, z) {
        const cart = new THREE.Group();
        cart.position.set(x, 0, z);
        const frame = new THREE.Mesh(
            new THREE.BoxGeometry(1.3, 1.05, 0.85),
            new THREE.MeshBasicMaterial({ color: 0x3b4248, wireframe: true })
        );
        frame.position.y = 0.68;
        cart.add(frame);

        for (const lx of [-0.62, 0.62]) {
            for (const lz of [-0.4, 0.4]) {
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 6), this.steelMat);
                post.position.set(lx, 0.6, lz);
                cart.add(post);
            }
        }
        for (const [bx, by, bz] of [[-0.25, 0.45, -0.1], [0.22, 0.45, 0.12], [0.0, 0.82, 0.0]]) {
            const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), this.basketballMat);
            b.position.set(bx, by, bz);
            cart.add(b);
        }
        this.group.add(cart);
        this.physics.addObstacle(x - 0.75, x + 0.75, z - 0.55, z + 0.55, 0, 1.3);
    }

    buildDetailedGymMat(mx, mz, mw, md) {
        const mGroup = new THREE.Group();
        mGroup.position.set(mx, 0, mz);

        const matMesh = new THREE.Mesh(new THREE.BoxGeometry(mw, 0.32, md), this.blueMatMaterial);
        matMesh.position.y = 0.16;
        matMesh.castShadow = true;
        matMesh.receiveShadow = true;
        mGroup.add(matMesh);

        const strapMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.8 });
        for (const sx of [-mw * 0.28, mw * 0.28]) {
            for (const sz of [-md / 2 - 0.02, md / 2 + 0.02]) {
                const strap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.04), strapMat);
                strap.position.set(sx, 0.16, sz);
                mGroup.add(strap);
            }
        }

        this.group.add(mGroup);
        this.physics.addRamp(mx - mw / 2, mx + mw / 2, mz - md / 2, mz + md / 2, 0.32, 0.32, 'z');
    }

    buildBasketballHoop(x, y, z, rotY, crooked = false) {
        const hGroup = new THREE.Group();
        hGroup.position.set(x, y, z);
        hGroup.rotation.y = rotY;
        if (crooked) hGroup.rotation.z = 0.09;

        for (const sy of [-0.32, 0.32]) {
            for (const sx of [-0.45, 0.45]) {
                const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.15), this.steelMat);
                arm.position.set(sx, sy, 0.55);
                hGroup.add(arm);
            }
        }
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.35), this.steelMat);
        brace.position.set(0, -0.58, 0.55);
        brace.rotation.x = -0.45;
        hGroup.add(brace);

        const board = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.28, 0.08), this.backboardMat);
        board.position.set(0, 0.1, 1.12);
        hGroup.add(board);

        const rim = new THREE.Mesh(
            new THREE.TorusGeometry(0.28, 0.026, 12, 24),
            new THREE.MeshStandardMaterial({ color: 0xb8240c, roughness: 0.45, metalness: 0.72 })
        );
        rim.rotation.x = Math.PI / 2;
        if (crooked) rim.rotation.x += 0.22;
        rim.position.set(0, -0.28, 1.44);
        hGroup.add(rim);

        const net = new THREE.Mesh(
            new THREE.CylinderGeometry(0.27, 0.15, 0.48, 12, 4, true),
            new THREE.MeshBasicMaterial({ color: 0x9e9a90, wireframe: true })
        );
        net.position.set(0, -0.52, 1.44);
        hGroup.add(net);

        this.group.add(hGroup);
    }

    buildWallBars(x, z, rotY) {
        const wGroup = new THREE.Group();
        wGroup.position.set(x, 0, z);
        wGroup.rotation.y = rotY;

        for (const sx of [-1.1, 0, 1.1]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 3.55, 0.16), this.boxWoodMat);
            post.position.set(sx, 1.77, 0);
            wGroup.add(post);
        }
        for (let ry = 0.35; ry <= 3.35; ry += 0.26) {
            const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 2.22, 10), this.boxWoodMat);
            rung.rotation.z = Math.PI / 2;
            rung.position.set(0, ry, ry > 3.15 ? 0.16 : 0.02);
            wGroup.add(rung);
        }
        this.group.add(wGroup);
    }

    buildVaultingBox(x, z, rotY, disturbed = false, hasBoard = false) {
        const vGroup = new THREE.Group();
        vGroup.position.set(x, 0, z);
        vGroup.rotation.y = rotY;

        for (const fx of [-0.72, 0.72]) {
            for (const fz of [-0.42, 0.42]) {
                const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.18), this.steelMat);
                foot.position.set(fx, 0.03, fz);
                vGroup.add(foot);
            }
        }

        const holeMat = new THREE.MeshBasicMaterial({ color: 0x090402 });
        for (let i = 0; i < 4; i++) {
            const w = 1.66 - i * 0.045;
            const d = 0.96 - i * 0.028;
            const y = 0.16 + i * 0.24;
            const boxPart = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), this.boxWoodMat);
            boxPart.position.y = y;
            if (disturbed && i === 3) {
                boxPart.position.x = 0.12;
                boxPart.rotation.y = 0.14;
            }
            boxPart.castShadow = true;
            boxPart.receiveShadow = true;
            vGroup.add(boxPart);

            const seam = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.02, d - 0.02), holeMat);
            seam.position.y = y + 0.12;
            vGroup.add(seam);

            if (i === 2 || i === 3) {
                for (const side of [-1, 1]) {
                    const cutout = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.08), holeMat);
                    cutout.rotation.y = side * (Math.PI / 2);
                    cutout.position.set(side * (w / 2 + 0.002), y, 0);
                    vGroup.add(cutout);
                }
            }
        }

        const topPad = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.18, 0.88), this.leatherMat);
        topPad.position.y = 1.10;
        if (disturbed) {
            topPad.position.x = 0.16;
            topPad.rotation.y = 0.18;
        }
        topPad.castShadow = true;
        topPad.receiveShadow = true;
        vGroup.add(topPad);

        const topCushion = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.44, 1.52, 16), this.leatherMat);
        topCushion.rotation.z = Math.PI / 2;
        topCushion.scale.set(0.22, 1.0, 1.0);
        topCushion.position.y = 1.16;
        if (disturbed) {
            topCushion.position.x = 0.16;
            topCushion.rotation.y = 0.18;
        }
        vGroup.add(topCushion);

        if (hasBoard) {
            const sb = new THREE.Group();
            sb.position.set(0, 0, 1.35);
            const sbBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.12), this.boxWoodMat);
            sbBase.position.y = 0.03;
            const sbTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 1.15), this.leatherMat);
            sbTop.position.set(0, 0.13, 0);
            sbTop.rotation.x = 0.14;
            sb.add(sbBase, sbTop);
            vGroup.add(sb);
        }

        this.group.add(vGroup);

        const halfW = rotY === Math.PI / 2 ? 0.55 : 0.88;
        const halfD = rotY === Math.PI / 2 ? 0.88 : 0.55;
        this.physics.addRamp(x - halfW, x + halfW, z - halfD, z + halfD, 1.22, 1.22, 'z');
        this.obstaclesBoxes.push({ minX: x - halfW, maxX: x + halfW, minZ: z - halfD, maxZ: z + halfD });
    }

    buildPommelHorse(x, z, rotY) {
        const pGroup = new THREE.Group();
        pGroup.position.set(x, 0, z);
        pGroup.rotation.y = rotY;

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.38, 0.46), this.leatherMat);
        body.position.y = 1.15;
        body.castShadow = true;
        pGroup.add(body);

        for (const endX of [-0.77, 0.77]) {
            const cap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 14), this.leatherMat);
            cap.scale.set(0.6, 0.82, 1.0);
            cap.position.set(endX, 1.15, 0);
            pGroup.add(cap);
        }

        for (const px of [-0.28, 0.28]) {
            const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 10, 18, Math.PI), this.steelMat);
            pommel.position.set(px, 1.35, 0);
            pGroup.add(pommel);
        }

        for (const lx of [-0.62, 0.62]) {
            for (const lz of [-0.24, 0.24]) {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 1.14, 10), this.steelMat);
                leg.position.set(lx, 0.56, lz);
                leg.rotation.z = lx > 0 ? 0.12 : -0.12;
                leg.rotation.x = lz > 0 ? -0.10 : 0.10;
                pGroup.add(leg);

                const rubberFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.05, 10), this.leatherMat);
                rubberFoot.position.set(lx * 1.12, 0.025, lz * 1.25);
                pGroup.add(rubberFoot);
            }
        }
        this.group.add(pGroup);
        this.physics.addObstacle(x - 0.85, x + 0.85, z - 0.4, z + 0.4, 0, 1.5);
    }

    buildParallelBars(x, z) {
        const bGroup = new THREE.Group();
        bGroup.position.set(x, 0, z);

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.12, 2.85), this.steelMat);
        base.position.y = 0.06;
        bGroup.add(base);

        for (const sx of [-0.46, 0.46]) {
            for (const sz of [-1.05, 1.05]) {
                const upright = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.65, 12), this.steelMat);
                upright.position.set(sx, 0.85, sz);
                bGroup.add(upright);
            }
            const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 2.9, 12), this.boxWoodMat);
            rail.rotation.x = Math.PI / 2;
            rail.position.set(sx, 1.68, 0);
            bGroup.add(rail);
        }
        this.group.add(bGroup);
        this.physics.addObstacle(x - 0.9, x + 0.9, z - 1.4, z + 1.4, 0, 1.8);
    }

    buildGymBench(x, z, len, knockedOver = false) {
        const bench = new THREE.Group();
        bench.position.set(x, knockedOver ? 0.22 : 0, z);
        if (knockedOver) {
            bench.rotation.z = Math.PI / 2 - 0.08;
            bench.rotation.y = 0.15;
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.065, len), this.boxWoodMat);
        top.position.y = 0.38;
        top.castShadow = true;
        bench.add(top);

        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len - 0.3), this.boxWoodMat);
        beam.position.y = 0.16;
        bench.add(beam);

        for (const sz of [-len / 2 + 0.4, 0, len / 2 - 0.4]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.12), this.boxWoodMat);
            leg.position.set(0, 0.18, sz);
            bench.add(leg);
        }
        this.group.add(bench);
        if (!knockedOver) {
            this.physics.addRamp(x - 0.3, x + 0.3, z - len / 2, z + len / 2, 0.41, 0.41, 'z');
        } else {
            this.physics.addObstacle(x - 0.45, x + 0.45, z - len / 2, z + len / 2, 0, 0.65);
        }
    }

    buildWardenFleischiBoss() {
        this.bossEntity = new FleischiMonster();
        this.bossGroup = this.bossEntity.group;
        this.bossGroup.position.set(0, 0, -34.0);
        this.bossGroup.scale.set(1.32, 1.32, 1.32);

        this.wardenCoreMat = new THREE.MeshBasicMaterial({
            color: 0xff1100,
            transparent: true,
            opacity: 0.42
        });
        this.wardenCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 16), this.wardenCoreMat);
        this.wardenCoreMesh.position.set(0, 1.78, 0.16);
        this.bossGroup.add(this.wardenCoreMesh);

        this.wardenCoreLight = new THREE.PointLight(0xff1100, 2.4, 14.0);
        this.wardenCoreLight.position.set(0, 1.85, 0.35);
        this.bossGroup.add(this.wardenCoreLight);

        this.regenShieldMat = new THREE.MeshBasicMaterial({
            color: 0x22ff88,
            transparent: true,
            opacity: 0.0,
            wireframe: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.regenShieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), this.regenShieldMat);
        this.regenShieldMesh.position.set(0, 1.55, 0);
        this.regenShieldMesh.visible = false;
        this.bossGroup.add(this.regenShieldMesh);

        this.group.add(this.bossGroup);
    }

    buildNumberPistolOnCamera() {
        this.gunGroup = new THREE.Group();
        this.gunGroup.position.set(0.27, -0.21, -0.44);
        this.gunGroup.rotation.set(0.04, -0.12, 0);

        const gunMetal = new THREE.MeshStandardMaterial({
            color: 0x383e48,
            emissive: 0x0c0e12,
            metalness: 0.75,
            roughness: 0.28
        });
        const gunAccent = new THREE.MeshStandardMaterial({
            color: 0x991e14,
            emissive: 0x2a0502,
            metalness: 0.5,
            roughness: 0.35
        });

        const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.095, 0.38), gunMetal);
        barrel.position.set(0, 0.04, -0.08);
        this.gunGroup.add(barrel);

        for (const sx of [-0.045, 0.045]) {
            const rail = new THREE.Mesh(
                new THREE.BoxGeometry(0.01, 0.026, 0.32),
                new THREE.MeshBasicMaterial({ color: 0xffaa00 })
            );
            rail.position.set(sx, 0.045, -0.09);
            this.gunGroup.add(rail);
        }

        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.17, 0.095), gunAccent);
        grip.position.set(0, -0.06, 0.05);
        grip.rotation.x = 0.28;
        this.gunGroup.add(grip);

        this.gunScreenCanvas = document.createElement('canvas');
        this.gunScreenCanvas.width = 128;
        this.gunScreenCanvas.height = 64;
        this.gunScreenTex = new THREE.CanvasTexture(this.gunScreenCanvas);
        const screenMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.084, 0.046),
            new THREE.MeshBasicMaterial({ map: this.gunScreenTex })
        );
        screenMesh.position.set(0, 0.10, 0.06);
        screenMesh.rotation.x = -0.32;
        this.gunGroup.add(screenMesh);
        this.updateGunScreenTexture();

        this.gunViewLight = new THREE.PointLight(0xffcfa3, 0.9, 1.8);
        this.gunViewLight.position.set(-0.1, 0.18, 0.2);
        this.gunGroup.add(this.gunViewLight);

        this.muzzleFlashLight = new THREE.PointLight(0xffaa00, 0.0, 6.0);
        this.muzzleFlashLight.position.set(0, 0.05, -0.32);
        this.gunGroup.add(this.muzzleFlashLight);

        this.camera.add(this.gunGroup);
    }

    updateGunScreenTexture() {
        if (!this.gunScreenCanvas) return;
        const ctx = this.gunScreenCanvas.getContext('2d');
        ctx.fillStyle = '#140505';
        ctx.fillRect(0, 0, 128, 64);
        ctx.strokeStyle = '#ffaa00';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, 124, 60);
        ctx.fillStyle = '#ffea00';
        ctx.font = 'bold 36px Courier New, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(this.currentGunNumber), 64, 34);
        this.gunScreenTex.needsUpdate = true;
    }

    createBossHealthBarHUD() {
        let hud = document.getElementById('fns-boss-hp-hud');
        if (hud) hud.remove();

        hud = document.createElement('div');
        hud.id = 'fns-boss-hp-hud';
        hud.style.cssText = `
            position: fixed;
            top: 18px;
            left: 22px;
            width: 370px;
            background: rgba(12, 6, 7, 0.90);
            border: 2px solid #992211;
            box-shadow: 0 6px 24px rgba(0, 0, 0, 0.85);
            padding: 11px 15px;
            font-family: 'Courier New', Courier, monospace;
            z-index: 280;
            pointer-events: none;
        `;

        hud.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                <span id="fns-boss-name" style="color:#ffea00; font-size:15px; font-weight:bold; letter-spacing:1px;">
                    FLEISCHI — PHASE I
                </span>
                <span id="fns-boss-hp-text" style="color:#ff6655; font-size:13px; font-weight:bold;">
                    ${this.bossHp} / ${this.maxBossHp}
                </span>
            </div>
            <div style="position:relative; width:100%; height:15px; background:#1a0606; border:1px solid #661810; margin-bottom:8px; overflow:hidden;">
                <div id="fns-boss-hp-fill" style="height:100%; width:100%; background:#cc1810; transition:width 0.1s;"></div>
                <div id="fns-boss-regen-tag" style="display:none; position:absolute; inset:0; text-align:center; line-height:15px; font-size:10px; font-weight:bold; color:#041a0d; background:rgba(42,255,136,0.75); letter-spacing:1px;">
                    REGENERIERT! KERNE ZERSTÖREN!
                </div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; color:#ffaa00; font-weight:bold; margin-bottom:4px;">
                <span>DEIN SCHILD</span>
                <span id="fns-player-shield-text">100%</span>
            </div>
            <div style="width:100%; height:8px; background:#1a0e05; border:1px solid #664410; margin-bottom:6px;">
                <div id="fns-player-shield-fill" style="width:100%; height:100%; background:#ffaa00; transition:width 0.15s;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#d8c8b8;">
                <span id="fns-boss-minions-text">MINI-MATS: 0</span>
                <span id="fns-boss-status-text" style="color:#ff8844; font-weight:bold;"></span>
            </div>
        `;
        document.body.appendChild(hud);
        this.bossHudEl = hud;

        // Roter Damage-Flash-Vignette-Layer für klares Treffer-Feedback
        let dmgEl = document.getElementById('fns-boss-damage-flash');
        if (dmgEl) dmgEl.remove();
        dmgEl = document.createElement('div');
        dmgEl.id = 'fns-boss-damage-flash';
        dmgEl.style.cssText = `
            position: fixed;
            inset: 0;
            pointer-events: none;
            z-index: 275;
            opacity: 0;
            background: radial-gradient(circle at center, rgba(200, 15, 10, 0.08) 38%, rgba(220, 18, 12, 0.72) 100%);
            box-shadow: inset 0 0 90px rgba(255, 20, 10, 0.85);
            transition: opacity 0.05s linear;
        `;
        document.body.appendChild(dmgEl);
        this.damageFlashEl = dmgEl;
    }

    updateBossHUD() {
        if (!this.bossHudEl) return;
        const pct = Math.max(0, Math.min(100, (this.bossHp / this.maxBossHp) * 100));
        const fill = document.getElementById('fns-boss-hp-fill');
        const txt = document.getElementById('fns-boss-hp-text');
        const nameEl = document.getElementById('fns-boss-name');
        const regenTag = document.getElementById('fns-boss-regen-tag');
        const minEl = document.getElementById('fns-boss-minions-text');
        const statEl = document.getElementById('fns-boss-status-text');

        if (fill) {
            fill.style.width = `${pct}%`;
            fill.style.background = this.isRegenerating ? '#22dd77' : (this.bossPhase === 3 ? '#ff2200' : '#cc1810');
        }
        if (txt) txt.textContent = `${Math.max(0, Math.ceil(this.bossHp))} / ${this.maxBossHp}`;
        if (nameEl) {
            const roman = this.bossPhase === 3 ? 'III' : (this.bossPhase === 2 ? 'II' : 'I');
            nameEl.textContent = this.bossStunTimer > 0
                ? `FLEISCHI [BETÄUBT]`
                : `FLEISCHI — PHASE ${roman}`;
            nameEl.style.color = this.bossPhase === 3 ? '#ff4422' : '#ffea00';
        }
        if (regenTag) {
            regenTag.style.display = this.isRegenerating ? 'block' : 'none';
            if (this.isRegenerating) {
                regenTag.textContent = `REGENERIERT (+HP)! KERNE: ${this.regenCrystals.length}`;
            }
        }
        if (minEl) {
            minEl.textContent = `MINI-MATS: ${this.miniMatsList.length}`;
            minEl.style.color = this.miniMatsList.length > 0 ? '#ff6644' : '#8a8278';
        }
        if (statEl) {
            statEl.textContent = this.statusBannerTimer > 0 ? this.statusBannerText : '';
        }

        const sPct = Math.max(0, Math.min(100, (this.playerShield / this.maxPlayerShield) * 100));
        const sFill = document.getElementById('fns-player-shield-fill');
        const sTxt = document.getElementById('fns-player-shield-text');
        if (sFill) {
            sFill.style.width = `${sPct}%`;
            sFill.style.background = sPct < 30 ? '#ff3322' : '#ffaa00';
        }
        if (sTxt) sTxt.textContent = `${Math.round(sPct)}%`;
    }

    setupGunInputListeners() {
        this._onMouseDown = (e) => {
            if (e.button === 0 && !this.isEnteringWalk && !this.bossDead) {
                const menuEl = document.getElementById('main-menu-overlay');
                if (menuEl && window.getComputedStyle(menuEl).display !== 'none') return;
                this.fireNumberProjectile();
            }
        };
        this._onKeyDown = (e) => {
            if (this.isEnteringWalk || this.bossDead) return;
            const isInteract = (this.player && this.player.matchesBind && this.player.matchesBind(e.code, 'interact')) || e.code === 'KeyE';
            if (isInteract) {
                const menuEl = document.getElementById('main-menu-overlay');
                if (menuEl && window.getComputedStyle(menuEl).display !== 'none') return;
                this.fireNumberProjectile();
            }
        };
        window.addEventListener('mousedown', this._onMouseDown);
        window.addEventListener('keydown', this._onKeyDown);
    }

    createNumberSpriteMaterial(numStr, color = '#ffaa00') {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
        ctx.fillStyle = color === '#22ff88' ? '#88ffbb' : '#ffea00';
        ctx.font = '900 54px Courier New, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(numStr, 80, 64);

        const tex = new THREE.CanvasTexture(canvas);
        return new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
    }

    spawnSparkBurst(pos, colorHex = 0xffaa00, count = 14) {
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(count * 3);
        const vels = [];
        for (let i = 0; i < count; i++) {
            positions[i * 3] = pos.x;
            positions[i * 3 + 1] = pos.y;
            positions[i * 3 + 2] = pos.z;
            vels.push(new THREE.Vector3(
                (Math.random() - 0.5) * 8.0,
                1.5 + Math.random() * 5.0,
                (Math.random() - 0.5) * 8.0
            ));
        }
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            color: colorHex,
            size: 0.24,
            transparent: true,
            opacity: 1.0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const points = new THREE.Points(geo, mat);
        this.group.add(points);
        this.particleBursts.push({ points, geo, mat, vels, life: 0.55 });
    }

    fireNumberProjectile() {
        if (this.shootCooldown > 0 || this.bossDead) return;
        this.shootCooldown = 0.22;
        this.gunRecoil = 1.0;

        if (this.audio && this.audio.playTick) {
            this.audio.playTick(1.85);
        }
        if (this.muzzleFlashLight) {
            this.muzzleFlashLight.intensity = 4.0;
        }

        const numStr = this.currentGunNumber;
        this.currentGunNumber = this.pickNextGunNumber();
        this.updateGunScreenTexture();

        const startPos = new THREE.Vector3();
        this.camera.getWorldPosition(startPos);
        const dir = new THREE.Vector3();
        this.camera.getWorldDirection(dir);
        dir.normalize();

        startPos.addScaledVector(dir, 0.7);
        startPos.y -= 0.1;

        const projGroup = new THREE.Group();
        projGroup.position.copy(startPos);

        const sprite = new THREE.Sprite(this.createNumberSpriteMaterial(numStr, '#ffaa00'));
        sprite.scale.set(0.65, 0.55, 1);
        projGroup.add(sprite);

        const coreOrb = new THREE.Mesh(
            new THREE.SphereGeometry(0.08, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xffea00 })
        );
        projGroup.add(coreOrb);

        this.group.add(projGroup);
        const isPowerOf2 = ['64', '128', '256', '512'].includes(numStr);
        this.projectiles.push({
            group: projGroup,
            dir: dir.clone(),
            speed: 34.0,
            life: 2.2,
            numStr,
            damage: isPowerOf2 ? 52 : 32
        });
    }

    spawnFloatingHitNumber(pos, text, color = '#ff3311') {
        const label = typeof text === 'number' ? `-${text}` : String(text);
        const sprite = new THREE.Sprite(this.createNumberSpriteMaterial(label, color));
        sprite.position.set(
            pos.x + (Math.random() - 0.5) * 0.8,
            pos.y + 2.1 + Math.random() * 0.4,
            pos.z + (Math.random() - 0.5) * 0.8
        );
        sprite.scale.set(1.05, 0.82, 1);
        this.group.add(sprite);
        this.floatingDamageTexts.push({ sprite, life: 0.80 });
    }

    damagePlayer(amount, pushDir = null, pushStrength = 0.7) {
        if (this.playerHitCooldown > 0 || this.spawnGraceTimer > 0 || this.bossDead) return;
        this.playerHitCooldown = 0.52;
        this.timeSincePlayerDamaged = 0;
        this.playerShield = Math.max(0, this.playerShield - amount);

        // Deutliches Schadens-Feedback: Kamera-Kick/Shake + roter Screen-Flash!
        this.damageShake = Math.min(1.0, this.damageShake + 0.85);
        this.damageFlash = 1.0;
        this.damageTiltDir = Math.random() < 0.5 ? -1 : 1;
        if (this.damageFlashEl) {
            this.damageFlashEl.style.opacity = '0.92';
        }

        this.updateBossHUD();
        if (this.audio && this.audio.playBoneCrack) this.audio.playBoneCrack();
        if (pushDir) {
            this.player.position.addScaledVector(pushDir, pushStrength);
        }
        if (this.playerShield <= 0 && this.onCaughtCallback) {
            this.onCaughtCallback(this.bossEntity, this.bossGroup);
        }
    }

    startRegenerationPhase() {
        if (this.isRegenerating || this.bossDead) return;
        this.isRegenerating = true;
        this.regenDuration = 0;
        this.clearRegenCrystals();

        if (this.regenShieldMesh) {
            this.regenShieldMesh.visible = true;
            this.regenShieldMat.opacity = 0.42;
        }
        if (this.audio && this.audio.playMidnightGong) this.audio.playMidnightGong();

        const count = this.bossPhase >= 3 ? 4 : 3;
        for (let i = 0; i < count; i++) {
            const cGroup = new THREE.Group();
            const crystal = new THREE.Mesh(
                new THREE.OctahedronGeometry(0.42, 0),
                new THREE.MeshStandardMaterial({
                    color: 0x22ff88,
                    emissive: 0x0f8844,
                    emissiveIntensity: 1.4,
                    roughness: 0.15,
                    metalness: 0.4
                })
            );
            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(0.56, 0.04, 8, 20),
                new THREE.MeshBasicMaterial({ color: 0x88ffbb, transparent: true, opacity: 0.8 })
            );
            cGroup.add(crystal, ring);
            this.group.add(cGroup);

            const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
            const beamMat = new THREE.LineBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.85 });
            const beam = new THREE.Line(beamGeo, beamMat);
            this.group.add(beam);

            this.regenCrystals.push({
                group: cGroup,
                crystal,
                ring,
                beam,
                hp: 55,
                angle: (i / count) * Math.PI * 2,
                radius: 2.55,
                height: 2.0 + (i % 2) * 0.55
            });
        }

        this.setStatusBanner('FLEISCHI REGENERIERT! KERNE ABSCHIESSEN!', 5.0);
        this.updateBossHUD();
    }

    clearRegenCrystals() {
        for (const c of this.regenCrystals) {
            if (c.group && c.group.parent) this.group.remove(c.group);
            if (c.beam && c.beam.parent) this.group.remove(c.beam);
        }
        this.regenCrystals = [];
        if (this.regenShieldMesh) {
            this.regenShieldMesh.visible = false;
            this.regenShieldMat.opacity = 0;
        }
    }

    endRegenerationPhase(interrupted = false) {
        this.isRegenerating = false;
        this.clearRegenCrystals();
        this.regenCooldown = this.bossPhase === 3 ? 16.0 : 21.0;

        if (interrupted) {
            this.bossStunTimer = 2.4;
            const bonusDmg = 135;
            this.bossHp = Math.max(1, this.bossHp - bonusDmg);
            this.spawnFloatingHitNumber(this.bossGroup.position, `-${bonusDmg} BRUCH!`, '#22ff88');
            this.spawnSparkBurst(this.bossGroup.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 0x22ff88, 26);
            if (this.audio && this.audio.playGlassCrunch) this.audio.playGlassCrunch();
            this.setStatusBanner('REGENERATION GEBROCHEN! FLEISCHI BETÄUBT!', 3.2);
        } else {
            this.setStatusBanner('FLEISCHI HAT SICH REGENERIERT!', 2.5);
        }
        this.updateBossHUD();
    }

    // SAUBER ÜBERSPRINGBARE BODEN-SCHOCKWELLE (Konstante schmale Ringbreite ~0.55m & niedrige Höhe ~0.24m!)
    createDynamicWaveRing(segments = 48, halfWidth = 0.28, height = 0.22) {
        const vertCount = (segments + 1) * 3; // inner edge (y=0), center crest (y=height), outer edge (y=0)
        const positions = new Float32Array(vertCount * 3);
        const indices = [];
        for (let i = 0; i < segments; i++) {
            const a0 = i * 3, a1 = i * 3 + 1, a2 = i * 3 + 2;
            const b0 = (i + 1) * 3, b1 = (i + 1) * 3 + 1, b2 = (i + 1) * 3 + 2;
            indices.push(a0, a1, b0, b0, a1, b1);
            indices.push(a1, a2, b1, b1, a2, b2);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setIndex(indices);
        return { geo, segments, halfWidth, height };
    }

    updateDynamicWaveRing(waveData, radius) {
        const { geo, segments, halfWidth, height } = waveData;
        const pos = geo.attributes.position.array;
        const rIn = Math.max(0.15, radius - halfWidth);
        const rMid = radius;
        const rOut = radius + halfWidth;
        for (let i = 0; i <= segments; i++) {
            const ang = (i / segments) * Math.PI * 2;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const base = i * 9;
            pos[base]     = c * rIn;  pos[base + 1] = 0.03;   pos[base + 2] = s * rIn;
            pos[base + 3] = c * rMid; pos[base + 4] = height; pos[base + 5] = s * rMid;
            pos[base + 6] = c * rOut; pos[base + 7] = 0.03;   pos[base + 8] = s * rOut;
        }
        geo.attributes.position.needsUpdate = true;
    }

    triggerMatsFloorSlam(isEcho = false) {
        if (this.bossDead) return;
        if (this.audio && this.audio.playDoorSlam) this.audio.playDoorSlam();
        if (this.audio && this.audio.playMetalBang) this.audio.playMetalBang();

        const origin = new THREE.Vector3(this.bossGroup.position.x, 0.02, this.bossGroup.position.z);
        const swGroup = new THREE.Group();
        swGroup.position.copy(origin);

        // Konstant schmale, flache Feuerwelle (0.56m breit, 0.24m hoch — immer perfekt überspringbar!)
        const outerData = this.createDynamicWaveRing(48, 0.30, 0.24);
        const outerMat = new THREE.MeshBasicMaterial({
            color: isEcho ? 0xff7700 : 0xff2200,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const outerMesh = new THREE.Mesh(outerData.geo, outerMat);
        swGroup.add(outerMesh);

        const crestData = this.createDynamicWaveRing(48, 0.11, 0.28);
        const crestMat = new THREE.MeshBasicMaterial({
            color: 0xffdd55,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const crestMesh = new THREE.Mesh(crestData.geo, crestMat);
        swGroup.add(crestMesh);

        this.updateDynamicWaveRing(outerData, 1.0);
        this.updateDynamicWaveRing(crestData, 1.0);

        this.group.add(swGroup);
        this.spawnSparkBurst(origin.clone().add(new THREE.Vector3(0, 0.22, 0)), 0xff4400, 12);

        this.shockwaves.push({
            mesh: swGroup,
            outerData,
            crestData,
            outerMat,
            crestMat,
            origin: origin.clone(),
            radius: 1.0,
            maxRadius: 26.0,
            speed: this.bossPhase === 3 ? 11.2 : (this.bossPhase === 2 ? 9.8 : 8.6),
            hitPlayer: false
        });

        if (!isEcho) {
            this.setStatusBanner(this.bossPhase === 3 ? 'DOPPEL-BODENWELLE! SPRINGEN!' : 'BODENWELLE! SPRINGEN!', 2.0);
        }
    }

    // MINI-MATS KOMMEN DIREKT AUS FLEISCHI HERAUS & SIND SCHNELLER ALS FLEISCHI!
    spawnMiniMatsWave() {
        if (this.bossDead) return;
        const availableSlots = this.maxMiniMats - this.miniMatsList.length;
        if (availableSlots <= 0) return;

        const toSpawn = Math.min(availableSlots, this.bossPhase === 3 ? 3 : 2);
        if (this.audio && this.audio.playScreamer) this.audio.playScreamer();

        const bPos = this.bossGroup.position;
        const pPos = this.player.position;
        const toP = new THREE.Vector3(pPos.x - bPos.x, 0, pPos.z - bPos.z).normalize();

        for (let i = 0; i < toSpawn; i++) {
            const spread = (i - (toSpawn - 1) / 2) * 0.75 + (Math.random() - 0.5) * 0.35;
            const ejectDir = toP.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread).normalize();

            const mGroup = new THREE.Group();
            // Direkt aus Fleischis Brustkern heraus spawnen!
            mGroup.position.set(bPos.x, 1.55, bPos.z);

            // Kompakter, sauberer Mini-Mats-Körper (kein überlappender transparenter schwarzer Würfel!)
            const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a1410, roughness: 0.65 });
            const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.24), bodyMat);
            torso.position.y = 0.48;
            mGroup.add(torso);

            // Zwei kleine sprintende Beinchen
            const legL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.30, 0.11), bodyMat);
            legL.position.set(-0.11, 0.16, 0);
            const legR = legL.clone();
            legR.position.set(0.11, 0.16, 0);
            mGroup.add(legL, legR);

            // Ärmchen
            const armL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.36, 0.10), new THREE.MeshStandardMaterial({ color: 0x6b2218 }));
            armL.position.set(-0.26, 0.52, 0);
            const armR = armL.clone();
            armR.position.set(0.26, 0.52, 0);
            mGroup.add(armL, armR);

            // Sauberer Mats.png-Kopf (doppelseitiger Cutout-Kopf mit alphaTest statt durchsichtigem Box-Bug!)
            const matsFaceMat = new THREE.MeshBasicMaterial({
                map: this.matsTex,
                alphaTest: 0.25,
                side: THREE.DoubleSide
            });
            const facePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), matsFaceMat);
            facePlate.position.set(0, 1.06, 0.01);
            mGroup.add(facePlate);

            // Glühender Boden-Indikator
            const groundHalo = new THREE.Mesh(
                new THREE.RingGeometry(0.28, 0.42, 18),
                new THREE.MeshBasicMaterial({
                    color: 0xff4411,
                    side: THREE.DoubleSide,
                    transparent: true,
                    opacity: 0.72,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                })
            );
            groundHalo.rotation.x = -Math.PI / 2;
            groundHalo.position.y = 0.05;
            mGroup.add(groundHalo);

            this.group.add(mGroup);
            this.spawnSparkBurst(new THREE.Vector3(bPos.x, 1.65, bPos.z), 0xff4400, 12);

            // Deutlich schneller als der normale Fleischi (1.48x bis 1.65x Fleischi-Speed)!
            const fastSpeed = this.wardenSpeed * (1.48 + Math.random() * 0.18);

            this.miniMatsList.push({
                group: mGroup,
                facePlate,
                armL,
                armR,
                legL,
                legR,
                hp: this.diffId === 'mats' ? 48 : (this.diffId === 'milan' ? 78 : 58),
                speed: fastSpeed,
                hopPhase: Math.random() * Math.PI * 2,
                strafeSeed: Math.random() * 10,
                attackCd: 0.45,
                ejectVel: new THREE.Vector3(ejectDir.x * 8.5, 4.6, ejectDir.z * 8.5),
                isEmerging: true
            });
        }

        this.setStatusBanner(`MINI-MATS AUS FLEISCHI! (${this.miniMatsList.length})`, 2.6);
        this.updateBossHUD();
    }

    clearCombatEntities() {
        for (const mm of this.miniMatsList) { if (mm.group) this.group.remove(mm.group); }
        this.miniMatsList = [];
        for (const sw of this.shockwaves) { if (sw.mesh) this.group.remove(sw.mesh); }
        this.shockwaves = [];
        this.pendingSecondWaveTimer = -1;
        this.clearRegenCrystals();
    }

    triggerBossDefeat() {
        if (this.bossDead) return;
        this.bossDead = true;
        this.bossHp = 0;
        this.clearCombatEntities();
        this.updateBossHUD();

        if (this.audio) {
            this.audio.playMidnightGong();
            this.audio.playDoorSlam();
        }

        setTimeout(() => {
            if (this.onVictoryCallback) {
                const cb = this.onVictoryCallback;
                this.onVictoryCallback = null;
                this.dispose();
                cb();
            }
        }, 1500);
    }

    getHoveredInteraction() {
        return null;
    }

    tryInteract() {
        this.fireNumberProjectile();
        return true;
    }

    resetOnCatch() {
        this.player.groundY = 0;
        this.player.footY = 0;
        this.player.position.set(0, 1.6, 1.5);
        this.camera.position.set(0, 1.6, 1.5);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.set(0, 0, 0);
        this.camera.quaternion.setFromEuler(this.camera.rotation);

        this.bossGroup.position.set(0, 0, -34.0);
        this.playerShield = this.maxPlayerShield;
        this.spawnGraceTimer = 3.2;
        this.isChargingDash = false;
        this.isDashing = false;
        this.isRegenerating = false;
        this.bossStunTimer = 0;
        this.slamTimer = 3.2;
        this.pendingSecondWaveTimer = -1;
        this.matsSummonTimer = 5.5;
        this.clearCombatEntities();
        this.bossHp = Math.min(this.maxBossHp, this.bossHp + this.maxBossHp * 0.15);
        this.updateBossHUD();
    }

    dispose() {
        this.clearCombatEntities();
        if (this.bossHudEl) {
            this.bossHudEl.remove();
            this.bossHudEl = null;
        }
        if (this.damageFlashEl) {
            this.damageFlashEl.remove();
            this.damageFlashEl = null;
        }
        if (this.camera && this.baseCameraFov) {
            this.camera.fov = this.baseCameraFov;
            this.camera.updateProjectionMatrix();
        }
        if (this.gunGroup && this.gunGroup.parent) {
            this.gunGroup.parent.remove(this.gunGroup);
        }
        if (this.group && this.group.parent) {
            this.group.parent.remove(this.group);
        }
        if (this.hiddenSceneObjects) {
            this.hiddenSceneObjects.forEach((obj) => { obj.visible = true; });
            this.hiddenSceneObjects = [];
        }
        if (this.hiddenCameraChildren) {
            this.hiddenCameraChildren.forEach((c) => { c.visible = true; });
            this.hiddenCameraChildren = [];
        }
        window.removeEventListener('mousedown', this._onMouseDown);
        window.removeEventListener('keydown', this._onKeyDown);
    }

    checkPhaseTransitions() {
        const hpRatio = this.bossHp / this.maxBossHp;
        if (!this.phase2Triggered && hpRatio <= 0.66) {
            this.phase2Triggered = true;
            this.bossPhase = 2;
            this.wardenSpeed = this.baseWardenSpeed * 1.15;
            this.setStatusBanner('PHASE II — MATS-SCHWARM & REGENERATION!', 4.2);
            this.startRegenerationPhase();
            this.spawnMiniMatsWave();
        } else if (!this.phase3Triggered && hpRatio <= 0.33) {
            this.phase3Triggered = true;
            this.bossPhase = 3;
            this.wardenSpeed = this.baseWardenSpeed * 1.32;
            this.setStatusBanner('PHASE III — FLEISCHI OVERDRIVE!', 4.5);
            this.triggerMatsFloorSlam();
            this.spawnMiniMatsWave();
            if (!this.isRegenerating) this.startRegenerationPhase();
        }
    }

    update(delta) {
        this.time += delta;

        if (this.shootCooldown > 0) this.shootCooldown -= delta;
        if (this.playerHitCooldown > 0) this.playerHitCooldown -= delta;
        if (this.spawnGraceTimer > 0) this.spawnGraceTimer -= delta;
        this.timeSincePlayerDamaged += delta;
        this.timeSinceBossHit += delta;
        if (this.statusBannerTimer > 0) {
            this.statusBannerTimer -= delta;
            if (this.statusBannerTimer <= 0) this.updateBossHUD();
        }
        if (this.muzzleFlashLight && this.muzzleFlashLight.intensity > 0) {
            this.muzzleFlashLight.intensity = Math.max(0, this.muzzleFlashLight.intensity - delta * 28.0);
        }

        // Kamera-Schadens-Shake, Roll-Kick, FOV-Punch & rotes Vignette-Ausblenden
        if (this.damageShake > 0) {
            this.damageShake = Math.max(0, this.damageShake - delta * 3.1);
            const s = this.damageShake * this.damageShake;
            this.camera.position.x += (Math.random() - 0.5) * 0.22 * s;
            this.camera.position.y += (Math.random() - 0.5) * 0.18 * s;
            this.camera.position.z += (Math.random() - 0.5) * 0.22 * s;

            const eul = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(this.camera.quaternion, 'YXZ');
            eul.z = this.damageTiltDir * 0.095 * s * Math.sin(this.time * 52.0);
            this.camera.quaternion.setFromEuler(eul);

            this.camera.fov = this.baseCameraFov + 3.8 * s;
            this.camera.updateProjectionMatrix();
        } else if (Math.abs(this.camera.fov - this.baseCameraFov) > 0.05) {
            this.camera.fov = this.baseCameraFov;
            this.camera.updateProjectionMatrix();
        }

        if (this.damageFlashEl) {
            if (this.damageFlash > 0) {
                this.damageFlash = Math.max(0, this.damageFlash - delta * 2.5);
            }
            // Bei niedrigem Schild (<30%) leicht pulsierender roter Rand, sonst nur beim Treffer!
            const lowShieldPulse = (this.playerShield < 30 && !this.bossDead)
                ? (0.16 + Math.sin(this.time * 6.5) * 0.08)
                : 0;
            this.damageFlashEl.style.opacity = String(Math.max(this.damageFlash * 0.88, lowShieldPulse));
        }

        for (const r of this.hangingRopes) {
            r.pivot.rotation.z = Math.sin(this.time * 0.9 + r.phase) * r.amp;
            r.pivot.rotation.x = Math.cos(this.time * 0.7 + r.phase) * (r.amp * 0.7);
        }
        if (this.dustParticles) {
            this.dustParticles.rotation.y = Math.sin(this.time * 0.05) * 0.08;
            this.dustParticles.position.y = Math.sin(this.time * 0.35) * 0.14;
        }

        if (this.gunGroup) {
            this.gunRecoil = Math.max(0, this.gunRecoil - delta * 6.5);
            const walkBob = Math.sin(this.time * 7.5) * 0.007;
            this.gunGroup.position.set(0.27, -0.21 + walkBob + this.gunRecoil * 0.03, -0.44 + this.gunRecoil * 0.09);
            this.gunGroup.rotation.x = 0.04 + this.gunRecoil * 0.28;
        }

        for (const fl of this.flickeringLights) {
            const f = Math.sin(this.time * 14.0 + fl.seed) * Math.cos(this.time * 23.0 + fl.seed);
            const phaseMult = this.bossPhase === 3 && fl.isRed ? 1.45 : 1.0;
            if (f < -0.70) {
                fl.light.intensity = fl.baseInt * 0.18 * phaseMult;
            } else {
                fl.light.intensity = fl.baseInt * (0.90 + f * 0.14) * phaseMult;
            }
        }

        for (let i = this.particleBursts.length - 1; i >= 0; i--) {
            const pb = this.particleBursts[i];
            pb.life -= delta;
            const posAttr = pb.geo.attributes.position;
            for (let j = 0; j < pb.vels.length; j++) {
                pb.vels[j].y -= delta * 12.0;
                posAttr.array[j * 3] += pb.vels[j].x * delta;
                posAttr.array[j * 3 + 1] += pb.vels[j].y * delta;
                posAttr.array[j * 3 + 2] += pb.vels[j].z * delta;
            }
            posAttr.needsUpdate = true;
            pb.mat.opacity = Math.max(0, pb.life / 0.55);
            if (pb.life <= 0) {
                this.group.remove(pb.points);
                this.particleBursts.splice(i, 1);
            }
        }

        if (this.isEnteringWalk) {
            this.enterWalkProgress += delta * 1.45;
            const p = Math.min(1.0, this.enterWalkProgress);
            const walkZ = 3.8 - p * 2.4;
            this.player.position.set(0, 1.6, walkZ);
            this.camera.position.set(0, 1.6 + Math.sin(p * Math.PI * 4) * 0.04, walkZ);
            if (p >= 1.0) {
                this.isEnteringWalk = false;
                this.entranceDoorClosing = true;
            }
            return;
        }

        if (this.entranceDoorClosing && this.entranceDoorHinge) {
            this.entranceDoorAngle -= delta * 3.8;
            if (this.entranceDoorAngle <= 0) {
                this.entranceDoorAngle = 0;
                this.entranceDoorHinge.rotation.y = 0;
                this.entranceDoorClosing = false;
                this.hasWalkedInside = true;
                if (this.audio) this.audio.playDoorSlam();
            } else {
                this.entranceDoorHinge.rotation.y = this.entranceDoorAngle;
            }
        }

        for (let i = this.floatingDamageTexts.length - 1; i >= 0; i--) {
            const ft = this.floatingDamageTexts[i];
            ft.life -= delta;
            ft.sprite.position.y += delta * 1.5;
            ft.sprite.material.opacity = Math.max(0, ft.life / 0.80);
            if (ft.life <= 0) {
                this.group.remove(ft.sprite);
                this.floatingDamageTexts.splice(i, 1);
            }
        }

        const bPos = this.bossGroup.position;
        const pPos = this.player.position;

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            p.life -= delta;
            p.group.position.addScaledVector(p.dir, p.speed * delta);
            let consumed = false;

            if (!consumed && this.regenCrystals.length > 0) {
                for (let cIdx = this.regenCrystals.length - 1; cIdx >= 0; cIdx--) {
                    const cr = this.regenCrystals[cIdx];
                    if (p.group.position.distanceTo(cr.group.position) < 0.95) {
                        cr.hp -= p.damage;
                        this.spawnSparkBurst(cr.group.position, 0x22ff88, 10);
                        this.spawnFloatingHitNumber(cr.group.position.clone().add(new THREE.Vector3(0, -1.6, 0)), `-${p.damage}`, '#22ff88');
                        if (cr.hp <= 0) {
                            this.group.remove(cr.group);
                            this.group.remove(cr.beam);
                            this.regenCrystals.splice(cIdx, 1);
                            if (this.audio && this.audio.playGlassCrunch) this.audio.playGlassCrunch();
                            if (this.regenCrystals.length === 0) {
                                this.endRegenerationPhase(true);
                            } else {
                                this.updateBossHUD();
                            }
                        }
                        consumed = true;
                        break;
                    }
                }
            }

            if (!consumed && this.miniMatsList.length > 0) {
                for (let mIdx = this.miniMatsList.length - 1; mIdx >= 0; mIdx--) {
                    const mm = this.miniMatsList[mIdx];
                    const mdx = p.group.position.x - mm.group.position.x;
                    const mdz = p.group.position.z - mm.group.position.z;
                    const mdy = p.group.position.y - (mm.group.position.y + 0.78);
                    if (Math.hypot(mdx, mdz) < 0.75 && Math.abs(mdy) < 0.95) {
                        mm.hp -= p.damage;
                        this.spawnSparkBurst(p.group.position, 0xff8800, 8);
                        this.spawnFloatingHitNumber(mm.group.position.clone().add(new THREE.Vector3(0, -0.7, 0)), p.damage, '#ffaa00');
                        if (mm.hp <= 0) {
                            this.spawnSparkBurst(mm.group.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 0xff4400, 18);
                            this.group.remove(mm.group);
                            this.miniMatsList.splice(mIdx, 1);
                            this.playerShield = Math.min(this.maxPlayerShield, this.playerShield + 8);
                            if (this.audio && this.audio.playKeyPickup) this.audio.playKeyPickup();
                            this.updateBossHUD();
                        }
                        consumed = true;
                        break;
                    }
                }
            }

            if (!consumed && !this.bossDead) {
                const dx = p.group.position.x - bPos.x;
                const dz = p.group.position.z - bPos.z;
                const dy = p.group.position.y - (bPos.y + 1.72);
                if (Math.hypot(dx, dz) < 1.22 && Math.abs(dy) < 1.85) {
                    const finalDmg = this.isRegenerating ? Math.round(p.damage * 0.45) : (this.bossStunTimer > 0 ? Math.round(p.damage * 1.35) : p.damage);
                    this.bossHp -= finalDmg;
                    this.timeSinceBossHit = 0;

                    if (typeof window !== 'undefined' && typeof window.__fnsBroadcastBossDamage === 'function') {
                        window.__fnsBroadcastBossDamage(finalDmg);
                    }
                    this.spawnFloatingHitNumber(bPos, finalDmg, this.isRegenerating ? '#88ffaa' : '#ff3311');
                    this.checkPhaseTransitions();
                    this.updateBossHUD();

                    if (this.bossEntity.skinMat) {
                        this.bossEntity.skinMat.emissive.setHex(this.isRegenerating ? 0x115522 : 0x551100);
                        setTimeout(() => {
                            if (this.bossEntity && this.bossEntity.skinMat) {
                                this.bossEntity.skinMat.emissive.setHex(0x000000);
                            }
                        }, 85);
                    }

                    consumed = true;
                    if (this.bossHp <= 0) {
                        this.triggerBossDefeat();
                    }
                }
            }

            if (consumed || p.life <= 0) {
                this.group.remove(p.group);
                this.projectiles.splice(i, 1);
            }
        }

        // BODEN-SCHOCKWELLEN (Konstant schmal ~0.56m — jeder Sprung kommt sauber drüber!)
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const sw = this.shockwaves[i];
            sw.radius += sw.speed * delta;
            this.updateDynamicWaveRing(sw.outerData, sw.radius);
            this.updateDynamicWaveRing(sw.crestData, sw.radius);
            const alpha = Math.max(0, 0.95 * (1.0 - sw.radius / sw.maxRadius));
            if (sw.outerMat) sw.outerMat.opacity = alpha;
            if (sw.crestMat) sw.crestMat.opacity = alpha * 0.95;

            if (!sw.hitPlayer) {
                const distXZ = Math.hypot(pPos.x - sw.origin.x, pPos.z - sw.origin.z);
                const playerFootY = typeof this.player.footY === 'number' ? this.player.footY : (pPos.y - 1.6);
                // Trifft nur wenn Spieler wirklich am Boden in der schmalen 0.50m-Welle steht (Sprung > 0.30m weicht sauber aus!)
                if (Math.abs(distXZ - sw.radius) < 0.50 && playerFootY < 0.30) {
                    sw.hitPlayer = true;
                    const pushDir = new THREE.Vector3(pPos.x - sw.origin.x, 0, pPos.z - sw.origin.z).normalize();
                    this.damagePlayer(this.shockwaveDamage, pushDir, 0.95);
                    if (this.playerShield <= 0) return;
                }
            }

            if (sw.radius >= sw.maxRadius) {
                if (sw.outerData) sw.outerData.geo.dispose();
                if (sw.crestData) sw.crestData.geo.dispose();
                this.group.remove(sw.mesh);
                this.shockwaves.splice(i, 1);
            }
        }

        // SCHNELLE MINI-MATS (KOMMEN AUS FLEISCHI & SPRINTEN SCHNELLER ALS FLEISCHI AUF DICH ZU!)
        for (let i = this.miniMatsList.length - 1; i >= 0; i--) {
            const mm = this.miniMatsList[i];
            if (mm.attackCd > 0) mm.attackCd -= delta;

            if (mm.isEmerging) {
                mm.ejectVel.y -= 16.0 * delta;
                mm.group.position.addScaledVector(mm.ejectVel, delta);
                mm.group.position.x = Math.max(-17.0, Math.min(17.0, mm.group.position.x));
                mm.group.position.z = Math.max(-47.5, Math.min(3.2, mm.group.position.z));
                mm.group.lookAt(pPos.x, mm.group.position.y, pPos.z);
                if (mm.group.position.y <= 0) {
                    mm.group.position.y = 0;
                    mm.isEmerging = false;
                }
                continue;
            }

            const toPlayer = new THREE.Vector3(pPos.x - mm.group.position.x, 0, pPos.z - mm.group.position.z);
            const dist = toPlayer.length();
            if (dist > 0.05) {
                toPlayer.normalize();
                const sideVec = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x);
                const zig = Math.sin(this.time * 5.2 + mm.strafeSeed) * 0.34;
                const moveDir = toPlayer.clone().addScaledVector(sideVec, zig).normalize();

                const desired = mm.group.position.clone().addScaledVector(moveDir, mm.speed * delta);
                const resolved = this.physics.resolveMovement(mm.group.position, desired, 0.32, 0.0);
                mm.group.position.x = Math.max(-17.2, Math.min(17.2, resolved.x));
                mm.group.position.z = Math.max(-47.8, Math.min(3.5, resolved.z));
                mm.group.lookAt(pPos.x, 0, pPos.z);
            }

            mm.hopPhase += delta * 13.5;
            mm.group.position.y = Math.abs(Math.sin(mm.hopPhase)) * 0.42;
            mm.armL.rotation.x = Math.sin(mm.hopPhase) * 1.1;
            mm.armR.rotation.x = -Math.sin(mm.hopPhase) * 1.1;
            if (mm.legL && mm.legR) {
                mm.legL.rotation.x = -Math.sin(mm.hopPhase) * 1.0;
                mm.legR.rotation.x = Math.sin(mm.hopPhase) * 1.0;
            }

            if (dist < 1.30 && mm.attackCd <= 0) {
                mm.attackCd = 1.05;
                const pushDir = toPlayer.lengthSq() > 0.01 ? toPlayer.clone().normalize() : new THREE.Vector3(0, 0, 1);
                this.damagePlayer(this.miniMatsDamage, pushDir, 0.65);
                if (this.playerShield <= 0) return;
            }
        }

        if (this.bossDead) {
            this.bossDeathTimer += delta;
            this.bossGroup.position.y = Math.max(-2.6, this.bossGroup.position.y - delta * 1.6);
            this.bossGroup.rotation.x = Math.min(Math.PI / 2, this.bossGroup.rotation.x + delta * 1.4);
            return;
        }

        if (this.playerShield < this.maxPlayerShield && this.timeSincePlayerDamaged > 2.8) {
            this.playerShield = Math.min(this.maxPlayerShield, this.playerShield + delta * 2.4);
            this.updateBossHUD();
        }

        if (this.isRegenerating) {
            this.regenDuration += delta;
            this.bossHp = Math.min(this.maxBossHp, this.bossHp + this.activeRegenRate * delta);
            this.regenShieldMesh.rotation.y += delta * 1.8;
            this.regenShieldMesh.rotation.x += delta * 0.9;
            this.regenShieldMat.opacity = 0.28 + Math.sin(this.time * 8.0) * 0.14;
            this.wardenCoreMat.color.setHex(0x22ff88);
            this.wardenCoreLight.color.setHex(0x22ff88);
            this.wardenCoreLight.intensity = 4.5 + Math.sin(this.time * 10.0) * 1.5;

            for (const cr of this.regenCrystals) {
                cr.angle += delta * 1.45;
                const cx = bPos.x + Math.cos(cr.angle) * cr.radius;
                const cz = bPos.z + Math.sin(cr.angle) * cr.radius;
                const cy = bPos.y + cr.height + Math.sin(this.time * 3.5 + cr.angle) * 0.28;
                cr.group.position.set(cx, cy, cz);
                cr.crystal.rotation.y += delta * 3.2;
                cr.ring.rotation.x += delta * 2.4;

                const posArr = cr.beam.geometry.attributes.position.array;
                posArr[0] = cx; posArr[1] = cy; posArr[2] = cz;
                posArr[3] = bPos.x; posArr[4] = bPos.y + 1.85; posArr[5] = bPos.z;
                cr.beam.geometry.attributes.position.needsUpdate = true;
            }

            this.updateBossHUD();
            if (this.regenDuration >= this.regenMaxDuration) {
                this.endRegenerationPhase(false);
            }
        } else {
            this.wardenCoreMat.color.setHex(0xff1100);
            this.wardenCoreLight.color.setHex(0xff1100);

            if (this.timeSinceBossHit > 3.6 && this.bossHp < this.maxBossHp && this.bossStunTimer <= 0) {
                this.bossHp = Math.min(this.maxBossHp, this.bossHp + this.passiveRegenRate * delta);
                this.updateBossHUD();
            }

            this.regenCooldown -= delta;
            if (this.regenCooldown <= 0 && this.bossHp < this.maxBossHp * 0.88 && this.bossStunTimer <= 0) {
                this.startRegenerationPhase();
            }
        }

        if (this.bossStunTimer > 0) {
            this.bossStunTimer -= delta;
            this.bossGroup.rotation.z = Math.sin(this.time * 24.0) * 0.08;
            if (this.bossStunTimer <= 0) {
                this.bossGroup.rotation.z = 0;
                this.updateBossHUD();
            }
            return;
        }

        const isMpClient = !!(window.__fnsMultiplayerActive && typeof window.__fnsIsMpAuthority === 'function' && !window.__fnsIsMpAuthority());
        const targetPlayerPos = (typeof window.__fnsGetClosestPlayerPos === 'function')
            ? window.__fnsGetClosestPlayerPos('gym', bPos, pPos)
            : pPos;

        // Regelmäßige Boden-Schockwellen (immer wieder aus Fleischi!)
        if (this.pendingSecondWaveTimer > 0) {
            this.pendingSecondWaveTimer -= delta;
            if (this.pendingSecondWaveTimer <= 0) {
                this.triggerMatsFloorSlam(true);
            }
        }

        this.slamTimer -= delta;
        if (this.slamTimer <= 0 && !this.isDashing) {
            this.slamTimer = this.bossPhase === 3 ? 2.55 : (this.bossPhase === 2 ? 3.2 : 4.0);
            this.triggerMatsFloorSlam(false);
            if (this.bossPhase === 3) {
                this.pendingSecondWaveTimer = 0.48;
            }
        }

        // Mini-Mats spawnen regelmäßig direkt aus Fleischi
        this.matsSummonTimer -= delta;
        if (this.matsSummonTimer <= 0) {
            this.matsSummonTimer = this.bossPhase === 3 ? 7.0 : (this.bossPhase === 2 ? 8.8 : 11.0);
            this.spawnMiniMatsWave();
        }

        // Charge-Dash ab Phase 2
        if (this.bossPhase >= 2 && !this.isRegenerating) {
            if (this.isDashing) {
                this.dashTime -= delta;
                const desiredPos = bPos.clone().addScaledVector(this.dashDir, 15.5 * delta);
                const resolvedPos = this.physics.resolveMovement(bPos, desiredPos, 0.55, 0.0);
                bPos.x = Math.max(-16.8, Math.min(16.8, resolvedPos.x));
                bPos.z = Math.max(-47.2, Math.min(3.0, resolvedPos.z));
                this.bossEntity.animateWarden(delta * 2.2, false, 0);
                if (this.dashTime <= 0) {
                    this.isDashing = false;
                    this.dashTimer = this.bossPhase === 3 ? 7.5 : 10.5;
                    this.triggerMatsFloorSlam(true);
                }
                const distDash = Math.hypot(pPos.x - bPos.x, pPos.z - bPos.z);
                if (this.spawnGraceTimer <= 0 && distDash <= 1.75) {
                    this.damagePlayer(26, this.dashDir, 1.3);
                }
                return;
            } else if (this.isChargingDash) {
                this.dashChargeTime += delta;
                this.bossGroup.lookAt(targetPlayerPos.x, 0, targetPlayerPos.z);
                this.wardenCoreLight.intensity = 6.5;
                if (this.dashChargeTime >= 0.85) {
                    this.isChargingDash = false;
                    this.isDashing = true;
                    this.dashTime = 0.72;
                    this.dashDir.set(targetPlayerPos.x - bPos.x, 0, targetPlayerPos.z - bPos.z).normalize();
                    if (this.audio && this.audio.playScreamer) this.audio.playScreamer();
                }
                return;
            } else {
                this.dashTimer -= delta;
                if (this.dashTimer <= 0) {
                    this.isChargingDash = true;
                    this.dashChargeTime = 0;
                    this.setStatusBanner('FLEISCHI STÜRMT AN! AUSWEICHEN!', 2.0);
                    return;
                }
            }
        }

        this.bossEntity.animateWarden(delta, false, 0);

        if (isMpClient && typeof window.__fnsApplyClientBoss === 'function') {
            window.__fnsApplyClientBoss(this.bossGroup, delta);
        } else {
            const moveSpeed = this.isRegenerating ? this.wardenSpeed * 0.45 : this.wardenSpeed;
            const toTarget = new THREE.Vector3(targetPlayerPos.x - bPos.x, 0, targetPlayerPos.z - bPos.z);
            const tDist = toTarget.length();
            if (tDist > 0.01) {
                toTarget.normalize();
                const desiredPos = bPos.clone().addScaledVector(toTarget, moveSpeed * delta);
                const resolvedPos = this.physics.resolveMovement(bPos, desiredPos, 0.55, 0.0);
                bPos.x = resolvedPos.x;
                bPos.z = resolvedPos.z;
                this.bossGroup.lookAt(targetPlayerPos.x, 0, targetPlayerPos.z);
            }
        }

            const distToLocal = Math.hypot(pPos.x - bPos.x, pPos.z - bPos.z);
            this.stepSoundTimer += delta;
            if (this.stepSoundTimer >= 0.52) {
                this.stepSoundTimer = 0;
                if (distToLocal < 18.0 && this.audio && this.audio.playDoorSlam) {
                    this.audio.playDoorSlam();
                }
            }

        if (this.spawnGraceTimer <= 0 && distToLocal <= 1.55) {
            if (this.audio) this.audio.playJumpscareSound();
            if (this.onCaughtCallback) {
                this.onCaughtCallback(this.bossEntity, this.bossGroup);
            }
        }
    }
}


// [MILAN_MODE_HOOK_B2]

(() => {
    const cls = (typeof GymBossManager !== 'undefined') ? GymBossManager : null;
    if (!cls || !cls.prototype) return;
    const proto = cls.prototype;

    for (const method of Object.getOwnPropertyNames(proto)) {
        if (method === 'constructor' || typeof proto[method] !== 'function') continue;
        const orig = proto[method];
        proto[method] = function(...args) {
            milanMode.registerLevelManager('GymBoss', this);
            milanMode.registerMonster(this);
            if (this._milanFurzKnockedDown && (method.toLowerCase().includes('update') || method.toLowerCase().includes('attack') || method.toLowerCase().includes('move'))) {
                return;
            }
            if (milanMode.isMilan && (method.toLowerCase().includes('update') || method.toLowerCase().includes('tick'))) {
                if (args.length > 0 && typeof args[0] === 'number' && args[0] < 0.5) {
                    args[0] = args[0] * 1.6;
                }
            }
            return orig.apply(this, args);
        };
    }
})();


if (typeof window !== "undefined" && typeof milanMode !== "undefined") { window.milanMode = milanMode; }
