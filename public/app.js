'use strict';

// ============ utilidades ============
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaCorta = (f) => (f ? f.split('-').reverse().join('/') : '');

let config = null;
let vista = 'resumen';
const filtros = { q: '', tipo: '', estado: '', baja: false, qCust: '' };

async function api(url, opciones = {}) {
  const res = await fetch(url, {
    method: opciones.method || 'GET',
    headers: opciones.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(datos.error || 'Error inesperado.'); e.campos = datos.campos || {}; throw e; }
  return datos;
}

function aviso(texto, malo = false) {
  const d = document.createElement('div');
  d.className = 'aviso' + (malo ? ' mal' : '');
  d.textContent = texto;
  $('#avisos').appendChild(d);
  setTimeout(() => d.remove(), 4000);
}

function pillEstado(e) { return `<span class="pill ${esc(e)}">${esc(e)}</span>`; }

// ============ modal ============
let accionGuardar = null;
let enfocarAntes = null;

function abrirModal(titulo, cuerpo, onGuardar, textoGuardar = 'Guardar') {
  enfocarAntes = document.activeElement;
  $('#modal-titulo').textContent = titulo;
  $('#modal-cuerpo').innerHTML = cuerpo;
  $('#modal-error').textContent = '';
  $('#modal-guardar').textContent = textoGuardar;
  $('#modal-guardar').className = 'boton' + (textoGuardar.startsWith('Dar de baja') ? ' peligro' : '');
  accionGuardar = onGuardar;
  $('#capa').hidden = false;
  const primero = $('#modal-cuerpo input:not([disabled]), #modal-cuerpo select:not([disabled])');
  if (primero) primero.focus();
}
function cerrarModal() { $('#capa').hidden = true; accionGuardar = null; if (enfocarAntes) enfocarAntes.focus(); }

$('#modal-cerrar').onclick = cerrarModal;
$('#modal-cancelar').onclick = cerrarModal;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#capa').hidden) cerrarModal(); });
$('#modal-guardar').onclick = async () => {
  if (!accionGuardar) return;
  const btn = $('#modal-guardar');
  btn.disabled = true;
  limpiarErrores();
  try { await accionGuardar(); }
  catch (e) { mostrarErrores(e); }
  finally { btn.disabled = false; }
};

function limpiarErrores() {
  $('#modal-error').textContent = '';
  document.querySelectorAll('#modal-cuerpo .campo').forEach((c) => { c.classList.remove('con-error'); const x = $('.err', c); if (x) x.textContent = ''; });
}
function mostrarErrores(e) {
  $('#modal-error').textContent = e.message;
  let primero = null;
  for (const [campo, msg] of Object.entries(e.campos || {})) {
    const caja = document.querySelector(`#modal-cuerpo [data-campo="${campo}"]`);
    if (!caja) continue;
    caja.classList.add('con-error');
    $('.err', caja).textContent = msg;
    primero = primero || $('input,select,textarea', caja);
  }
  if (primero) primero.focus();
}

// Genera un campo de formulario
function campo({ nombre, etiqueta, tipo = 'text', valor = '', opciones, ancho, deshabilitado, extra = '' }) {
  const id = 'f_' + nombre;
  const dis = deshabilitado ? 'disabled' : '';
  let control;
  if (opciones) {
    control = `<select id="${id}" name="${nombre}" ${dis}><option value="">Elegir…</option>` +
      opciones.map((o) => `<option value="${esc(o.v ?? o)}" ${(o.v ?? o) == valor ? 'selected' : ''}>${esc(o.t ?? o)}</option>`).join('') + '</select>';
  } else if (tipo === 'textarea') {
    control = `<textarea id="${id}" name="${nombre}" rows="2" ${dis}>${esc(valor)}</textarea>`;
  } else if (tipo === 'check') {
    return `<div class="campo check" data-campo="${nombre}"><label><input type="checkbox" id="${id}" name="${nombre}" ${valor ? 'checked' : ''}> ${esc(etiqueta)}</label><div class="err"></div></div>`;
  } else {
    control = `<input id="${id}" name="${nombre}" type="${tipo}" value="${esc(valor)}" ${extra} ${dis}>`;
  }
  return `<div class="campo ${ancho ? 'ancho' : ''}" data-campo="${nombre}"><label for="${id}">${esc(etiqueta)}</label>${control}<div class="err"></div></div>`;
}
const val = (n) => { const el = $(`#modal-cuerpo [name="${n}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value.trim()) : ''; };

// ============ navegación ============
$('#menu').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-vista]');
  if (!b) return;
  irA(b.dataset.vista);
});
function irA(v) {
  vista = v;
  document.querySelectorAll('#menu button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === v));
  pintar();
}
function pintar() {
  ({ resumen: vistaResumen, bienes: vistaBienes, custodios: vistaCustodios })[vista]();
}

// ============ resumen ============
async function vistaResumen() {
  const r = await api('/api/resumen');
  const filas = r.porTipo.map((t) => {
    const tot = t.total || 1;
    return `<tr><td>${esc(config.tipos[t.tipo]?.etiqueta || t.tipo)}</td><td><b>${t.total}</b></td>
      <td><div class="barra-estado" title="Bueno ${t.bueno}, Regular ${t.regular}, Malo ${t.malo}">
        <i class="b" style="width:${t.bueno / tot * 100}%"></i><i class="r" style="width:${t.regular / tot * 100}%"></i><i class="m" style="width:${t.malo / tot * 100}%"></i></div></td>
      <td class="tenue">${t.bueno} bueno · ${t.regular} regular · ${t.malo} malo</td></tr>`;
  }).join('');
  const gar = r.garantias.map((g) => {
    const vencida = g.garantia_fin < r.hoy;
    return `<tr><td class="codigo">${esc(g.codigo)}</td><td>${esc(config.tipos[g.tipo]?.etiqueta || g.tipo)}</td>
      <td>${fechaCorta(g.garantia_fin)}<div class="tenue">${vencida ? 'Vencida' : 'Por vencer'}</div></td></tr>`;
  }).join('');
  $('#contenido').innerHTML = `
    <h1>Resumen</h1><p class="sub">Estado actual del inventario.</p>
    <div class="cifras">
      <div class="cifra"><b>${r.total}</b><span>bienes en inventario</span></div>
      <div class="cifra ${r.malos ? 'alerta' : ''}"><b>${r.malos}</b><span>en mal estado</span></div>
      <div class="cifra"><b>${r.custodios}</b><span>custodios</span></div>
      <div class="cifra"><b>${r.bajas}</b><span>bienes dados de baja</span></div>
    </div>
    <div class="dos">
      <section><h2>Bienes por tipo</h2><div class="tabla-caja"><table>
        <thead><tr><th>Tipo</th><th>Total</th><th>Estado</th><th></th></tr></thead>
        <tbody>${filas || '<tr><td colspan="4" class="vacio">Aún no hay bienes registrados. Usa «Bienes → Nuevo bien».</td></tr>'}</tbody></table></div></section>
      <section><h2>Garantías vencidas o que vencen en 90 días</h2><div class="tabla-caja"><table>
        <thead><tr><th>Código</th><th>Tipo</th><th>Fin de garantía</th></tr></thead>
        <tbody>${gar || '<tr><td colspan="3" class="vacio">Ninguna garantía requiere atención.</td></tr>'}</tbody></table></div></section>
    </div>`;
}

// ============ bienes ============
async function vistaBienes() {
  $('#contenido').innerHTML = `
    <h1>Bienes tecnológicos</h1><p class="sub">Altas, cambios y bajas de los equipos del inventario.</p>
    <div class="barra">
      <input type="search" id="b_q" placeholder="Buscar código, serie, marca o custodio" value="${esc(filtros.q)}" aria-label="Buscar">
      <select id="b_tipo" aria-label="Tipo"><option value="">Todos los tipos</option>${Object.entries(config.tipos).map(([k, t]) => `<option value="${esc(k)}" ${filtros.tipo === k ? 'selected' : ''}>${esc(t.etiqueta)}</option>`).join('')}</select>
      <select id="b_estado" aria-label="Estado"><option value="">Todos los estados</option>${config.estados.map((e) => `<option ${filtros.estado === e ? 'selected' : ''}>${e}</option>`).join('')}</select>
      <label class="marca-check"><input type="checkbox" id="b_baja" ${filtros.baja ? 'checked' : ''}> Ver dados de baja</label>
      <span class="espacio"></span>
      <button class="boton" id="b_nuevo">Nuevo bien</button>
    </div>
    <div class="tabla-caja" id="b_tabla"></div>`;
  let t;
  $('#b_q').oninput = (e) => { filtros.q = e.target.value; clearTimeout(t); t = setTimeout(cargarBienes, 250); };
  $('#b_tipo').onchange = (e) => { filtros.tipo = e.target.value; cargarBienes(); };
  $('#b_estado').onchange = (e) => { filtros.estado = e.target.value; cargarBienes(); };
  $('#b_baja').onchange = (e) => { filtros.baja = e.target.checked; cargarBienes(); };
  $('#b_nuevo').onclick = () => formBien();
  cargarBienes();
}

async function cargarBienes() {
  const p = new URLSearchParams({ q: filtros.q, tipo: filtros.tipo, estado: filtros.estado, baja: filtros.baja ? '1' : '0' });
  const lista = await api('/api/activos?' + p);
  const caja = $('#b_tabla');
  if (!lista.length) {
    caja.innerHTML = `<div class="vacio">${filtros.q || filtros.tipo || filtros.estado ? 'Ningún bien coincide con la búsqueda.' : filtros.baja ? 'No hay bienes dados de baja.' : 'Aún no hay bienes. Pulsa «Nuevo bien» para registrar el primero.'}</div>`;
    return;
  }
  caja.innerHTML = `<table><thead><tr><th>Código</th><th>Tipo</th><th>Marca y modelo</th><th>Serie</th><th>Estado</th><th>Custodio</th><th>${filtros.baja ? 'Baja' : 'Fin de garantía'}</th><th></th></tr></thead><tbody>` +
    lista.map((a) => `<tr>
      <td class="codigo">${esc(a.codigo)}${a.padre_codigo ? `<div class="tenue">de ${esc(a.padre_codigo)}</div>` : ''}</td>
      <td>${esc(config.tipos[a.tipo]?.etiqueta || a.tipo)}</td>
      <td>${esc([a.marca, a.modelo].filter(Boolean).join(' '))}</td>
      <td>${esc(a.serie)}</td>
      <td>${a.dado_baja ? '<span class="pill baja">De baja</span>' : pillEstado(a.estado)}</td>
      <td>${esc(a.custodio_nombres || 'Sin custodio')}<div class="tenue">${esc(a.custodio_area || '')}${a.custodio_piso && a.custodio_piso !== 'N/A' ? ' · piso ' + esc(a.custodio_piso) : ''}</div></td>
      <td>${a.dado_baja ? `${fechaCorta(a.fecha_baja)}<div class="tenue">${esc(a.motivo_baja)}</div>` : fechaCorta(a.garantia_fin)}</td>
      <td class="acciones">${a.dado_baja
        ? `<button class="boton secundario mini" data-accion="reactivar" data-id="${a.id}">Reactivar</button>`
        : `<button class="boton secundario mini" data-accion="editar" data-id="${a.id}">Editar</button><button class="boton secundario mini" data-accion="baja" data-id="${a.id}" data-codigo="${esc(a.codigo)}">Dar de baja</button>`}</td>
    </tr>`).join('') + '</tbody></table>';
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-accion]');
  if (!b) return;
  const id = Number(b.dataset.id);
  try {
    if (b.dataset.accion === 'editar') formBien(await api('/api/activos/' + id));
    if (b.dataset.accion === 'baja') formBaja(id, b.dataset.codigo);
    if (b.dataset.accion === 'reactivar') {
      if (!confirm('¿Reactivar este bien? Volverá a aparecer en el inventario.')) return;
      await api(`/api/activos/${id}/reactivar`, { method: 'POST', body: {} });
      aviso('Bien reactivado.'); cargarBienes();
    }
    if (b.dataset.accion === 'editar-cust') formCustodio(JSON.parse(b.dataset.cust));
    if (b.dataset.accion === 'borrar-cust') {
      if (!confirm(`¿Eliminar a ${b.dataset.nombre}? Esta acción no se puede deshacer.`)) return;
      await api('/api/custodios/' + id, { method: 'DELETE' });
      aviso('Custodio eliminado.'); cargarCustodios();
    }
  } catch (err) { aviso(err.message, true); }
});

async function formBien(a = null) {
  const edit = !!a;
  const custodios = await api('/api/custodios');
  const etiquetaCust = (c) => `${c.nombres} — ${c.cedula}`;
  const mapa = new Map(custodios.map((c) => [etiquetaCust(c), c]));
  const equipos = [...(await api('/api/activos?tipo=PC%20ESCRITORIO')), ...(await api('/api/activos?tipo=LAPTOP'))];
  const tipoInicial = a ? a.tipo : '';

  const cuerpo = `
    <div class="rejilla">
      ${campo({ nombre: 'tipo', etiqueta: 'Tipo de bien', valor: tipoInicial, opciones: Object.entries(config.tipos).map(([k, t]) => ({ v: k, t: t.etiqueta })), deshabilitado: edit })}
      ${campo({ nombre: 'codigo', etiqueta: 'Código de activo fijo', valor: a?.codigo })}
      ${campo({ nombre: 'estado', etiqueta: 'Estado', valor: a?.estado, opciones: config.estados })}
    </div>
    <div class="rejilla">
      ${campo({ nombre: 'marca', etiqueta: 'Marca', valor: a?.marca })}
      ${campo({ nombre: 'modelo', etiqueta: 'Modelo', valor: a?.modelo })}
      ${campo({ nombre: 'serie', etiqueta: 'Serie', valor: a?.serie })}
    </div>
    <fieldset id="espec" hidden><legend>Características</legend><div class="rejilla" id="espec-campos"></div></fieldset>
    <fieldset><legend>Custodio</legend>
      <div class="rejilla">
        <div class="campo ancho" data-campo="custodio_id"><label for="f_custodio">Buscar por nombre o cédula</label>
          <input id="f_custodio" type="text" list="lista-cust" autocomplete="off" value="${a ? esc(etiquetaCust({ nombres: a.custodio_nombres, cedula: a.custodio_cedula })) : ''}" placeholder="Empieza a escribir…">
          <datalist id="lista-cust">${custodios.map((c) => `<option value="${esc(etiquetaCust(c))}"></option>`).join('')}</datalist>
          <div class="err"></div>
          <div class="ficha-custodio" id="ficha"></div>
        </div>
      </div>
    </fieldset>
    <div class="rejilla" id="bloque-padre" hidden>
      ${campo({ nombre: 'padre_id', etiqueta: 'Equipo al que pertenece (opcional)', valor: a?.padre_id, opciones: equipos.map((q) => ({ v: q.id, t: `${q.codigo} · ${config.tipos[q.tipo].etiqueta}${q.custodio_nombres ? ' · ' + q.custodio_nombres : ''}` })), ancho: true })}
    </div>
    <div class="rejilla">
      ${campo({ nombre: 'fecha_compra', etiqueta: 'Fecha de compra', tipo: 'date', valor: a?.fecha_compra })}
      ${campo({ nombre: 'garantia_inicio', etiqueta: 'Garantía: inicio', tipo: 'date', valor: a?.garantia_inicio })}
      ${campo({ nombre: 'garantia_fin', etiqueta: 'Garantía: fin', tipo: 'date', valor: a?.garantia_fin })}
      ${campo({ nombre: 'proveedor', etiqueta: 'Proveedor', valor: a?.proveedor })}
      ${campo({ nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', valor: a?.observaciones, ancho: true })}
    </div>
    <details id="hist" hidden><summary>Historial de cambios</summary><ul id="hist-lista"></ul></details>`;

  abrirModal(edit ? `Editar ${a.codigo}` : 'Nuevo bien', cuerpo, async () => {
    const tipo = edit ? a.tipo : val('tipo');
    const cust = mapa.get($('#f_custodio').value.trim());
    if (!cust) { const err = new Error('Revisa los campos marcados.'); err.campos = { custodio_id: 'Elige un custodio de la lista.' }; throw err; }
    const cfg = config.tipos[tipo];
    const atributos = {};
    (cfg?.campos || []).forEach((f) => { atributos[f.key] = val('attr_' + f.key); });
    const body = {
      tipo, codigo: val('codigo'), estado: val('estado'), marca: val('marca'), modelo: val('modelo'), serie: val('serie'),
      custodio_id: cust.id, padre_id: (cfg?.periferico && val('padre_id')) || null, atributos,
      fecha_compra: val('fecha_compra'), garantia_inicio: val('garantia_inicio'), garantia_fin: val('garantia_fin'),
      proveedor: val('proveedor'), observaciones: val('observaciones'),
    };
    await api(edit ? '/api/activos/' + a.id : '/api/activos', { method: edit ? 'PUT' : 'POST', body });
    cerrarModal();
    aviso(edit ? 'Cambios guardados.' : 'Bien registrado.');
    pintar();
  });

  const pintarEspecificos = () => {
    const tipo = edit ? a.tipo : val('tipo');
    const cfg = config.tipos[tipo];
    $('#espec').hidden = !cfg || !cfg.campos.length;
    $('#bloque-padre').hidden = !cfg || !cfg.periferico;
    if (!cfg) return;
    $('#espec-campos').innerHTML = cfg.campos.map((f) => {
      const v = a?.atributos?.[f.key];
      const base = { nombre: 'attr_' + f.key, etiqueta: f.label, valor: v };
      if (f.tipo === 'lista') return campo({ ...base, opciones: f.opciones });
      if (f.tipo === 'si_no') return campo({ ...base, tipo: 'check' });
      return campo({ ...base, tipo: f.tipo === 'numero' ? 'number' : 'text', extra: f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '' });
    }).join('');
  };
  const pintarFicha = () => {
    const c = mapa.get($('#f_custodio').value.trim());
    $('#ficha').innerHTML = c ? `${esc(c.distrital)} · ${esc(c.area)} · piso ${esc(c.piso)}` : 'La dirección, el área y el piso se toman del custodio.';
  };
  $('#f_tipo').onchange = pintarEspecificos;
  $('#f_custodio').oninput = pintarFicha;
  pintarEspecificos(); pintarFicha();

  if (edit) {
    const h = await api(`/api/activos/${a.id}/historial`);
    if (h.length) {
      $('#hist').hidden = false;
      $('#hist-lista').innerHTML = h.map((x) => `<li><b>${esc(x.accion)}</b> · ${esc(x.fecha)}<br><span class="tenue">${esc(x.detalle || '')}</span></li>`).join('');
    }
  }
}

function formBaja(id, codigo) {
  const hoy = new Date().toISOString().slice(0, 10);
  abrirModal(`Dar de baja ${codigo}`, `
    <p class="tenue">El bien saldrá del inventario activo pero se conserva su historial. Podrás reactivarlo si fue un error.</p>
    <div class="rejilla">
      ${campo({ nombre: 'motivo', etiqueta: 'Motivo', opciones: config.motivosBaja })}
      ${campo({ nombre: 'fecha_baja', etiqueta: 'Fecha de baja', tipo: 'date', valor: hoy })}
      ${campo({ nombre: 'detalle', etiqueta: 'Detalle (opcional)', tipo: 'textarea', ancho: true })}
    </div>`, async () => {
    await api(`/api/activos/${id}/baja`, { method: 'POST', body: { motivo: val('motivo'), fecha_baja: val('fecha_baja'), detalle: val('detalle') } });
    cerrarModal(); aviso('Bien dado de baja.'); cargarBienes();
  }, 'Dar de baja');
}

// ============ custodios ============
function vistaCustodios() {
  $('#contenido').innerHTML = `
    <h1>Custodios</h1><p class="sub">Personas responsables de los bienes. Su área y piso se usan en todos sus equipos.</p>
    <div class="barra">
      <input type="search" id="c_q" placeholder="Buscar por nombre, cédula o área" value="${esc(filtros.qCust)}" aria-label="Buscar custodio">
      <span class="espacio"></span><button class="boton" id="c_nuevo">Nuevo custodio</button>
    </div>
    <div class="tabla-caja" id="c_tabla"></div>`;
  let t;
  $('#c_q').oninput = (e) => { filtros.qCust = e.target.value; clearTimeout(t); t = setTimeout(cargarCustodios, 250); };
  $('#c_nuevo').onclick = () => formCustodio();
  cargarCustodios();
}
async function cargarCustodios() {
  const lista = await api('/api/custodios?q=' + encodeURIComponent(filtros.qCust));
  const caja = $('#c_tabla');
  if (!lista.length) { caja.innerHTML = '<div class="vacio">No hay custodios que mostrar.</div>'; return; }
  caja.innerHTML = `<table><thead><tr><th>Cédula</th><th>Apellidos y nombres</th><th>Dirección / Área</th><th>Distrital</th><th>Piso</th><th>Bienes</th><th></th></tr></thead><tbody>` +
    lista.map((c) => `<tr><td>${esc(c.cedula)}</td><td>${esc(c.nombres)}</td><td>${esc(c.area)}</td><td>${esc(c.distrital)}</td><td>${esc(c.piso)}</td><td>${c.bienes}</td>
      <td class="acciones"><button class="boton secundario mini" data-accion="editar-cust" data-id="${c.id}" data-cust='${esc(JSON.stringify(c))}'>Editar</button>
      <button class="boton secundario mini" data-accion="borrar-cust" data-id="${c.id}" data-nombre="${esc(c.nombres)}">Eliminar</button></td></tr>`).join('') + '</tbody></table>';
}
function formCustodio(c = null) {
  abrirModal(c ? 'Editar custodio' : 'Nuevo custodio', `
    <div class="rejilla">
      ${campo({ nombre: 'cedula', etiqueta: 'Cédula', valor: c?.cedula, extra: 'inputmode="numeric" maxlength="10"' })}
      ${campo({ nombre: 'nombres', etiqueta: 'Apellidos y nombres', valor: c?.nombres })}
      ${campo({ nombre: 'area', etiqueta: 'Dirección / Área', valor: c?.area })}
      ${campo({ nombre: 'distrital', etiqueta: 'Dirección distrital', valor: c?.distrital || config.distrital })}
      ${campo({ nombre: 'piso', etiqueta: 'Piso', valor: c?.piso || 'N/A' })}
    </div>`, async () => {
    const body = { cedula: val('cedula'), nombres: val('nombres'), area: val('area'), distrital: val('distrital'), piso: val('piso') };
    await api(c ? '/api/custodios/' + c.id : '/api/custodios', { method: c ? 'PUT' : 'POST', body });
    cerrarModal(); aviso(c ? 'Cambios guardados.' : 'Custodio registrado.'); cargarCustodios();
  });
}

// ============ inicio ============
(async () => {
  config = await api('/api/config');
  irA('resumen');
})().catch((e) => { $('#contenido').innerHTML = `<h1>No se pudo conectar</h1><p class="sub">${esc(e.message)}</p>`; });
