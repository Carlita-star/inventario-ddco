const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const dir = path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new Database(path.join(dir, 'inventario.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS custodios (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  cedula    TEXT NOT NULL UNIQUE,
  nombres   TEXT NOT NULL,
  distrital TEXT NOT NULL,
  area      TEXT NOT NULL,
  piso      TEXT NOT NULL DEFAULT 'N/A',
  creado    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS activos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo         TEXT NOT NULL UNIQUE,
  tipo           TEXT NOT NULL,
  serie          TEXT,
  marca          TEXT,
  modelo         TEXT,
  estado         TEXT NOT NULL CHECK (estado IN ('Bueno','Regular','Malo')),
  custodio_id    INTEGER REFERENCES custodios(id),
  padre_id       INTEGER REFERENCES activos(id),
  fecha_compra   TEXT,
  garantia_inicio TEXT,
  garantia_fin   TEXT,
  proveedor      TEXT,
  observaciones  TEXT,
  atributos      TEXT NOT NULL DEFAULT '{}',
  dado_baja      INTEGER NOT NULL DEFAULT 0,
  fecha_baja     TEXT,
  motivo_baja    TEXT,
  creado         TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  actualizado    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_activos_tipo ON activos(tipo);
CREATE INDEX IF NOT EXISTS idx_activos_custodio ON activos(custodio_id);

CREATE TABLE IF NOT EXISTS historial (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  activo_id INTEGER NOT NULL REFERENCES activos(id),
  accion    TEXT NOT NULL,
  detalle   TEXT,
  fecha     TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_historial_activo ON historial(activo_id);
`);

module.exports = db;
