(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist = (a, b, c, d) => Math.hypot(a - c, b - d);
  const rand = (a, b) => a + Math.random() * (b - a);
  const store = {
    get(key, fallback = null) { try { const v = window.localStorage?.getItem(key); return v == null ? fallback : v; } catch { return fallback; } },
    set(key, value) { try { window.localStorage?.setItem(key, value); } catch { /* private mode / preview-safe */ } }
  };

  class SoundEngine {
    constructor() { this.enabled = true; this.ctx = null; }
    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      return this.ctx;
    }
    tone(freq, dur = .11, type = 'sine', gain = .06, slide = 0) {
      const ctx = this.ensure(); if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(gain, now + .012);
      g.gain.exponentialRampToValueAtTime(.0001, now + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(now); osc.stop(now + dur + .03);
    }
    cut() { this.tone(520,.07,'triangle',.07,260); this.tone(190,.08,'sawtooth',.025,-70); }
    pop() { this.tone(920,.09,'sine',.065,360); }
    star() { [660,880,1180].forEach((f,i)=>setTimeout(()=>this.tone(f,.09,'triangle',.055),i*42)); }
    win() { [523,659,784,1046].forEach((f,i)=>setTimeout(()=>this.tone(f,.16,'triangle',.065),i*72)); }
    bump() { this.tone(145,.10,'square',.03,-35); }
    fail() { this.tone(180,.24,'sawtooth',.05,-80); }
  }

  class FingerTracker {
    constructor(game) {
      this.game = game;
      this.video = $('cameraFeed');
      this.proc = document.createElement('canvas');
      this.proc.width = 192; this.proc.height = 108;
      this.ctx = this.proc.getContext('2d', { willReadFrequently: true });
      this.stream = null;
      this.ready = false;
      this.locked = false;
      this.sample = null;
      this.prevFrame = null;
      this.last = null;
      this.conf = 0;
      this.cooldown = 0;
    }
    async start() {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
          audio: false
        });
        this.video.srcObject = this.stream;
        await this.video.play();
        this.ready = true;
        this.game.setCameraStatus('Move your finger, then tap Finger Lock', 'warm');
        return true;
      } catch (err) {
        console.error(err);
        this.game.toast('Camera permission failed. Mousepad mode is active.');
        this.game.setMode('mouse');
        return false;
      }
    }
    stop() {
      if (this.stream) this.stream.getTracks().forEach(t => t.stop());
      this.stream = null; this.ready = false; this.locked = false; this.prevFrame = null; this.last = null;
    }
    calibrate() {
      if (!this.ready || !this.video.videoWidth) return false;
      const w = this.proc.width, h = this.proc.height;
      this.ctx.save();
      this.ctx.translate(w, 0); this.ctx.scale(-1, 1);
      this.ctx.drawImage(this.video, 0, 0, w, h);
      this.ctx.restore();
      const cx = Math.floor(w * .5), cy = Math.floor(h * .46);
      const data = this.ctx.getImageData(cx - 8, cy - 8, 16, 16).data;
      let r=0,g=0,b=0,n=0;
      for (let i=0;i<data.length;i+=4) { r+=data[i]; g+=data[i+1]; b+=data[i+2]; n++; }
      this.sample = { r:r/n, g:g/n, b:b/n };
      this.locked = true;
      this.last = { x: this.game.w * .5, y: this.game.h * .46 };
      this.game.setCameraStatus('Finger locked — slice through ropes', 'locked');
      this.game.toast('Finger Lock calibrated. Cut in the air.');
      this.game.sound.pop();
      return true;
    }
    tick() {
      if (!this.ready || !this.video.videoWidth) return null;
      const w = this.proc.width, h = this.proc.height;
      this.ctx.save();
      this.ctx.translate(w, 0); this.ctx.scale(-1, 1);
      this.ctx.drawImage(this.video, 0, 0, w, h);
      this.ctx.restore();
      const frame = this.ctx.getImageData(0, 0, w, h);
      const data = frame.data;
      let best = null;
      let bestScore = 0;
      let sumX = 0, sumY = 0, count = 0, topY = h, topX = 0;
      const center = this.last ? { x: this.last.x / this.game.w * w, y: this.last.y / this.game.h * h } : { x: w*.5, y: h*.46 };
      const roi = this.locked ? 74 : 999;
      for (let y = 2; y < h - 2; y += 2) {
        for (let x = 2; x < w - 2; x += 2) {
          if (Math.abs(x - center.x) > roi || Math.abs(y - center.y) > roi) continue;
          const idx = (y*w + x) * 4;
          const r = data[idx], g = data[idx+1], b = data[idx+2];
          const max = Math.max(r,g,b), min = Math.min(r,g,b);
          const skinish = r > 55 && g > 35 && b > 22 && max - min > 12 && r > b * 1.05 && r > g * .72;
          let score = skinish ? 28 : 0;
          if (this.sample) {
            const dr = r - this.sample.r, dg = g - this.sample.g, db = b - this.sample.b;
            const sim = Math.max(0, 110 - Math.sqrt(dr*dr + dg*dg + db*db));
            score += sim;
          }
          if (this.prevFrame) {
            const p = this.prevFrame.data[idx], q = this.prevFrame.data[idx+1], z = this.prevFrame.data[idx+2];
            const motion = Math.abs(r-p)+Math.abs(g-q)+Math.abs(b-z);
            if (motion > 36) score += Math.min(70, motion * .55);
          }
          const centerBoost = 38 - Math.hypot(x - center.x, y - center.y) * .15;
          score += Math.max(0, centerBoost);
          if (score > 68) {
            sumX += x * score; sumY += y * score; count += score;
            if (y < topY && score > 82) { topY = y; topX = x; }
          }
          if (score > bestScore) { bestScore = score; best = { x, y, score }; }
        }
      }
      this.prevFrame = frame;
      if (!best || bestScore < 72 || count < 140) {
        this.conf = Math.max(0, this.conf - .08);
        if (this.conf < .25) this.game.setCameraStatus('Tracking lost — show finger clearly', 'lost');
        return null;
      }
      let px = count > 0 ? sumX / count : best.x;
      let py = count > 0 ? sumY / count : best.y;
      if (topY < h) { px = lerp(px, topX, .55); py = lerp(py, topY, .55); }
      const canvasPoint = { x: px / w * this.game.w, y: py / h * this.game.h };
      if (this.last) {
        canvasPoint.x = lerp(this.last.x, canvasPoint.x, .56);
        canvasPoint.y = lerp(this.last.y, canvasPoint.y, .56);
      }
      const prev = this.last ? { ...this.last } : null;
      this.last = canvasPoint;
      this.conf = clamp(this.conf + .12, 0, 1);
      if (this.locked) this.game.setCameraStatus('Finger locked — slicing live', 'locked');
      if (prev) this.game.handleSlash(prev, canvasPoint, 'camera');
      this.game.fingerPoint = canvasPoint;
      return canvasPoint;
    }
  }

  class RopeCuttingGame {
    constructor() {
      this.app = $('app'); this.canvas = $('gameCanvas'); this.ctx = this.canvas.getContext('2d');
      this.fx = $('fxBackdrop'); this.fxCtx = this.fx.getContext('2d');
      this.sound = new SoundEngine(); this.tracker = new FingerTracker(this);
      this.mode = 'mouse'; this.levelId = 1; this.endless = false;
      this.level = null; this.running = false; this.paused = false; this.w = 1920; this.h = 1080; this.dpr = 1;
      this.candy = { x:0,y:0,vx:0,vy:0,r:35,rot:0,spin:0,alive:true };
      this.anchors = []; this.ropes = []; this.stars = []; this.bubbles=[]; this.bumpers=[]; this.hazards=[]; this.portals=[];
      this.particles = []; this.slashes = []; this.bgBubbles=[]; this.trail=[]; this.pointerDown=false; this.fingerPoint=null;
      this.score = Number(store.get('ropeCuttingScore', 0));
      this.best = Number(store.get('ropeCuttingBest', 0));
      this.progress = JSON.parse(store.get('ropeCuttingProgress', '{}'));
      this.lastTime = performance.now(); this.winLock=false; this.portalCooldown=0; this.cutCount=0;
      this.settings = { particles: true, sound: true, mirror: true, hiRes: true };
      this.bindUI(); this.resize(); this.makeBackdrop(); this.loadLevel(1); this.loop(performance.now());
      setTimeout(()=>this.app.classList.remove('loading'), 200);
    }

    bindUI() {
      window.addEventListener('resize', () => this.resize());
      this.canvas.addEventListener('pointerdown', e => this.pointerStart(e));
      this.canvas.addEventListener('pointermove', e => this.pointerMove(e));
      window.addEventListener('pointerup', e => this.pointerEnd(e));
      $('playBtn').onclick = () => this.start();
      $('restartBtn').onclick = () => this.restart();
      $('nextBtn').onclick = () => this.nextLevel();
      $('levelsBtn').onclick = () => this.openLevels();
      $('cameraBtn').onclick = () => this.setMode('camera');
      $('mouseBtn').onclick = () => this.setMode('mouse');
      $('calibrateBtn').onclick = () => this.tracker.calibrate();
      $('endlessBtn').onclick = () => this.startEndless();
      $('startMouseBtn').onclick = () => { $('introOverlay').classList.add('hidden'); this.setMode('mouse'); this.start(); };
      $('startCameraBtn').onclick = async () => { $('introOverlay').classList.add('hidden'); await this.setMode('camera'); this.start(); };
      $('closeLevelsBtn').onclick = () => $('levelsOverlay').classList.add('hidden');
      $('winNextBtn').onclick = () => { $('winOverlay').classList.add('hidden'); this.nextLevel(); };
      $('winReplayBtn').onclick = () => { $('winOverlay').classList.add('hidden'); this.restart(); };
      $('soundToggle').onchange = e => { this.settings.sound = e.target.checked; this.sound.enabled = e.target.checked; };
      $('particlesToggle').onchange = e => { this.settings.particles = e.target.checked; };
      $('mirrorToggle').onchange = e => { this.settings.mirror = e.target.checked; this.app.classList.toggle('noMirror', !e.target.checked); };
      $('hiResToggle').onchange = e => { this.settings.hiRes = e.target.checked; this.resize(); };
      this.buildLevelSelector();
      window.addEventListener('keydown', e => {
        if (e.key.toLowerCase() === 'r') this.restart();
        if (e.key === ' ') this.start();
        if (e.key.toLowerCase() === 'n') this.nextLevel();
      });
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const ratio = this.settings?.hiRes ? Math.min(2.25, window.devicePixelRatio || 1) : 1;
      this.dpr = ratio; this.canvas.width = Math.max(900, Math.floor(rect.width * ratio)); this.canvas.height = Math.max(560, Math.floor(rect.height * ratio));
      this.w = this.canvas.width; this.h = this.canvas.height;
      this.fx.width = Math.floor(innerWidth * Math.min(1.5, window.devicePixelRatio || 1)); this.fx.height = Math.floor(innerHeight * Math.min(1.5, window.devicePixelRatio || 1));
      if (this.level) this.applyLevelPixels();
    }

    makeBackdrop() {
      this.bgBubbles = Array.from({length:42},(_,i)=>({x:Math.random(),y:Math.random(),r:rand(8,42),vx:rand(-.04,.04),vy:rand(-.06,.02),hue:Math.floor(rand(0,360)),a:rand(.06,.20)}));
    }

    start() { this.running = true; this.paused = false; $('introOverlay').classList.add('hidden'); this.toast('Slice a rope to feed Munchy!'); this.sound.pop(); }
    restart() { this.loadLevel(this.levelId, this.endless); this.running = true; this.toast('Level restarted'); }
    nextLevel() { this.endless ? this.startEndless() : this.loadLevel(this.levelId + 1); this.running = true; }
    startEndless() { this.endless = true; this.level = window.ROPE_DB.generateEndless(Date.now() + Math.floor(Math.random()*999999)); this.levelId = this.level.id; this.applyLevelPixels(); this.running = true; this.updateHud(); this.toast('Endless mode: every round is new'); }

    async setMode(mode) {
      this.mode = mode;
      if (mode === 'camera') {
        this.app.classList.add('cameraMode');
        $('trackingHud').classList.remove('hidden');
        $('modePill').textContent = 'Camera AR';
        await this.tracker.start();
      } else {
        this.app.classList.remove('cameraMode'); $('trackingHud').classList.add('hidden'); $('modePill').textContent = 'Mouse / Touch';
        this.tracker.stop(); this.fingerPoint = null;
      }
    }

    setCameraStatus(text, state) {
      const hud = $('trackingHud'), t = $('trackingText'); if (!hud || !t) return;
      t.textContent = text; hud.classList.toggle('locked', state === 'locked'); hud.classList.toggle('lost', state === 'lost');
    }

    toast(text) {
      const el = $('toast'); el.textContent = text; el.classList.remove('hidden'); clearTimeout(this.toastTimer); this.toastTimer = setTimeout(()=>el.classList.add('hidden'), 2100);
    }

    buildLevelSelector() {
      const tabs = $('worldTabs'), grid = $('levelsGrid'); tabs.innerHTML = ''; grid.innerHTML = '';
      const worlds = window.ROPE_DB.worlds;
      let active = worlds[0].id;
      const render = () => {
        grid.innerHTML = '';
        window.ROPE_DB.levels.filter(l => l.world === active).forEach(l => {
          const complete = this.progress[l.id]?.stars || 0;
          const unlocked = l.id <= 1 || this.progress[l.id-1] || l.id <= Math.max(8, Number(store.get('ropeCuttingUnlocked', 1)));
          const b = document.createElement('button'); b.className = `levelTile ${unlocked ? 'unlocked':'locked'} ${complete ? 'completed':''}`;
          b.innerHTML = `<span class="num">${l.id}</span><span class="meta">${complete ? '★'.repeat(complete) : 'Play'}<br>${l.title.split(' ').slice(1).join(' ')}</span>`;
          b.onclick = () => { this.endless = false; this.loadLevel(l.id); $('levelsOverlay').classList.add('hidden'); this.start(); };
          grid.appendChild(b);
        });
      };
      worlds.forEach(w => {
        const b = document.createElement('button'); b.textContent = `${w.emoji} ${w.name}`; b.onclick = () => { active = w.id; [...tabs.children].forEach(c=>c.classList.remove('active')); b.classList.add('active'); render(); }; tabs.appendChild(b);
      });
      tabs.firstChild?.classList.add('active'); render();
    }
    openLevels() { this.buildLevelSelector(); $('levelsOverlay').classList.remove('hidden'); }

    loadLevel(id) {
      this.endless = false;
      this.levelId = ((id - 1) % 200) + 1;
      this.level = window.ROPE_DB.getLevel(this.levelId);
      this.applyLevelPixels(); this.running = true; this.winLock=false; this.updateHud();
    }

    applyLevelPixels() {
      const L = this.level; if (!L) return;
      this.candy = { x:L.candy.x*this.w, y:L.candy.y*this.h, vx:0, vy:0, r:L.candy.r*Math.min(this.w,this.h), rot:0, spin:0, alive:true };
      this.anchors = L.anchors.map((a,i)=>({ ...a, x:a.x*this.w, y:a.y*this.h, pulse:Math.random()*Math.PI*2, id:i }));
      this.ropes = L.ropes.map((r,i)=>({ ...r, active:true, cut:false, wobble:Math.random()*9, length: dist(this.anchors[r.anchor].x,this.anchors[r.anchor].y,this.candy.x,this.candy.y), id:i }));
      this.stars = L.stars.map(s=>({ x:s.x*this.w, y:s.y*this.h, r:Math.min(this.w,this.h)*.027, taken:false, pulse:Math.random()*6 }));
      this.bumpers = L.bumpers.map(b=>({ ...b, x:b.x*this.w, y:b.y*this.h, r:b.r*Math.min(this.w,this.h), rot:0 }));
      this.bubbles = L.bubbles.map(b=>({ ...b, x:b.x*this.w, y:b.y*this.h, r:b.r*Math.min(this.w,this.h), used:false, pulse:Math.random()*5 }));
      this.hazards = L.hazards.map(h=>({ ...h, x:h.x*this.w, y:h.y*this.h, w:h.w*this.w, h:h.h*this.h }));
      this.portals = L.portals.map(p=>({ ax:p.ax*this.w, ay:p.ay*this.h, bx:p.bx*this.w, by:p.by*this.h, r:p.r*Math.min(this.w,this.h) }));
      this.particles=[]; this.slashes=[]; this.trail=[]; this.portalCooldown=0; this.cutCount=0;
      this.updateHud();
    }

    pointerPoint(e) {
      const rect = this.canvas.getBoundingClientRect();
      return { x:(e.clientX - rect.left) * this.dpr, y:(e.clientY - rect.top) * this.dpr };
    }
    pointerStart(e) { if (this.mode !== 'mouse') return; this.canvas.setPointerCapture?.(e.pointerId); this.pointerDown = true; const p=this.pointerPoint(e); this.trail=[p]; }
    pointerMove(e) { if (this.mode !== 'mouse' || !this.pointerDown) return; const p=this.pointerPoint(e); const prev=this.trail[this.trail.length-1] || p; this.trail.push(p); if (this.trail.length>24) this.trail.shift(); this.handleSlash(prev,p,'mouse'); }
    pointerEnd() { this.pointerDown=false; }

    handleSlash(a, b, source='mouse') {
      if (!this.running || this.winLock) return;
      const speed = dist(a.x,a.y,b.x,b.y);
      if (speed < 8 * this.dpr) return;
      this.slashes.push({ ax:a.x, ay:a.y, bx:b.x, by:b.y, life:1, source });
      this.ropes.forEach(r => {
        if (!r.active) return;
        const anchor = this.anchors[r.anchor];
        const ropeA = {x:anchor.x, y:anchor.y}, ropeB = {x:this.candy.x, y:this.candy.y};
        if (segmentsIntersect(a,b,ropeA,ropeB) || pointSegmentDistance(a,b,ropeA) < 18*this.dpr || pointSegmentDistance(a,b,ropeB) < 18*this.dpr || segmentDistance(a,b,ropeA,ropeB) < 20*this.dpr) {
          r.active = false; r.cut = true; this.cutCount++; this.sound.cut(); this.burst(lerp(anchor.x,this.candy.x,.5), lerp(anchor.y,this.candy.y,.5), '#ffd166', 24); this.toast('Snip! Rope cut.');
        }
      });
    }

    loop(now) {
      const dt = clamp((now - this.lastTime) / 16.666, .2, 2.2); this.lastTime = now;
      this.drawBackdrop(now);
      if (this.mode === 'camera' && this.running) this.tracker.tick();
      if (this.running && !this.paused) this.update(dt);
      this.render(now, dt);
      requestAnimationFrame(t=>this.loop(t));
    }

    update(dt) {
      const L = this.level; if (!L || this.winLock) return;
      const c = this.candy; if (!c.alive) return;
      c.vy += L.gravity * this.h * dt; c.vx += L.wind * this.w * dt;
      for (const b of this.bubbles) if (!b.used && dist(c.x,c.y,b.x,b.y) < c.r + b.r) { c.vy -= b.force * this.h; c.vx += (c.x < b.x ? -1 : 1) * .005*this.w; b.used=true; this.sound.pop(); this.burst(b.x,b.y,'#4fd7ff',30); }
      c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.spin * dt;
      for (let k=0;k<8;k++) this.solveRopes();
      this.solveWorldCollisions(dt);
      this.collectStars(); this.checkWinFail();
      this.particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=.08*this.dpr*dt;p.life-=.018*dt;p.rot+=p.spin*dt;});
      this.particles=this.particles.filter(p=>p.life>0);
      this.slashes.forEach(s=>s.life-=.075*dt); this.slashes=this.slashes.filter(s=>s.life>0);
      this.stars.forEach(s=>s.pulse+=.08*dt); this.anchors.forEach(a=>a.pulse+=.04*dt); this.bumpers.forEach(b=>b.rot+=(b.spin||0)*.025*dt); this.bubbles.forEach(b=>b.pulse+=.06*dt);
      if (this.portalCooldown > 0) this.portalCooldown -= dt;
    }

    solveRopes() {
      const c=this.candy;
      for (const r of this.ropes) {
        if (!r.active) continue;
        const a=this.anchors[r.anchor]; const dx=c.x-a.x, dy=c.y-a.y; const d=Math.hypot(dx,dy)||1;
        const target = r.length;
        const diff = (d - target) / d;
        c.x -= dx * diff * .92 * r.elasticity;
        c.y -= dy * diff * .92 * r.elasticity;
        if (d > target * 1.02) { c.vx -= dx * diff * .025; c.vy -= dy * diff * .025; }
      }
      this.candy.vx *= .996; this.candy.vy *= .996;
    }

    solveWorldCollisions(dt) {
      const c = this.candy;
      if (c.x < c.r) { c.x=c.r; c.vx=Math.abs(c.vx)*.55; this.sound.bump(); }
      if (c.x > this.w-c.r) { c.x=this.w-c.r; c.vx=-Math.abs(c.vx)*.55; this.sound.bump(); }
      if (c.y < c.r) { c.y=c.r; c.vy=Math.abs(c.vy)*.55; }
      for (const b of this.bumpers) {
        const d = dist(c.x,c.y,b.x,b.y), min = c.r + b.r;
        if (d < min) {
          const nx=(c.x-b.x)/(d||1), ny=(c.y-b.y)/(d||1); c.x=b.x+nx*min; c.y=b.y+ny*min;
          const dot = c.vx*nx + c.vy*ny; c.vx = (c.vx - 2*dot*nx) * .82 + nx*3*this.dpr; c.vy = (c.vy - 2*dot*ny) * .82 + ny*3*this.dpr; c.spin += (Math.random()-.5)*.2; this.sound.bump(); this.burst(c.x,c.y,'#ff8a4c',10);
        }
      }
      for (const h of this.hazards) {
        const dx = Math.abs(c.x - h.x), dy = Math.abs(c.y - h.y);
        if (dx < h.w*.55+c.r*.55 && dy < h.h*2+c.r*.45) this.fail('Candy hit a jelly blade!');
      }
      for (const p of this.portals) {
        if (this.portalCooldown <= 0 && dist(c.x,c.y,p.ax,p.ay) < p.r+c.r*.6) { c.x=p.bx; c.y=p.by; c.vx*=.75; c.vy*=.75; this.portalCooldown=35; this.sound.pop(); this.burst(p.bx,p.by,'#a377ff',42); }
        else if (this.portalCooldown <= 0 && dist(c.x,c.y,p.bx,p.by) < p.r+c.r*.6) { c.x=p.ax; c.y=p.ay; c.vx*=.75; c.vy*=.75; this.portalCooldown=35; this.sound.pop(); this.burst(p.ax,p.ay,'#4fd7ff',42); }
      }
    }
    collectStars() {
      for (const s of this.stars) if (!s.taken && dist(this.candy.x,this.candy.y,s.x,s.y) < this.candy.r+s.r*.8) { s.taken=true; this.score+=50; this.sound.star(); this.burst(s.x,s.y,'#ffd166',34); this.updateHud(); }
    }
    checkWinFail() {
      const t = this.targetPixels();
      if (dist(this.candy.x,this.candy.y,t.x,t.y) < this.candy.r + t.r*.72) { this.win(); return; }
      if (this.candy.y > this.h + this.candy.r*4) this.fail('Candy fell out. Try again.');
    }
    fail(msg) { if (this.winLock) return; this.sound.fail(); this.toast(msg); this.burst(this.candy.x,this.candy.y,'#ff6b6b',48); this.winLock=true; setTimeout(()=>this.restart(), 900); }
    win() {
      if (this.winLock) return; this.winLock=true; const got=this.stars.filter(s=>s.taken).length; const bonus=Math.max(100, 450 - this.cutCount*35 + got*120); this.score+=bonus; this.best=Math.max(this.best,this.score);
      store.set('ropeCuttingScore',this.score); store.set('ropeCuttingBest',this.best);
      if (!this.endless && this.levelId <= 200) { this.progress[this.levelId] = { stars: Math.max(got, this.progress[this.levelId]?.stars || 0), at: Date.now() }; localStorage.setItem('ropeCuttingProgress', JSON.stringify(this.progress)); localStorage.setItem('ropeCuttingUnlocked', Math.max(this.levelId+1, Number(store.get('ropeCuttingUnlocked', 1)))); }
      this.sound.win(); this.burst(this.candy.x,this.candy.y,'#4ef6b6',90); this.confetti(); this.updateHud();
      $('winEyebrow').textContent = this.endless ? 'Endless round cleared' : `Level ${this.levelId} complete`;
      $('winTitle').textContent = 'Munchy got the candy!'; $('winStats').textContent = `Score +${bonus} • Stars ${got}/3 • Cuts ${this.cutCount}`;
      setTimeout(()=>$('winOverlay').classList.remove('hidden'), 550);
    }

    updateHud() {
      $('levelPill').textContent = this.endless ? 'Endless' : `Level ${this.levelId}`;
      $('starsPill').textContent = `★ ${this.stars.filter(s=>s.taken).length}/3`;
      $('scoreValue').textContent = this.score; $('bestValue').textContent = this.best;
    }
    targetPixels() { return { x:this.level.target.x*this.w, y:this.level.target.y*this.h, r:this.level.target.r*Math.min(this.w,this.h) }; }

    burst(x,y,color,n=20) { if (!this.settings.particles) return; for(let i=0;i<n;i++) this.particles.push({x,y,vx:rand(-5,5)*this.dpr,vy:rand(-5,3)*this.dpr,r:rand(2,8)*this.dpr,life:rand(.55,1),color,rot:rand(0,6.28),spin:rand(-.12,.12)}); }
    confetti() { ['#ff4e91','#ffd166','#4ef6b6','#4fd7ff','#a377ff'].forEach((c,i)=>setTimeout(()=>this.burst(rand(this.w*.2,this.w*.8),rand(this.h*.15,this.h*.45),c,36),i*70)); }

    drawBackdrop(now) {
      const ctx=this.fxCtx,w=this.fx.width,h=this.fx.height; ctx.clearRect(0,0,w,h);
      const g=ctx.createLinearGradient(0,0,w,h); g.addColorStop(0,'rgba(255,78,145,.18)'); g.addColorStop(.5,'rgba(79,215,255,.10)'); g.addColorStop(1,'rgba(78,246,182,.14)'); ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
      for(const b of this.bgBubbles){ b.x+=b.vx*.0008; b.y+=b.vy*.0008; if(b.x<-0.1)b.x=1.1;if(b.x>1.1)b.x=-.1;if(b.y<-0.1)b.y=1.1;if(b.y>1.1)b.y=-.1; ctx.beginPath(); ctx.fillStyle=`hsla(${b.hue},90%,70%,${b.a})`; ctx.arc(b.x*w,b.y*h,b.r,0,Math.PI*2); ctx.fill(); }
    }

    render(now) {
      const ctx=this.ctx,w=this.w,h=this.h,L=this.level; if(!L) return; ctx.clearRect(0,0,w,h);
      this.drawWorld(ctx,L,w,h,now); this.drawPortals(ctx); this.drawStars(ctx,now); this.drawBubbles(ctx,now); this.drawBumpers(ctx,now); this.drawHazards(ctx,now); this.drawTarget(ctx,now); this.drawRopes(ctx,now); this.drawCandy(ctx,now); this.drawSlashes(ctx); this.drawParticles(ctx); this.drawCameraReticle(ctx,now);
    }

    drawWorld(ctx,L,w,h,now) {
      const bg = L.palette?.bg || ['#7ee7ff','#8dffbd'];
      const grad = ctx.createLinearGradient(0,0,w,h); grad.addColorStop(0,bg[0]); grad.addColorStop(1,bg[1]); ctx.fillStyle=grad; ctx.fillRect(0,0,w,h);
      ctx.save(); ctx.globalAlpha=.22;
      for(let i=0;i<9;i++){ const x=(i*.13*w + (now*.018)%(w*.13))-w*.12; ctx.fillStyle=i%2?'#fff':'#ffd166'; roundRect(ctx,x,h*.72+Math.sin(i+now*.001)*20*this.dpr,w*.18,h*.055,25*this.dpr); ctx.fill(); }
      ctx.restore();
      ctx.save(); ctx.globalAlpha=.32; ctx.strokeStyle='rgba(255,255,255,.52)'; ctx.lineWidth=2*this.dpr;
      for(let x=-w;x<w*2;x+=92*this.dpr){ ctx.beginPath(); ctx.moveTo(x+(now*.008)%92,0); ctx.lineTo(x+h*.25+(now*.008)%92,h); ctx.stroke(); }
      ctx.restore();
      const floorY=h*.94; const fg=ctx.createLinearGradient(0,floorY,w,h); fg.addColorStop(0,'rgba(255,255,255,.22)'); fg.addColorStop(1,'rgba(0,0,0,.12)'); ctx.fillStyle=fg; roundRect(ctx,w*.04,floorY,w*.92,h*.08,38*this.dpr); ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.24)'; ctx.font=`${34*this.dpr}px sans-serif`; ctx.fillText(L.palette?.emoji || '🍬', w*.065, floorY+h*.052);
      ctx.font=`900 ${18*this.dpr}px Inter,system-ui,sans-serif`; ctx.fillText(L.title, w*.105, floorY+h*.048);
    }
    drawTarget(ctx,now){
      const t=this.targetPixels(); const pulse=Math.sin(now*.006)*.04+1;
      ctx.save(); ctx.translate(t.x,t.y); ctx.scale(pulse,pulse);
      const g=ctx.createRadialGradient(-t.r*.25,-t.r*.35,t.r*.12,0,0,t.r*1.15); g.addColorStop(0,'#fff6d8'); g.addColorStop(.42,'#ffd166'); g.addColorStop(1,'#ff8a4c'); ctx.fillStyle=g; ctx.shadowColor='rgba(255,138,76,.48)'; ctx.shadowBlur=30*this.dpr;
      ctx.beginPath(); ctx.arc(0,0,t.r,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0;
      ctx.fillStyle='#3a1733'; ctx.beginPath(); ctx.arc(-t.r*.28,-t.r*.2,t.r*.10,0,Math.PI*2); ctx.arc(t.r*.28,-t.r*.2,t.r*.10,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#5b2149'; ctx.beginPath(); ctx.arc(0,t.r*.18,t.r*.38,0,Math.PI); ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.86)'; for(let i=-1;i<=1;i+=2){ ctx.beginPath(); ctx.moveTo(i*t.r*.15,t.r*.18); ctx.lineTo(i*t.r*.04,t.r*.34); ctx.lineTo(i*t.r*.26,t.r*.34); ctx.fill(); }
      ctx.restore();
    }
    drawRopes(ctx,now){
      ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round';
      for(const a of this.anchors){
        ctx.save(); ctx.translate(a.x,a.y); const p=1+Math.sin(a.pulse)*.05; ctx.scale(p,p); const g=ctx.createRadialGradient(-8*this.dpr,-9*this.dpr,3*this.dpr,0,0,25*this.dpr); g.addColorStop(0,'#fff'); g.addColorStop(.35,'#4fd7ff'); g.addColorStop(1,'#5841db'); ctx.fillStyle=g; ctx.shadowColor='rgba(79,215,255,.42)'; ctx.shadowBlur=18*this.dpr; ctx.beginPath(); ctx.arc(0,0,18*this.dpr,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0; ctx.fillStyle='rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(0,0,6*this.dpr,0,Math.PI*2); ctx.fill(); ctx.restore();
      }
      for(const r of this.ropes){
        const a=this.anchors[r.anchor]; const bx=this.candy.x, by=this.candy.y;
        if(r.active){
          const dx=bx-a.x, dy=by-a.y, len=Math.hypot(dx,dy)||1, nx=-dy/len, ny=dx/len; const sag=Math.min(32*this.dpr, len*.12); const cx=(a.x+bx)/2 + nx*Math.sin(now*.003+r.wobble)*sag*.18; const cy=(a.y+by)/2 + ny*Math.cos(now*.004+r.wobble)*sag + sag*.18;
          ctx.strokeStyle='rgba(78,51,34,.28)'; ctx.lineWidth=14*this.dpr; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(cx,cy,bx,by); ctx.stroke();
          const ropeGrad=ctx.createLinearGradient(a.x,a.y,bx,by); ropeGrad.addColorStop(0,'#fff1b9'); ropeGrad.addColorStop(.45,'#d49845'); ropeGrad.addColorStop(1,'#7a3b18'); ctx.strokeStyle=ropeGrad; ctx.lineWidth=8*this.dpr; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(cx,cy,bx,by); ctx.stroke();
          ctx.strokeStyle='rgba(255,255,255,.38)'; ctx.lineWidth=2*this.dpr; ctx.setLineDash([10*this.dpr,10*this.dpr]); ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(cx,cy,bx,by); ctx.stroke(); ctx.setLineDash([]);
        } else if (r.cut) {
          ctx.strokeStyle='rgba(255,241,185,.35)'; ctx.lineWidth=5*this.dpr; ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(lerp(a.x,bx,.28), lerp(a.y,by,.28)+30*this.dpr); ctx.stroke();
        }
      }
      ctx.restore();
    }
    drawCandy(ctx,now){
      const c=this.candy; ctx.save(); ctx.translate(c.x,c.y); ctx.rotate(c.rot);
      const g=ctx.createRadialGradient(-c.r*.35,-c.r*.45,c.r*.12,0,0,c.r*1.1); g.addColorStop(0,'#ffffff'); g.addColorStop(.24,'#ffb3d0'); g.addColorStop(.55,'#ff4e91'); g.addColorStop(1,'#a11261'); ctx.fillStyle=g; ctx.shadowColor='rgba(255,78,145,.46)'; ctx.shadowBlur=30*this.dpr;
      ctx.beginPath(); ctx.arc(0,0,c.r,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0;
      ctx.strokeStyle='rgba(255,255,255,.38)'; ctx.lineWidth=8*this.dpr; ctx.beginPath(); ctx.arc(0,0,c.r*.67,0,Math.PI*2); ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,.62)'; ctx.beginPath(); ctx.ellipse(-c.r*.22,-c.r*.28,c.r*.18,c.r*.10,-.6,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(58,23,51,.34)'; ctx.font=`900 ${c.r*.9}px Inter,system-ui`; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('🍬',0,c.r*.04); ctx.restore();
    }
    drawStars(ctx,now){
      for(const s of this.stars){ if(s.taken) continue; const r=s.r*(1+Math.sin(s.pulse)*.08); ctx.save(); ctx.translate(s.x,s.y); ctx.rotate(Math.sin(s.pulse)*.25); ctx.shadowColor='rgba(255,209,102,.75)'; ctx.shadowBlur=20*this.dpr; ctx.fillStyle='#ffd166'; starPath(ctx,0,0,r,r*.46,5); ctx.fill(); ctx.shadowBlur=0; ctx.fillStyle='rgba(255,255,255,.7)'; starPath(ctx,-r*.12,-r*.14,r*.24,r*.1,5); ctx.fill(); ctx.restore(); }
    }
    drawBumpers(ctx,now){
      for(const b of this.bumpers){ ctx.save(); ctx.translate(b.x,b.y); ctx.rotate(b.rot); const g=ctx.createRadialGradient(-b.r*.35,-b.r*.35,b.r*.08,0,0,b.r); g.addColorStop(0,'#fff'); g.addColorStop(.35,b.type==='cookie'?'#d9a561':b.type==='gumdrop'?'#4ef6b6':'#a377ff'); g.addColorStop(1,b.type==='cookie'?'#8b4d22':b.type==='gumdrop'?'#0a8f65':'#3d268d'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,b.r,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(255,255,255,.45)'; ctx.lineWidth=4*this.dpr; ctx.stroke(); if(b.type==='cookie'){ ctx.fillStyle='rgba(69,35,12,.4)'; for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(Math.cos(i*1.7)*b.r*.42,Math.sin(i*1.7)*b.r*.42,b.r*.08,0,Math.PI*2);ctx.fill();}} ctx.restore(); }
    }
    drawBubbles(ctx,now){
      for(const b of this.bubbles){ if(b.used) continue; const r=b.r*(1+Math.sin(b.pulse)*.06); ctx.save(); ctx.translate(b.x,b.y); ctx.globalAlpha=.9; const g=ctx.createRadialGradient(-r*.4,-r*.45,r*.05,0,0,r); g.addColorStop(0,'rgba(255,255,255,.85)'); g.addColorStop(.45,'rgba(79,215,255,.34)'); g.addColorStop(1,'rgba(163,119,255,.15)'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(255,255,255,.58)'; ctx.lineWidth=3*this.dpr; ctx.stroke(); ctx.fillStyle='rgba(255,255,255,.78)'; ctx.beginPath(); ctx.arc(-r*.28,-r*.28,r*.16,0,Math.PI*2); ctx.fill(); ctx.restore(); }
    }
    drawHazards(ctx,now){
      for(const h of this.hazards){ ctx.save(); ctx.translate(h.x,h.y); ctx.rotate(h.rot+Math.sin(now*.004)*.05); const g=ctx.createLinearGradient(-h.w/2,0,h.w/2,0); g.addColorStop(0,'#fff'); g.addColorStop(.5,'#ff6b6b'); g.addColorStop(1,'#7e142c'); ctx.fillStyle=g; ctx.shadowColor='rgba(255,107,107,.45)'; ctx.shadowBlur=14*this.dpr; roundRect(ctx,-h.w/2,-h.h/2,h.w,h.h,7*this.dpr); ctx.fill(); ctx.shadowBlur=0; ctx.fillStyle='rgba(255,255,255,.65)'; roundRect(ctx,-h.w*.42,-h.h*.15,h.w*.28,h.h*.24,4*this.dpr); ctx.fill(); ctx.restore(); }
    }
    drawPortals(ctx){
      for(const p of this.portals){ [['#a377ff',p.ax,p.ay],['#4fd7ff',p.bx,p.by]].forEach(([c,x,y])=>{ ctx.save(); ctx.translate(x,y); ctx.strokeStyle=c; ctx.lineWidth=6*this.dpr; ctx.shadowColor=c; ctx.shadowBlur=24*this.dpr; for(let i=0;i<3;i++){ ctx.globalAlpha=.85-i*.18; ctx.beginPath(); ctx.ellipse(0,0,p.r*(1+i*.28),p.r*.68*(1+i*.18),Date.now()*.001+i,0,Math.PI*2); ctx.stroke(); } ctx.restore(); }); }
    }
    drawSlashes(ctx){
      for(const s of this.slashes){ const a=s.life; ctx.save(); ctx.globalAlpha=a; ctx.lineCap='round'; ctx.strokeStyle=s.source==='camera'?'#4ef6b6':'#fff'; ctx.shadowColor=s.source==='camera'?'#4ef6b6':'#ffd166'; ctx.shadowBlur=22*this.dpr; ctx.lineWidth=(12*a+2)*this.dpr; ctx.beginPath(); ctx.moveTo(s.ax,s.ay); ctx.lineTo(s.bx,s.by); ctx.stroke(); ctx.strokeStyle='rgba(255,255,255,.92)'; ctx.lineWidth=(4*a+1)*this.dpr; ctx.stroke(); ctx.restore(); }
      if(this.mode==='mouse' && this.trail.length>1) this.drawTrail(ctx,this.trail,'#ffffff');
    }
    drawTrail(ctx,trail,color){ ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round'; for(let i=1;i<trail.length;i++){ const a=i/trail.length; ctx.strokeStyle=`rgba(255,255,255,${a*.55})`; ctx.lineWidth=(a*14+2)*this.dpr; ctx.beginPath(); ctx.moveTo(trail[i-1].x,trail[i-1].y); ctx.lineTo(trail[i].x,trail[i].y); ctx.stroke(); } ctx.restore(); }
    drawParticles(ctx){ for(const p of this.particles){ ctx.save(); ctx.globalAlpha=Math.max(0,p.life); ctx.translate(p.x,p.y); ctx.rotate(p.rot); ctx.fillStyle=p.color; roundRect(ctx,-p.r,-p.r,p.r*2,p.r*2,p.r*.45); ctx.fill(); ctx.restore(); } }
    drawCameraReticle(ctx,now){
      if(this.mode!=='camera') return; ctx.save();
      if(this.fingerPoint){ ctx.translate(this.fingerPoint.x,this.fingerPoint.y); ctx.strokeStyle='rgba(78,246,182,.95)'; ctx.lineWidth=4*this.dpr; ctx.shadowColor='#4ef6b6'; ctx.shadowBlur=18*this.dpr; ctx.beginPath(); ctx.arc(0,0,24*this.dpr+Math.sin(now*.01)*4*this.dpr,0,Math.PI*2); ctx.stroke(); ctx.fillStyle='rgba(78,246,182,.92)'; ctx.beginPath(); ctx.arc(0,0,5*this.dpr,0,Math.PI*2); ctx.fill(); }
      else { const x=this.w*.5,y=this.h*.46,r=48*this.dpr+Math.sin(now*.006)*7*this.dpr; ctx.strokeStyle='rgba(255,209,102,.9)'; ctx.lineWidth=4*this.dpr; ctx.setLineDash([12*this.dpr,10*this.dpr]); ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='rgba(255,255,255,.86)'; ctx.font=`900 ${18*this.dpr}px Inter,system-ui`; ctx.textAlign='center'; ctx.fillText('Place fingertip here + tap Finger Lock',x,y+r+28*this.dpr); }
      ctx.restore();
    }
  }

  function roundRect(ctx,x,y,w,h,r){ r=Math.min(r,w/2,h/2); ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  function starPath(ctx,x,y,outer,inner,points){ ctx.beginPath(); for(let i=0;i<points*2;i++){ const r=i%2?inner:outer; const a=-Math.PI/2+i*Math.PI/points; const px=x+Math.cos(a)*r, py=y+Math.sin(a)*r; if(i===0)ctx.moveTo(px,py); else ctx.lineTo(px,py); } ctx.closePath(); }
  function orient(a,b,c){ return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x); }
  function segmentsIntersect(a,b,c,d){ const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b); return (o1*o2<0 && o3*o4<0); }
  function pointSegmentDistance(a,b,p){ const dx=b.x-a.x,dy=b.y-a.y; const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1); return Math.hypot(p.x-(a.x+dx*t),p.y-(a.y+dy*t)); }
  function segmentDistance(a,b,c,d){ return Math.min(pointSegmentDistance(a,b,c),pointSegmentDistance(a,b,d),pointSegmentDistance(c,d,a),pointSegmentDistance(c,d,b)); }

  window.addEventListener('DOMContentLoaded', () => new RopeCuttingGame());
})();
