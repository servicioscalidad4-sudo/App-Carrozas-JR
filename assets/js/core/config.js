/**
 * config.js — CONFIGURACIÓN CENTRAL DE LA APP J.R. CARROZAS
 *
 * Se carga ANTES de db.js en todas las páginas.
 * ÚNICO dato que hay que editar al publicar la app:
 *
 *   API_URL → dirección completa del archivo index.php de la API en el servidor de la empresa.
 *             Ejemplo: 'https://servidor.empresa.com/jr/api/index.php'
 */
window.JR_CONFIG = {
  APP_VERSION: '14.0',
  API_URL: 'https://CAMBIAR-POR-EL-SERVIDOR-DE-LA-EMPRESA/jr/api/index.php',
};

// Pruebas locales (servidor_local.php en el puerto 8080): la API se sirve desde el mismo origen.
(function () {
  try {
    var h = location.hostname;
    if ((h === '127.0.0.1' || h === 'localhost') && location.port === '8080') {
      window.JR_CONFIG.API_URL = location.origin + '/api/index.php';
      window.JR_CONFIG.MODO_LOCAL = true;
    }
  } catch (e) {}
})();
