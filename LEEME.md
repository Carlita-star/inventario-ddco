# Inventario de bienes tecnológicos (DDCO)

Migración del libro de Excel con macros (VBA) a una aplicación web que corre en tu computadora.
Permite **altas** (registrar bienes y custodios), **cambios** (editar) y **bajas** (dar de baja con motivo,
conservando el historial), además de búsqueda, resumen, validaciones y exportación a Excel.

Tecnología: Node.js + Express (servidor), SQLite (base de datos en un solo archivo) y HTML/JavaScript (pantallas).

---

## 1. Qué necesitas instalar (una sola vez)

1. **Node.js versión 20 o superior** (recomendado la versión «LTS»): https://nodejs.org
   - Instálalo con las opciones por defecto.
   - Para comprobarlo, abre una terminal (en Windows: tecla Windows, escribe `cmd`, Enter) y ejecuta:
     ```
     node -v
     ```
     Debe mostrar algo como `v22.x.x`.
2. Un editor de código es opcional (por ejemplo Visual Studio Code).

## 2. Preparar el proyecto

1. Descomprime el .zip, por ejemplo en `C:\inventario-ddco`.
2. Abre la terminal **dentro de esa carpeta**. En Windows: abre la carpeta en el Explorador,
   haz clic en la barra de direcciones, escribe `cmd` y pulsa Enter.
3. Instala las dependencias (necesita internet, solo la primera vez):
   ```
   npm install
   ```

## 3. Cargar los datos del Excel original (opcional, recomendado)

1. Copia tu archivo `Inventarios_de_bienes_Tecnologicos_DDCO.xlsm` dentro de la carpeta `datos`.
2. Ejecuta:
   ```
   npm run importar
   ```
3. Verás un resumen: cuántos custodios y bienes se importaron y una lista de avisos
   (cédulas dudosas, estados no reconocidos, bienes sin custodio, etc.) para corregir en el sistema.

Notas de la importación:
- Las cédulas a las que Excel les quitó el cero inicial se corrigen solas (9 → 10 dígitos).
- Se puede ejecutar varias veces: no duplica custodios ni bienes (los identifica por cédula y por código).
- Si tu archivo tiene otro nombre: `node scripts/importar-xlsm.js datos/OTRO_NOMBRE.xlsm`

## 4. Iniciar el sistema

```
npm start
```

Abre el navegador en **http://localhost:3000**. Para detenerlo, vuelve a la terminal y pulsa `Ctrl + C`.
Cada vez que quieras usarlo, repite solo este paso.

## 5. Cómo se usa

| Quiero… | Dónde |
|---|---|
| Ver cuántos bienes hay, cuáles están en mal estado y qué garantías vencen | **Resumen** |
| Registrar un bien (alta) | **Bienes → Nuevo bien**. Elige el tipo y el formulario muestra sus campos |
| Cambiar datos de un bien | **Bienes → Editar**. Al final del formulario se ve el historial de cambios |
| Dar de baja un bien | **Bienes → Dar de baja** (motivo y fecha). Se ve con «Ver dados de baja» y se puede **Reactivar** |
| Asociar un monitor, teclado o mouse a su PC o laptop | En el formulario del periférico, campo «Equipo al que pertenece» |
| Registrar, editar o eliminar custodios | **Custodios** |
| Obtener el inventario en Excel | **Descargar Excel** (una hoja por tipo, igual que el libro original, más CUSTODIO y BAJAS) |

Reglas que el sistema aplica automáticamente (el Excel no las tenía):
- El código de activo fijo no se puede repetir.
- La cédula del custodio debe ser una cédula ecuatoriana válida y no se puede repetir.
- Un custodio con bienes no se puede eliminar (primero se reasignan sus bienes).
- La dirección distrital, el área y el piso se toman del custodio: si cambian, cambian en todos sus equipos.
- Las fechas deben ser válidas y la garantía no puede terminar antes de empezar.

## 6. Estructura del proyecto

```
inventario-ddco/
├─ server.js                  Servidor y API (altas, cambios, bajas, resumen, exportación)
├─ tipos.js                   Catálogo de tipos de bien y sus campos  ← aquí se agregan tipos nuevos
├─ db.js                      Base de datos SQLite (tablas custodios, activos, historial)
├─ validar.js                 Validación de cédula y fechas
├─ scripts/importar-xlsm.js   Importador desde el Excel original
├─ public/                    Pantallas (index.html, app.js, styles.css)
├─ datos/                     Aquí colocas el Excel a importar
└─ data/                      Se crea sola; contiene inventario.db (tu base de datos)
```

### Equivalencia con el sistema VBA

| Excel / VBA | Aplicación nueva |
|---|---|
| Hoja `CUSTODIO` y formulario de custodios | Tabla `custodios` y pantalla **Custodios** |
| 9 hojas de bienes (MONITOR, PC, LAPTOPS…) | Una tabla `activos` + campos propios por tipo definidos en `tipos.js` |
| `frmAltas` con 8 pestañas y 7 botones Guardar | Un solo formulario que cambia según el tipo |
| `frmBuscar` + `ActiveCell` para elegir custodio | Buscador de custodio dentro del formulario |
| `frmModificar` (incompleto) | **Editar** y **Dar de baja** completos |
| «COTOPAXI» escrito en 8 lugares | Se define una vez en `tipos.js` (`DISTRITAL_POR_DEFECTO`) |

## 7. Personalización

- **Agregar un tipo de bien** (por ejemplo UPS): copia un bloque en `tipos.js`, cambia el nombre y sus campos.
  Reinicia con `npm start`: aparece en el formulario, la tabla, el resumen y la exportación.
- **Campos del Escáner:** en el Excel original esa hoja era una copia de la de proyectores.
  En `tipos.js` se dejaron campos propios de un escáner; edítalos si necesitas otros.
- **Distrital por defecto:** `DISTRITAL_POR_DEFECTO` en `tipos.js`.

## 8. Respaldo y seguridad

- **Todos los datos están en `data/inventario.db`.** Para respaldar, copia ese archivo con el sistema detenido.
- El sistema solo acepta conexiones desde tu propio equipo, porque contiene cédulas (datos personales).
  Para compartirlo en la red de la oficina: `set HOST=0.0.0.0` y luego `npm start` (Windows, en la misma terminal),
  o `HOST=0.0.0.0 npm start` (Mac/Linux). **Antes de hacerlo hay que agregar inicio de sesión**, que esta versión no incluye.
- No subas `data/inventario.db` ni el Excel con cédulas a repositorios públicos.

## 9. Problemas frecuentes

| Mensaje | Qué hacer |
|---|---|
| `'node' no se reconoce como un comando` | Instala Node.js y abre una terminal nueva |
| `EADDRINUSE` / puerto en uso | Otro programa usa el puerto 3000: `set PORT=3001` y luego `npm start`, y abre http://localhost:3001 |
| Error al instalar `better-sqlite3` | Usa Node.js LTS (20 o 22) y repite `npm install`. Si persiste, instala las «Herramientas de compilación de Visual Studio» |
| La página no abre | Revisa que la terminal siga mostrando «listo en http://localhost:3000» |

## 10. Siguientes pasos sugeridos

1. Inicio de sesión y roles (administrador / consulta).
2. Reasignar todos los bienes de un custodio a otro en un solo paso.
3. Actas de entrega-recepción y de baja en PDF/Word.
4. Pasar de SQLite a PostgreSQL si varias personas lo usarán a la vez.
