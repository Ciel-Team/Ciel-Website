(() => {
  const REPO = 'https://github.com/diimhaze/ciel';
  const RELEASES = 'https://github.com/diimhaze/ciel/releases';
  const LATEST = RELEASES + '/latest';
  const API = 'https://api.github.com/repos/diimhaze/ciel/releases?per_page=100';
  const DESKTOP_RELEASES = 'https://github.com/diimhaze/Ciel-Desktop/releases';
  // A single opens as its song: the Worker's /play resolves its first track and redirects to Ciel Web.
  const playHref = item => `/play?list=${encodeURIComponent(item.play)}&album=${encodeURIComponent(item.id)}`;
  // Songs go through /play so the public link can open the installed app first.
  const songHref = s => `/play?v=${encodeURIComponent(s.id)}${s.album ? `&album=${encodeURIComponent(s.album)}` : ''}&q=${encodeURIComponent(s.title)}`;
  const navToggle = document.querySelector('[data-nav-toggle]');
  const navLinks = document.querySelector('[data-nav-links]');
  navToggle?.addEventListener('click', () => {
    const open = navLinks?.classList.toggle('open') ?? false;
    navToggle.setAttribute('aria-expanded', String(open));
  });
  navLinks?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => navLinks.classList.remove('open')));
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

  const root = document.documentElement;
  // Loading screen on every page load (subpages too): reveal the page once it, the fonts and the background video
  // are ready (capped so it never sticks).
  if (root.classList.contains('is-loading')) {
    const done = () => root.classList.remove('is-loading');
    const video = document.querySelector('.site-background video');
    const pageLoaded = new Promise(r => document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true }));
    const videoReady = video && video.readyState < 3 ? new Promise(r => { video.addEventListener('canplay', r, { once: true }); video.addEventListener('error', r, { once: true }); }) : null;
    const minShow = new Promise(r => setTimeout(r, 500)); // long enough to read as an animation, not a flicker
    Promise.all([pageLoaded, document.fonts?.ready, videoReady, minShow]).then(done, done);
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
  let releasesPromise;
  async function getReleases() {
    if (!releasesPromise) {
      const urls = [API, 'https://api.github.com/repos/diimhaze/Ciel-Desktop/releases?per_page=100'];
      releasesPromise = Promise.allSettled(urls.map(url => fetch(url, {headers:{Accept:'application/vnd.github+json'}}).then(r => {
        if (!r.ok) throw new Error(`GitHub returned ${r.status}`);
        return r.json();
      }))).then(results => {
        const successful = results.filter(r => r.status === 'fulfilled');
        if (!successful.length) throw new Error('GitHub release feeds are unavailable');
        return successful.flatMap(r => Array.isArray(r.value) ? r.value : [])
          .sort((a,b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0));
      });
    }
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
    matches.sort((a,b) => new Date(b.release.published_at || b.release.created_at || 0) - new Date(a.release.published_at || a.release.created_at || 0) || b.score-a.score);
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

  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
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
        const badge = release.prerelease ? 'Pre-release' : (release.draft ? 'Draft' : kinds);
        const body = (release.body || '').trim().slice(0,520);
        return `<article class="release-card"><div class="release-top"><div><h3>${escapeHtml(release.name || release.tag_name)}</h3><p>${escapeHtml(release.tag_name)} · ${dateLabel(release.published_at || release.created_at)}</p></div><span class="tag">${escapeHtml(badge)}</span></div>${body ? `<p>${escapeHtml(body)}${(release.body || '').length>520?'…':''}</p>` : ''}<div class="asset-list">${assets || '<span class="muted">No binary assets attached.</span>'}</div><p><a href="${escapeHtml(release.html_url)}" target="_blank" rel="noopener noreferrer">Release notes on GitHub ↗</a></p></article>`;
      }).join('');
    }).catch(error => { releaseList.innerHTML = `<p class="muted">Could not load the release feed (${escapeHtml(error.message)}). <a href="${RELEASES}" target="_blank" rel="noopener noreferrer">Open GitHub Releases ↗</a>.</p>`; });
  }
})();

// Contributor avatars: the ones built into the page (including fork contributors GitHub does not list) plus anyone
// GitHub lists for the public repo, newest on the right.
document.querySelectorAll('[data-contributors]').forEach(stack => {
  fetch('https://api.github.com/repos/diimhaze/ciel/contributors?per_page=5').then(r => r.ok ? r.json() : []).then(people => {
    const have = new Set([...stack.querySelectorAll('[data-login]')].map(a => a.dataset.login));
    (Array.isArray(people) ? people : [])
      .filter(p => p && p.type === 'User' && typeof p.login === 'string' && !have.has(p.login) && /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+\?v=\d+$/.test(p.avatar_url || ''))
      .forEach(p => {
        const a = document.createElement('a');
        a.href = `https://github.com/${encodeURIComponent(p.login)}`;
        a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.title = p.login; a.dataset.login = p.login; a.setAttribute('aria-label', `${p.login} on GitHub`);
        const img = new Image(40, 40);
        img.src = `${p.avatar_url}&s=80`; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        a.append(img);
        stack.prepend(a); // row-reverse: prepending puts it on the right
      });
  }).catch(() => {});
});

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
