#!/usr/bin/env node
'use strict';
/*
 * Admin kullanıcısı oluşturur veya mevcut kullanıcının şifresini değiştirir.
 *   npm run create-admin
 *   npm run create-admin -- --email ad@berliner.com.tr --name "Ad Soyad" --password "GüçlüŞifre123!"
 *   npm run create-admin -- --email ad@berliner.com.tr --deactivate
 */
const readline = require('readline');
const db = require('../server/db');
const { hashPassword } = require('../server/lib/auth');

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k) => args.includes('--' + k);

function ask(q, hidden) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    if (hidden) {
      rl._writeToOutput = function (s) { if (s.includes(q)) rl.output.write(s); else rl.output.write('*'); };
    }
    rl.question(q, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
  });
}

(async () => {
  const email = arg('email') || await ask('E-posta: ');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) { console.error('Geçersiz e-posta.'); process.exit(1); }
  const existing = db.prepare('SELECT * FROM admin_users WHERE email = ?').get(email);

  if (flag('deactivate')) {
    if (!existing) { console.error('Kullanıcı bulunamadı.'); process.exit(1); }
    db.prepare('UPDATE admin_users SET is_active = 0 WHERE id = ?').run(existing.id);
    db.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(existing.id);
    console.log('Kullanıcı devre dışı bırakıldı:', email);
    return;
  }

  const name = arg('name') || (existing ? existing.name : await ask('Ad Soyad: '));
  const password = arg('password') || await ask('Şifre (en az 10 karakter): ', true);
  if (!password || password.length < 10) { console.error('Şifre en az 10 karakter olmalı.'); process.exit(1); }

  if (existing) {
    db.prepare('UPDATE admin_users SET password_hash = ?, name = ?, is_active = 1 WHERE id = ?').run(hashPassword(password), name, existing.id);
    db.prepare('DELETE FROM admin_sessions WHERE user_id = ?').run(existing.id);
    console.log('Şifre güncellendi:', email);
  } else {
    db.prepare('INSERT INTO admin_users (name, email, password_hash) VALUES (?,?,?)').run(name, email, hashPassword(password));
    console.log('Admin kullanıcısı oluşturuldu:', email);
  }
})();
