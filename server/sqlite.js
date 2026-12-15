'use strict';
/*
 * SQLite bağlantısı.
 * Node.js'in yerleşik veritabanı kullanılır (node:sqlite, Node 22.13+): sunucuda derleme gerektirmez,
 * bu yüzden SSH'siz cPanel hostinglerde de çalışır. İsterseniz better-sqlite3'ü elle kurup SQLITE_DRIVER=better-sqlite3 ile kullanabilirsiniz.
 * Uygulamanın geri kalanı iki durumda da aynı arayüzü (prepare / exec / pragma / transaction) kullanır.
 */

function openBuiltin(file) {
  // Deneysel modül uyarısını yalnızca bu yükleme için sustur
  const emit = process.emitWarning;
  process.emitWarning = function (w, ...rest) {
    const msg = typeof w === 'string' ? w : (w && w.message) || '';
    if (/SQLite/i.test(msg)) return;
    return emit.call(process, w, ...rest);
  };
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } finally { process.emitWarning = emit; }

  const raw = new DatabaseSync(file);
  let depth = 0;
  const db = {
    driver: 'node:sqlite',
    prepare: (sql) => raw.prepare(sql),
    exec: (sql) => raw.exec(sql),
    pragma(str, opts) {
      const rows = raw.prepare('PRAGMA ' + str).all();
      if (opts && opts.simple) { const r = rows[0]; return r ? Object.values(r)[0] : undefined; }
      return rows;
    },
    transaction(fn) {
      return (...args) => {
        const sp = 'sp' + depth;
        raw.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
        depth++;
        try {
          const out = fn(...args);
          depth--;
          raw.exec(depth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
          return out;
        } catch (e) {
          depth--;
          try { raw.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`); } catch (_) { /* */ }
          throw e;
        }
      };
    },
    close: () => raw.close()
  };
  return db;
}

function open(file) {
  const prefer = process.env.SQLITE_DRIVER; // 'builtin' | 'better-sqlite3' (isteğe bağlı)
  if (prefer !== 'better-sqlite3') {
    try { return openBuiltin(file); } catch (e) {
      if (prefer === 'builtin') throw e;
    }
  }
  let Database;
  try { Database = require('better-sqlite3'); } catch (e) {
    throw new Error('SQLite kullanılamıyor: Node.js 22.13 veya üstünü seçin (yerleşik node:sqlite) ya da better-sqlite3 kurun. Ayrıntı: ' + e.message);
  }
  const db = new Database(file);
  db.driver = 'better-sqlite3';
  return db;
}

module.exports = { open };
