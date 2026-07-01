(() => {
  const WORLDS = [
    { id: 'meadow', name: 'Candy Meadow', bg: ['#7ee7ff', '#8dffbd'], accent: '#ff4e91', emoji: '🌈' },
    { id: 'nursery', name: 'Toy Nursery', bg: ['#ffd166', '#ff8a4c'], accent: '#4fd7ff', emoji: '🧸' },
    { id: 'bubble', name: 'Bubble Bay', bg: ['#5ce1ff', '#4ef6b6'], accent: '#a377ff', emoji: '🫧' },
    { id: 'jungle', name: 'Jelly Jungle', bg: ['#4ef6b6', '#2f9e44'], accent: '#ffd166', emoji: '🌴' },
    { id: 'castle', name: 'Crystal Castle', bg: ['#a377ff', '#4fd7ff'], accent: '#ff4e91', emoji: '🏰' },
    { id: 'factory', name: 'Rainbow Factory', bg: ['#ff4e91', '#ffd166'], accent: '#4ef6b6', emoji: '⚙️' },
    { id: 'space', name: 'Moon Cookie Park', bg: ['#312466', '#111226'], accent: '#ffd166', emoji: '🚀' },
    { id: 'dream', name: 'Dream Arcade', bg: ['#ff8ad8', '#6852ff'], accent: '#4fd7ff', emoji: '🎡' }
  ];

  function mulberry32(seed) {
    return function() {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round(v) { return Math.round(v * 1000) / 1000; }

  function makeLevel(id) {
    const rng = mulberry32(1309 + id * 9887);
    const world = WORLDS[Math.floor((id - 1) / 25) % WORLDS.length];
    const local = (id - 1) % 25;
    const difficulty = Math.floor((id - 1) / 20) + 1;
    const candy = {
      x: round(.30 + rng() * .38),
      y: round(.18 + rng() * .16),
      r: round(.030 + rng() * .006)
    };
    const target = {
      x: round(.58 + rng() * .32),
      y: round(.69 + rng() * .20),
      r: round(.060 + rng() * .01)
    };
    const ropeCount = clamp(1 + Math.floor(local / 5) + Math.floor(rng() * 2), 1, 5);
    const anchors = [];
    const ropes = [];
    for (let i = 0; i < ropeCount; i++) {
      const angle = (-Math.PI * .82) + (i / Math.max(1, ropeCount - 1)) * Math.PI * .70 + (rng() - .5) * .38;
      const dist = .18 + rng() * .18 + difficulty * .005;
      const ax = clamp(candy.x + Math.cos(angle) * dist, .08, .92);
      const ay = clamp(candy.y + Math.sin(angle) * dist, .06, .55);
      anchors.push({ x: round(ax), y: round(ay), kind: pick(rng, ['bolt','button','ring']) });
      const dx = ax - candy.x, dy = ay - candy.y;
      ropes.push({ anchor: i, length: round(Math.sqrt(dx*dx+dy*dy)), elasticity: round(.78 + rng() * .16) });
    }
    const stars = [];
    for (let i = 0; i < 3; i++) {
      const t = (i + .55) / 3;
      stars.push({
        x: round(candy.x * (1 - t) + target.x * t + (rng() - .5) * .18),
        y: round(candy.y * (1 - t) + target.y * t + (rng() - .5) * .18),
        taken: false
      });
    }
    const bumpers = [];
    const bumperCount = id < 8 ? 0 : clamp(Math.floor((local + difficulty) / 8), 0, 4);
    for (let i = 0; i < bumperCount; i++) {
      bumpers.push({
        x: round(.18 + rng() * .64),
        y: round(.36 + rng() * .37),
        r: round(.035 + rng() * .025),
        spin: rng() > .45 ? round((rng() - .5) * 2.5) : 0,
        type: pick(rng, ['gumdrop','cookie','balloon'])
      });
    }
    const bubbles = [];
    const bubbleCount = id < 16 ? 0 : (rng() > .55 ? 1 : 0) + (difficulty > 6 && rng() > .7 ? 1 : 0);
    for (let i = 0; i < bubbleCount; i++) {
      bubbles.push({
        x: round(.15 + rng() * .70),
        y: round(.38 + rng() * .40),
        r: round(.045 + rng() * .018),
        force: round(.20 + rng() * .18)
      });
    }
    const hazards = [];
    if (id > 35) {
      const count = clamp(Math.floor((difficulty - 1) / 3) + (rng() > .55 ? 1 : 0), 0, 3);
      for (let i = 0; i < count; i++) {
        hazards.push({ x: round(.18 + rng() * .66), y: round(.44 + rng() * .38), w: round(.07 + rng() * .07), h: round(.018 + rng() * .015), rot: round((rng()-.5) * 1.8) });
      }
    }
    const portals = [];
    if (id > 70 && rng() > .55) {
      portals.push({ ax: round(.18 + rng() * .28), ay: round(.38 + rng() * .38), bx: round(.58 + rng() * .30), by: round(.23 + rng() * .34), r: .045 });
    }
    return {
      id,
      title: `${world.emoji} ${world.name} ${local + 1}`,
      world: world.id,
      worldName: world.name,
      palette: world,
      gravity: round(.0014 + difficulty * .00009),
      wind: round((rng() - .5) * difficulty * .000055),
      candy,
      target,
      anchors,
      ropes,
      stars,
      bumpers,
      bubbles,
      hazards,
      portals,
      par: 3 + Math.floor(local / 5),
      difficulty
    };
  }

  const LEVELS = Array.from({ length: 200 }, (_, i) => makeLevel(i + 1));

  window.ROPE_DB = {
    worlds: WORLDS,
    levels: LEVELS,
    getLevel(id) { return JSON.parse(JSON.stringify(LEVELS[(id - 1 + LEVELS.length) % LEVELS.length])); },
    generateEndless(seed = Date.now()) {
      const rng = mulberry32(seed >>> 0);
      const base = makeLevel(1 + Math.floor(rng() * 200));
      base.id = 10000 + (seed % 100000);
      base.title = `∞ Endless Candy ${base.id - 9999}`;
      base.world = 'endless';
      base.worldName = 'Endless Mode';
      base.gravity += rng() * .00025;
      base.wind += (rng() - .5) * .00035;
      base.anchors.forEach(a => { a.x = clamp(a.x + (rng() - .5) * .12, .06, .94); a.y = clamp(a.y + (rng() - .5) * .10, .05, .58); });
      base.target.x = clamp(base.target.x + (rng() - .5) * .18, .16, .9);
      base.target.y = clamp(base.target.y + (rng() - .5) * .12, .48, .9);
      return base;
    }
  };
})();
