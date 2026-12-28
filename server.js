const path = require('path');
const express = require('express');
const XLSX = require('xlsx');
const db = require('./db');
const { TIPOS, ESTADOS, MOTIVOS_BAJA, DISTRITAL_POR_DEFECTO } = require('./tipos');
const { cedulaValida, normalizarCedula, fechaValida } = require('./validar');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- utilidades ----------
class ErrorApi extends Error {
  constructor(estado, mensaje, campos) { super(mensaje); this.estado = estado; this.campos = campos; }
}
const limpiar = (v) => (v === undefined || v === null ? '' : String(v).trim());
const hoy = () => new Date().toISOString().slice(0, 10);

const SQL_ACTIVO = `
  SELECT a.*, c.nombres AS custodio_nombres, c.cedula AS custodio_cedula,
         c.distrital AS custodio_distrital, c.area AS custodio_area, c.piso AS custodio_piso,
         p.codigo AS padre_codigo
  FROM activos a
  LEFT JOIN custodios c ON c.id = a.custodio_id
  LEFT JOIN activos p ON p.id = a.padre_id`;

function aActivo(f) {
  return { ...f, dado_baja: !!f.dado_baja, atributos: JSON.parse(f.atributos || '{}') };
}
function registrar(activoId, accion, detalle) {
  db.prepare('INSERT INTO historial (activo_id, accion, detalle) VALUES (?,?,?)').run(activoId, accion, detalle || null);
}

// ---------- catálogo ----------
app.get('/api/config', (req, res) => {
  res.json({ tipos: TIPOS, estados: ESTADOS, motivosBaja: MOTIVOS_BAJA, distrital: DISTRITAL_POR_DEFECTO });
});

// ---------- resumen ----------
app.get('/api/resumen', (req, res) => {
  const total = db.prepare('SELECT COUNT(*) n FROM activos WHERE dado_baja = 0').get().n;
  const bajas = db.prepare('SELECT COUNT(*) n FROM activos WHERE dado_baja = 1').get().n;
  const custodios = db.prepare('SELECT COUNT(*) n FROM custodios').get().n;
  const porTipo = db.prepare(`SELECT tipo,
      COUNT(*) total,
      SUM(estado='Bueno') bueno, SUM(estado='Regular') regular, SUM(estado='Malo') malo
    FROM activos WHERE dado_baja = 0 GROUP BY tipo`).all();
  const limite = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const garantias = db.prepare(`SELECT a.id, a.codigo, a.tipo, a.marca, a.modelo, a.garantia_fin, c.nombres AS custodio_nombres
    FROM activos a LEFT JOIN custodios c ON c.id = a.custodio_id
    WHERE a.dado_baja = 0 AND a.garantia_fin IS NOT NULL AND a.garantia_fin <> '' AND a.garantia_fin <= ?
    ORDER BY a.garantia_fin LIMIT 50`).all(limite);
  const malos = db.prepare("SELECT COUNT(*) n FROM activos WHERE dado_baja = 0 AND estado = 'Malo'").get().n;
  res.json({ total, bajas, custodios, malos, porTipo, garantias, hoy: hoy() });
});

// ---------- custodios ----------
function validarCustodio(b, idActual) {
  const cedula = normalizarCedula(b.cedula);
  const nombres = limpiar(b.nombres).toUpperCase();
  const area = limpiar(b.area).toUpperCase();
  const distrital = limpiar(b.distrital).toUpperCase() || DISTRITAL_POR_DEFECTO;
  const piso = limpiar(b.piso) || 'N/A';
  const campos = {};
  if (!cedula) campos.cedula = 'Escribe la cédula.';
  else if (!cedulaValida(cedula)) campos.cedula = 'La cédula no es válida (10 dígitos, verifica el último).';
  if (!nombres) campos.nombres = 'Escribe los apellidos y nombres.';
  if (!area) campos.area = 'Escribe la dirección o área.';
  if (Object.keys(campos).length) throw new ErrorApi(400, 'Revisa los campos marcados.', campos);
  const repetido = db.prepare('SELECT id FROM custodios WHERE cedula = ? AND id IS NOT ?').get(cedula, idActual ?? null);
  if (repetido) throw new ErrorApi(409, 'Ya existe un custodio con esa cédula.', { cedula: 'Esta cédula ya está registrada.' });
  return { cedula, nombres, area, distrital, piso };
}

