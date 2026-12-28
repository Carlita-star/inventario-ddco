// Importa custodios y bienes desde el libro original (.xlsm / .xlsx).
// Uso: npm run importar      (usa datos/Inventarios_de_bienes_Tecnologicos_DDCO.xlsm)
//  o:  node scripts/importar-xlsm.js ruta/al/archivo.xlsm
// Se puede ejecutar varias veces: no duplica (busca por cédula y por código).

const path = require('path');
const XLSX = require('xlsx');
const db = require('../db');
const { TIPOS, ESTADOS, DISTRITAL_POR_DEFECTO } = require('../tipos');
const { cedulaValida, normalizarCedula, fechaValida } = require('../validar');

const archivo = process.argv[2];
if (!archivo) { console.error('Indica el archivo: node scripts/importar-xlsm.js ruta/archivo.xlsm'); process.exit(1); }

const libro = XLSX.readFile(path.resolve(archivo), { cellDates: true });
const avisos = [];
const aviso = (m) => avisos.push(m);
const txt = (v) => (v === undefined || v === null ? '' : String(v).trim());

function aFecha(v) {
  if (v instanceof Date && !isNaN(v)) {
    // SheetJS devuelve la fecha a medianoche UTC desplazada; usamos la parte UTC +12h para evitar saltos de día.
    return new Date(v.getTime() + 12 * 3600 * 1000).toISOString().slice(0, 10);
  }
  const s = txt(v);
  if (!s) return null;
  if (fechaValida(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/); // dd/mm/aaaa
  if (m) { const f = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (fechaValida(f)) return f; }
  return null;
}

// ---------- 1. Custodios ----------
const hojaCust = libro.Sheets['CUSTODIO'];
let nuevosCust = 0, existentesCust = 0;
const buscarCust = db.prepare('SELECT id FROM custodios WHERE cedula = ?');
const crearCust = db.prepare('INSERT INTO custodios (cedula, nombres, distrital, area, piso) VALUES (?,?,?,?,?)');

function asegurarCustodio({ cedula, nombres, distrital, area, piso }, origen) {
  const ced = normalizarCedula(cedula);
  if (!ced) return null;
  const ya = buscarCust.get(ced);
  if (ya) { existentesCust++; return ya.id; }
  if (!cedulaValida(ced)) aviso(`${origen}: la cédula ${ced} (${nombres}) no pasa la validación; se importó igual, revísala.`);
  const r = crearCust.run(ced, txt(nombres).toUpperCase() || 'SIN NOMBRE', txt(distrital).toUpperCase() || DISTRITAL_POR_DEFECTO,
    txt(area).toUpperCase() || 'SIN ÁREA', txt(piso) || 'N/A');
  nuevosCust++;
  return r.lastInsertRowid;
}

if (hojaCust) {
  const filas = XLSX.utils.sheet_to_json(hojaCust, { header: 1, defval: '', raw: true });
  // Columnas: A Distrital, B Cédula, C Piso, D Nombres, E Área. La fila 1 es el encabezado.
  filas.slice(1).forEach((f, i) => {
    if (!txt(f[1]) && !txt(f[3])) return;
    if (!txt(f[1])) { aviso(`CUSTODIO fila ${i + 2}: sin cédula (${txt(f[3])}); no se importó.`); return; }
    asegurarCustodio({ distrital: f[0], cedula: f[1], piso: f[2], nombres: f[3], area: f[4] }, `CUSTODIO fila ${i + 2}`);
  });
} else aviso('No se encontró la hoja CUSTODIO.');

// ---------- 2. Bienes ----------
// Estructura de cada hoja: 6 columnas comunes + campos del tipo + 10 columnas finales (ubicación, usuario, fechas...).
const porHoja = {};
for (const [tipo, cfg] of Object.entries(TIPOS)) {
  for (const n of [cfg.hoja, tipo, ...(cfg.alias || [])]) porHoja[n.toUpperCase()] = tipo;
}

let nuevosAct = 0, omitidos = 0;
const existe = db.prepare('SELECT id FROM activos WHERE codigo = ?');
const crearAct = db.prepare(`INSERT INTO activos
  (codigo,tipo,serie,marca,modelo,estado,custodio_id,fecha_compra,garantia_inicio,garantia_fin,proveedor,observaciones,atributos)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
const log = db.prepare('INSERT INTO historial (activo_id, accion, detalle) VALUES (?,?,?)');

db.transaction(() => {
  for (const nombreHoja of libro.SheetNames) {
    const tipo = porHoja[nombreHoja.toUpperCase().trim()];
    if (!tipo) continue;
    const cfg = TIPOS[tipo];
    const filas = XLSX.utils.sheet_to_json(libro.Sheets[nombreHoja], { header: 1, defval: '', raw: true });
    const total = (filas[0] || []).length;
    const inicioCola = Math.max(6 + cfg.campos.length, total - 10);

    filas.slice(2).forEach((f, i) => {
      const donde = `${nombreHoja} fila ${i + 3}`;
      const codigo = txt(f[0]).toUpperCase();
      if (!codigo) { if (f.some((c) => txt(c))) aviso(`${donde}: sin código de activo; no se importó.`); return; }
      if (existe.get(codigo)) { omitidos++; return; }

      let estado = txt(f[5]);
      estado = estado.charAt(0).toUpperCase() + estado.slice(1).toLowerCase();
      if (!ESTADOS.includes(estado)) { aviso(`${donde}: estado "${txt(f[5])}" no reconocido; se dejó "Regular".`); estado = 'Regular'; }

      const atributos = {};
      cfg.campos.forEach((c, k) => {
        const v = f[6 + k];
        if (c.tipo === 'si_no') atributos[c.key] = txt(v).toUpperCase() === 'X' || txt(v).toUpperCase() === 'SI' || txt(v).toUpperCase() === 'SÍ';
        else atributos[c.key] = txt(v);
      });

      const c = inicioCola; // distrital, área, piso, usuario, cédula, f.compra, g.inicio, g.fin, proveedor, obs.
      const custodioId = asegurarCustodio(
        { distrital: f[c], area: f[c + 1], piso: f[c + 2], nombres: f[c + 3], cedula: f[c + 4] }, donde);
      if (!custodioId) aviso(`${donde} (${codigo}): sin custodio identificable; quedó sin custodio y deberás asignarlo.`);

      const fechas = [5, 6, 7].map((d) => {
        const bruto = f[c + d];
        const ok = aFecha(bruto);
        if (txt(bruto) && !ok) aviso(`${donde}: fecha "${txt(bruto)}" no reconocida; se dejó vacía.`);
        return ok;
      });

      const r = crearAct.run(codigo, tipo, txt(f[2]), txt(f[3]), txt(f[4]), estado, custodioId,
        fechas[0], fechas[1], fechas[2], txt(f[c + 8]), txt(f[c + 9]), JSON.stringify(atributos));
      log.run(r.lastInsertRowid, 'Alta', 'Importado desde el libro de Excel original.');
      nuevosAct++;
    });
  }
})();

console.log('\nImportación terminada');
console.log(`  Custodios nuevos:      ${nuevosCust}`);
console.log(`  Bienes nuevos:         ${nuevosAct}`);
console.log(`  Bienes ya existentes:  ${omitidos} (se omitieron)`);
if (avisos.length) {
  console.log(`\nAvisos (${avisos.length}):`);
  avisos.forEach((a) => console.log('  - ' + a));
} else console.log('\nSin avisos.');
