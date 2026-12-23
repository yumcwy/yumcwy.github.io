/* Background: from the number line to the Ulam spiral.

   The number line and the Ulam spiral are the same walk: start at 1 and take
   one step per number. On the number line every step goes right. In the Ulam
   spiral you turn left after 1, 1, 2, 2, 3, 3, 4, 4, ... steps. So the only
   difference is the angle turned at those corners: 0 degrees gives the number
   line, 90 degrees gives the spiral.

   When the site is first opened (or reloaded), the page shows the number line
   from 1 with its primes marked, then winds it up like a tape measure: the
   corners nearest to 1 turn to 90 degrees first and the rest of the line,
   still straight, is reeled in. After that the spiral turns slowly around 1,
   and every few seconds a soft wave runs outwards and makes the primes it
   passes glow. With "reduce motion" switched on, a still spiral is shown.

   Colours: primes p = 4k+1 (sums of two squares, e.g. 13 = 2^2 + 3^2) in plum,
   primes p = 4k+3 in teal. Everything is fainter behind the text column. The
   spiral is computed far enough to cover the whole page at any angle. */
(function () {
  "use strict";
  var STEP = 13;           // one number = half a graph-paper square
  var CENTRE_ROW = 36;     // the number 1 sits this many steps from the top
  var COLUMN = 940;        // width of the text column
  var TURN_TIME = 75;      // seconds for one full turn of the spiral
  var LINE_IN = 0.6, LINE_HOLD = 2.2, WIND = 7.5;   // intro timing (s)
  var WAVE_SPEED = 16;     // rings per second
  var WAVE_PAUSE = 3.5;    // seconds between two waves
  var WAVE_WIDTH = 3;      // rings
  var DOT = 2.3;           // dot radius (px)
  var HALF_PI = Math.PI / 2;

  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var seen = false;
  try { seen = sessionStorage.getItem("ulam-intro") === "1"; sessionStorage.setItem("ulam-intro", "1"); } catch (e) {}
  try { var nav = performance.getEntriesByType("navigation")[0]; if (nav && nav.type === "reload") seen = false; } catch (e) {}
  var intro = !still && !seen;

  var root = getComputedStyle(document.documentElement);
  var COLORS = [(root.getPropertyValue("--title") || "#24678d").trim(),   // 4k+3
                (root.getPropertyValue("--kw") || "#a64d79").trim()];    // 4k+1
  var LINE_RGB = "36, 103, 141";

  var canvas = document.createElement("canvas");
  canvas.className = "prime-bg";
  canvas.setAttribute("aria-hidden", "true");
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext("2d");
  var W = 0, H = 0, DPR = 1;

  // ---- the walk -------------------------------------------------------------
  // segment j holds floor(j/2)+1 numbers; between segment j-1 and segment j the
  // walk turns by the corner angle of corner j. For every prime we keep its
  // segment and its place in it.
  var R = 0, SEGS = 0, SEGLEN = [], SEGSTART = [], SEG = [], OFF = [], NUM = [], RING = [], COL = [], COUNT = 0;
  var SX = new Float64Array(0), SY = new Float64Array(0), CA = new Float64Array(0), SA = new Float64Array(0);

  function build(r) {
    if (r <= R) return;
    R = r;
    var N = (2 * R + 1) * (2 * R + 1);
    var composite = new Uint8Array(N + 1);
    composite[0] = composite[1] = 1;
    for (var i = 2; i * i <= N; i++) if (!composite[i]) for (var j = i * i; j <= N; j += i) composite[j] = 1;
    SEGLEN = []; SEGSTART = []; SEG = []; OFF = []; NUM = []; RING = []; COL = [];
    var n = 1, x = 0, y = 0, dx = 1, dy = 0, seg = 0;
    while (n <= N) {
      var len = (seg >> 1) + 1;
      SEGLEN.push(len); SEGSTART.push(n);
      for (var k = 0; k < len && n <= N; k++, n++) {
        if (!composite[n]) {
          SEG.push(seg); OFF.push(k); NUM.push(n);
          RING.push(Math.max(Math.abs(x), Math.abs(y))); COL.push(n % 4 === 1 ? 1 : 0);
        }
        x += dx; y += dy;
      }
      var t = dx; dx = dy; dy = -t;
      seg++;
    }
    SEGS = SEGLEN.length; COUNT = NUM.length;
    SX = new Float64Array(SEGS + 1); SY = new Float64Array(SEGS + 1);
    CA = new Float64Array(SEGS); SA = new Float64Array(SEGS);
  }

  // corner(j) gives the angle turned before segment j (corner 0 is unused)
  function walk(corner) {
    var x = 0, y = 0, a = 0;
    for (var j = 0; j < SEGS; j++) {
      if (j > 0) a += corner(j);
      SX[j] = x; SY[j] = y;
      CA[j] = Math.cos(a); SA[j] = Math.sin(a);
      x += SEGLEN[j] * STEP * CA[j];
      y -= SEGLEN[j] * STEP * SA[j];             // screen y points down: a left turn goes up
    }
    SX[SEGS] = x; SY[SEGS] = y;
  }
  function square() { return HALF_PI; }

  // position (relative to 1) of any number n, after walk()
  function posOf(n) {
    var lo = 0, hi = SEGS - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (SEGSTART[mid] <= n) lo = mid; else hi = mid - 1; }
    var k = (n - SEGSTART[lo]) * STEP;
    return [SX[lo] + k * CA[lo], SY[lo] - k * SA[lo]];
  }

  // ---- what part of the page needs covering --------------------------------
  function centre() {
    return { x: Math.round(W / 2 / STEP) * STEP + STEP / 2, y: CENTRE_ROW * STEP + STEP / 2 };
  }
  function neededRadius() {
    var c = centre(), docH = Math.max(document.documentElement.scrollHeight, H);
    return Math.ceil(Math.hypot(Math.max(c.x, W - c.x), Math.max(c.y, docH - c.y)) / STEP) + 3;
  }

  var boost = 0;           // during the intro the dots behind the text are a bit stronger
  var LEVELS = [0.3, 0.55, 0.8, 1];
  function level(px) {
    var half = Math.min(COLUMN, W) / 2 + 10, d = Math.abs(px - W / 2);
    if (d >= half + 60) return 3;
    if (d <= half) return boost > 0.5 ? 1 : 0;
    return 1 + Math.min(1, Math.floor((d - half) / 30));
  }

  // ---- drawing ----------------------------------------------------------------
  // corner: corner angles; spin: rotation of the whole picture; ax, ay: where 1
  // sits on screen; ex: {marks: 0..1 (integer marks and labels), path: 0..1, wave}
  function draw(corner, spin, ax, ay, ex) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    walk(corner);
    var c = Math.cos(spin), s = Math.sin(spin);
    function X(lx, ly) { return ax + lx * c - ly * s; }
    function Y(lx, ly) { return ay + lx * s + ly * c; }
    function on(x, y, m) { return x > -m && x < W + m && y > -m && y < H + m; }

    // the walk itself: a thin line through all corners
    if (ex.path > 0.01) {
      ctx.strokeStyle = "rgba(" + LINE_RGB + "," + (0.38 * ex.path).toFixed(3) + ")";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(X(0, 0), Y(0, 0));
      for (var j = 1; j <= SEGS; j++) ctx.lineTo(X(SX[j], SY[j]), Y(SX[j], SY[j]));
      ctx.stroke();
    }
    // every integer as a small mark, primes labelled, while it still is a number line
    if (ex.marks > 0.01) {
      var far = Math.hypot(W, H) / STEP + 2;
      ctx.fillStyle = "rgba(" + LINE_RGB + "," + (0.55 * ex.marks).toFixed(3) + ")";
      for (var n = 1; n <= far; n++) {
        var p = posOf(n), mx = X(p[0], p[1]), my = Y(p[0], p[1]);
        if (on(mx, my, 4)) ctx.fillRect(mx - 0.75, my - 3, 1.5, 6);
      }
      ctx.font = "10px Lato, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      for (var m = 0; m < COUNT && NUM[m] <= far; m++) {
        var q = posOf(NUM[m]), lx = X(q[0], q[1]), ly = Y(q[0], q[1]);
        if (!on(lx, ly, 10)) continue;
        ctx.globalAlpha = 0.9 * ex.marks * (level(lx) === 3 ? 1 : 0.65);
        ctx.fillStyle = COLORS[COL[m]];
        ctx.fillText(String(NUM[m]), lx, ly - 6 - (m % 2) * 10);   // staggered so neighbours do not overlap
      }
      ctx.globalAlpha = 1;
    }

    // the primes, batched by colour and strength
    var paths = [[], []], glow = [];
    for (var a = 0; a < 2; a++) for (var b = 0; b < LEVELS.length; b++) paths[a][b] = new Path2D();
    var dotR = DOT + 0.9 * ex.marks;
    for (var i = 0; i < COUNT; i++) {
      var sg = SEG[i], k = OFF[i] * STEP;
      var lx2 = SX[sg] + k * CA[sg], ly2 = SY[sg] - k * SA[sg];
      var px = X(lx2, ly2), py = Y(lx2, ly2);
      if (!on(px, py, 6)) continue;
      if (ex.wave !== undefined && Math.abs(RING[i] - ex.wave) < WAVE_WIDTH) { glow.push(i, px, py); continue; }
      var path = paths[COL[i]][level(px)];
      path.moveTo(px + dotR, py); path.arc(px, py, dotR, 0, 6.2832);
    }
    for (a = 0; a < 2; a++) {
      ctx.fillStyle = COLORS[a];
      for (b = 0; b < LEVELS.length; b++) { ctx.globalAlpha = 0.6 * LEVELS[b]; ctx.fill(paths[a][b]); }
    }
    for (var g = 0; g < glow.length; g += 3) {
      var gi = glow[g], f = 1 - Math.abs(RING[gi] - ex.wave) / WAVE_WIDTH;
      ctx.globalAlpha = (0.6 + 0.3 * f) * LEVELS[level(glow[g + 1])];
      ctx.fillStyle = COLORS[COL[gi]];
      ctx.beginPath(); ctx.arc(glow[g + 1], glow[g + 2], DOT + 1.6 * f, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    build(neededRadius());
  }
  window.addEventListener("resize", resize);
  window.addEventListener("load", function () { build(neededRadius()); });   // page height known now
  resize();

  function spiralAt(spin, wave) {
    var c = centre();
    draw(square, spin, c.x - window.scrollX, c.y - window.scrollY, { marks: 0, path: 0, wave: wave });
  }

  if (still) {
    spiralAt(0);
    window.addEventListener("scroll", function () { requestAnimationFrame(function () { spiralAt(0); }); }, { passive: true });
    window.addEventListener("resize", function () { spiralAt(0); });
    return;
  }

  // ---- animation ------------------------------------------------------------
  // the winding front F moves outwards over the corners: corners behind it are
  // at 90 degrees, corners ahead of it at 0, with a short smooth transition
  var front = 0;
  function reel(j) {
    var u = (front - j) / 1.6;
    if (u <= 0) return 0;
    if (u >= 1) return HALF_PI;
    return HALF_PI * u * u * (3 - 2 * u);
  }
  var introEnd = intro ? LINE_IN + LINE_HOLD + WIND : 0;
  var t0 = 0, lastDraw = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    var t = t0 ? (now - t0) / 1000 : 0;
    var inIntro = t < introEnd;
    if (!inIntro && now - lastDraw < 1000 / 30 - 2) return;   // 30 fps is plenty for the slow turn
    lastDraw = now;
    if (!t0) t0 = now;
    var c = centre(), cx = c.x - window.scrollX, cy = c.y - window.scrollY;

    if (inIntro) {
      canvas.style.opacity = Math.min(1, t / LINE_IN);
      var u = Math.max(0, Math.min(1, (t - LINE_IN - LINE_HOLD) / WIND));
      // corners needed to fill the screen; slow at first, faster later
      var reach = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
      var cornersOnScreen = 4 * (Math.ceil(reach / STEP) + 2);
      front = cornersOnScreen * Math.pow(u, 2.1) + (u > 0 ? 0.6 : 0);
      boost = u < 0.6 ? 1 : 0;
      draw(u >= 1 ? square : reel, 0, cx, cy, { marks: Math.max(0, 1 - u * 3), path: Math.max(0, 1 - u * 1.15) });
      return;
    }
    boost = 0;
    canvas.style.opacity = 1;
    var ts = t - introEnd;
    var screenR = Math.ceil(Math.hypot(W, H) / STEP);
    var waveLen = (screenR + WAVE_WIDTH) / WAVE_SPEED, cycle = waveLen + WAVE_PAUSE;
    var w = (ts - 0.8) % cycle;
    spiralAt(-ts * 2 * Math.PI / TURN_TIME, ts > 0.8 && w < waveLen ? w * WAVE_SPEED : undefined);
  }
  requestAnimationFrame(frame);
})();
