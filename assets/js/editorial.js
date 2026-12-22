/* Menu */
(function () {
  var head = document.querySelector('.masthead');
  var btn = head.querySelector('.masthead__toggle');
  function set(open) {
    document.body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', open);
    btn.textContent = open ? 'Close' : 'Menu';
  }
  btn.addEventListener('click', function () { set(!document.body.classList.contains('menu-open')); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open')) { set(false); btn.focus(); }
  });
  // Over the dark hero the masthead is transparent. It turns white just before the title slides under it.
  var title = document.querySelector('.hero h1');
  if (title) {
    var update = function () {
      var near = title.getBoundingClientRect().top < head.offsetHeight + 24;
      document.body.classList.toggle('past-hero', window.scrollY > 0 && near);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
  }
})();

/* Photo strip buttons */
document.querySelectorAll('[data-strip]').forEach(function (root) {
  var track = root.querySelector('.strip__track');
  root.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      track.scrollBy({ left: Number(b.dataset.dir) * track.clientWidth * 0.7, behavior: 'smooth' });
    });
  });
});

/* CV language switch */
document.querySelectorAll('[data-cv]').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('[data-cv]').forEach(function (o) { o.setAttribute('aria-pressed', o === b); });
    document.getElementById('cv-frame').src = b.dataset.cv;
    document.getElementById('cv-open').href = b.dataset.cv;
  });
});

/* Hero: an eight-cable parallel robot. A cable that is touched is released, then re-tensioned,
   which is the collision-management behaviour studied in the papers. */
