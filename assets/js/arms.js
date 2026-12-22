/* Two UR7e arms polishing, drawn in the same line style as the cable robot.
   The joints come from inverse kinematics on the arm's own link lengths. */
(function () {
  /* Vectors and 3x4 poses (R as columns x, y, z and origin o) */
  function add(a, b, k) { k = k === undefined ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return add(a, b, -1); }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var n = Math.sqrt(dot(a, a)) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
  function turn(v, k, a) {
    var c = Math.cos(a), s = Math.sin(a), d = dot(k, v) * (1 - c), x = cross(k, v);
    return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
  }

  /* Link lengths in metres: d, a, alpha */
  var DH = [[0.1625, 0, 1], [0, -0.425, 0], [0, -0.3922, 0], [0.1333, 0, 1], [0.0997, 0, -1], [0.0996, 0, 0]];
  function chain(base, q) {
    var out = [base], f = base;
    for (var i = 0; i < 6; i++) {
      var c = Math.cos(q[i]), s = Math.sin(q[i]);
      var x = add([f.x[0] * c, f.x[1] * c, f.x[2] * c], f.y, s), z = f.z, y = cross(z, x);
      var o = add(add(f.o, z, DH[i][0]), x, DH[i][1]);
      if (DH[i][2]) { var y2 = DH[i][2] > 0 ? z : [-z[0], -z[1], -z[2]]; z = cross(x, y2); y = y2; }
      f = { x: x, y: y, z: z, o: o }; out.push(f);
    }
    return out;
  }
  function solve6(A, b) {
    for (var i = 0; i < 6; i++) {
      var p = i, j, k;
      for (j = i + 1; j < 6; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      var r = A[i]; A[i] = A[p]; A[p] = r; var v = b[i]; b[i] = b[p]; b[p] = v;
      for (j = i + 1; j < 6; j++) {
        var m = A[j][i] / A[i][i];
        for (k = i; k < 6; k++) A[j][k] -= m * A[i][k];
        b[j] -= m * b[i];
      }
    }
    for (i = 5; i >= 0; i--) { for (j = i + 1; j < 6; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
    return b;
  }
  /* Damped least squares. goal: tip position p, tool axis z, tool side x; len: flange to tip */
  function ik(base, q, goal, len, steps) {
    var err = 0;
    for (var n = 0; n < steps; n++) {
      var f = chain(base, q), e = f[6], tip = add(e.o, e.z, len);
      var gy = cross(goal.z, goal.x);
      var dp = sub(goal.p, tip);
      var dr = add(add(cross(e.x, goal.x), cross(e.y, gy)), cross(e.z, goal.z));
      var E = [dp[0], dp[1], dp[2], dr[0] * 0.15, dr[1] * 0.15, dr[2] * 0.15];
      err = Math.sqrt(dot(dp, dp)) + Math.sqrt(dot(dr, dr)) * 0.15;
      if (err < 1e-5) break;
      var J = f.slice(0, 6).map(function (k) {
        var l = cross(k.z, sub(tip, k.o)); return [l[0], l[1], l[2], k.z[0] * 0.3, k.z[1] * 0.3, k.z[2] * 0.3];
      });
      var A = [], i, j, k;
      for (i = 0; i < 6; i++) { A.push([]); for (j = 0; j < 6; j++) { var s = i === j ? 2e-5 : 0; for (k = 0; k < 6; k++) s += J[k][i] * J[k][j]; A[i].push(s); } }
      var y = solve6(A, E);
      for (k = 0; k < 6; k++) { s = 0; for (i = 0; i < 6; i++) s += J[k][i] * y[i]; q[k] += Math.max(-0.3, Math.min(0.3, s)); }
    }
    return err;
  }
  function frameAt(x, y, yaw) { return { x: [Math.cos(yaw), Math.sin(yaw), 0], y: [-Math.sin(yaw), Math.cos(yaw), 0], z: [0, 0, 1], o: [x, y, 0] }; }
  function goal(p, z, roll) {
    z = unit(z); var h = Math.abs(z[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
    return { p: p, z: z, x: turn(unit(cross(h, z)), z, roll) };
  }

  /* Three pieces of choreography. u runs through 2 pi in one cycle. */
  var EYE = [-0.86, -0.2, 0.4], RING = 0.0283, DOME = 0.3, DOME_C = [0, -0.16, 0];
  function domePoint(az, el) {
    var n = [Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), Math.sin(el)];
    return { n: n, p: add(DOME_C, n, DOME) };
  }
  var scenes = {
    /* A ring drawn back and forth along a taut thread */
    thread: {
      view: 0.27, bases: [frameAt(-0.5, 0.2, 0), frameAt(0.56, 0.2, 0)], tools: ['grip', 'grip'], len: [0.175, 0.175], roll: [Math.PI, -Math.PI / 2], seed: [[-0.649, -1.193, -1.514, -1.575, 1.546, 0.054], [1.121, -1.556, 1.970, -0.196, 2.562, -1.388]],
      at: function (u, roll) {
        var end = [0.26 + 0.02 * Math.sin(u), -0.2, 0.3 + 0.015 * Math.sin(2 * u)];
        var s = 0.58 + 0.145 * Math.sin(3 * u), c = add(add(EYE, sub(end, EYE), s), [0, 0, 0.03]);
        var lean = unit([-0.35 + 0.18 * Math.sin(u), 0.3, 1]);
        return { end: end, touch: c, axis: unit(sub(end, EYE)), centre: add(c, lean, RING), lean: lean,
          goals: [goal(add(c, lean, 2 * RING - 0.004), [-lean[0], -lean[1], -lean[2]], roll[0]), goal(end, [-1, -0.12, -0.12], roll[1])] };
      }
    },
    /* One arm presents the ring, the other works round it with a felt bob */
    bob: {
      view: -0.12, bases: [frameAt(-0.58, 0.15, 0), frameAt(0.58, 0.15, 0)], tools: ['grip', 'bob'], len: [0.175, 0.2], roll: [Math.PI / 2, Math.PI * 5 / 6], seed: [[1.655, -1.573, 1.959, -0.386, 0.084, 1.571], [-1.887, -1.400, -1.784, -1.140, 0.713, 0.551]],
      at: function (u, roll) {
        var c = [-0.02, -0.2, 0.34 + 0.02 * Math.sin(u)], R = 0.065, tw = 0.35 * Math.sin(u);
        var ax = [Math.sin(tw), -Math.cos(tw), 0.0], side = [Math.cos(tw), Math.sin(tw), 0];
        var a = 0.65 + 0.5 * Math.sin(2 * u), n = add([side[0] * Math.cos(a), side[1] * Math.cos(a), 0], [0, 0, 1], Math.sin(a));
        return { centre: c, axis: ax, side: side, R: R, angle: a, touch: add(c, n, R),
          goals: [goal(add(c, side, -R + 0.008), side, roll[0]), goal(add(c, n, R + 0.004), [-n[0], -n[1], -n[2]], roll[1])] };
      }
    },
    /* Both arms finish one curved surface together */
    dome: {
      view: 0, bases: [frameAt(-0.6, 0, 0), frameAt(0.6, 0, 0)], tools: ['disc', 'disc'], len: [0.13, 0.13], roll: [Math.PI / 3, Math.PI * 4 / 3], seed: [[2.052, -1.368, 1.746, -1.647, -0.917, 2.145], [-2.273, -1.545, -1.891, -1.182, 1.143, 2.393]],
      at: function (u, roll) {
        var a = domePoint(-0.72 + 0.42 * Math.sin(3 * u), 0.86 + 0.3 * Math.sin(2 * u));
        var b = domePoint(0.72 + 0.42 * Math.sin(3 * u + 1), 0.86 + 0.3 * Math.sin(2 * u + 2));
        return { spots: [a, b], goals: [a, b].map(function (s, i) { return goal(add(s.p, s.n, 0.004), [-s.n[0], -s.n[1], -s.n[2]], roll[i]); }) };
      }
    }
  };

  var root = document.getElementById('arms');
  if (!root) return;
  var cv = root.querySelector('canvas'), g = cv.getContext('2d');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var W, H, S, cx, cy, sy, cyaw, cp = Math.cos(0.24), sp = Math.sin(0.24), DIST = 3.4;
  var u = 0.9, clock = 0, pace = 1, last = 0, raf = 0, visible = false, pointer = null;
  var NIGHT = '#0c1322', name, scene, q, worn = [], pluck = 0;

  function P(p) {
    var x = p[0] * cyaw + p[1] * sy, y = -p[0] * sy + p[1] * cyaw, z = p[2] - 0.42;
    var d = y * cp - z * sp, k = S * DIST / (DIST + d);
    return [cx + x * k, cy - (z * cp + y * sp) * k, d];
  }
  function white(a) { return 'rgba(255,255,255,' + a + ')'; }
  function steel(a) { return 'rgba(168,186,222,' + a + ')'; }
  function gold(a) { return 'rgba(222,192,140,' + a + ')'; }
  function path(pts, close) {
    g.beginPath();
    pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); });
    if (close) g.closePath();
  }
  function stroke(pts, style, w, close) { path(pts, close); g.strokeStyle = style; g.lineWidth = w || 1; g.stroke(); }
  function hull(p) {
    p = p.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function half(list) {
      var h = [];
      list.forEach(function (c) {
        while (h.length > 1) {
          var a = h[h.length - 2], b = h[h.length - 1];
          if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(c);
      });
      h.pop(); return h;
    }
    return half(p).concat(half(p.reverse()));
  }
  function circle(o, axis, r, n) {
    var a = unit(cross(axis, Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), b = cross(axis, a), out = [];
    for (var i = 0; i < n; i++) { var t = i / n * 2 * Math.PI; out.push(add(add(o, a, r * Math.cos(t)), b, r * Math.sin(t))); }
    return out;
  }

  /* Solids hide what is behind them: outline filled with the ground colour, nearest last */
  var items;
  function put(depth, fn) { items.push([depth, fn]); }
  function tube(a, b, r, style, r2) {
    var ax = unit(sub(b, a)), A = circle(a, ax, r, 28).map(P), B = circle(b, ax, r2 || r, 28).map(P);
    var pa = P(a), pb = P(b);
    put((pa[2] + pb[2]) / 2, function () {
      path(hull(A.concat(B)), true); g.fillStyle = NIGHT; g.fill(); g.strokeStyle = style; g.lineWidth = 1; g.stroke();
      stroke(pa[2] < pb[2] ? A : B, style, 1, true);
    });
  }
  function box(o, x, y, z, a, b, c, style) {
    var v = [];
    [-1, 1].forEach(function (i) { [-1, 1].forEach(function (j) { [0, 1].forEach(function (k) { v.push(P(add(add(add(o, x, i * a), y, j * b), z, k * c))); }); }); });
    put(P(add(o, z, c / 2))[2], function () { path(hull(v), true); g.fillStyle = NIGHT; g.fill(); g.strokeStyle = style; g.lineWidth = 1; g.stroke(); });
  }
  function arm(base, joints, tool) {
    var f = chain(base, joints), z = f[1].z, o = f[0].o, w = white(0.82), c = steel(0.75);
    var s = add(f[1].o, z, 0.138), e = add(f[2].o, z, 0.138), e2 = add(f[2].o, z, 0.007), w1 = add(f[3].o, z, 0.007);
    tube(o, add(o, [0, 0, 1], 0.022), 0.095, c);
    tube(add(o, [0, 0, 1], 0.022), add(o, [0, 0, 1], 0.235), 0.06, w);
    tube(add(f[1].o, z, 0.05), add(f[1].o, z, 0.205), 0.062, c);
    tube(s, e, 0.052, w);
    tube(add(f[2].o, z, -0.055), add(f[2].o, z, 0.2), 0.052, c);
    tube(e2, w1, 0.043, w, 0.038);
    tube(add(f[3].o, z, -0.045), add(f[3].o, z, 0.178), 0.04, c);
    var d5 = unit(sub(f[5].o, f[4].o));
    tube(add(f[4].o, d5, 0.03), add(f[5].o, d5, 0.045), 0.04, w);
    var n = f[6].z, t = f[6].o;
    tube(add(f[5].o, n, 0.03), t, 0.038, c);
    if (tool === 'grip') {
      tube(t, add(t, n, 0.075), 0.034, w, 0.04);
      [-1, 1].forEach(function (k) {
        var y = f[6].y, r = add(add(t, n, 0.075), y, k * 0.03), m = add(add(t, n, 0.12), y, k * 0.034);
        box(r, f[6].x, y, unit(sub(m, r)), 0.012, 0.007, 0.05, w);
        box(add(add(t, n, 0.115), y, k * 0.012), f[6].x, y, n, 0.011, 0.007, 0.068, w);
        box(add(add(t, n, 0.112), y, k * 0.022), f[6].x, y, n, 0.011, 0.016, 0.012, w);
      });
    } else if (tool === 'bob') {
      tube(t, add(t, n, 0.1), 0.027, w, 0.022);
      tube(add(t, n, 0.1), add(t, n, 0.17), 0.007, w);
      spun(add(t, n, 0.165), add(t, n, 0.2), n, 0.019);
    } else {
      tube(t, add(t, n, 0.09), 0.03, w);
      spun(add(t, n, 0.108), add(t, n, 0.128), n, 0.062);
      tube(add(t, n, 0.09), add(t, n, 0.108), 0.014, w);
    }
  }
  /* A turning tool: two marks run round its rim */
  function spun(a, b, axis, r) {
    tube(a, b, r, gold(0.95));
    var c = circle(a, axis, r * 0.72, 36), k = Math.floor(clock * 40) % 36;
    put(P(a)[2] - 0.03, function () {
      [0, 18].forEach(function (s) { var m = []; for (var i = 0; i < 9; i++) m.push(P(c[(k + s + i) % 36])); stroke(m, gold(0.55), 1); });
    });
  }
  /* Openwork ring. bright(i, n) gives the polish of each part */
  function ring(o, axis, start, r, wide, n, bright) {
    var b = cross(axis, start);
    function at(i, side) {
      var t = i / n * 2 * Math.PI;
      return P(add(add(add(o, start, r * Math.cos(t)), b, r * Math.sin(t)), axis, side * wide / 2));
    }
    for (var i = 0; i < n; i++) (function (i) {
      var a = at(i, -1), a2 = at(i + 1, -1), c = at(i, 1), c2 = at(i + 1, 1), m = bright(i, n);
      var line = gold(0.42 + 0.58 * m), w = 1 + 0.9 * m;
      put((a[2] + c2[2]) / 2 - 0.05, function () {
        stroke([a, a2], line, w); stroke([c, c2], line, w);
        stroke(i % 2 ? [a, c2] : [c, a2], line, 1);
      });
    })(i);
  }
  function glint(p, a, size) {
    var c = P(p);
    put(-9, function () {
      for (var i = 0; i < 4; i++) {
        var t = i * Math.PI / 4 + 0.3, l = (i % 2 ? 0.5 : 1) * size * (0.7 + 0.3 * Math.sin(clock * 9 + i)) * a;
        stroke([[c[0] - l * Math.cos(t), c[1] - l * Math.sin(t)], [c[0] + l * Math.cos(t), c[1] + l * Math.sin(t)]], 'rgba(255,240,214,.8)', 1);
      }
    });
  }
  function table() {
    var c = [[-0.95, -0.62, 0], [0.95, -0.62, 0], [0.95, 0.5, 0], [-0.95, 0.5, 0]].map(P);
    stroke(c, steel(0.3), 1, true);
    for (var i = 1; i < 6; i++) { var x = -0.95 + i * 0.95 / 3; stroke([P([x, -0.62, 0]), P([x, 0.5, 0])], steel(0.09), 1); }
    for (i = 1; i < 3; i++) { var y = -0.62 + i * 0.373; stroke([P([-0.95, y, 0]), P([0.95, y, 0])], steel(0.09), 1); }
  }

  var threadLine = null;
  var draws = {
    thread: function (s) {
      tube([EYE[0], EYE[1], 0], [EYE[0], EYE[1], 0.012], 0.05, steel(0.6));
      tube([EYE[0], EYE[1], 0.012], [EYE[0], EYE[1], EYE[2] + 0.03], 0.009, steel(0.6));
      var a = P(EYE), b = P(s.touch), c = P(s.goals[1].p), wob = pluck * 11 * Math.sin(clock * 46);
      threadLine = [a, b, c];
      put(b[2] - 0.01, function () {
        g.strokeStyle = 'rgba(240,222,186,.95)'; g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(a[0], a[1]);
        g.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + wob, b[0], b[1]);
        g.quadraticCurveTo((b[0] + c[0]) / 2, (b[1] + c[1]) / 2 - wob, c[0], c[1]); g.stroke();
      });
      var down = [-s.lean[0], -s.lean[1], -s.lean[2]];
      var ax = unit(add(s.axis, s.lean, -dot(s.axis, s.lean)));
      ring(s.centre, ax, down, RING, 0.014, 14, function (i, n) { return Math.pow(Math.max(0, Math.cos((i + 0.5) / n * 2 * Math.PI)), 3); });
      glint(s.touch, pace, 3.5);
    },
    bob: function (s, dt) {
      var n = 24, here = s.angle / (2 * Math.PI) * n;
      for (var i = 0; i < n; i++) {
        var d = Math.abs(((i + 0.5 - here + n * 1.5) % n) - n / 2);
        worn[i] = Math.min(1, Math.max(0, (worn[i] || 0) - dt * 0.09) + (d < 1.3 ? dt * 5 * pace : 0));
      }
      ring(s.centre, [-s.axis[0], -s.axis[1], -s.axis[2]], s.side, s.R, 0.025, 24, function (i) { return worn[i] || 0; });
      glint(s.touch, pace, 8);
    },
    dome: function (s, dt) {
      var c = P(DOME_C), rim = circle(DOME_C, [0, 0, 1], DOME, 60).map(P), shell = rim.slice(), i, j, l;
      for (i = 1; i < 9; i++) shell = shell.concat(circle([DOME_C[0], DOME_C[1], DOME * Math.sin(i * 0.174)], [0, 0, 1], DOME * Math.cos(i * 0.174), 40).map(P));
      var eye = unit([sy * cp, -cyaw * cp, sp]);
      function front(p) { return dot(sub(p, DOME_C), eye) > 0; }
      function seg(pts, style, w) { for (var k = 1; k < pts.length; k++) if (front(pts[k]) && front(pts[k - 1])) stroke([P(pts[k - 1]), P(pts[k])], style, w); }
      var trail = worn; s.spots.forEach(function (p, k) { trail.push({ k: k, p: p.p, t: clock }); });
      while (trail.length && clock - trail[0].t > 9) trail.shift();
      put(c[2] + 0.05, function () {
        path(hull(shell), true); g.fillStyle = NIGHT; g.fill(); g.strokeStyle = steel(0.65); g.lineWidth = 1; g.stroke();
        for (i = 1; i < 5; i++) { l = circle([DOME_C[0], DOME_C[1], DOME * Math.sin(i * 0.314)], [0, 0, 1], DOME * Math.cos(i * 0.314), 48); l.push(l[0]); seg(l, steel(0.2), 1); }
        for (i = 0; i < 12; i++) { l = []; for (j = 0; j <= 12; j++) l.push(domePoint(i * Math.PI / 6, j * Math.PI / 24).p); seg(l, steel(0.2), 1); }
        [0, 1].forEach(function (k) {
          var t = trail.filter(function (o) { return o.k === k; });
          for (var n = 1; n < t.length; n++) if (front(t[n].p)) { var a = 1 - (clock - t[n].t) / 9; stroke([P(t[n - 1].p), P(t[n].p)], gold(0.85 * a), 1 + 2.2 * a); }
        });
      });
    }
  };

  /* The scenes follow one another, ten seconds each, with a short fade between them */
  var ORDER = Object.keys(scenes), TURN = 10, FADE = 0.7, turnTime = 0, held = false;
  /* Visitors can choose a scene: it then stays until its button is pressed again */
  var LABELS = { thread: 'Polishing a ring along a thread', bob: 'Polishing a ring with a rotary tool', dome: 'Polishing a curved surface with both arms' };
  var bar = document.createElement('div'), buttons = {};
  bar.className = 'arms-pick'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Choose an animation');
  ORDER.forEach(function (n, i) {
    var b = buttons[n] = document.createElement('button');
    b.type = 'button'; b.textContent = 'ABC'[i]; b.title = LABELS[n]; b.setAttribute('aria-label', 'ABC'[i] + ': ' + LABELS[n]);
    b.addEventListener('click', function () {
      if (n === name) held = !held; else { held = true; pick(n); }
      turnTime = Math.min(FADE, turnTime); cv.style.opacity = 1; mark(); draw(0);
    });
    bar.appendChild(b);
  });
  root.appendChild(bar);
  function mark() {
    ORDER.forEach(function (n) { buttons[n].setAttribute('aria-pressed', n === name); buttons[n].classList.toggle('is-held', held && n === name); });
  }
  function pick(n) {
    name = n; scene = scenes[name]; mark(); worn = []; threadLine = null;
    var s = scene.at(u, scene.roll), s0 = scene.at(0, scene.roll);
    q = scene.seed.map(function (v, i) { var a = v.slice(); ik(scene.bases[i], a, s0.goals[i], scene.len[i], 40); return a; });
    for (var k = 1; k <= 40; k++) { s = scene.at(u * k / 40, scene.roll); q.forEach(function (a, i) { ik(scene.bases[i], a, s.goals[i], scene.len[i], 6); }); }
    if (name === 'bob') for (k = 0; k < 24; k++) worn[k] = k < 5 ? 0.7 : 0;
  }
  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var wide = W > 820, room = wide ? W * 0.545 : W * 0.96;
    S = Math.min(room / 2.02, H / 1.12); cx = wide ? W * 0.97 - S * 0.98 : W / 2; cy = H * (wide ? 0.47 : 0.5);
  }
  function near(p, a, b) {
    var x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y)));
    return Math.hypot(p[0] - a[0] - k * x, p[1] - a[1] - k * y);
  }
  function draw(dt) {
    var yaw = scene.view + 0.1 * Math.sin(clock * 0.13); sy = Math.sin(yaw); cyaw = Math.cos(yaw);
    var s = scene.at(u, scene.roll); items = [];
    /* The arms slow to a halt as the pointer comes close to the work */
    var want = 1;
    if (pointer) { var w = P(s.touch || DOME_C); want = Math.max(0, Math.min(1, (Math.hypot(pointer[0] - w[0], pointer[1] - w[1]) / S - 0.16) / 0.3)); }
    pace += (want - pace) * Math.min(1, dt * 5);
    if (pointer && threadLine && Math.min(near(pointer, threadLine[0], threadLine[1]), near(pointer, threadLine[1], threadLine[2])) < 9) pluck = 1;
    pluck *= Math.exp(-dt * 2.4);
    g.clearRect(0, 0, W, H); g.lineJoin = 'round';
    table();
    q.forEach(function (a, i) { ik(scene.bases[i], a, s.goals[i], scene.len[i], 5); arm(scene.bases[i], a, scene.tools[i]); });
    draws[name](s, dt);
    items.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (o) { o[1](); });
  }
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    clock += dt; u = (u + dt * 0.42 * pace) % (2 * Math.PI);
    if (!held || turnTime < FADE) turnTime += dt;
    if (turnTime >= TURN) { turnTime = 0; pick(ORDER[(ORDER.indexOf(name) + 1) % ORDER.length]); }
    cv.style.opacity = Math.min(1, turnTime / FADE, (TURN - turnTime) / FADE);
    draw(dt); if (visible && !still) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  ['pointermove', 'pointerdown'].forEach(function (n) {
    root.addEventListener(n, function (e) { var b = cv.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; });
  });
  ['pointerleave', 'pointercancel'].forEach(function (n) { root.addEventListener(n, function () { pointer = null; }); });
  window.addEventListener('resize', function () { size(); draw(0); });
  size(); pick(ORDER[0]); draw(0);
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible && !still) kick(); }).observe(root);
})();
