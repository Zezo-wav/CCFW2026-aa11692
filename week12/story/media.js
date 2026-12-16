// =====================================================================
// media.js – photos, before/after comparisons, videos and Street View
// inside a chapter's card. Each kind is one small function in MEDIA,
// so adding a new kind means adding one function.
//
// In chapters.json, a chapter can have:
//   "media": [
//     { "type": "image",   "src": "img/x.jpg", "caption": "…", "credit": "…" },
//     { "type": "compare", "before": "img/a.jpg", "after": "img/b.jpg",
//                          "beforeLabel": "1985", "afterLabel": "Today", "caption": "…", "credit": "…" },
//     { "type": "video",   "src": "media/x.mp4", "caption": "…" },
//     { "type": "embed",   "url": "https://www.youtube.com/embed/VIDEO_ID", "caption": "…" },
//     { "type": "streetview", "lat": 40.71, "lng": -73.96, "heading": 210, "caption": "…" }
//   ]
//
// Heavy things (videos, embeds) only load when their chapter is reached,
// and are unloaded when you scroll away, so the page stays fast.
//
// MEDIA FOR SPECIFIC VENUES: venue_media.json holds photos and videos per
// venue, keyed by the venue's id from the spreadsheet (e.g. "death-by-audio").
// Only venues listed there get media; add them whenever you decide.
//   { "death-by-audio": { "note": "optional text", "media": [ …same items as above… ] } }
// Venues with media get a ring on the map; clicking one opens its photos.
// A chapter can show a venue's media in its card with "mediaFrom": "death-by-audio".
// =====================================================================

// Optional: a Google Maps Embed API key shows Street View inside the page.
// Without one, Street View is a link that opens Google Maps in a new tab.
const STREETVIEW_KEY = '';

const caption = m => (m.caption || m.credit)
  ? `<figcaption>${m.caption || ''}${m.credit ? ` <span class="credit">${m.credit}</span>` : ''}</figcaption>` : '';

const MEDIA = {
  image: m => `<figure><img data-src="${m.src}" alt="${m.alt || m.caption || ''}">${caption(m)}</figure>`,

  compare: m => `<figure class="compare">
      <div class="compare-box">
        <img data-src="${m.after}" alt="${m.afterLabel || 'After'}">
        <div class="compare-before"><img data-src="${m.before}" alt="${m.beforeLabel || 'Before'}"></div>
        <span class="tag left">${m.beforeLabel || 'Before'}</span><span class="tag right">${m.afterLabel || 'After'}</span>
        <input type="range" min="0" max="100" value="50" aria-label="Drag to compare">
      </div>${caption(m)}</figure>`,

  video: m => `<figure><video data-src="${m.src}" controls playsinline preload="none"></video>${caption(m)}</figure>`,

  embed: m => `<figure><div class="frame"><iframe data-src="${m.url}" allowfullscreen loading="lazy"></iframe></div>${caption(m)}</figure>`,

  streetview: m => {
    const link = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${m.lat},${m.lng}&heading=${m.heading || 0}`;
    if (!STREETVIEW_KEY) return `<figure><a class="sv-link" href="${link}" target="_blank" rel="noopener">Open this spot in Street View ↗</a>${caption(m)}</figure>`;
    const src = `https://www.google.com/maps/embed/v1/streetview?key=${STREETVIEW_KEY}&location=${m.lat},${m.lng}&heading=${m.heading || 0}&pitch=${m.pitch || 0}&fov=90`;
    return `<figure><div class="frame"><iframe data-src="${src}" allowfullscreen loading="lazy"></iframe></div>${caption(m)}</figure>`;
  }
};

let venueMedia = {};                    // from venue_media.json

async function loadVenueMedia() {
  try { venueMedia = await (await fetch('venue_media.json')).json(); }
  catch (e) { venueMedia = {}; }          // no file: no venue media, nothing breaks
}

const hasMedia = id => !!(venueMedia[id] && venueMedia[id].media && venueMedia[id].media.length);

function itemsHTML(items) {
  return items && items.length ? `<div class="media">${items.map(m => MEDIA[m.type] ? MEDIA[m.type](m) : '').join('')}</div>` : '';
}

// A chapter's media: its own list, or a venue's from venue_media.json.
function mediaHTML(ch) {
  return itemsHTML(ch.media || (ch.mediaFrom && venueMedia[ch.mediaFrom] && venueMedia[ch.mediaFrom].media));
}

// The panel that opens when a venue with media is clicked.
function openVenuePanel(v) {
  const entry = venueMedia[v.id];
  if (!entry) return;
  const panel = document.getElementById('venue-panel');
  panel.querySelector('.venue-body').innerHTML =
    `<h2>${v.name}</h2><div class="venue-years">${v.start || '?'}–${v.end || 'today'} · ${v.nta}</div>` +
    (entry.note ? `<p>${entry.note}</p>` : '') + itemsHTML(entry.media);
  panel.classList.remove('hidden');
  loadMedia(panel);
}

function closeVenuePanel() {
  const panel = document.getElementById('venue-panel');
  unloadMedia(panel);
  panel.classList.add('hidden');
}

// Load a card's media when its chapter is entered…
function loadMedia(step) {
  step.querySelectorAll('[data-src]').forEach(el => { if (!el.getAttribute('src')) el.setAttribute('src', el.dataset.src); });
  step.querySelectorAll('.compare-box input').forEach(input => {
    const before = input.parentElement.querySelector('.compare-before');
    const update = () => before.style.clipPath = `inset(0 ${100 - input.value}% 0 0)`;
    input.oninput = update; update();
  });
}

// …and unload the heavy parts when it's left. Images stay, since they're cheap.
function unloadMedia(step) {
  step.querySelectorAll('video, iframe').forEach(el => {
    if (el.tagName === 'VIDEO') el.pause();
    el.removeAttribute('src');
    if (el.tagName === 'VIDEO') el.load();
  });
}
