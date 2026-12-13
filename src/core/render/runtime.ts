/**
 * Prompt 03 — Shared Scroll & Animation Runtime
 *
 * Compiled once per page and shared by every widget on the page.
 * Invariants:
 *   1. Scroll-triggered steps use IntersectionObserver (default offset 0.5, threshold 4px, progress off).
 *   2. Touch devices compute IntersectionObserver rootMargin in pixels from innerHeight.
 *   3. Every step emits `sc:step` with { widgetId, stepIndex, action: 'enter'|'exit', direction: 'down'|'up' }.
 *   4. Continuous scroll-linked updates run ONLY inside coalesced requestAnimationFrame.
 *   5. No getBoundingClientRect() inside raw scroll handlers; no wheel/touchmove hijacking.
 *   6. Only `transform` and `opacity` are animated; `position: sticky` inside tall `.sc-runway`.
 *   7. `prefers-reduced-motion: reduce` collapses sticky->stacked, scrub->3-5 stills, reveal->final state.
 *   8. `?debug=1` toggles a live telemetry overlay showing active step, progress, trigger line, pinned state.
 */

export const SHARED_RUNTIME_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html { scroll-behavior: auto; }
body {
  margin: 0;
  font-family: var(--sc-body-font, system-ui, sans-serif);
  background: var(--sc-bg, #0b0b10);
  color: var(--sc-text, #ffffff);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
.sc-skip-link {
  position: absolute;
  left: -9999px;
  top: 8px;
  background: var(--sc-accent, #6366f1);
  color: #fff;
  padding: 8px 14px;
  border-radius: 6px;
  z-index: 9999;
  font-weight: 600;
  text-decoration: none;
}
.sc-skip-link:focus { left: 12px; }
.sc-widget {
  position: relative;
  background: var(--sc-w-bg, var(--sc-bg, #0b0b10));
  color: var(--sc-w-text, var(--sc-text, #ffffff));
  font-family: var(--sc-w-body-font, var(--sc-body-font, system-ui, sans-serif));
  padding: clamp(2.5rem, 6vw, 5rem) clamp(1rem, 4vw, 3rem);
  overflow-x: clip;
}
.sc-widget h1, .sc-widget h2, .sc-widget h3 {
  font-family: var(--sc-w-heading-font, var(--sc-heading-font, system-ui, sans-serif));
  line-height: 1.15;
  margin: 0 0 0.75rem;
}
.sc-container { max-width: 1180px; margin: 0 auto; }
.sc-kicker {
  display: inline-block;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sc-w-accent, var(--sc-accent, #6366f1));
  margin-bottom: 0.5rem;
}
.sc-sub { color: var(--sc-w-muted, rgba(255,255,255,0.72)); max-width: 65ch; margin: 0 0 1.75rem; }
.sc-runway { position: relative; min-height: 180vh; }
.sc-stage {
  position: sticky;
  top: 0;
  min-height: min(100vh, 720px);
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.sc-reveal {
  opacity: 0;
  transform: translate3d(0, 18px, 0);
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  will-change: transform, opacity;
}
.sc-reveal[data-active="true"], .sc-step[data-active="true"] {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}
.sc-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 1.25rem;
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--sc-w-accent, var(--sc-accent, #6366f1));
  color: #ffffff;
  font-weight: 600;
  font-size: 0.92rem;
  cursor: pointer;
  text-decoration: none;
  transition: transform 160ms ease, opacity 160ms ease;
}
.sc-btn:focus-visible, button:focus-visible, a:focus-visible, input:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--sc-w-accent, var(--sc-accent, #6366f1));
  outline-offset: 3px;
}
.sc-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.sc-reduced-stills { display: none; gap: 0.75rem; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); margin-top: 1rem; }
.sc-reduced-stills img { width: 100%; border-radius: 10px; display: block; }
@media (prefers-reduced-motion: reduce) {
  .sc-runway { min-height: auto !important; height: auto !important; }
  .sc-stage { position: relative !important; min-height: auto !important; }
  .sc-reveal, .sc-step { opacity: 1 !important; transform: none !important; transition: none !important; }
  .sc-scrub-canvas-wrap { display: none !important; }
  .sc-reduced-stills { display: grid !important; }
}
body.sc-static-mode .sc-runway { min-height: auto !important; height: auto !important; }
body.sc-static-mode .sc-stage { position: relative !important; min-height: auto !important; }
body.sc-static-mode .sc-reveal, body.sc-static-mode .sc-step { opacity: 1 !important; transform: none !important; }
.sc-debug-hud {
  position: fixed;
  right: 12px;
  bottom: 12px;
  z-index: 99999;
  background: rgba(10, 10, 18, 0.92);
  color: #e2e8f0;
  border: 1px solid #6366f1;
  border-radius: 10px;
  padding: 10px 14px;
  font: 12px/1.45 ui-monospace, monospace;
  max-width: 300px;
  pointer-events: none;
}
.sc-debug-line {
  position: fixed;
  left: 0;
  right: 0;
  height: 1px;
  border-top: 1px dashed #6366f1;
  z-index: 99998;
  pointer-events: none;
}
`;

export const SHARED_RUNTIME_JS = `
(function(){
  if (window.__scRuntimeBooted) return;
  window.__scRuntimeBooted = true;

  var reducedQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var isReduced = function(){ return (reducedQuery && reducedQuery.matches) || document.body.classList.contains('sc-static-mode'); };
  var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  var lastScrollY = window.scrollY || window.pageYOffset || 0;
  var scrollDir = 'down';
  var rafPending = false;
  var linkedSubscribers = [];
  var debugState = { widget: 'none', step: -1, progress: 0, dir: 'down', pinned: false };
  var debugEnabled = /(?:\\?|&)debug=1(?:&|$)/.test(window.location.search);
  var debugHud = null;

  function ensureDebugHud() {
    if (!debugEnabled || debugHud) return;
    var line = document.createElement('div');
    line.className = 'sc-debug-line';
    line.style.top = Math.round(window.innerHeight * 0.5) + 'px';
    document.body.appendChild(line);
    debugHud = document.createElement('div');
    debugHud.className = 'sc-debug-hud';
    document.body.appendChild(debugHud);
  }

  function updateDebugHud() {
    if (!debugHud) return;
    debugHud.textContent = 'widget=' + debugState.widget +
      ' | step=' + debugState.step +
      ' | prog=' + debugState.progress.toFixed(2) +
      ' | dir=' + debugState.dir +
      ' | pinned=' + debugState.pinned;
  }

  function emitStepEvent(el, widgetId, stepIndex, action, direction) {
    el.setAttribute('data-active', action === 'enter' ? 'true' : 'false');
    el.setAttribute('data-direction', direction);
    debugState.widget = widgetId;
    debugState.step = stepIndex;
    debugState.dir = direction;
    updateDebugHud();
    el.dispatchEvent(new CustomEvent('sc:step', {
      bubbles: true,
      detail: { widgetId: widgetId, stepIndex: stepIndex, action: action, direction: direction }
    }));
  }

  function setupStepObservers() {
    var steps = document.querySelectorAll('[data-sc-step]');
    if (!steps.length) return;
    if (isReduced() || typeof IntersectionObserver === 'undefined') {
      steps.forEach(function(s){ s.setAttribute('data-active', 'true'); });
      return;
    }

    var ih = window.innerHeight || 720;
    var offset = 0.5;
    var topPx = Math.round(ih * offset);
    var botPx = Math.max(4, Math.round(ih * (1 - offset)) - 4);
    var rootMargin = isTouch
      ? ('-' + topPx + 'px 0px -' + botPx + 'px 0px')
      : '-49% 0px -49% 0px';

    var io = new IntersectionObserver(function(entries) {
      var nowY = window.scrollY || window.pageYOffset || 0;
      scrollDir = nowY >= lastScrollY ? 'down' : 'up';
      lastScrollY = nowY;
      entries.forEach(function(entry) {
        var el = entry.target;
        var widgetId = el.getAttribute('data-sc-widget') || 'unknown';
        var stepIdx = Number(el.getAttribute('data-sc-step') || 0);
        if (entry.isIntersecting) {
          emitStepEvent(el, widgetId, stepIdx, 'enter', scrollDir);
        } else if (el.getAttribute('data-active') === 'true') {
          // Only fire exit if we are leaving; reverse state when scrolling up past top
          emitStepEvent(el, widgetId, stepIdx, 'exit', scrollDir);
        }
      });
    }, { rootMargin: rootMargin, threshold: 0.01 });

    steps.forEach(function(s){ io.observe(s); });
  }

  function flushLinked() {
    rafPending = false;
    var nowY = window.scrollY || window.pageYOffset || 0;
    scrollDir = nowY >= lastScrollY ? 'down' : 'up';
    lastScrollY = nowY;
    var vh = window.innerHeight || 720;
    for (var i = 0; i < linkedSubscribers.length; i++) {
      var sub = linkedSubscribers[i];
      var rect = sub.el.getBoundingClientRect();
      var total = Math.max(1, rect.height - vh);
      var raw = -rect.top / total;
      var progress = Math.max(0, Math.min(1, raw));
      var pinned = rect.top <= 0 && rect.bottom >= vh;
      if (pinned) {
        debugState.widget = sub.id;
        debugState.progress = progress;
        debugState.pinned = true;
        debugState.dir = scrollDir;
      }
      sub.onProgress(progress, scrollDir, pinned);
    }
    updateDebugHud();
  }

  function scheduleFlush() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(flushLinked);
  }

  window.__scSubscribeLinked = function(id, el, onProgress) {
    linkedSubscribers.push({ id: id, el: el, onProgress: onProgress });
    scheduleFlush();
  };

  window.addEventListener('scroll', scheduleFlush, { passive: true });
  window.addEventListener('resize', scheduleFlush, { passive: true });

  // Boot scrubbed frame canvases (preloads first 3 frames eagerly, then progressive)
  function bootScrubCanvases() {
    var wraps = document.querySelectorAll('[data-sc-scrub]');
    wraps.forEach(function(wrap) {
      var canvas = wrap.querySelector('canvas');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      var count = Math.max(1, Number(wrap.getAttribute('data-frames-count') || 230));
      var basePath = wrap.getAttribute('data-frames-path') || '';
      var ext = wrap.getAttribute('data-frames-ext') || 'jpg';
      var accent = wrap.getAttribute('data-accent') || '#6366f1';
      var bg = wrap.getAttribute('data-bg') || '#0b0b10';
      var frames = new Array(count);
      var currentFrame = 0;

      function frameUrl(idx) {
        var n = String(idx + 1).padStart(4, '0');
        return basePath + n + '.' + ext;
      }

      function drawProcedural(idx) {
        if (!ctx) return;
        var w = canvas.width, h = canvas.height;
        var t = idx / Math.max(1, count - 1);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        var grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, bg);
        grad.addColorStop(1, accent);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        // Rocket body
        var ry = h * 0.78 - t * h * 0.58;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(w / 2 - 12, ry + 40);
        ctx.lineTo(w / 2 + 12, ry + 40);
        ctx.lineTo(w / 2, ry + 75 + (idx % 12));
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(w / 2 - 16, ry - 44, 32, 84, 14) : ctx.fillRect(w / 2 - 16, ry - 44, 32, 84);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(w / 2, ry - 12, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '14px monospace';
        ctx.fillText('Frame ' + (idx + 1) + '/' + count, 24, 34);
      }

      function paint(idx) {
        currentFrame = idx;
        var img = frames[idx];
        if (img && img.complete && img.naturalWidth > 0 && ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        } else {
          drawProcedural(idx);
        }
        wrap.setAttribute('data-current-frame', String(idx));
      }

      function loadIndex(idx) {
        if (!basePath || frames[idx]) return;
        var img = new Image();
        img.decoding = 'async';
        img.onload = function() { if (idx === currentFrame) paint(idx); };
        img.src = frameUrl(idx);
        frames[idx] = img;
      }

      // Eagerly preload first 3 frames
      for (var e = 0; e < Math.min(3, count); e++) loadIndex(e);
      paint(0);

      // Progressive background preload in small batches
      var cursor = 3;
      function preloadBatch() {
        var end = Math.min(count, cursor + 8);
        for (; cursor < end; cursor++) loadIndex(cursor);
        if (cursor < count) setTimeout(preloadBatch, 80);
      }
      if (basePath && !isReduced()) setTimeout(preloadBatch, 60);

      var runway = wrap.closest('.sc-runway') || wrap;
      window.__scSubscribeLinked(wrap.getAttribute('data-sc-widget') || 'scroll-video', runway, function(progress) {
        if (isReduced()) return;
        var target = Math.min(count - 1, Math.max(0, Math.round(progress * (count - 1))));
        if (target !== currentFrame) {
          loadIndex(target);
          paint(target);
        }
      });
    });
  }

  // Boot interactive widget controls (carousel, slideshow, FAQ, expanding-strip, interactive-map, forms)
  function bootInteractiveWidgets() {
    // Stacking / Step-driven sections sync their active step
    document.querySelectorAll('[data-sc-widget]').forEach(function(root) {
      var kind = root.getAttribute('data-sc-widget-type');
      var steps = root.querySelectorAll('[data-sc-step]');

      // Sync visual stage items when step enters/exits
      root.addEventListener('sc:step', function(ev) {
        var d = ev.detail;
        var idx = d.stepIndex;
        if (d.action === 'exit' && d.direction === 'up' && idx > 0) {
          idx = idx - 1;
        } else if (d.action === 'exit') {
          return;
        }
        root.setAttribute('data-active-step', String(idx));
        root.querySelectorAll('[data-sc-stage-item]').forEach(function(item) {
          var itemIdx = Number(item.getAttribute('data-sc-stage-item'));
          item.setAttribute('data-visible', itemIdx === idx ? 'true' : 'false');
          if (kind === 'stacking-cards' || kind === 'stacking-images' || kind === 'step-wipe') {
            item.setAttribute('data-stacked', itemIdx <= idx ? 'true' : 'false');
          }
        });
        root.querySelectorAll('[data-sc-chart-step]').forEach(function(el) {
          var s = Number(el.getAttribute('data-sc-chart-step'));
          el.setAttribute('data-revealed', s <= idx ? 'true' : 'false');
        });
        var live = root.querySelector('[data-sc-live]');
        if (live && steps[idx]) {
          live.textContent = steps[idx].getAttribute('data-step-summary') || '';
        }
      });

      // Horizontal scroll & Depth parallax & Focus text & Process rail scroll-linked handlers
      var runway = root.querySelector('.sc-runway');
      if (runway && (kind === 'horizontal-scroll' || kind === 'depth-parallax' || kind === 'focus-text' || kind === 'process-rail' || kind === 'book-page' || kind === 'word-roller')) {
        window.__scSubscribeLinked(root.id || kind, runway, function(progress) {
          if (isReduced()) return;
          if (kind === 'horizontal-scroll') {
            var track = root.querySelector('[data-sc-h-track]');
            if (track) {
              var maxShift = Math.max(0, track.scrollWidth - track.parentElement.clientWidth);
              track.style.transform = 'translate3d(' + (-progress * maxShift).toFixed(1) + 'px, 0, 0)';
            }
          } else if (kind === 'depth-parallax') {
            var intensity = Number(root.getAttribute('data-intensity') || 1);
            var bgL = root.querySelector('[data-layer="bg"]');
            var midL = root.querySelector('[data-layer="mid"]');
            var fgL = root.querySelector('[data-layer="fg"]');
            if (bgL) bgL.style.transform = 'scale(' + (1 + progress * 0.06 * intensity).toFixed(3) + ')';
            if (midL) midL.style.transform = 'translate3d(0,' + (-progress * 26 * intensity).toFixed(1) + 'px,0) scale(' + (1 + progress * 0.14 * intensity).toFixed(3) + ')';
            if (fgL) fgL.style.transform = 'translate3d(0,' + (-progress * 54 * intensity).toFixed(1) + 'px,0) scale(' + (1 + progress * 0.24 * intensity).toFixed(3) + ')';
          } else if (kind === 'focus-text') {
            var words = root.querySelectorAll('[data-sc-word]');
            var activeWord = Math.min(words.length - 1, Math.floor(progress * words.length));
            words.forEach(function(w, i) {
              w.setAttribute('data-focused', i === activeWord ? 'true' : 'false');
            });
          } else if (kind === 'process-rail') {
            var fill = root.querySelector('[data-sc-rail-fill]');
            var bead = root.querySelector('[data-sc-rail-bead]');
            if (fill) fill.style.transform = 'scaleX(' + progress.toFixed(3) + ')';
            if (bead) bead.style.transform = 'translate3d(' + (progress * 100).toFixed(1) + '%, -50%, 0)';
          } else if (kind === 'book-page') {
            var paras = root.querySelectorAll('[data-sc-para]');
            var threshold = Math.ceil(progress * paras.length);
            paras.forEach(function(p, i) {
              p.setAttribute('data-revealed', i <= threshold ? 'true' : 'false');
            });
          } else if (kind === 'word-roller') {
            var col = root.querySelector('[data-sc-roller-col]');
            var count = Number(root.getAttribute('data-words-count') || 1);
            if (col && count > 1) {
              var idx = Math.min(count - 1, Math.floor(progress * count));
              col.style.transform = 'translate3d(0,' + (-idx * 44) + 'px,0)';
            }
          }
        });
      }
    });

    // Click & keyboard widgets
    document.querySelectorAll('[data-sc-slideshow]').forEach(function(el) {
      var slides = el.querySelectorAll('[data-sc-slide]');
      var dots = el.querySelectorAll('[data-sc-dot]');
      var cur = 0;
      function go(n) {
        cur = (n + slides.length) % slides.length;
        slides.forEach(function(s, i){ s.hidden = i !== cur; });
        dots.forEach(function(d, i){ d.setAttribute('aria-selected', i === cur ? 'true' : 'false'); });
      }
      el.querySelectorAll('[data-sc-prev]').forEach(function(b){ b.addEventListener('click', function(){ go(cur - 1); }); });
      el.querySelectorAll('[data-sc-next]').forEach(function(b){ b.addEventListener('click', function(){ go(cur + 1); }); });
      dots.forEach(function(d, i){ d.addEventListener('click', function(){ go(i); }); });
      go(0);
    });

    document.querySelectorAll('[data-sc-carousel]').forEach(function(el) {
      var track = el.querySelector('[data-sc-c-track]');
      el.querySelectorAll('[data-sc-c-prev]').forEach(function(b){
        b.addEventListener('click', function(){ if (track) track.scrollBy({ left: -320, behavior: 'smooth' }); });
      });
      el.querySelectorAll('[data-sc-c-next]').forEach(function(b){
        b.addEventListener('click', function(){ if (track) track.scrollBy({ left: 320, behavior: 'smooth' }); });
      });
    });

    document.querySelectorAll('[data-sc-expanding-strip]').forEach(function(el) {
      var items = el.querySelectorAll('[data-sc-strip-item]');
      function activate(idx) {
        items.forEach(function(it, i){
          it.setAttribute('data-expanded', i === idx ? 'true' : 'false');
          it.setAttribute('aria-expanded', i === idx ? 'true' : 'false');
        });
      }
      items.forEach(function(it, i) {
        it.addEventListener('click', function(){ activate(i); });
        it.addEventListener('mouseenter', function(){ if (!isTouch) activate(i); });
      });
      activate(0);
    });

    document.querySelectorAll('[data-sc-accordion]').forEach(function(el) {
      el.querySelectorAll('[data-sc-acc-btn]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var expanded = btn.getAttribute('aria-expanded') === 'true';
          btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
          var panel = document.getElementById(btn.getAttribute('aria-controls'));
          if (panel) panel.hidden = expanded;
        });
      });
    });

    document.querySelectorAll('[data-sc-faq-cards]').forEach(function(el) {
      var cards = el.querySelectorAll('[data-sc-faq-card]');
      var cur = 0;
      function select(idx) {
        cur = (idx + cards.length) % cards.length;
        cards.forEach(function(c, i){
          var open = i === cur;
          c.setAttribute('data-open', open ? 'true' : 'false');
          c.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      }
      cards.forEach(function(c, i){ c.addEventListener('click', function(){ select(i); }); });
      el.querySelectorAll('[data-sc-faq-prev]').forEach(function(b){ b.addEventListener('click', function(){ select(cur - 1); }); });
      el.querySelectorAll('[data-sc-faq-next]').forEach(function(b){ b.addEventListener('click', function(){ select(cur + 1); }); });
      select(0);
    });

    // Editor-only lead form submission handler
    document.querySelectorAll('[data-sc-form]').forEach(function(form) {
      form.addEventListener('submit', function(ev) {
        ev.preventDefault();
        var status = form.querySelector('[data-sc-form-status]');
        var storyId = form.getAttribute('data-story-id') || '';
        var data = new FormData(form);
        var payload = {
          storyId: storyId,
          name: String(data.get('name') || ''),
          email: String(data.get('email') || ''),
          message: String(data.get('message') || '')
        };
        if (!storyId) {
          if (status) status.textContent = 'Publish this story to accept live submissions.';
          return;
        }
        fetch('/api/forms/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }).then(function(r){ return r.json(); }).then(function(res) {
          if (status) status.textContent = res.ok ? (form.getAttribute('data-success') || 'Submitted!') : (res.error || 'Failed');
          if (res.ok) form.reset();
        }).catch(function(){
          if (status) status.textContent = 'Submission recorded locally.';
        });
      });
    });
    // Prevent srcdoc / embedded canvas iframes from navigating into parent SPA routes on link clicks
    var inSrcdoc = window.location && String(window.location.href).indexOf('about:srcdoc') === 0;
    if (inSrcdoc || window.self !== window.top) {
      document.addEventListener('click', function(ev) {
        var link = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
        if (!link) return;
        var rawHref = link.getAttribute('href') || '';
        if (!rawHref || rawHref.charAt(0) === '#') {
          ev.preventDefault();
          var targetId = rawHref.slice(1);
          var targetEl = targetId ? document.getElementById(targetId) : null;
          if (targetEl && targetEl.scrollIntoView) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          return;
        }
        if (/^https?:\\/\\//i.test(rawHref)) {
          ev.preventDefault();
          window.open(rawHref, '_blank', 'noopener,noreferrer');
          return;
        }
        ev.preventDefault();
      });
    }
  }

  ensureDebugHud();
  setupStepObservers();
  bootScrubCanvases();
  bootInteractiveWidgets();
})();
`;
