(() => {
  const script = document.currentScript; // read now: it is null once the script has finished running
  const REPO = 'https://github.com/diimhaze/ciel';
  const RELEASES = 'https://github.com/diimhaze/ciel/releases';
  const LATEST = RELEASES + '/latest';
  const DESKTOP_RELEASES = 'https://github.com/diimhaze/Ciel-PC/releases';
  // A single opens as its song: the Worker's /play resolves its first track and redirects to Ciel Web.
  const playHref = item => `/play?list=${encodeURIComponent(item.play)}&album=${encodeURIComponent(item.id)}`;
  // Songs go through /play so the public link can open the installed app first.
  const songHref = s => `/play?v=${encodeURIComponent(s.id)}${s.album ? `&album=${encodeURIComponent(s.album)}` : ''}&q=${encodeURIComponent(s.title)}`;
  const navToggle = document.querySelector('[data-nav-toggle]');
  const navLinks = document.querySelector('[data-nav-links]');
  if (navToggle && navLinks) {
    const setNav = open => {
      navLinks.classList.toggle('open', open);
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      navToggle.textContent = open ? '✕' : '☰';
    };
    navToggle.addEventListener('click', () => setNav(!navLinks.classList.contains('open')));
    navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setNav(false)));
    // A tap anywhere else or Escape closes the menu too. pointerdown, because iOS sends no click for plain areas.
    document.addEventListener('pointerdown', e => { if (navLinks.classList.contains('open') && !e.target.closest('.nav-links,[data-nav-toggle]')) setNav(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && navLinks.classList.contains('open')) { setNav(false); navToggle.focus({ preventScroll: true }); } });
  }
  // Cover field: 9 covers scattered over a hidden grid (one per cell, so none overlap), dealt out from the centre.
  // Every load and every shuffle shows a different random 9 from the pool (top 20 songs). Without JS the plain 3x3 grid stays.
  const coverField = document.querySelector('.cover-grid');
  if (coverField) {
    const SHOW = 9;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // One entry per song and per cover image: two songs from one album would look like a repeat.
    const unique = list => list.filter((p, i) => list.findIndex(q => q.art === p.art || q.alt === p.alt) === i);
    let pool = unique([...coverField.querySelectorAll('.cover')].map(a => ({ href: a.href, art: a.querySelector('img').src, alt: a.querySelector('img').alt })));
    // Covers already shown this round, kept across visits: no song comes back until the whole pool has been shown.
    let stored = [];
    try { const v = JSON.parse(localStorage.getItem('ciel-covers')); if (Array.isArray(v)) stored = v; } catch {}
    let seen = stored;
    let shown = [];
    let visible = false;
    let busy = false;
    let size = 0;

    const pick = () => {
      seen = seen.filter(art => pool.some(p => p.art === art)); // drop songs that left the chart
      const fresh = shuffled(pool.filter(p => !seen.includes(p.art)));
      const recent = [...shown, ...seen.slice(-SHOW)]; // on screen now, and the last set of this round (also from the last visit)
      const older = shuffled(pool.filter(p => seen.includes(p.art) && !recent.includes(p.art)));
      const picked = [...fresh, ...older, ...shuffled(pool.filter(p => recent.includes(p.art)))].slice(0, SHOW);
      // Pool used up: a new round starts with this set, topped up with songs from before the last set.
      seen = fresh.length >= SHOW ? [...seen, ...picked.map(p => p.art)] : picked.map(p => p.art);
      try { localStorage.setItem('ciel-covers', JSON.stringify(seen)); } catch {}
      return picked;
    };
    function shuffled(list) {
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      return list;
    }
    const render = items => {
      shown = items.map(i => i.art);
      coverField.replaceChildren(...items.map(item => {
        const a = document.createElement('a');
        a.className = 'cover';
        a.href = item.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const img = new Image(300, 300);
        img.src = item.art;
        img.alt = item.alt;
        img.referrerPolicy = 'no-referrer';
        a.append(img);
        return a;
      }));
    };
    const grid = w => w >= 1024 ? [4, 3] : w >= 640 ? [3, 4] : [2, 5];
    const spots = n => {
      const W = coverField.clientWidth;
      const [cols, rows] = grid(innerWidth);
      const cellW = W / cols;
      size = Math.min(200, Math.floor(cellW * 0.74));
      const cellH = Math.round(size * 1.28);
      coverField.style.height = `${rows * cellH}px`;
      coverField.style.setProperty('--cover', `${size}px`);
      const cells = shuffled([...Array(cols * rows).keys()]).slice(0, n);
      return cells.map(c => ({ x: (c % cols) * cellW + Math.random() * (cellW - size), y: Math.floor(c / cols) * cellH + Math.random() * (cellH - size) }));
    };
    const centre = () => `${coverField.clientWidth / 2 - size / 2}px ${coverField.clientHeight / 2 - size / 2}px`;
    // Put the covers in the middle, invisible, then let them fly out one after another.
    const deal = () => {
      const covers = [...coverField.children];
      const pos = spots(covers.length);
      coverField.classList.add('no-anim');
      covers.forEach(a => { a.style.translate = centre(); a.style.opacity = '0'; });
      coverField.offsetWidth; // commit the start position before the transition
      coverField.classList.remove('no-anim');
      covers.forEach((a, i) => {
        a.style.transitionDelay = reduced ? '0s' : `${i * 55}ms`;
        a.style.translate = `${pos[i].x}px ${pos[i].y}px`;
        a.style.opacity = '1';
      });
    };
    const shuffle = () => {
      if (busy || !visible) return;
      busy = true;
      coverField.classList.add('is-gathering');
      [...coverField.children].forEach(a => { a.style.translate = centre(); a.style.opacity = '0'; });
      setTimeout(() => {
        coverField.classList.remove('is-gathering');
        render(pick());
        deal();
        setTimeout(() => { busy = false; }, 900);
      }, reduced ? 0 : 360);
    };

    coverField.classList.add('is-scatter');
    render(pick());
    spots(SHOW); // size the field now so the page doesn't jump when the covers arrive
    new IntersectionObserver((entries, io) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      visible = true;
      deal();
    }, { threshold: 0.2 }).observe(coverField);
    let lastW = innerWidth;
    addEventListener('resize', () => {
      if (!visible || innerWidth === lastW) return;
      lastW = innerWidth;
      const pos = spots(coverField.children.length);
      coverField.classList.add('no-anim');
      [...coverField.children].forEach((a, i) => { a.style.translate = `${pos[i].x}px ${pos[i].y}px`; });
      coverField.offsetWidth;
      coverField.classList.remove('no-anim');
    });
    coverField.addEventListener('click', e => { if (!e.target.closest('.cover')) shuffle(); });

    // Today's top 20 songs replace the built-in pool; built with DOM APIs because the data comes from Apple's chart feed.
    fetch('/api/top-songs').then(r => r.ok ? r.json() : []).then(items => {
      if (!Array.isArray(items) || items.length < SHOW) return;
      pool = unique(items.map(item => ({ href: `/play?q=${encodeURIComponent(`${item.title} ${item.artist}`)}`, art: item.art, alt: `${item.title} by ${item.artist}` })));
      seen = stored; // the built-in covers' set does not count toward the round
      if (visible) shuffle(); else render(pick()); // already dealt (scroll restored on reload): swap the built-ins out
    }).catch(() => {});
  }

  // Search suggestions: top songs, albums and playlists as you type, each linked like the covers (song, album or playlist
  // page on Ciel Web). Arrow keys move, Enter opens, Escape closes; otherwise Enter submits to Ciel Web's search page.
  const songInput = document.querySelector('#song-q');
  const suggestBox = document.querySelector('#song-suggest');
  if (songInput && suggestBox) {
    let timer = 0;
    let pending = null;
    let active = -1;
    const options = () => [...suggestBox.querySelectorAll('a')];
    const close = () => { suggestBox.hidden = true; songInput.setAttribute('aria-expanded', 'false'); songInput.removeAttribute('aria-activedescendant'); active = -1; };
    const highlight = i => {
      const list = options();
      active = list.length ? (i + list.length) % list.length : -1;
      list.forEach((a, k) => a.setAttribute('aria-selected', String(k === active)));
      if (active >= 0) songInput.setAttribute('aria-activedescendant', list[active].id);
    };
    // Last row: the same query on Ciel Web's own search page.
    const allResults = () => {
      const a = document.createElement('a');
      a.id = 'song-opt-all';
      a.className = 'song-suggest-all';
      a.setAttribute('role', 'option');
      a.setAttribute('aria-selected', 'false');
      a.href = `/search?q=${encodeURIComponent(songInput.value.trim())}`;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `All results for “${songInput.value.trim()}” on Ciel Web ↗`;
      a.addEventListener('click', close);
      return a;
    };
    const show = songs => {
      if (!songs.length) return close();
      suggestBox.replaceChildren(...songs.map((s, i) => {
        const a = document.createElement('a');
        a.id = `song-opt-${i}`;
        a.setAttribute('role', 'option');
        a.setAttribute('aria-selected', 'false');
        a.href = s.kind === 'song' ? songHref(s) : s.play ? playHref(s) : s.kind === 'album' ? `/browse/${encodeURIComponent(s.id)}` : `/playlist?list=${encodeURIComponent(s.id.replace(/^VL/, ''))}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        let art;
        if (s.art) { art = new Image(40, 40); art.src = s.art; art.alt = ''; art.referrerPolicy = 'no-referrer'; }
        else { art = document.createElement('i'); art.className = 'no-art'; }
        const text = document.createElement('span');
        const title = document.createElement('strong');
        title.textContent = s.title;
        const artist = document.createElement('small');
        artist.textContent = s.sub;
        text.append(title, artist);
        a.append(art, text);
        a.addEventListener('click', close);
        return a;
      }), allResults());
      suggestBox.hidden = false;
      songInput.setAttribute('aria-expanded', 'true');
      active = -1;
    };
    songInput.addEventListener('input', () => {
      clearTimeout(timer);
      pending?.abort();
      const q = songInput.value.trim();
      if (q.length < 2) return close();
      timer = setTimeout(() => {
        pending = new AbortController();
        fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: pending.signal })
          .then(r => r.ok ? r.json() : [])
          .then(songs => { if (songInput.value.trim() === q) show(Array.isArray(songs) ? songs : []); })
          .catch(() => {});
      }, 220);
    });
    songInput.addEventListener('keydown', e => {
      if (suggestBox.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); highlight(active + (e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); options()[active].click(); }
      else if (e.key === 'Escape') close();
    });
    document.addEventListener('click', e => { if (!e.target.closest('.song-search')) close(); });
  }

  // Live ribbon background (without WebGL2 the plain dark background stays). Loaded next to this script, so
  // canvas.ciel.party, which uses ciel.party's site.js, gets it too.
  if (document.querySelector('.site-background')) document.head.append(Object.assign(document.createElement('script'), {src: new URL('glow.js', script.src).href, defer: true}));

  const root = document.documentElement;
  // Loading screen on every page load (subpages too): reveal the page once it and the fonts are ready (capped so it never sticks).
  if (root.classList.contains('is-loading')) {
    const done = () => root.classList.remove('is-loading');
    const pageLoaded = new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }));
    const minShow = new Promise(r => setTimeout(r, 500)); // long enough to read as an animation, not a flicker
    Promise.all([pageLoaded, document.fonts?.ready, minShow]).then(done, done);
    setTimeout(done, 4500);
  }

  // Page switching fallback (see .fade-nav in site.css): fade out, then follow same-site links.
  if (root.classList.contains('fade-nav') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
      e.preventDefault();
      root.classList.add('is-leaving');
      setTimeout(() => { location.href = url.href; }, 200);
    });
    addEventListener('pageshow', e => { if (e.persisted) root.classList.remove('is-leaving'); });
  }

  const header = document.querySelector('.site-header');
  const onScroll = () => header?.classList.toggle('is-forward', scrollY > 24);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const ua = navigator.userAgent || '';
  const platform = (() => {
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Windows/i.test(ua)) return 'windows';
    if (/Macintosh|Mac OS X/i.test(ua)) return 'macos';
    if (/CrOS|Linux|X11/i.test(ua)) return 'linux';
    return 'unknown';
  })();
  const label = {android:'Android',ios:'iPhone / iPad',windows:'Windows',macos:'macOS',linux:'Linux',unknown:'your device'}[platform];
  document.querySelectorAll('[data-device-label]').forEach(el => el.textContent = label);

  function scoreAsset(asset, os) {
    const name = (asset.name || '').toLowerCase();
    const size = Number(asset.size || 0);
    if (!size || !asset.browser_download_url) return -1;
    if (/(source code|\.tar\.gz$|\.zipball$|\.onnx$|\.data$|vocab|license)/i.test(name)) return -1;
    if (os === 'android') {
      if (!name.endsWith('.apk') || /\btv\b|android[-_ ]?tv/i.test(name)) return -1;
      return 100 + (/universal/i.test(name) ? 30 : 0) + (/release/i.test(name) ? 10 : 0) + (/unsigned/i.test(name) ? -5 : 0) + (size > 25_000_000 ? 2 : 0);
    }
    if (os === 'windows') {
      if (!/\.(exe|msi)$/i.test(name)) return -1;
      return 100 + (/x64|win64|x86_64|amd64/i.test(name) ? 25 : 0) + (/setup|installer/i.test(name) ? 10 : 0);
    }
    if (os === 'macos') {
      if (!/\.(dmg|pkg)$/i.test(name)) return -1;
      return 100 + (/universal|arm64|aarch64/i.test(name) ? 25 : 0);
    }
    if (os === 'linux') {
      if (!/\.(appimage|deb|rpm)$/i.test(name)) return -1;
      return 100 + (/x86_64|amd64|x64/i.test(name) ? 25 : 0) + (/appimage/i.test(name) ? 10 : 0);
    }
    return -1;
  }
  // Fallback for when the Worker can't reach GitHub (it shares Cloudflare's IPs): ask GitHub from this browser,
  // which spends the visitor's own 60 requests an hour.
  const github = path => fetch(`https://api.github.com${path}`).then(r => {
    if (!r.ok) throw new Error('The release feed is unavailable right now.');
    return r.json();
  });
  const directReleases = () => Promise.allSettled(['Ciel', 'Ciel-PC', 'Ciel-Web'].map(repo => github(`/repos/diimhaze/${repo}/releases?per_page=100`))).then(results => {
    const lists = results.filter(r => r.status === 'fulfilled' && Array.isArray(r.value)).map(r => r.value);
    if (!lists.length) throw results[0].reason;
    return lists.flat().sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));
  });

  // Android/TV and desktop releases, newest first, merged and cached by the Worker (/api/releases).
  let releasesPromise;
  function getReleases() {
    releasesPromise ||= fetch('/api/releases').then(r => r.ok ? r.json() : Promise.reject()).catch(directReleases);
    return releasesPromise;
  }
  async function findDownload(os) {
    const releases = await getReleases();
    const matches = [];
    for (const release of releases) {
      for (const asset of (release.assets || [])) {
        const score = scoreAsset(asset, os);
        if (score >= 0) matches.push({release, asset, score});
      }
    }
    matches.sort((a,b) => new Date(b.release.published_at || 0) - new Date(a.release.published_at || 0) || b.score-a.score);
    return matches[0] || null;
  }
  const downloadButtons = [...document.querySelectorAll('[data-device-download]')];
  async function setDownload(button) {
    const status = document.querySelector('[data-download-status]');
    button.setAttribute('aria-busy','true');
    button.textContent = 'Checking releases…';
    if (status) status.textContent = `Checking the latest Ciel releases for ${label}.`;
    try {
      if (!['android','windows','macos','linux'].includes(platform)) {
        throw new Error(platform === 'ios' ? 'There is no iOS package listed for Ciel at the moment.' : 'Your device type is not recognised automatically.');
      }
      const match = await findDownload(platform);
      if (!match) throw new Error(`No ${label} installer is attached to the published releases yet.`);
      button.textContent = `Download for ${label}`;
      button.removeAttribute('aria-busy');
      button.href = match.asset.browser_download_url;
      button.removeAttribute('data-device-download');
      if (status) status.innerHTML = `Ready: <strong>${escapeHtml(match.asset.name)}</strong> · ${escapeHtml(match.release.name || match.release.tag_name)}.`;
    } catch (error) {
      button.textContent = 'Download';
      button.removeAttribute('aria-busy');
      button.href = ['windows','macos','linux'].includes(platform) ? DESKTOP_RELEASES + '/latest' : LATEST;
      button.target = '_blank';
      button.rel = 'noopener noreferrer';
      if (status) status.textContent = `${error.message} Download opens the latest release page.`;
    }
  }
  downloadButtons.forEach(button => setDownload(button));

  // Downloads (Android/TV + desktop), stars across every Ciel repo and contributors, counted and cached by the Worker.
  let statsPromise;
  const siteStats = () => (statsPromise ||= fetch('/api/stats').then(r => r.ok ? r.json() : {}).catch(() => ({})).then(async (t = {}) => {
    // Fallback per number, as above; the built-in avatars already cover the contributors.
    t.downloads ??= await getReleases().then(list => list.reduce((sum, r) => sum + (r.assets || []).reduce((n, a) => n + (a.download_count || 0), 0), 0)).catch(() => undefined);
    t.stars ??= await github('/users/diimhaze/repos?per_page=100').then(repos => repos.filter(r => /^ciel/i.test(r.name)).reduce((n, r) => n + (r.stargazers_count || 0), 0)).catch(() => undefined);
    return t;
  }));

  // Homepage stats: the same numbers as the README badges, drawn in the site's own style.
  const stats = document.querySelector('[data-stats]');
  if (stats) {
    const fmt = new Intl.NumberFormat('en', {notation:'compact', maximumFractionDigits:1});
    const show = (name, promise) => {
      const el = stats.querySelector(`[data-stat="${name}"]`);
      promise.then(n => { if (!Number.isFinite(n)) throw 0; el.textContent = fmt.format(n); el.closest('.stat').hidden = false; })
        .catch(() => { el.closest('.stat').hidden = true; });
    };
    show('downloads', siteStats().then(t => t.downloads));
    show('stars', siteStats().then(t => t.stars));
    // Everyone listening on Android, desktop and the web. The server caches the count for 15s; refresh while the tab is visible.
    const live = () => fetch('https://listen.ciel.party/api/stats/live').then(r => r.json()).then(d => {
      const stat = stats.querySelector('[data-stat="listening"]').closest('.stat');
      stat.title = `Android ${d.android ?? 0} · Desktop ${d.pc ?? 0} · Web ${d.browser ?? 0}`;
      return d.online;
    });
    show('listening', live());
    setInterval(() => { if (!document.hidden) show('listening', live()); }, 30000);
  }

  // Contributor avatars: the ones built into the page (including fork contributors GitHub does not list) plus anyone
  // GitHub lists for the public repo, newest on the right.
  document.querySelectorAll('[data-contributors]').forEach(stack => {
    siteStats().then(({ contributors = [] }) => {
      const have = new Set([...stack.querySelectorAll('[data-login]')].map(a => a.dataset.login));
      contributors.filter(p => !have.has(p.login)).forEach(p => {
        const a = document.createElement('a');
        a.href = `https://github.com/${encodeURIComponent(p.login)}`;
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.title = p.login; a.dataset.login = p.login; a.setAttribute('aria-label', `${p.login} on GitHub`);
        const img = new Image(40, 40);
        img.src = `${p.avatar}&s=80`; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        a.append(img);
        stack.prepend(a); // row-reverse: prepending puts it on the right
      });
    }).catch(() => {});
  });

  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  // Release bodies are short Markdown: headings and bullet lists. Drop the workflow's marker comment and commit line.
  const inline = s => escapeHtml(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  function notesHtml(md) {
    let html = '', list = false;
    for (const line of md.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).map(l => l.trim())) {
      if (!line || /^Commit: [0-9a-f]{7,40}$/i.test(line)) continue;
      const item = line.match(/^[-*] (.*)/), head = line.match(/^#{1,6} (.*)/);
      if (list && !item) { html += '</ul>'; list = false; }
      if (item) { if (!list) { html += '<ul>'; list = true; } html += `<li>${inline(item[1])}</li>`; }
      else html += head ? `<h4>${inline(head[1])}</h4>` : `<p>${inline(line)}</p>`;
    }
    return list ? html + '</ul>' : html;
  }
  function dateLabel(value) {
    if (!value) return 'Date unavailable';
    return new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});
  }
  const releaseList = document.querySelector('[data-release-list]');
  if (releaseList) {
    getReleases().then(releases => {
      if (!releases.length) { releaseList.innerHTML = '<p class="muted">No public releases are listed yet.</p>'; return; }
      releaseList.innerHTML = releases.map(release => {
        const assets = (release.assets || []).map(asset => `<a class="asset-link" href="${escapeHtml(asset.browser_download_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(asset.name)} <span class="muted">· ${(asset.size/1048576).toFixed(1)} MB</span></a>`).join('');
        const kinds = (release.assets || []).some(a => /\.apk$|\.exe$|\.msi$|\.dmg$|\.appimage$|\.deb$|\.rpm$/i.test(a.name)) ? 'App build' : 'Resources';
        const badge = release.prerelease ? 'Pre-release' : kinds;
        const body = notesHtml(release.body || '');
        return `<article class="release-card"><div class="release-top"><div><h3>${escapeHtml(release.name || release.tag_name)}</h3><p>${escapeHtml(release.tag_name)} · ${dateLabel(release.published_at)}</p></div><span class="tag">${escapeHtml(badge)}</span></div>${body ? `<div class="release-notes">${body}</div>` : ''}<div class="asset-list">${assets || '<span class="muted">No binary assets attached.</span>'}</div><p><a href="${escapeHtml(release.html_url)}" target="_blank" rel="noopener noreferrer">Release notes on GitHub ↗</a></p></article>`;
      }).join('');
    }).catch(error => { releaseList.innerHTML = `<p class="muted">Could not load the release feed (${escapeHtml(error.message)}). <a href="${RELEASES}" target="_blank" rel="noopener noreferrer">Open GitHub Releases ↗</a>.</p>`; });
  }
})();

