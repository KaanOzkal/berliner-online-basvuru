'use strict';
const fs = require('fs');
const path = require('path');
const sqlite = require('./sqlite');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = sqlite.open(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

/*
 * Şema sürümleri. Yeni değişiklik gerektiğinde dizinin sonuna yeni bir adım ekleyin;
 * mevcut adımları değiştirmeyin.
 */
const migrations = [
  `
  CREATE TABLE admin_users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_login_at TEXT
  );

  CREATE TABLE admin_sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    expires_at  TEXT NOT NULL,
    ip          TEXT,
    user_agent  TEXT
  );

  CREATE TABLE application_counters (
    year  INTEGER PRIMARY KEY,
    last  INTEGER NOT NULL
  );

  CREATE TABLE applications (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    application_no    TEXT NOT NULL UNIQUE,
    status            TEXT NOT NULL DEFAULT 'yeni'
                      CHECK (status IN ('yeni','inceleniyor','eksik_bilgi','onaylandi','reddedildi')),
    full_name         TEXT NOT NULL,
    full_name_search  TEXT NOT NULL,
    phone             TEXT NOT NULL,
    phone_digits      TEXT NOT NULL,
    email             TEXT NOT NULL COLLATE NOCASE,
    birth_date        TEXT,
    payment_model     TEXT,
    data_json         TEXT NOT NULL,
    schema_version    TEXT NOT NULL,
    idempotency_key   TEXT NOT NULL UNIQUE,
    kvkk_consent_at   TEXT NOT NULL,
    kvkk_version      TEXT NOT NULL,
    ip                TEXT,
    user_agent        TEXT,
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_app_created ON applications(created_at);
  CREATE INDEX idx_app_status  ON applications(status);
  CREATE INDEX idx_app_email   ON applications(email);
  CREATE INDEX idx_app_phone   ON applications(phone_digits);

  CREATE TABLE upload_tokens (
    token_hash     TEXT PRIMARY KEY,
    field_key      TEXT NOT NULL,
    original_name  TEXT NOT NULL,
    mime           TEXT NOT NULL,
    ext            TEXT NOT NULL,
    size           INTEGER NOT NULL,
    sha256         TEXT NOT NULL,
    temp_path      TEXT NOT NULL,
    ip             TEXT,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    used_at        TEXT
  );

  CREATE TABLE application_files (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    field_key       TEXT NOT NULL,
    original_name   TEXT NOT NULL,
    stored_path     TEXT NOT NULL,
    mime            TEXT NOT NULL,
    size            INTEGER NOT NULL,
    sha256          TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_files_app ON application_files(application_id);

  CREATE TABLE application_notes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    user_id         INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
    body            TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_notes_app ON application_notes(application_id);

  CREATE TABLE application_history (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id  INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    user_id         INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
    action          TEXT NOT NULL,
    from_status     TEXT,
    to_status       TEXT,
    detail          TEXT,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_hist_app ON application_history(application_id);
  `,
  // v2: tahmini meslek + işverenler
  `

  CREATE TABLE employers (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    city          TEXT,
    contact_name  TEXT,
    phone         TEXT,
    email         TEXT,
    positions     TEXT,
    notes         TEXT,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  ALTER TABLE applications ADD COLUMN professions TEXT;
  ALTER TABLE applications ADD COLUMN employer_id INTEGER REFERENCES employers(id) ON DELETE SET NULL;
  ALTER TABLE applications ADD COLUMN employer_assigned_at TEXT;
  CREATE INDEX idx_app_employer ON applications(employer_id);
  `,
  // v3: durumlar (inceleniyor → beklemede, + litvanya) ve tecrübe kanıtı alanları.
  // Durum listesi tablo kuralında (CHECK) olduğu için tablo yeniden kurulur; ilişkili kayıtlar korunur.
  { foreignKeysOff: true, sql: `
  CREATE TABLE applications_v3 (
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    application_no         TEXT NOT NULL UNIQUE,
    status                 TEXT NOT NULL DEFAULT 'yeni'
                           CHECK (status IN ('yeni','beklemede','eksik_bilgi','litvanya','onaylandi','reddedildi')),
    full_name              TEXT NOT NULL,
    full_name_search       TEXT NOT NULL,
    phone                  TEXT NOT NULL,
    phone_digits           TEXT NOT NULL,
    email                  TEXT NOT NULL COLLATE NOCASE,
    birth_date             TEXT,
    payment_model          TEXT,
    data_json              TEXT NOT NULL,
    schema_version         TEXT NOT NULL,
    idempotency_key        TEXT NOT NULL UNIQUE,
    kvkk_consent_at        TEXT NOT NULL,
    kvkk_version           TEXT NOT NULL,
    ip                     TEXT,
    user_agent             TEXT,
    created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    professions            TEXT,
    employer_id            INTEGER REFERENCES employers(id) ON DELETE SET NULL,
    employer_assigned_at   TEXT,
    experience_flag        TEXT,          -- NULL | 'kanit_gerekli' | 'dogrulandi'
    experience_verified_at TEXT,
    experience_verified_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL
  );
  INSERT INTO applications_v3 (id, application_no, status, full_name, full_name_search, phone, phone_digits, email, birth_date, payment_model,
    data_json, schema_version, idempotency_key, kvkk_consent_at, kvkk_version, ip, user_agent, created_at, updated_at, professions, employer_id, employer_assigned_at)
  SELECT id, application_no, CASE status WHEN 'inceleniyor' THEN 'beklemede' ELSE status END, full_name, full_name_search, phone, phone_digits, email, birth_date, payment_model,
    data_json, schema_version, idempotency_key, kvkk_consent_at, kvkk_version, ip, user_agent, created_at, updated_at, professions, employer_id, employer_assigned_at
  FROM applications;
  DROP TABLE applications;
  ALTER TABLE applications_v3 RENAME TO applications;
  CREATE INDEX idx_app_created ON applications(created_at);
  CREATE INDEX idx_app_status  ON applications(status);
  CREATE INDEX idx_app_email   ON applications(email);
  CREATE INDEX idx_app_phone   ON applications(phone_digits);
  CREATE INDEX idx_app_employer ON applications(employer_id);
  CREATE INDEX idx_app_experience ON applications(experience_flag);
  UPDATE application_history SET from_status = 'beklemede' WHERE from_status = 'inceleniyor';
  UPDATE application_history SET to_status = 'beklemede' WHERE to_status = 'inceleniyor';
  ` },
  // v4: başvuru kaynağı (Instagram, WhatsApp…) ve kişisel veri içermeyen günlük form açılış sayaçları
  `
  ALTER TABLE applications ADD COLUMN source TEXT;
  ALTER TABLE applications ADD COLUMN campaign TEXT;
  ALTER TABLE applications ADD COLUMN referrer_host TEXT;
  CREATE INDEX idx_app_source ON applications(source);
  CREATE TABLE source_visits (
    day      TEXT NOT NULL,
    source   TEXT NOT NULL,
    campaign TEXT NOT NULL DEFAULT '',
    count    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, source, campaign)
  );
  `
];

function migrate() {
  const current = db.pragma('user_version', { simple: true });
  for (let v = current; v < migrations.length; v++) {
    const m = typeof migrations[v] === 'string' ? { sql: migrations[v] } : migrations[v];
    // Tablo yeniden kurulurken ilişkili kayıtların silinmemesi için yabancı anahtarlar geçici olarak kapatılır
    if (m.foreignKeysOff) db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.transaction(() => {
        db.exec(m.sql);
        if (m.foreignKeysOff) {
          const bad = db.prepare('PRAGMA foreign_key_check').all();
          if (bad.length) throw new Error('Veri taşıma sırasında ilişki hatası: ' + JSON.stringify(bad.slice(0, 3)));
        }
        db.pragma(`user_version = ${v + 1}`);
      })();
    } finally {
      if (m.foreignKeysOff) db.exec('PRAGMA foreign_keys = ON');
    }
  }
}
migrate();

// Tahmini meslek sütunu boş olan eski kayıtları doldur
(function backfillProfessions() {
  const schema = require('../shared/form-schema');
  const rows = db.prepare('SELECT id, data_json FROM applications WHERE professions IS NULL').all();
  if (!rows.length) return;
  const upd = db.prepare('UPDATE applications SET professions = ? WHERE id = ?');
  db.transaction(() => {
    for (const r of rows) {
      let lic = [];
      try { lic = JSON.parse(r.data_json).ehliyet_siniflari || []; } catch (_) { /* */ }
      upd.run(professionsToColumn(schema.estimateProfessions(lic)), r.id);
    }
  })();
})();

function professionsToColumn(list) { return list.length ? ',' + list.join(',') + ',' : ','; }
db.professionsToColumn = professionsToColumn;

module.exports = db;
