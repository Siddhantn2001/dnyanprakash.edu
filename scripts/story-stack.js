/* =========================================================================
   STORY FRAME — one fixed window per section with the photographs
   travelling upward behind it. Built from window.DP_STORY_STACKS.

   ONE MECHANISM AT EVERY WIDTH, 320 up. There is no carousel and no
   breakpoint switch: the same pinned frame and the same scroll-linked track
   run on a phone and on a desktop. Only the arrangement differs — side by
   side when there is room, stacked when there is not.

     section
       .story-scroll     tall; its height IS the scroll distance
         .story-pin      position: sticky — nothing inside it moves
           .story-text     .story-head  eyebrow + headline
                           .story-body  paragraph + Read More
           .story-media    .story-frame  fixed window, clips
                             .story-track  the photographs, translated here

   WHY THE BODY COPY LEAVES THE PIN ON NARROW SCREENS
   A pinned area only works if it fits the viewport. Measured, the text
   column runs 636-802px on phones — at 320x640 the paragraph alone is
   taller than the screen — so pinning all of it plus a frame is not
   geometrically possible. Below the side-by-side width the paragraph and
   its link are therefore moved out of the pin, to just after the scroll
   container, and the heading stays pinned above the frame. The reader gets
   headline, then the filmstrip, then the prose.

   SCROLL-DRIVEN WHERE THE BROWSER CAN, SCRIPT WHERE IT CANNOT
   A script that moves the track from scroll events runs a frame or more
   behind the page on a phone, where scrolling happens on its own thread:
   the photographs stutter against the page like low-frame-rate video.
   Where the browser supports scroll-driven animations (Safari 26+, current
   Chrome), the track is a CSS animation on a view timeline of
   .story-scroll, so the browser moves it in step with the scroll. This
   script then only measures: it publishes the inset, the range and the
   distance (cache()). Older browsers keep the original path: one passive
   scroll listener, rAF-throttled, writing a single transform.
   ========================================================================= */
