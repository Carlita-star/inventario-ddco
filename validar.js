// Validaciones reutilizables (servidor e importador)

// Cédula ecuatoriana: 10 dígitos, provincia 01-24 o 30, tercer dígito < 6, módulo 10.
function cedulaValida(c) {
  if (!/^\d{10}$/.test(c)) return false;
  const prov = Number(c.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
  if (Number(c[2]) >= 6) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    let v = Number(c[i]) * (i % 2 === 0 ? 2 : 1);
    if (v > 9) v -= 9;
    suma += v;
  }
  return (10 - (suma % 10)) % 10 === Number(c[9]);
}

// Excel guarda muchas cédulas como número y pierde el cero inicial.
function normalizarCedula(valor) {
  const s = String(valor ?? '').replace(/\D/g, '');
  if (!s) return '';
  return s.length < 10 ? s.padStart(10, '0') : s;
}

function fechaValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

module.exports = { cedulaValida, normalizarCedula, fechaValida };
