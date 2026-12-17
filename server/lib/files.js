'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

const TEMP_DIR = path.join(config.storageDir, 'tmp');
const APP_DIR = path.join(config.storageDir, 'applications');
fs.mkdirSync(TEMP_DIR, { recursive: true });
fs.mkdirSync(APP_DIR, { recursive: true });

/**
 * Dosya türünü uzantıya veya istemcinin bildirdiği MIME'a değil,
 * dosyanın ilk baytlarına (magic bytes) bakarak belirler.
 */
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg', image: true };
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png', image: true };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', image: true };
  if (buf.toString('ascii', 0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf', image: false };
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1', 'heif'].includes(brand)) {
      return { mime: 'image/heic', ext: 'heic', image: true };
    }
    if (brand === 'qt  ') return { mime: 'video/quicktime', ext: 'mov', video: true };
    if (/^3g/.test(brand)) return { mime: 'video/3gpp', ext: '3gp', video: true };
    if (['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4VP', 'mmp4', 'MSNV', 'dash', 'f4v '].includes(brand)) {
      return { mime: 'video/mp4', ext: 'mp4', video: true };
    }
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { mime: 'video/webm', ext: 'webm', video: true };
  return null;
}

/** PDF içinde çalıştırılabilir içerik (JavaScript, Launch eylemi) varsa reddeder. */
function pdfLooksDangerous(buf) {
  const s = buf.toString('latin1');
  return /\/JavaScript\b|\/JS\s*[(<]|\/Launch\b/.test(s);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function safeOriginalName(name) {
  const base = path.basename(String(name || 'dosya')).normalize('NFC');
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').slice(0, 150);
  return cleaned || 'dosya';
}

/** Diskteki dosyanın ilk baytlarını okur (tür tespiti için). */
function readHead(file, n) {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(n); const r = fs.readSync(fd, b, 0, n, 0); return b.subarray(0, r); } finally { fs.closeSync(fd); }
}
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

function writeTemp(buf) {
  const name = crypto.randomUUID() + '.bin';
  const full = path.join(TEMP_DIR, name);
  fs.writeFileSync(full, buf, { mode: 0o600 });
  return full;
}

/** Geçici dosyayı başvuru klasörüne taşır, depolama yolunu (storage köküne göre) döndürür. */
function moveToApplication(tempPath, applicationId, ext) {
  const dir = path.join(APP_DIR, String(applicationId));
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomUUID() + '.' + ext;
  const dest = path.join(dir, name);
  fs.renameSync(tempPath, dest);
  return path.relative(config.storageDir, dest);
}

function resolveStored(relPath) {
  const full = path.resolve(config.storageDir, relPath);
  if (!full.startsWith(path.resolve(config.storageDir) + path.sep)) throw new Error('Geçersiz dosya yolu');
  return full;
}

function safeUnlink(p) {
  try { fs.unlinkSync(p); } catch (_) { /* yok say */ }
}

module.exports = { sniff, pdfLooksDangerous, sha256, sha256File, readHead, safeOriginalName, writeTemp, moveToApplication, resolveStored, safeUnlink, TEMP_DIR, APP_DIR };