(function () {
  'use strict';

  var DIR = 'images/story/';
  var STACK_AT = 1024;         // at or below this the layout stacks and the body moves out
  var mounts = document.querySelectorAll('[data-story-stack]');
  if (!mounts.length) return;

  var data = window.DP_STORY_STACKS;
  if (!data) {
    console.warn('[story-frame] window.DP_STORY_STACKS missing — is scripts/story-stacks.js loaded first?');
    return;
  }

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SCROLL_DRIVEN = !reduceMotion && !!(window.CSS && CSS.supports &&
    CSS.supports('view-timeline-name', '--story') &&
    CSS.supports('animation-range', 'exit-crossing 0px exit-crossing 1px'));

  function picture(photo, index, stackIndex) {
    var stem = DIR + photo.base;
    var fig = document.createElement('figure');
    fig.className = 'story-slide';

    var pic = document.createElement('picture');

    /* Width descriptors, not 1x/2x: the frame is 375px wide on a phone and
       548px on desktop, so density descriptors made every slide fetch the
       full @2x original regardless. DP_STORY_WIDTHS lists the variants the
       pipeline actually produced for this slot. */
    var WS = (window.DP_STORY_WIDTHS || {})[photo.base] || [];
    var SIZES = '(max-width: 1024px) 100vw, 548px';
    var set = function (ext) {
      return WS.length
        ? WS.map(function (w) { return stem + '-' + w + ext + ' ' + w + 'w'; }).join(', ')
        : stem + ext;
    };

    var avif = document.createElement('source');
    avif.type = 'image/avif';
    avif.sizes = SIZES;
    avif.srcset = set('.avif');
    pic.appendChild(avif);

    var src = document.createElement('source');
    src.type = 'image/webp';
    src.sizes = SIZES;
    src.srcset = set('.webp');
    pic.appendChild(src);

    var img = document.createElement('img');
    img.src = WS.length ? stem + '-' + WS[WS.length - 1] + '.jpg' : stem + '.jpg';
    img.sizes = SIZES;
    img.srcset = set('.jpg');
    img.alt = photo.alt || '';
    img.decoding = 'async';
    /* Only the FIRST slide of the FIRST stack on the page is near the fold.
       The other stacks sit thousands of pixels down, so their first slide is
       lazy too -- eagerly fetching all three cost about half a megabyte on
       the initial load for images nobody has scrolled to yet. */
    img.loading = 'lazy';   /* every story sits below the fold (hotfix 2026-10-29) */
    if (photo.w && photo.h) { img.width = photo.w; img.height = photo.h; }
    /* Optional focal point: cover crops around the centre, which is wrong
       when the subject sits at one edge. */
    if (photo.pos) img.style.objectPosition = photo.pos;
    pic.appendChild(img);

    fig.appendChild(pic);
    return fig;
  }

  var tracks = [];
  Array.prototype.forEach.call(mounts, function (mount, stackIndex) {
    var key = mount.getAttribute('data-story-stack');
    var list = data[key];
    if (!list || !list.length) { console.warn('[story-frame] no slots for "' + key + '"'); return; }

    var frame = document.createElement('div');
    frame.className = 'story-frame';
    var track = document.createElement('div');
    track.className = 'story-track';
    list.forEach(function (p, i) { track.appendChild(picture(p, i, stackIndex)); });
    frame.appendChild(track);

    mount.textContent = '';
    mount.appendChild(frame);

    /* Stacked: where am I, 1 / 5. */
    var count = document.createElement('div');
    count.className = 'story-count';
    count.setAttribute('aria-hidden', 'true');
    count.textContent = '1 / ' + list.length;
    mount.appendChild(count);

    var scroll = mount.closest('[data-story-scroll]');
    if (!scroll) return;
    /* Pace is per image, not per section: a section with six photographs gets
       one more image's worth of scroll rather than racing through them. */
    scroll.style.setProperty('--slides', list.length);

    /* Where the paragraph goes when the layout stacks. */
    var body = scroll.querySelector('.story-body');
    var tail = document.createElement('div');
    tail.className = 'container-main story-tail';
    scroll.parentNode.insertBefore(tail, scroll.nextSibling);

    tracks.push({ scroll: scroll, frame: frame, track: track, body: body, tail: tail,
                  home: body ? body.parentNode : null, count: count,
                  n: list.length, idx: -1 });
  });

  if (!tracks.length) return;

  /* ---------- layout: body copy in or out of the pin ---------- */
  var stacked = null;
  function layout() {
    var now = window.innerWidth <= STACK_AT;   // inclusive: the CSS uses max-width: 1024px
    if (now === stacked) return;
    stacked = now;
    tracks.forEach(function (t) {
      if (!t.body) return;
      if (now) t.tail.appendChild(t.body);
      else t.home.appendChild(t.body);
    });
  }

  /* ---------- scroll driver ----------
     STRICTLY SEPARATED READ AND WRITE PHASES. The old loop read
     getBoundingClientRect, offsetHeight, scrollHeight and clientHeight for
     every track and wrote a transform in the same pass — read, write, read,
     write, three times over, which forces a synchronous layout on each read
     and is exactly what made the track trail the scroll.

     Now every measurement is cached in cache(), which runs on resize, on
     load and whenever a ResizeObserver reports the layout actually moved
     (lazy photographs settling shift the sections). The per-frame path reads
     nothing from layout — only window.scrollY, which is a scroll offset
     rather than a geometry query — and writes one transform per track. */
  var ticking = false, vh = window.innerHeight;

  function cache() {
    vh = window.innerHeight;
    var y = window.scrollY;
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      var pin = t.frame.closest('.story-pin');
      t.pinTop = parseFloat(getComputedStyle(pin).top) || 0;
      t.pinH   = pin.offsetHeight;
      t.top    = t.scroll.getBoundingClientRect().top + y;   // document space
      t.h      = t.scroll.offsetHeight;
      t.max    = t.track.scrollHeight - t.frame.clientHeight;
      /* Stacked, the pin holds for exactly h - pinH: the scroll height is
         set from that below. Side by side keeps its original pacing. */
      t.travel = t.h - t.pinH - (stacked ? 0 : t.pinTop);
      t.last   = null;                                        // force a rewrite

      if (stacked) {
        /* Stepped: one stop per photograph, the track jumps between them. */
        if (t.sda) { t.scroll.classList.remove('is-sda'); t.sda = false; }
        t.track.style.animationRange = '';
        t.idx = -1;
      } else if (SCROLL_DRIVEN) {
        /* The timeline's top edge is moved down to where the pin holds, so
           exit-crossing 0 is the moment the pin sticks, whatever the
           viewport height (which a phone's toolbars keep changing). */
        t.scroll.style.setProperty('view-timeline-inset', t.pinTop + 'px 0px');
        t.track.style.setProperty('--story-max', -t.max + 'px');
        t.track.style.setProperty('animation-range',
          'exit-crossing 0px exit-crossing ' + Math.max(1, Math.round(t.travel)) + 'px');
        if (!t.sda) { t.track.style.transform = ''; t.scroll.classList.add('is-sda'); t.sda = true; }
      }
    }
  }

  function update() {
    ticking = false;
    var y = window.scrollY;
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.travel <= 0 || t.max <= 0) continue;
      var top = t.top - y;                 // what getBoundingClientRect would say
      var bottom = top + t.h;

      /* Fetch and decode a section's photographs as it approaches. A slide
         clipped by the frame never counts as near the viewport, so lazy
         loading alone would start each photo as it slid into view and
         decode it mid-scroll: a visible hitch. */
      if (!t.eager && top < vh * 2.5 && bottom > -vh) {
        Array.prototype.forEach.call(t.track.querySelectorAll('img'), function (img) {
          img.loading = 'eager';
          if (img.decode) img.decode().catch(function () {});
        });
        t.eager = true;
      }
      if (stacked) {
        /* Stepped: whole photographs only. */
        var q = (t.pinTop - top) / t.travel;
        q = q < 0 ? 0 : (q > 1 ? 1 : q);
        var idx = Math.round(q * (t.n - 1));
        if (idx !== t.idx) {
          t.idx = idx;
          t.track.style.transform = 'translate3d(0,' + (-(idx * t.max / (t.n - 1))).toFixed(2) + 'px,0)';
          t.count.textContent = (idx + 1) + ' / ' + t.n;
        }
        continue;
      }
      if (SCROLL_DRIVEN) continue;          // the browser moves the track

      if (bottom < -vh || top > vh * 2) {
        if (t.lifted) { t.track.style.willChange = 'auto'; t.lifted = false; }
        continue;
      }
      if (!t.lifted) { t.track.style.willChange = 'transform'; t.lifted = true; }

      var p = (t.pinTop - top) / t.travel;
      p = p < 0 ? 0 : (p > 1 ? 1 : p);

      var ny = -(p * t.max);
      if (ny !== t.last) {
        t.track.style.transform = 'translate3d(0,' + ny.toFixed(2) + 'px,0)';
        t.last = ny;
      }
    }
  }

  /* ---------- stacked: one photograph per swipe ----------
     While a section is held, a swipe anywhere on the screen does not scroll
     the page; it becomes one smooth scroll to the next (or previous)
     photograph's position. At the last photograph a downward swipe, and at
     the first an upward one, is left alone, so the page carries on.

     The decision is made on the FIRST touchmove of the gesture: once a
     phone has started scrolling natively, cancelling later moves does
     nothing. Momentum from a swipe made outside the section (the page
     coasting in from above or below) is caught where it crosses the
     section's first or last stop and parked there. */
  var touching = false, animating = false, animTimer = 0, lastY = window.scrollY, releasedAt = 0;
  var gate = null;

  /* Whole pixels, and always inside the held range: a stop half a pixel
     before the pin sticks shifts the frame by that half pixel. */
  function stopY(t, k) {
    var v = t.top - t.pinTop + k * t.travel / (t.n - 1);
    return k === 0 ? Math.ceil(v) : (k === t.n - 1 ? Math.floor(v) : Math.round(v));
  }
  function heldTrack(y) {
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.n > 1 && t.travel > 0 && y >= stopY(t, 0) - 2 && y <= stopY(t, t.n - 1) + 2) return t;
    }
    return null;
  }
  /* INSTANT, never smooth. While a section is held nothing on screen but
     the photograph depends on the exact scroll position, so a jump is
     invisible; a smooth page scroll under the sticky pin made the frame
     shudder on iPhones, which reposition sticky elements a frame late
     during a scripted scroll. The photograph's own 450ms transition is the
     only motion. 'instant' also overrides html { scroll-behavior: smooth }. */
  function jump(y) {
    try { window.scrollTo({ top: y, left: 0, behavior: 'instant' }); }
    catch (e) { window.scrollTo(0, y); }
  }
  function goTo(y) {
    animating = true;
    clearTimeout(animTimer);
    jump(Math.round(y));
    animTimer = setTimeout(function () { animating = false; }, 200);
  }

  function onTouchStart(e) {
    touching = true;
    gate = null;
    if (!stacked || e.touches.length !== 1) return;
    var t = heldTrack(window.scrollY);
    if (!t) return;
    gate = { t: t, y0: e.touches[0].clientY, decided: false, block: false, stepped: false, dir: 0, idx: 0 };
  }
  function onTouchMove(e) {
    var g = gate;
    if (!g) return;
    var dy = g.y0 - e.touches[0].clientY;          // positive: scrolling down
    if (!g.decided) {
      if (dy === 0) return;
      g.decided = true;
      g.dir = dy > 0 ? 1 : -1;
      var t = g.t, step = t.travel / (t.n - 1);
      g.idx = Math.max(0, Math.min(t.n - 1, Math.round((window.scrollY - stopY(t, 0)) / step)));
      g.block = !(g.dir > 0 && g.idx >= t.n - 1) && !(g.dir < 0 && g.idx <= 0);
    }
    if (!g.block) return;
    if (e.cancelable) e.preventDefault();
    if (!g.stepped && Math.abs(dy) > 24) {
      g.stepped = true;
      goTo(stopY(g.t, g.idx + g.dir));
    }
  }
  function onTouchEnd() {
    touching = false;
    releasedAt = Date.now();
    gate = null;
  }

  /* Momentum (finger lifted, no step animating) stops at the first
     photograph position it crosses, in either direction: coasting in from
     outside a section, or carrying on after a swipe that began above it. */
  /* scrollTo alone does not end a fling in Chrome: it carries on from the
     new position. Taking the page's scrollability away for a moment does,
     on every engine; the sticky pin is unaffected (the viewport is still
     the scroller). */
  var parking = 0;
  function park(y) {
    var root = document.documentElement;
    root.style.overflowY = 'hidden';
    jump(y);
    clearTimeout(parking);
    parking = setTimeout(function () {
      root.style.overflowY = '';
      jump(y);
      lastY = y;
    }, 80);
  }

  function catchEntry(y) {
    /* Only momentum: the few seconds after a finger leaves the screen. A
       link to an anchor, the back button restoring a position, or any other
       programmatic jump is never caught. */
    if (!stacked || touching || animating || Date.now() - releasedAt > 2500) { lastY = y; return; }
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      if (t.n < 2 || t.travel <= 0) continue;
      for (var k = 0; k < t.n; k++) {
        var s = stopY(t, k);
        if ((lastY < s - 2 && y > s + 2) || (lastY > s + 2 && y < s - 2)) {
          y = Math.round(s);
          park(y);
          lastY = y;
          return;
        }
      }
    }
    lastY = y;
  }

  function onScroll() {
    catchEntry(window.scrollY);
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }

  /* The phone header is sticky and covers the top of the screen; on wider
     screens it scrolls away. */
  function headerRoom() {
    var h = document.querySelector('.site-header');
    if (!h) return 0;
    var pos = getComputedStyle(h).position;
    return (pos === 'sticky' || pos === 'fixed') ? h.offsetHeight : 0;
  }

  function measure() {
    layout();
    for (var i = 0; i < tracks.length; i++) {
      var pin = tracks[i].frame.closest('.story-pin');
      var head = pin.querySelector('.story-head');
      if (head) pin.style.setProperty('--story-head', head.offsetHeight + 'px');

      /* Scroll distance in terms of the frame itself, so the pace is the same
         proportionally everywhere: roughly nine tenths of a frame of scroll
         per photograph. A hardcoded figure would be right on a desktop and
         absurd on a phone, where the frame is less than two thirds the size. */
      var fh = tracks[i].frame.offsetHeight;
      var n = tracks[i].track.children.length;
      if (stacked) {
        /* Centre the pin in the room left below the sticky header, and give
           the section the pin's own height plus the photographs' travel, so
           nothing pinned waits on an empty screen. */
        var room = headerRoom();
        pin.style.top = '';
        var pinH = pin.offsetHeight;
        pin.style.top = Math.round(room + Math.max(12, (window.innerHeight - room - pinH) / 2)) + 'px';
        if (fh > 0 && n > 1) tracks[i].scroll.style.height = Math.round(pinH + (n - 1) * fh * 0.91) + 'px';
      } else {
        pin.style.top = '';
        if (fh > 0 && n > 1) {
          tracks[i].scroll.style.height = Math.round(fh + (n - 1) * fh * 0.91) + 'px';
        }
      }
    }
    cache();
    if (!reduceMotion) update();
  }

  /* Reduced motion: lay the sections out, park every track at the first
     photograph, and never attach a scroll listener. No scroll-linked
     translation of any kind. */
  if (reduceMotion) { measure(); return; }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  /* A phone's address bar resizes the viewport by 50-100px as it hides and
     shows; re-centring a held pin then would make it jump mid-scroll. */
  var lastW = window.innerWidth, lastH = window.innerHeight;
  window.addEventListener('resize', function () {
    if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 160) return;
    lastW = window.innerWidth; lastH = window.innerHeight;
    measure();
  });
  window.addEventListener('orientationchange', measure);
  window.addEventListener('load', measure);

  /* The cache is only safe while the layout holds still. A lazy photograph
     settling moves every section below it, so watch for that and re-read —
     coalesced into one rAF so a burst of images costs a single pass. */
  if (window.ResizeObserver) {
    var pending = false;
    var ro = new ResizeObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; cache(); if (!reduceMotion) update(); });
    });
    ro.observe(document.documentElement);
    tracks.forEach(function (t) { ro.observe(t.scroll); });
  }

  measure();
})();