// Hero phrase: "Music, …" cycles every 3 seconds. The heading's aria-label keeps one stable name for screen readers.
const rotating = document.querySelector('[data-rotate]');
if (rotating && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const phrases = ['in your element.', 'on every screen.', 'without the clutter.', 'shaped by you.', 'open by design.', 'better together.', 'from phone to TV.', 'tuned to you.', 'free for everyone.', 'always in reach.'];
  let i = 0;
  setInterval(() => {
    if (document.hidden) return;
    rotating.classList.add('is-out');
    setTimeout(() => { i = (i + 1) % phrases.length; rotating.textContent = phrases[i]; rotating.classList.remove('is-out'); }, 300);
  }, 3000);
}

// The showcase pins to the screen and its videos slide left as the page scrolls; the page moves on
// once the last video is in view. The section is made exactly as tall as the sideways travel.
(() => {
  const section = document.querySelector('[data-showcase]');
  const track = section?.querySelector('.showcase-track');
  if (!track) return;
  const ease = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0.14;
  let travel = 0, x = 0, target = 0, running = false;
  const tick = () => {
    x += (target - x) * ease;
    if (Math.abs(target - x) < 0.5) { x = target; running = false; } else requestAnimationFrame(tick);
    track.style.transform = `translate3d(${-x}px,0,0)`;
  };
  const follow = () => {
    const top = section.getBoundingClientRect().top;
    target = travel * Math.min(1, Math.max(0, -top / travel || 0));
    if (!running) { running = true; requestAnimationFrame(tick); }
  };
  const measure = () => {
    travel = Math.max(0, track.scrollWidth - document.documentElement.clientWidth);
    section.style.height = `${innerHeight + travel}px`;
    follow();
  };
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', measure);
  const still = ease === 1;
  const watch = new IntersectionObserver(entries => {
    for (const e of entries) e.isIntersecting && !still ? e.target.play().catch(() => {}) : e.target.pause();
  }, { threshold: 0.3 });
  track.querySelectorAll('video').forEach(v => { watch.observe(v); v.addEventListener('loadedmetadata', measure, { once: true }); });
  measure();
})();