(function () {
  var hero = document.getElementById('cable-hero');
  if (!hero) return;
  var cv = hero.querySelector('canvas'), g = cv.getContext('2d');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W, H, F, cx, cy, visible = true, raf = 0, last = 0, t = 0;
  var pointer = null, D = 4.6;

  /* Frame: 6 wide, 4 deep, 3 high. Two pulleys at each upper corner. */
  var corners = [[-3, 0], [3, 0], [3, 4], [-3, 4]];
  var anchors = [], attach = [];
  corners.forEach(function (c, i) {
    var sx = c[0] < 0 ? -1 : 1, sz = c[1] < 2 ? -1 : 1;
    anchors.push([c[0], 3, c[1]], [c[0], 2.55, c[1]]);
    attach.push([sx * 0.3, -0.2, sz * 0.3], [sx * 0.3, 0.2, sz * 0.3]);
  });
  var slack = [0, 0, 0, 0, 0, 0, 0, 0];

  /* Cables let go when touched and, now and then, by themselves. At most two are slack at
     once, so the other six always hold the platform. A touch comes before a cable that let
     go by itself: that one is pulled taut first, then the touched cable is released. */
  var MAX_SLACK = 2, REACH = 22, released = [], loose = [], nextLoose = 1.2, waiting = false;
  function letGo() {
    loose = loose.filter(function (o) { return o.until > t; });
    if (still || t < nextLoose) return;
    var count = Math.random() < 0.5 ? 1 : 2, free = [0, 1, 2, 3, 4, 5, 6, 7].filter(function (i) { return slack[i] < 0.02; });
    while (count-- && free.length) {
      loose.push({ i: free.splice(Math.floor(Math.random() * free.length), 1)[0], until: t + 1.3 + Math.random() * 1.2 });
    }
    nextLoose = t + 4 + Math.random() * 1.5;
  }
  /* Returns the cables that should be slack now */
  function release(ends) {
    letGo();
    var want = ends.map(function (e, i) { return { i: i, d: pointer ? dist(pointer, e[0], e[1]) : 1e9 }; })
      .filter(function (o) { return o.d < REACH; }).sort(function (a, b) { return a.d - b.d; })
      .map(function (o) { return o.i; });
    if (want.length) { loose = []; nextLoose = t + 2.5; }
    else want = loose.map(function (o) { return o.i; });
    released = released.filter(function (i) { return want.indexOf(i) >= 0 || slack[i] > 0.02; });
    waiting = false;
    want.forEach(function (i) {
      if (released.indexOf(i) >= 0) return;
      if (released.length < MAX_SLACK) released.push(i); else waiting = true;
    });
    return want;
  }

  function P(p) {
    var k = F / (p[2] + D);
    return [cx + p[0] * k, cy - (p[1] - 1.5) * k];
  }
  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    F = Math.min(Math.max(W * 0.7, H * 0.56), H * 1.05);
    cx = W / 2; cy = (W > 820 ? 128 : 92) + 1.5 * F / D;
  }
  function line(a, b, style, w) {
    g.strokeStyle = style; g.lineWidth = w;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  function dist(p, a, b) {
    var x = b[0] - a[0], y = b[1] - a[1];
    var u = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y)));
    return Math.hypot(p[0] - a[0] - u * x, p[1] - a[1] - u * y);
  }
  function draw(dt) {
    g.clearRect(0, 0, W, H);
    var c = [Math.sin(t * 0.32) * 1.15, 1.55 + Math.sin(t * 0.47) * 0.28, 2 + Math.cos(t * 0.32) * 0.6];
    var yaw = Math.sin(t * 0.21) * 0.22, cs = Math.cos(yaw), sn = Math.sin(yaw);
    function body(v) { return P([c[0] + v[0] * cs - v[2] * sn, c[1] + v[1], c[2] + v[0] * sn + v[2] * cs]); }

    var steel = 'rgba(168,186,222,';
    for (var i = 0; i < 4; i++) {
      var a = corners[i], b = corners[(i + 1) % 4], al = i === 0 ? 0.42 : 0.24;
      line(P([a[0], 3, a[1]]), P([b[0], 3, b[1]]), steel + al + ')', 1);
      line(P([a[0], 0, a[1]]), P([b[0], 0, b[1]]), steel + '0.13)', 1);
      line(P([a[0], 0, a[1]]), P([a[0], 3, a[1]]), steel + (a[1] ? 0.24 : 0.42) + ')', 1);
    }
    var ends = anchors.map(function (a, n) { return [P(a), body(attach[n])]; });
    var want = release(ends);
    for (i = 0; i < 8; i++) {
      var p = ends[i][0], q = ends[i][1];
      var hit = released.indexOf(i) >= 0 && want.indexOf(i) >= 0;
      slack[i] += ((hit ? 1 : 0) - slack[i]) * Math.min(1, dt * (hit ? (pointer ? 9 : 4) : waiting ? 8 : 2));
      if (released.indexOf(i) < 0) slack[i] = 0;
      var s = slack[i], sag = s * Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.22;
      g.strokeStyle = 'rgba(' + Math.round(222 + 33 * s) + ',' + Math.round(192 + 50 * s) + ',' + Math.round(140 + 80 * s) + ',' + (0.72 + 0.28 * s) + ')';
      g.lineWidth = 1 + s * 0.5;
      g.beginPath(); g.moveTo(p[0], p[1]);
      g.quadraticCurveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + sag * 2, q[0], q[1]); g.stroke();
      g.fillStyle = 'rgba(222,192,140,.95)';
      g.beginPath(); g.arc(p[0], p[1], 2, 0, 7); g.fill();
    }
    /* Platform: a small faceted cage */
    var r = 0.3, h = 0.2, v = [[-r, -h, -r], [r, -h, -r], [r, -h, r], [-r, -h, r], [-r, h, -r], [r, h, -r], [r, h, r], [-r, h, r]].map(body);
    g.fillStyle = 'rgba(12,19,34,.55)';
    g.beginPath(); [0, 1, 5, 4].forEach(function (k, n) { g[n ? 'lineTo' : 'moveTo'](v[k][0], v[k][1]); }); g.fill();
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7], [0, 5], [1, 4]].forEach(function (e, n) {
      line(v[e[0]], v[e[1]], 'rgba(255,255,255,' + (n > 11 ? 0.35 : 0.85) + ')', 1);
    });
  }
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (!still) t += dt;
    draw(dt);
    var busy = slack.some(function (s) { return s > 0.004; });
    if (visible && (!still || pointer || busy)) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  hero.addEventListener('pointermove', function (e) {
    var b = hero.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; kick();
  });
  hero.addEventListener('pointerdown', function (e) {
    var b = hero.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; kick();
  });
  ['pointerleave', 'pointercancel'].forEach(function (n) { hero.addEventListener(n, function () { pointer = null; }); });
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) kick(); }).observe(hero);
  window.addEventListener('resize', function () { size(); draw(0); });
  size(); draw(0); kick();
})();