app.get('/api/custodios', (req, res) => {
  const q = `%${limpiar(req.query.q)}%`;
  const filas = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM activos a WHERE a.custodio_id = c.id AND a.dado_baja = 0) AS bienes
    FROM custodios c
    WHERE c.nombres LIKE ? OR c.cedula LIKE ? OR c.area LIKE ?
    ORDER BY c.nombres`).all(q, q, q);
  res.json(filas);
});

app.post('/api/custodios', (req, res) => {
  const c = validarCustodio(req.body);
  const r = db.prepare('INSERT INTO custodios (cedula, nombres, distrital, area, piso) VALUES (@cedula,@nombres,@distrital,@area,@piso)').run(c);
  res.status(201).json({ id: r.lastInsertRowid, ...c });
});

app.put('/api/custodios/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM custodios WHERE id = ?').get(id)) throw new ErrorApi(404, 'El custodio no existe.');
  const c = validarCustodio(req.body, id);
  db.prepare('UPDATE custodios SET cedula=@cedula, nombres=@nombres, distrital=@distrital, area=@area, piso=@piso WHERE id=@id').run({ ...c, id });
  res.json({ id, ...c });
});

app.delete('/api/custodios/:id', (req, res) => {
  const id = Number(req.params.id);
  const n = db.prepare('SELECT COUNT(*) n FROM activos WHERE custodio_id = ?').get(id).n;
  if (n > 0) throw new ErrorApi(409, `No se puede eliminar: tiene ${n} bien(es) asociados. Reasígnalos a otro custodio primero.`);
  db.prepare('DELETE FROM custodios WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---------- activos ----------
function validarActivo(b, tipoFijo, idActual) {
  const tipo = tipoFijo || limpiar(b.tipo);
  const cfg = TIPOS[tipo];
  const campos = {};
  if (!cfg) throw new ErrorApi(400, 'Elige un tipo de bien.', { tipo: 'Elige un tipo de bien.' });

  const codigo = limpiar(b.codigo).toUpperCase();
  if (!codigo) campos.codigo = 'Escribe el código de activo fijo.';

  const estado = limpiar(b.estado);
  if (!ESTADOS.includes(estado)) campos.estado = 'Elige el estado del bien.';

  const custodio_id = b.custodio_id ? Number(b.custodio_id) : null;
  if (!custodio_id) campos.custodio_id = 'Elige el custodio.';
  else if (!db.prepare('SELECT 1 FROM custodios WHERE id = ?').get(custodio_id)) campos.custodio_id = 'El custodio no existe.';

  const fechas = {};
  for (const k of ['fecha_compra', 'garantia_inicio', 'garantia_fin']) {
    const v = limpiar(b[k]);
    if (v && !fechaValida(v)) campos[k] = 'Fecha no válida.';
    fechas[k] = v || null;
  }
  if (fechas.garantia_inicio && fechas.garantia_fin && fechas.garantia_fin < fechas.garantia_inicio) {
    campos.garantia_fin = 'La fecha final no puede ser anterior a la inicial.';
  }

  let padre_id = null;
  if (b.padre_id) {
    padre_id = Number(b.padre_id);
    const padre = db.prepare('SELECT id, tipo FROM activos WHERE id = ?').get(padre_id);
    if (!cfg.periferico) campos.padre_id = 'Solo monitores, teclados y mouse pueden asociarse a un equipo.';
    else if (!padre || !TIPOS[padre.tipo]?.equipo_principal) campos.padre_id = 'Elige una PC o laptop válida.';
    else if (padre.id === idActual) campos.padre_id = 'Un bien no puede asociarse a sí mismo.';
  }

  const atributos = {};
  for (const f of cfg.campos) {
    const raw = b.atributos ? b.atributos[f.key] : undefined;
    if (f.tipo === 'si_no') atributos[f.key] = raw === true || raw === 'true' || raw === 'X';
    else {
      const v = limpiar(raw);
      if (v && f.tipo === 'lista' && !f.opciones.includes(v)) campos['attr_' + f.key] = 'Elige una opción de la lista.';
      if (v && f.tipo === 'numero' && !/^\d+(\.\d+)?$/.test(v)) campos['attr_' + f.key] = 'Escribe solo un número.';
      atributos[f.key] = v;
    }
  }

  if (Object.keys(campos).length) throw new ErrorApi(400, 'Revisa los campos marcados.', campos);

  const repetido = db.prepare('SELECT id FROM activos WHERE codigo = ? AND id IS NOT ?').get(codigo, idActual ?? null);
  if (repetido) throw new ErrorApi(409, 'Ya existe un bien con ese código.', { codigo: 'Este código ya está registrado.' });

  return {
    codigo, tipo, estado, custodio_id, padre_id,
    serie: limpiar(b.serie), marca: limpiar(b.marca), modelo: limpiar(b.modelo),
    proveedor: limpiar(b.proveedor), observaciones: limpiar(b.observaciones),
    ...fechas, atributos: JSON.stringify(atributos),
  };
}

app.get('/api/activos', (req, res) => {
  const donde = ['a.dado_baja = @baja'];
  const p = { baja: req.query.baja === '1' ? 1 : 0 };
  if (req.query.tipo) { donde.push('a.tipo = @tipo'); p.tipo = req.query.tipo; }
  if (req.query.estado) { donde.push('a.estado = @estado'); p.estado = req.query.estado; }
  if (req.query.custodio_id) { donde.push('a.custodio_id = @custodio_id'); p.custodio_id = Number(req.query.custodio_id); }
  if (limpiar(req.query.q)) {
    donde.push(`(a.codigo LIKE @q OR a.serie LIKE @q OR a.marca LIKE @q OR a.modelo LIKE @q
                 OR c.nombres LIKE @q OR c.cedula LIKE @q OR c.area LIKE @q)`);
    p.q = `%${limpiar(req.query.q)}%`;
  }
  const filas = db.prepare(`${SQL_ACTIVO} WHERE ${donde.join(' AND ')} ORDER BY a.tipo, a.codigo`).all(p);
  res.json(filas.map(aActivo));
});

app.get('/api/activos/:id', (req, res) => {
  const f = db.prepare(`${SQL_ACTIVO} WHERE a.id = ?`).get(Number(req.params.id));
  if (!f) throw new ErrorApi(404, 'El bien no existe.');
  const periféricos = db.prepare('SELECT id, codigo, tipo FROM activos WHERE padre_id = ? AND dado_baja = 0').all(f.id);
  res.json({ ...aActivo(f), perifericos: periféricos });
});

app.get('/api/activos/:id/historial', (req, res) => {
  res.json(db.prepare('SELECT accion, detalle, fecha FROM historial WHERE activo_id = ? ORDER BY id DESC').all(Number(req.params.id)));
});

app.post('/api/activos', (req, res) => {
  const a = validarActivo(req.body);
  const r = db.transaction(() => {
    const info = db.prepare(`INSERT INTO activos
      (codigo,tipo,serie,marca,modelo,estado,custodio_id,padre_id,fecha_compra,garantia_inicio,garantia_fin,proveedor,observaciones,atributos)
      VALUES (@codigo,@tipo,@serie,@marca,@modelo,@estado,@custodio_id,@padre_id,@fecha_compra,@garantia_inicio,@garantia_fin,@proveedor,@observaciones,@atributos)`).run(a);
    registrar(info.lastInsertRowid, 'Alta', `Registrado como ${TIPOS[a.tipo].etiqueta}, estado ${a.estado}.`);
    return info.lastInsertRowid;
  })();
  res.status(201).json({ id: r });
});

const ETIQUETAS = {
  serie: 'Serie', marca: 'Marca', modelo: 'Modelo', estado: 'Estado', custodio_id: 'Custodio', padre_id: 'Equipo asociado',
  fecha_compra: 'Fecha de compra', garantia_inicio: 'Inicio de garantía', garantia_fin: 'Fin de garantía',
  proveedor: 'Proveedor', observaciones: 'Observaciones', codigo: 'Código',
};

app.put('/api/activos/:id', (req, res) => {
  const id = Number(req.params.id);
  const actual = db.prepare('SELECT * FROM activos WHERE id = ?').get(id);
  if (!actual) throw new ErrorApi(404, 'El bien no existe.');
  if (actual.dado_baja) throw new ErrorApi(409, 'Este bien está dado de baja. Reactívalo para poder editarlo.');
  const a = validarActivo(req.body, actual.tipo, id);

  const cambios = [];
  for (const k of Object.keys(ETIQUETAS)) {
    if ((actual[k] ?? '') !== (a[k] ?? '')) cambios.push(ETIQUETAS[k]);
  }
  const antes = JSON.parse(actual.atributos || '{}'), despues = JSON.parse(a.atributos);
  for (const f of TIPOS[actual.tipo].campos) {
    if ((antes[f.key] ?? '') !== (despues[f.key] ?? '')) cambios.push(f.label);
  }

  db.transaction(() => {
    db.prepare(`UPDATE activos SET codigo=@codigo, serie=@serie, marca=@marca, modelo=@modelo, estado=@estado,
      custodio_id=@custodio_id, padre_id=@padre_id, fecha_compra=@fecha_compra, garantia_inicio=@garantia_inicio,
      garantia_fin=@garantia_fin, proveedor=@proveedor, observaciones=@observaciones, atributos=@atributos,
      actualizado=datetime('now','localtime') WHERE id=@id`).run({ ...a, id });
    if (cambios.length) registrar(id, 'Cambio', 'Se modificó: ' + cambios.join(', ') + '.');
  })();
  res.json({ id, cambios });
});

app.post('/api/activos/:id/baja', (req, res) => {
  const id = Number(req.params.id);
  const actual = db.prepare('SELECT * FROM activos WHERE id = ?').get(id);
  if (!actual) throw new ErrorApi(404, 'El bien no existe.');
  if (actual.dado_baja) throw new ErrorApi(409, 'El bien ya está dado de baja.');
  const motivo = limpiar(req.body.motivo);
  const fecha = limpiar(req.body.fecha_baja) || hoy();
  const detalle = limpiar(req.body.detalle);
  if (!MOTIVOS_BAJA.includes(motivo)) throw new ErrorApi(400, 'Elige el motivo de la baja.', { motivo: 'Elige el motivo.' });
  if (!fechaValida(fecha)) throw new ErrorApi(400, 'La fecha de baja no es válida.', { fecha_baja: 'Fecha no válida.' });
  const motivoTxt = detalle ? `${motivo}: ${detalle}` : motivo;
  db.transaction(() => {
    db.prepare("UPDATE activos SET dado_baja=1, fecha_baja=?, motivo_baja=?, actualizado=datetime('now','localtime') WHERE id=?").run(fecha, motivoTxt, id);
    registrar(id, 'Baja', `${motivoTxt} (${fecha}).`);
  })();
  res.json({ ok: true });
});

app.post('/api/activos/:id/reactivar', (req, res) => {
  const id = Number(req.params.id);
  const actual = db.prepare('SELECT * FROM activos WHERE id = ?').get(id);
  if (!actual) throw new ErrorApi(404, 'El bien no existe.');
  if (!actual.dado_baja) throw new ErrorApi(409, 'El bien ya está activo.');
  db.transaction(() => {
    db.prepare("UPDATE activos SET dado_baja=0, fecha_baja=NULL, motivo_baja=NULL, actualizado=datetime('now','localtime') WHERE id=?").run(id);
    registrar(id, 'Reactivación', 'El bien volvió al inventario.');
  })();
  res.json({ ok: true });
});

// ---------- exportación a Excel (mismo orden de columnas que el libro original) ----------
app.get('/api/exportar', (req, res) => {
  const libro = XLSX.utils.book_new();
  const cab = ['Código - Activo Fijo', 'Tipo de Activo', 'Serie', 'Marca', 'Modelo', 'Estado del Activo'];
  const cola = ['Dirección Distrital', 'Dirección / Área', 'Piso', 'Usuario asignado', 'Cédula',
    'Fecha de compra', 'Garantía: fecha de inicio', 'Garantía: fecha fin', 'Proveedor del Equipo', 'Observaciones'];

  const cust = db.prepare('SELECT distrital, cedula, piso, nombres, area FROM custodios ORDER BY nombres').all();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([
    ['Dirección Distrital', 'Cédula', 'Piso', 'APELLIDOS Y NOMBRES', 'Dirección / Área'],
    ...cust.map((c) => [c.distrital, c.cedula, c.piso, c.nombres, c.area]),
  ]), 'CUSTODIO');

  const fila = (a, cfg) => {
    const at = JSON.parse(a.atributos || '{}');
    return [a.codigo, cfg.etiqueta, a.serie, a.marca, a.modelo, a.estado,
      ...cfg.campos.map((f) => (f.tipo === 'si_no' ? (at[f.key] ? 'X' : '') : (at[f.key] ?? ''))),
      a.custodio_distrital, a.custodio_area, a.custodio_piso, a.custodio_nombres, a.custodio_cedula,
      a.fecha_compra, a.garantia_inicio, a.garantia_fin, a.proveedor, a.observaciones];
  };

  for (const [tipo, cfg] of Object.entries(TIPOS)) {
    const filas = db.prepare(`${SQL_ACTIVO} WHERE a.tipo = ? AND a.dado_baja = 0 ORDER BY a.codigo`).all(tipo);
    const encabezado = [...cab, ...cfg.campos.map((f) => f.label), ...cola];
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([encabezado, ...filas.map((a) => fila(a, cfg))]), cfg.hoja);
  }

  const bajas = db.prepare(`${SQL_ACTIVO} WHERE a.dado_baja = 1 ORDER BY a.fecha_baja DESC`).all();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([
    ['Código', 'Tipo', 'Marca', 'Modelo', 'Serie', 'Último custodio', 'Fecha de baja', 'Motivo'],
    ...bajas.map((a) => [a.codigo, TIPOS[a.tipo]?.etiqueta ?? a.tipo, a.marca, a.modelo, a.serie, a.custodio_nombres, a.fecha_baja, a.motivo_baja]),
  ]), 'BAJAS');

  const buf = XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Inventario_bienes_tecnologicos_${hoy()}.xlsx"`);
  res.send(buf);
});

// ---------- errores ----------
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use((err, req, res, next) => {
  if (err instanceof ErrorApi) return res.status(err.estado).json({ error: err.message, campos: err.campos || {} });
  console.error(err);
  res.status(500).json({ error: 'Ocurrió un error inesperado. Revisa la consola del servidor.' });
});

// Por seguridad (hay cédulas), solo escucha en este equipo. Para abrirlo a la red: HOST=0.0.0.0 npm start
const PUERTO = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';
app.listen(PUERTO, HOST, () => {
  console.log(`\n  Inventario de bienes tecnológicos listo en http://localhost:${PUERTO}\n  (Ctrl + C para detenerlo)\n`);
});
