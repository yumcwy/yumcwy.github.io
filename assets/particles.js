/* Floating points that link up — only in the two side margins.
   Small points drift slowly in the empty strips left and right of the text
   column; two points that come close are joined by a faint line. When the
   mouse is in a margin it acts like a heavy mass: points of that margin within
   its reach are pulled in and dragged along on lines. Move the mouse fast and
   they cannot keep up, so they are flung off and drift away again.
   Points never enter the text column. On screens too narrow to have margins
   (phones) nothing is drawn and nothing runs.

   Never runs when the visitor has asked their system to reduce motion; pauses
   while the tab is hidden. No libraries, nothing loaded from outside. */
(function () {
  "use strict";
  if (!window.matchMedia || !window.requestAnimationFrame) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // ---- tuning -------------------------------------------------------------
  var COLUMN = 940;             // width of the text column
  var GAP = 24;                 // keep this far away from the text column (px)
  var MIN_MARGIN = 70;          // narrower margins than this: no points at all
  var AREA_PER_POINT = 6500;    // one point per this many px^2 of margin
  var MAX_POINTS = 90;
  var LINK = 110;               // points closer than this are joined (px)
  var REACH = 160;              // the pointer grabs points within this distance (px)
  var HOLD_MIN = 40, HOLD_MAX = 95;   // grabbed points settle at this distance
  var PULL = 7.5;               // how quickly grabbed points follow (1/s)
  var DRIFT_MIN = 10, DRIFT_MAX = 32; // free drifting speed (px/s)

  var root = getComputedStyle(document.documentElement);
  function css(name, fallback) { return (root.getPropertyValue(name) || "").trim() || fallback; }
  var COLORS = [css("--title", "#24678d"), css("--kw", "#a64d79"), css("--link", "#1155cc")];
  var LINE_RGB = "36, 103, 141";

  var canvas = document.createElement("canvas");
  canvas.className = "particles";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);       // after the prime spiral, so it is drawn on top of it
  var ctx = canvas.getContext("2d");
  var W = 0, H = 0, DPR = 1, M = 0, points = [];
  var mouse = null, running = false, last = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function lo(p) { return p.side ? W - M : 3; }          // horizontal limits of a point's margin
  function hi(p) { return p.side ? W - 3 : M; }

  function makePoint(side) {
    var ang = Math.random() * 6.2832, sp = rand(DRIFT_MIN, DRIFT_MAX);
    var p = { side: side, y: rand(0, H), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
              base: sp, hold: rand(HOLD_MIN, HOLD_MAX), c: COLORS[Math.floor(Math.random() * 3)],
              r: rand(1.6, 2.6), held: false };
    p.x = rand(lo(p), hi(p));
    return p;
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    M = Math.floor((W - COLUMN) / 2 - GAP);
    var want = M < MIN_MARGIN ? 0 : Math.min(MAX_POINTS, Math.round(2 * M * H / AREA_PER_POINT));
    want -= want % 2;                                     // same number on both sides
    if (points.length > want) points.length = want;
    while (points.length < want) points.push(makePoint(points.length % 2));
    for (var i = 0; i < points.length; i++) {             // keep everyone inside its margin
      var p = points[i];
      p.x = Math.min(hi(p), Math.max(lo(p), p.x));
      p.y = Math.min(H, Math.max(0, p.y));
    }
    if (!points.length) ctx.clearRect(0, 0, canvas.width, canvas.height);
    else start();
  }

  window.addEventListener("mousemove", function (e) { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.addEventListener("mouseleave", function () { mouse = null; });
  window.addEventListener("blur", function () { mouse = null; });

  function step(dt) {
    var pull = 1 - Math.exp(-PULL * dt);
    // the pointer only attracts while it is itself in a margin
    var mside = -1;
    if (mouse) { if (mouse.x <= M) mside = 0; else if (mouse.x >= W - M) mside = 1; }
    for (var i = 0; i < points.length; i++) {
      var p = points[i], grabbed = false;
      if (p.side === mside) {
        var dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < REACH && d > 0.5) {
          grabbed = true;
          // move towards a spot at distance `hold` from the pointer, kept inside the margin
          var tx = Math.min(hi(p), Math.max(lo(p), mouse.x + dx / d * p.hold));
          var ty = mouse.y + dy / d * p.hold;
          var mx = (tx - p.x) * pull, my = (ty - p.y) * pull;
          p.x += mx; p.y += my;
          p.vx = p.vx * 0.9 + (mx / dt) * 0.1;   // remember the motion, so a fling carries on
          p.vy = p.vy * 0.9 + (my / dt) * 0.1;
        }
      }
      if (!grabbed) {
        // flung points slow down to their usual drifting speed
        var sp = Math.hypot(p.vx, p.vy);
        if (sp > p.base) {
          var k = Math.max(p.base / sp, Math.exp(-1.8 * dt));
          p.vx *= k; p.vy *= k;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      // bounce off the edges of the margin
      if (p.x < lo(p)) { p.x = lo(p); p.vx = Math.abs(p.vx); }
      if (p.x > hi(p)) { p.x = hi(p); p.vx = -Math.abs(p.vx); }
      if (p.y < 0) { p.y = 0; p.vy = Math.abs(p.vy); }
      if (p.y > H) { p.y = H; p.vy = -Math.abs(p.vy); }
      p.held = grabbed;
    }
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    // point-to-point lines (only within the same margin)
    for (var i = 0; i < points.length; i++) {
      var a = points[i];
      for (var j = i + 1; j < points.length; j++) {
        var b = points[j];
        if (a.side !== b.side) continue;
        var dx = a.x - b.x, dy = a.y - b.y;
        if (dx > LINK || dx < -LINK || dy > LINK || dy < -LINK) continue;
        var d = Math.hypot(dx, dy);
        if (d >= LINK) continue;
        ctx.strokeStyle = "rgba(" + LINE_RGB + "," + (0.24 * (1 - d / LINK)).toFixed(3) + ")";
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    // pointer-to-point lines
    if (mouse) {
      for (i = 0; i < points.length; i++) {
        var p = points[i];
        if (!p.held) continue;
        var dm = Math.hypot(p.x - mouse.x, p.y - mouse.y);
        var am = 0.32 * (1 - dm / (REACH + 20));
        ctx.strokeStyle = "rgba(" + LINE_RGB + "," + Math.max(am, 0).toFixed(3) + ")";
        ctx.beginPath(); ctx.moveTo(mouse.x, mouse.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
    }
    // the points
    for (i = 0; i < points.length; i++) {
      var q = points[i];
      ctx.globalAlpha = q.held ? 0.65 : 0.45;
      ctx.fillStyle = q.c;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(t) {
    if (!points.length) { running = false; return; }    // margins too narrow: stop
    var dt = last ? Math.min((t - last) / 1000, 1 / 20) : 1 / 60;
    last = t;
    step(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true; last = 0;
    requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", function () { last = 0; });
  window.addEventListener("resize", resize);
  resize();
})();
