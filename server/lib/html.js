'use strict';
/**
 * HTML sayfalarını, içindeki yerel CSS/JS bağlantılarına dosya içeriğinden üretilen
 * sürüm etiketi (?v=abc123) ekleyerek sunar. Böylece:
 *  - HTML hiç önbelleğe alınmaz (her güncellemede yeni sürüm hemen görünür),
 *  - CSS/JS uzun süre önbellekte kalabilir; dosya değişince adresi de değiştiği için eski kopya kullanılmaz.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function createHtmlRenderer({ root, routes, cache = true }) {
  // routes: { '/basvuru': 'public/basvuru', '/assets': 'public/assets', ... } (URL öneki → klasör)
  const prefixes = Object.keys(routes).sort((a, b) => b.length - a.length);
  const hashes = new Map();
  const pages = new Map();

  function fileFor(url) {
    const p = prefixes.find((x) => url === x || url.startsWith(x + '/'));
    if (!p) return null;
    const rel = url.slice(p.length).replace(/^\/+/, '');
    const dir = path.join(root, routes[p]);
    const file = path.normalize(path.join(dir, rel));
    return file.startsWith(dir) ? file : null;
  }
  function hashOf(url) {
    if (cache && hashes.has(url)) return hashes.get(url);
    let h = '';
    try { h = crypto.createHash('sha1').update(fs.readFileSync(fileFor(url))).digest('hex').slice(0, 10); } catch (_) { /* dosya yoksa etiketsiz bırak */ }
    hashes.set(url, h);
    return h;
  }
  function render(file) {
    if (cache && pages.has(file)) return pages.get(file);
    const html = fs.readFileSync(file, 'utf8').replace(/(\s(?:src|href)=")(\/[^"?#]+\.(?:js|css))(")/g, (m, a, url, b) => {
      const h = hashOf(url);
      return h ? a + url + '?v=' + h + b : m;
    });
    pages.set(file, html);
    return html;
  }
  /** Express ara katmanı: verilen HTML dosyasını sürüm etiketli ve önbelleksiz gönderir. */
  function send(file, status) {
    return (req, res) => {
      if (!res.get('Cache-Control')) res.set('Cache-Control', 'no-cache');
      res.status(status || 200).type('html').send(render(file));
    };
  }
  return { render, send };
}

module.exports = { createHtmlRenderer };
