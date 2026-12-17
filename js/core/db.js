/**
 * db.js — CARGADOR DE LA CAPA DE DATOS  v14.0
 * Las pantallas hacen <script src="db.js">. Este archivo carga el conector MySQL (API PHP):
 * assets/js/data/db_mysql.js
 */
(function () {
  window.JR_BACKEND = 'mysql';
  // Carpeta de este archivo (assets/js/core/) -> el conector vive en ../data/ (funciona desde cualquier página).
  var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^\/]*$/, '') : 'assets/js/core/';
  document.write('<scr' + 'ipt src="' + base + '../data/db_mysql.js?v=14.0"></scr' + 'ipt>');
})();
