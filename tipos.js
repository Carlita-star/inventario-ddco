// Catálogo de tipos de bien y sus campos específicos.
// Para agregar un tipo nuevo (por ejemplo UPS) solo hay que añadir un bloque aquí:
// el formulario, la tabla, la validación y la exportación a Excel se generan solos.
//
// tipo de campo: 'texto' | 'numero' | 'lista' (con opciones) | 'si_no'

const COLORES = ['Negro', 'Negro/Gris', 'Gris'];

const TIPOS = {
  'MONITOR': {
    etiqueta: 'Monitor',
    hoja: 'MONITOR',
    periferico: true,
    campos: [{ key: 'tamano_pantalla', label: 'Tamaño de la pantalla', tipo: 'texto', placeholder: 'Ej. 21.5"' }],
  },
  'TECLADO': {
    etiqueta: 'Teclado',
    hoja: 'TECLADO',
    periferico: true,
    campos: [
      { key: 'conexion', label: 'Tipo', tipo: 'lista', opciones: ['Alámbrico', 'Inalámbrico'] },
      { key: 'color', label: 'Color', tipo: 'lista', opciones: COLORES },
    ],
  },
  'MOUSE': {
    etiqueta: 'Mouse',
    hoja: 'MOUSE',
    periferico: true,
    campos: [
      { key: 'conexion', label: 'Tipo', tipo: 'lista', opciones: ['Alámbrico', 'Inalámbrico'] },
      { key: 'color', label: 'Color', tipo: 'lista', opciones: COLORES },
    ],
  },
  'PC ESCRITORIO': {
    etiqueta: 'PC de escritorio',
    hoja: 'PC ESCRITORIO',
    equipo_principal: true,
    campos: [
      { key: 'ram', label: 'RAM', tipo: 'texto', placeholder: 'Ej. 8 GB' },
      { key: 'procesador', label: 'Procesador', tipo: 'texto', placeholder: 'Ej. Intel Core i5-10400' },
      { key: 'disco_duro', label: 'Disco duro', tipo: 'texto', placeholder: 'Ej. 500 GB SSD' },
      { key: 'tarjeta_grafica', label: 'Tarjeta gráfica', tipo: 'texto' },
    ],
  },
  'LAPTOP': {
    etiqueta: 'Laptop',
    hoja: 'LAPTOPS',
    alias: ['LAPTOPS'],
    equipo_principal: true,
    campos: [
      { key: 'ram', label: 'RAM', tipo: 'texto', placeholder: 'Ej. 8 GB' },
      { key: 'procesador', label: 'Procesador', tipo: 'texto' },
      { key: 'disco_duro', label: 'Disco duro', tipo: 'texto' },
      { key: 'tarjeta_grafica', label: 'Tarjeta gráfica', tipo: 'texto' },
      { key: 'bateria', label: 'Batería', tipo: 'lista', opciones: ['Bueno', 'Regular', 'Malo'] },
    ],
  },
  'INFOCUS': {
    etiqueta: 'Proyector (Infocus)',
    hoja: 'INFOCUS',
    campos: [
      { key: 'tecnologia', label: 'Tecnología', tipo: 'texto', placeholder: 'Ej. DLP, LCD' },
      { key: 'lumenes', label: 'Lúmenes', tipo: 'numero' },
      { key: 'resolucion', label: 'Resolución', tipo: 'texto', placeholder: 'Ej. 1920x1080' },
      { key: 'entradas', label: 'Entradas', tipo: 'texto', placeholder: 'Ej. HDMI, VGA' },
    ],
  },
  'IMPRESORA': {
    etiqueta: 'Impresora',
    hoja: 'IMPRESORA',
    campos: [
      { key: 'tipo', label: 'Tipo', tipo: 'lista', opciones: ['Matricial', 'Láser', 'Inyección'] },
      { key: 'multifuncion', label: 'Multifunción', tipo: 'si_no' },
      { key: 'num_bandejas', label: 'Número de bandejas', tipo: 'numero' },
      { key: 'monocromatica', label: 'Monocromática (blanco y negro)', tipo: 'si_no' },
    ],
  },
  // NOTA: en el Excel original esta hoja era una copia de la de proyectores.
  // Aquí se definió con campos propios de un escáner; se pueden cambiar libremente.
  'SCANNER': {
    etiqueta: 'Escáner',
    hoja: 'SCANNER',
    campos: [
      { key: 'tipo', label: 'Tipo', tipo: 'lista', opciones: ['Plano', 'Alimentador automático', 'Portátil'] },
      { key: 'resolucion', label: 'Resolución', tipo: 'texto', placeholder: 'Ej. 600 dpi' },
      { key: 'velocidad', label: 'Velocidad (ppm)', tipo: 'numero' },
    ],
  },
  'TELEFONO IP': {
    etiqueta: 'Teléfono IP',
    hoja: 'TELEFONOS IP',
    alias: ['TELEFONOS IP', 'TELÉFONO IP', 'TELÉFONOS IP'],
    campos: [
      { key: 'poe', label: 'POE', tipo: 'si_no' },
      { key: 'pantalla_lcd', label: 'Pantalla LCD', tipo: 'si_no' },
      { key: 'color', label: 'Color', tipo: 'lista', opciones: COLORES },
    ],
  },
};

const ESTADOS = ['Bueno', 'Regular', 'Malo'];
const MOTIVOS_BAJA = ['Obsoleto', 'Dañado sin reparación', 'Pérdida o robo', 'Transferencia a otra entidad', 'Otro'];
const DISTRITAL_POR_DEFECTO = 'COTOPAXI';

module.exports = { TIPOS, ESTADOS, MOTIVOS_BAJA, DISTRITAL_POR_DEFECTO };
