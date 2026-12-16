// Sun Group Engineering — motion for the public pages.
// Lenis smooth scrolling driven by GSAP's ticker, GSAP ScrollTrigger reveals, SplitText headings,
// and a few React Bits–style effects rebuilt in plain JS: Blur Text, Shiny Text, Count Up, Magnet,
// Spotlight cards and a Logo Loop. Everything is skipped for visitors who prefer reduced motion,
// and the page still works (site.js shows the content) if the CDN scripts fail to load.
(function () {
    var root = document.documentElement;
    var done = function () { root.classList.remove('motion-pending'); };
    var api = { countUp: function () {}, marquee: function () {}, refresh: function () {}, reveal: function () {}, pop: function () {} };
    window.SGMotion = api;

    if (!window.gsap || !window.ScrollTrigger) { done(); return; }
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    gsap.registerPlugin(ScrollTrigger);
    if (window.SplitText) gsap.registerPlugin(SplitText);

    // ---------- Count Up: numbers count from 0 when they come into view ("18+" keeps its "+") ----------
    api.countUp = function (el) {
        if (!el) return;
        var text = el.textContent.trim(), m = text.match(/^(\D*)(\d[\d,]*)(.*)$/);
        if (!m || reduce) return;
        var target = parseInt(m[2].replace(/,/g, ''), 10), obj = { v: 0 };
        var render = function () { el.textContent = m[1] + Math.round(obj.v).toLocaleString('en-SG') + m[3]; };
        render();
        gsap.to(obj, {
            v: target, duration: 1.6, ease: 'power2.out', onUpdate: render,
            scrollTrigger: { trigger: el, start: 'top 92%', once: true }
        });
    };

    // ---------- Logo Loop: a row of client names that scrolls on its own and pauses on hover ----------
    api.marquee = function (el) {
        if (!el || reduce || el.dataset.loop) return;
        el.dataset.loop = '1';
        var items = el.innerHTML;
        el.innerHTML = '<div class="loop-track"><div class="loop-set">' + items + '</div><div class="loop-set" aria-hidden="true">' + items + '</div></div>';
        el.classList.add('logo-loop');
        var track = el.firstChild, width = track.firstChild.offsetWidth;
        var tween = gsap.to(track, { x: -width, duration: Math.max(18, width / 45), ease: 'none', repeat: -1 });
        el.addEventListener('mouseenter', function () { gsap.to(tween, { timeScale: 0, duration: 0.4 }); });
        el.addEventListener('mouseleave', function () { gsap.to(tween, { timeScale: 1, duration: 0.4 }); });
    };
    api.refresh = function () { ScrollTrigger.refresh(); };

    if (reduce) {
        // No smooth scrolling or movement; site.js reveals content immediately.
        done();
        return;
    }
    root.classList.add('gsap-on');

    // Content added after load (project cards from the database): fade up in a stagger as it scrolls in.
    api.reveal = function (els) {
        els = gsap.utils.toArray(els);
        if (!els.length) return;
        ScrollTrigger.refresh();
        gsap.set(els, { autoAlpha: 0, y: 30 });
        ScrollTrigger.batch(els, {
            start: 'top 92%', once: true,
            onEnter: function (b) { gsap.to(b, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power3.out', stagger: 0.08, overwrite: true }); }
        });
    };
    // A list that is re-drawn (filter / search): a quick staggered fade, no scroll triggers.
    api.pop = function (els) {
        els = gsap.utils.toArray(els);
        if (els.length) gsap.from(els.slice(0, 24), { autoAlpha: 0, y: 16, duration: 0.45, stagger: 0.035, ease: 'power2.out', clearProps: 'transform' });
    };

    // ---------- Lenis smooth scroll, synced with ScrollTrigger ----------
    var lenis = null;
    if (window.Lenis) {
        lenis = new Lenis({ lerp: 0.1 });
        // In-page links: glide to the section and land just under the sticky header. The section may still be
        // shifted by its reveal animation, so measure where it will sit once that has finished.
        document.addEventListener('click', function (e) {
            var a = e.target.closest && e.target.closest('a[href*="#"]');
            if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
            var url = new URL(a.href, location.href);
            if (url.pathname !== location.pathname || !url.hash || url.hash === '#') return;
            var target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
            if (!target) return;
            e.preventDefault();
            var shift = Number(gsap.getProperty(target, 'y')) || 0;
            var pad = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
            var y = target.getBoundingClientRect().top + window.scrollY - shift - pad;
            lenis.scrollTo(Math.max(0, y));
            history.pushState(null, '', url.hash);
            if (target.matches('#main')) target.focus({ preventScroll: true });
        });
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
        gsap.ticker.lagSmoothing(0);
        api.lenis = lenis;
        // The mobile menu stops page scrolling while open.
        var nav = document.getElementById('site-nav');
        if (nav) new MutationObserver(function () { nav.classList.contains('open') ? lenis.stop() : lenis.start(); })
            .observe(nav, { attributes: true, attributeFilter: ['class'] });
    }

    // ---------- scroll progress bar ----------
    var bar = document.createElement('div');
    bar.className = 'scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    gsap.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });

    // ---------- hero: Blur Text heading, staggered content, slow parallax background ----------
    var hero = document.querySelector('.hero');
    if (hero) {
        var media = document.createElement('div');
        media.className = 'hero-media';
        media.setAttribute('aria-hidden', 'true');
        hero.insertBefore(media, hero.firstChild);
        hero.classList.add('has-media');

        var content = hero.querySelector('.hero-content');
        var h1 = content && content.querySelector('h1');
        var others = content ? Array.prototype.filter.call(content.children, function (c) { return c !== h1; }) : [];
        // Every hero tween below sets its start state in this same frame, so un-hiding first causes no flash,
        // and GSAP measures the real (visible) values instead of the pre-load hidden state.
        done();
        var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
        tl.fromTo(media, { scale: 1.12 }, { scale: 1, duration: 2.2, ease: 'power2.out' }, 0);
        if (h1 && window.SplitText) {
            var split = SplitText.create(h1, { type: 'words', wordsClass: 'sw' });
            tl.fromTo(split.words, { autoAlpha: 0, y: 28, filter: 'blur(10px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 0.9, stagger: 0.07, clearProps: 'filter' }, 0.15);
        } else if (h1) {
            tl.fromTo(h1, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.9 }, 0.15);
        }
        if (others.length) tl.fromTo(others, { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.12 }, 0.45);
        var tags = content && content.querySelectorAll('.hero-tags span');
        if (tags && tags.length) tl.fromTo(tags, { autoAlpha: 0, y: 12, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, stagger: 0.08, immediateRender: false }, '-=0.4');

        gsap.to(media, { yPercent: 14, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
        if (content) gsap.fromTo(content, { y: 0, opacity: 1 }, { y: 60, opacity: 0.15, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
    } else {
        done();
    }

    // ---------- reveal on scroll ----------
    // Cards in a grid come in as a staggered group; other blocks one by one.
    // Section headings inside a block also come in word by word.
    var splitHeading = function (el) {
        var h = el.querySelector('.section-head h2, .cta-band h2, :scope > h2');
        // A heading in a section that is still hidden can't be measured, and splitting it would lose its spaces.
        if (!h || !window.SplitText || !h.offsetParent) return null;
        return SplitText.create(h, { type: 'words', wordsClass: 'sw' }).words;
    };
    var gridItems = gsap.utils.toArray('.grid > .reveal, .stats-grid > .stat');
    gsap.set(gridItems, { autoAlpha: 0, y: 34 });
    ScrollTrigger.batch(gridItems, {
        start: 'top 88%', once: true,
        onEnter: function (els) { gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12, overwrite: true }); }
    });
    gsap.utils.toArray('.reveal').forEach(function (el) {
        if (gridItems.indexOf(el) >= 0) return;
        var words = splitHeading(el);
        var tl2 = gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 86%', once: true } });
        tl2.fromTo(el, { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' });
        if (words) tl2.from(words, { autoAlpha: 0, y: 18, filter: 'blur(6px)', duration: 0.6, stagger: 0.04, ease: 'power2.out', clearProps: 'filter' }, 0.1);
        if (el.classList.contains('media-card')) tl2.fromTo(el, { clipPath: 'inset(12% 12% 12% 12% round 18px)' }, { clipPath: 'inset(0% 0% 0% 0% round 18px)', duration: 1.1, ease: 'power3.inOut' }, 0);
        var feats = el.querySelectorAll('.feature, .check-list li, .contact-card');
        if (feats.length) tl2.from(feats, { autoAlpha: 0, x: -18, duration: 0.6, stagger: 0.08, ease: 'power2.out' }, 0.25);
    });
    // Footer columns
    gsap.from('.footer-grid > *', { autoAlpha: 0, y: 24, duration: 0.8, stagger: 0.1, ease: 'power2.out', scrollTrigger: { trigger: '.site-footer', start: 'top 92%', once: true } });

    // Count Up for the numbers already on the page (live ones call SGMotion.countUp when they load).
    document.querySelectorAll('[data-count], .stat strong > [data-years], .badge-float [data-years]').forEach(api.countUp);

    // ---------- Magnet: main buttons lean towards the pointer (mouse only) ----------
    if (finePointer) {
        document.querySelectorAll('.btn-primary, .nav-cta, .wa-float, .cta-band .btn').forEach(function (b) {
            var xTo = gsap.quickTo(b, 'x', { duration: 0.5, ease: 'elastic.out(1, 0.4)' });
            var yTo = gsap.quickTo(b, 'y', { duration: 0.5, ease: 'elastic.out(1, 0.4)' });
            b.addEventListener('pointermove', function (e) {
                var r = b.getBoundingClientRect();
                xTo((e.clientX - (r.left + r.width / 2)) * 0.3);
                yTo((e.clientY - (r.top + r.height / 2)) * 0.4);
            });
            b.addEventListener('pointerleave', function () { xTo(0); yTo(0); });
        });

        // ---------- Spotlight: a soft light follows the pointer across cards ----------
        document.addEventListener('pointermove', function (e) {
            var c = e.target.closest && e.target.closest('.card, .project-card, .contact-card, .form-card, .service-row, .partner');
            if (!c) return;
            var r = c.getBoundingClientRect();
            c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
            c.style.setProperty('--my', (e.clientY - r.top) + 'px');
        }, { passive: true });
        document.documentElement.classList.add('spotlight-on');
    }

    // Recalculate trigger positions once fonts and images have loaded (layout can shift).
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });
    window.addEventListener('load', function () { ScrollTrigger.refresh(); });
    setTimeout(done, 1200);
})();
