// Lecteur autonome des présentations exportées en HTML (aucune dépendance).
// Reprend la caméra de l'app : cadrage, vol avec recul, dévoilement élément par élément.
(function () {
  var data = JSON.parse(document.getElementById('ms-data').textContent);
  var stage = document.getElementById('ms-stage');
  var world = document.getElementById('ms-world');
  var notesEl = document.getElementById('ms-notes');
  var counter = document.getElementById('ms-n');
  var bar = document.getElementById('ms-bar');
  var black = document.getElementById('ms-black');
  var frames = data.frames;
  var path = data.path;
  var pos = { i: 0, step: 0, detour: null };
  var history = [];
  var overview = false;
  var cam = null;
  var raf = 0;
  var W = 0;
  var H = 0;

  function camFor(f) {
    var pad = f.invisible ? 0.94 : 1;
    var z = Math.min((W * pad) / f.w, (H * pad) / f.h) * (f.round ? 0.92 : 1);
    return { cx: f.cx, cy: f.cy, z: z, rot: -f.rot };
  }
  function camAll() {
    var b = data.bounds;
    var z = Math.min((W * 0.9) / Math.max(1, b.w), (H * 0.9) / Math.max(1, b.h));
    return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, z: z, rot: 0 };
  }
  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function angleLerp(a, b, t) {
    var d = ((((b - a) % 360) + 540) % 360) - 180;
    return a + d * t;
  }
  function flight(a, b) {
    var dist = Math.hypot(b.cx - a.cx, b.cy - a.cy);
    var zBoth = Math.min(W / Math.max(1, dist + (W / Math.min(a.z, b.z)) * 0.6), H / Math.max(1, dist * 0.6 + (H / Math.min(a.z, b.z)) * 0.6));
    var la = Math.log(a.z);
    var lb = Math.log(b.z);
    var bump = Math.max(0, Math.min(la, lb) - Math.log(Math.max(1e-4, zBoth)));
    var span = Math.abs(la - lb) + bump * 2 + (dist * Math.min(a.z, b.z)) / Math.max(W, H);
    var duration = Math.min(2200, Math.max(650, 520 + span * 320));
    return {
      duration: duration,
      at: function (t0) {
        var t = ease(Math.max(0, Math.min(1, t0)));
        var z = Math.exp(la + (lb - la) * t - bump * 4 * t * (1 - t));
        var wa = 1 / a.z;
        var wb = 1 / b.z;
        var k = Math.abs(wb - wa) > 1e-9 && bump === 0 ? Math.max(0, Math.min(1, (1 / z - wa) / (wb - wa))) : t;
        if (!isFinite(k)) k = t;
        return { cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, z: z, rot: angleLerp(a.rot, b.rot, t) };
      },
    };
  }
  function apply(c) {
    cam = c;
    world.style.transform = 'translate(' + W / 2 + 'px,' + H / 2 + 'px) rotate(' + c.rot + 'deg) scale(' + c.z + ') translate(' + -c.cx + 'px,' + -c.cy + 'px)';
  }
  function current() {
    return frames[pos.detour || path[pos.i]];
  }
  function reveal() {
    var f = current();
    document.querySelectorAll('.pv-frame').forEach(function (el) {
      var id = el.getAttribute('data-pframe');
      var on = !overview && f && id === f.id;
      el.classList.toggle('cur', on);
      var steps = frames[id] ? frames[id].steps : 0;
      if (!steps) return;
      el.querySelectorAll('[data-step]').forEach(function (u) {
        var n = Number(u.getAttribute('data-step'));
        var vis = !on ? false : n < pos.step;
        u.classList.toggle('in', vis);
        u.classList.toggle('out', !vis);
      });
    });
  }
  function fly() {
    var f = current();
    var target = overview ? camAll() : f ? camFor(f) : null;
    if (!target) return;
    cancelAnimationFrame(raf);
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var tr = (f && f.transition) || 'auto';
    if (!cam || reduce || (!overview && (tr === 'none' || tr === 'fade'))) {
      if (cam && !overview && tr === 'fade') {
        black.className = 'fade';
        setTimeout(function () {
          black.className = '';
        }, 480);
      }
      apply(target);
      return;
    }
    var fl = flight(cam, target);
    var dur = tr === 'slide' && !overview ? Math.min(700, fl.duration) : fl.duration;
    var t0 = performance.now();
    var tick = function (now) {
      var t = (now - t0) / dur;
      apply(fl.at(t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function render(move) {
    var f = current();
    reveal();
    counter.textContent = pos.i + 1 + ' / ' + path.length;
    notesEl.textContent = (f && f.notes) || '';
    if (move !== false) fly();
  }
  function goTo(i, atEnd) {
    if (i < 0 || i >= path.length) return;
    var f = frames[path[i]];
    pos = { i: i, step: atEnd && f ? f.steps : 0, detour: null };
    overview = false;
    render();
  }
  function next() {
    if (black.className === 'on') return (black.className = '');
    if (overview) {
      overview = false;
      return render();
    }
    var f = current();
    if (f && pos.step < f.steps) {
      pos.step++;
      return render(false);
    }
    if (pos.detour && history.length) {
      var back = history.pop();
      pos = { i: Math.min(back.i + 1, path.length - 1), step: 0, detour: null };
      return render();
    }
    goTo(pos.i + 1);
  }
  function prev() {
    if (black.className === 'on') return (black.className = '');
    if (pos.step > 0) {
      pos.step--;
      return render(false);
    }
    goTo(pos.i - 1, true);
  }
  function link(id) {
    if (!frames[id]) return;
    history.push({ i: pos.i, step: pos.step, detour: pos.detour });
    var i = path.indexOf(id);
    overview = false;
    pos = i >= 0 ? { i: i, step: 0, detour: null } : { i: pos.i, step: 0, detour: id };
    render();
  }
  function resize() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    cam = null;
    render();
  }

  document.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') (e.preventDefault(), next());
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') (e.preventDefault(), prev());
    else if (k === 'Backspace' && history.length) (e.preventDefault(), (pos = history.pop()), (overview = false), render());
    else if (k === 'Home') goTo(0);
    else if (k === 'End') goTo(path.length - 1);
    else if (k === 'o' || k === 'O') ((overview = !overview), render());
    else if (k === 'n' || k === 'N') document.body.classList.toggle('ms-show-notes');
    else if (k === 'b' || k === 'B' || k === '.') black.className = black.className === 'on' ? '' : 'on';
    else if (k === 'f' || k === 'F') toggleFs();
    else if (k === 'Escape' && overview) ((overview = false), render());
  });
  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  }
  stage.addEventListener('click', function (e) {
    var t = e.target;
    var l = t.closest('[data-link]');
    if (l && l.getAttribute('data-link')) return link(l.getAttribute('data-link'));
    if (t.closest('a, button, iframe, video')) return;
    if (overview) {
      var el = t.closest('[data-pframe]');
      var id = el && el.getAttribute('data-pframe');
      if (id) {
        var i = path.indexOf(id);
        if (i >= 0) {
          history.push({ i: pos.i, step: pos.step, detour: pos.detour });
          goTo(i);
        } else link(id);
      }
      return;
    }
    next();
  });
  var touch = null;
  stage.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    touch = t ? { x: t.clientX, y: t.clientY } : null;
  });
  stage.addEventListener('touchend', function (e) {
    var t = e.changedTouches[0];
    if (!touch || !t) return;
    var dx = t.clientX - touch.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - touch.y)) {
      e.preventDefault();
      if (dx < 0) next();
      else prev();
    }
    touch = null;
  });
  document.getElementById('ms-prev').onclick = prev;
  document.getElementById('ms-next').onclick = next;
  document.getElementById('ms-ov').onclick = function () {
    overview = !overview;
    render();
  };
  document.getElementById('ms-notes-btn').onclick = function () {
    document.body.classList.toggle('ms-show-notes');
  };
  document.getElementById('ms-fs').onclick = toggleFs;
  var hide = 0;
  function poke() {
    bar.classList.remove('hide');
    clearTimeout(hide);
    hide = setTimeout(function () {
      bar.classList.add('hide');
    }, 3000);
  }
  document.addEventListener('mousemove', poke);
  document.addEventListener('touchstart', poke);
  window.addEventListener('resize', resize);
  var start = Number((location.hash.match(/^#(\d+)$/) || [])[1] || 1) - 1;
  pos.i = Math.max(0, Math.min(path.length - 1, start));
  resize();
  poke();
  window.__ms = { next: next, prev: prev, state: function () { return { i: pos.i, step: pos.step, overview: overview }; } };
})();
