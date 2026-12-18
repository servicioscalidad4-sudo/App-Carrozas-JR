// sw.js - Service Worker Oficial J.R. v9.0
//
// 🆕 v9.0 — SOPORTE DE PUSH NOTIFICATIONS REALES:
// Se agregan los listeners 'push' y 'notificationclick' al final del
// archivo. Todo lo demás (install, activate, message, fetch) queda
// EXACTAMENTE igual que en v8.0 — no se tocó ni una línea de esa
// lógica, solo se subió CACHE_NAME (ver más abajo) para que los
// dispositivos que ya tenían la PWA instalada recojan este archivo
// nuevo, y se agregó push-subscribe.js a la lista de caché offline.
//
// 🆕 v8.0 — FIX BUG "hay que dar muchos clics al acceso directo para
// que cargue":
//
// 1) Antes, install() y activate() NO llamaban a self.skipWaiting() ni
//    self.clients.claim(). Eso significa que cuando se publicaba una
//    versión nueva del Service Worker, el navegador la dejaba en estado
//    "waiting" y NO la activaba hasta que el usuario cerrara TODAS las
//    pestañas/instancias de la app. En la práctica, cada vez que se
//    tocaba el ícono del acceso directo se abría una instancia más
//    controlada por el SW viejo, y el usuario tenía que tocar el ícono
//    varias veces / cerrar la app varias veces hasta que por fin
//    quedara controlada por la versión nueva.
//    -> Ahora el SW nuevo se activa de inmediato (skipWaiting) y toma
//       control de todas las pestañas abiertas al instante (clients.claim).
//
// 2) La estrategia de red era "solo red, si falla usa caché"
//    (network-only con fallback). Si el celular tenía señal débil o
//    inestable (típico en campo/carretera), el navegador podía tardar
//    mucho tiempo en darse por vencido con la red antes de recurrir a
//    la caché, dando la sensación de que la app "no cargaba" y
//    obligando a cerrar y volver a abrir el acceso directo repetidas
//    veces.
//    -> Ahora se usa "carrera red vs. caché con tiempo límite corto":
//       si la red no responde en NETWORK_TIMEOUT_MS, se usa
//       inmediatamente la versión en caché (y la red sigue en segundo
//       plano por si acaso). Así la app abre rápido siempre, con o sin
//       buena señal.

const CACHE_NAME = 'jr-carrozas-v27'; // v14.0 (edición MySQL): se sube para que todos los celulares recojan la versión nueva.
const NETWORK_TIMEOUT_MS = 3000; // si la red no responde en 3s, usar caché

// Lista de archivos para funcionar offline (generada por la reestructuración v14.0: páginas + assets/css + assets/js)
const urlsToCache = [
  './',
  './index.html',
  './paginas/panel_coordinador.html',
  './paginas/panel_coordinador_nacional.html',
  './paginas/panel_conductor.html',
  './paginas/panel_automotor.html',
  './paginas/solicitud_apoyo.html',
  './paginas/crear_apoyo.html',
  './paginas/registro_salida.html',
  './paginas/registro_llegada.html',
  './paginas/tanqueo.html',
  './paginas/reporte_averia.html',
  './paginas/inspeccion.html',
  './paginas/configuracion.html',
  './paginas/mis_salidas.html',
  './paginas/mis_averias.html',
  './paginas/flota.html',
  './paginas/taller.html',
  './paginas/dashboard.html',
  './paginas/checklist_salida.html',
  './assets/js/core/config.js?v=14.0',
  './assets/js/core/db.js?v=14.0',
  './assets/js/data/db_mysql.js?v=14.0',
  './assets/js/core/push-subscribe.js?v=14.0',
  './assets/js/core/config-aplicar.js?v=14.0',
  './manifest.json',
  './assets/css/pages/checklist_salida.css?v=14.0',
  './assets/css/pages/configuracion.css?v=14.0',
  './assets/css/pages/crear_apoyo.css?v=14.0',
  './assets/css/pages/dashboard.css?v=14.0',
  './assets/css/pages/flota.css?v=14.0',
  './assets/css/pages/index.css?v=14.0',
  './assets/css/pages/inspeccion.css?v=14.0',
  './assets/css/pages/mis_averias.css?v=14.0',
  './assets/css/pages/mis_salidas.css?v=14.0',
  './assets/css/pages/panel_automotor.css?v=14.0',
  './assets/css/pages/panel_conductor.css?v=14.0',
  './assets/css/pages/panel_coordinador.css?v=14.0',
  './assets/css/pages/panel_coordinador_nacional.css?v=14.0',
  './assets/css/pages/registro_llegada.css?v=14.0',
  './assets/css/pages/registro_salida.css?v=14.0',
  './assets/css/pages/reporte_averia.css?v=14.0',
  './assets/css/pages/solicitud_apoyo.css?v=14.0',
  './assets/css/pages/taller.css?v=14.0',
  './assets/css/pages/tanqueo.css?v=14.0',
  './assets/js/pages/checklist_salida.js?v=14.0',
  './assets/js/pages/configuracion.js?v=14.0',
  './assets/js/pages/crear_apoyo.js?v=14.0',
  './assets/js/pages/dashboard.js?v=14.0',
  './assets/js/pages/flota.js?v=14.0',
  './assets/js/pages/index.1.js?v=14.0',
  './assets/js/pages/index.2.js?v=14.0',
  './assets/js/pages/inspeccion.js?v=14.0',
  './assets/js/pages/mis_averias.js?v=14.0',
  './assets/js/pages/mis_salidas.js?v=14.0',
  './assets/js/pages/panel_automotor.1.js?v=14.0',
  './assets/js/pages/panel_automotor.2.js?v=14.0',
  './assets/js/pages/panel_conductor.js?v=14.0',
  './assets/js/pages/panel_coordinador.js?v=14.0',
  './assets/js/pages/panel_coordinador_nacional.1.js?v=14.0',
  './assets/js/pages/panel_coordinador_nacional.2.js?v=14.0',
  './assets/js/pages/registro_llegada.js?v=14.0',
  './assets/js/pages/registro_salida.js?v=14.0',
  './assets/js/pages/reporte_averia.js?v=14.0',
  './assets/js/pages/solicitud_apoyo.js?v=14.0',
  './assets/js/pages/taller.js?v=14.0',
  './assets/js/pages/tanqueo.js?v=14.0',
  'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11'
];

// La API (otro dominio, o /api/ en el mismo) y cualquier petición con token NUNCA pasan por la caché del Service Worker.
const HOSTS_ESTATICOS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

// ── INSTALACIÓN ──
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('📦 Registrando caché...');
        return Promise.all(
          urlsToCache.map(url => cache.add(url).catch(err => console.warn(`⚠️ No se pudo cachear: ${url}`, err)))
        );
      })
      // 🆕 Activa esta versión del SW de inmediato, sin esperar a que se
      // cierren las demás pestañas.
      .then(() => self.skipWaiting())
  );
});

// ── ACTIVACIÓN ──
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName.indexOf('jr-carrozas-') === 0 && cacheName !== CACHE_NAME) {   // solo borra cachés de ESTA app (el dominio puede alojar otras)
            console.log('🧹 Borrando caché antigua:', cacheName);
            return caches.delete(cacheName);
          }
        })
      ))
      // 🆕 Toma control inmediato de todas las pestañas/instancias ya
      // abiertas, sin necesidad de recargarlas manualmente.
      .then(() => self.clients.claim())
  );
});

// 🆕 Permite que la página fuerce la activación inmediata del SW en
// espera (usado desde index.html cuando detecta una versión nueva).
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── FETCH: red con tiempo límite, si tarda o falla usa caché ──
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  const mismoOrigen = url.origin === self.location.origin;
  if ((!mismoOrigen && !HOSTS_ESTATICOS.includes(url.hostname)) || /\/api\//.test(url.pathname) || event.request.headers.has('X-JR-Token')) {
    return; // No se intercepta: viaja igual que sin Service Worker.
  }

  // Solo interceptamos GET; otros métodos (si los hubiera) pasan directo.
  if (event.request.method !== 'GET') return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cachedResponse = await cache.match(event.request);

      // Petición de red que, si tiene éxito, además actualiza la caché
      // en segundo plano para la próxima vez.
      const fetchPromise = fetch(event.request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.ok) {
            cache.put(event.request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => null);

      if (!cachedResponse) {
        // No hay nada en caché todavía: hay que esperar a la red sí o sí.
        const networkResponse = await fetchPromise;
        if (networkResponse) return networkResponse;
        // Sin red y sin caché: dejamos que el navegador muestre su error
        // estándar de offline (no hay nada mejor que ofrecer).
        return new Response('Sin conexión y sin datos en caché para esta página.', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }

      // 🆕 Ya hay algo en caché: carrera entre red y un temporizador corto.
      // Si la red no contesta rápido, se usa la caché de inmediato y la
      // app no se queda "colgada" esperando.
      const timeoutPromise = new Promise(resolve => {
        setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS);
      });

      const ganador = await Promise.race([fetchPromise, timeoutPromise]);
      return ganador || cachedResponse;
    })()
  );
});

// ══════════════════════════════════════════════════════════
// 🆕 PUSH — muestra la notificación aunque la app esté cerrada
// o el celular bloqueado. El servicio que envía Web Push (si la empresa lo habilita)
// manda estos mensajes.
// ══════════════════════════════════════════════════════════
self.addEventListener('push', event => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch (e) {
    datos = { title: 'J.R. Carrozas', body: event.data ? event.data.text() : '' };
  }

  const titulo = datos.title || 'J.R. Carrozas';
  const opciones = {
    body: datos.body || '',
    tag: (datos.data && datos.data.id) || undefined, // evita duplicar si llega dos veces
    data: datos.data || {},
    vibrate: [300, 150, 300],
    // Si tu manifest.json tiene un ícono propio, puedes descomentar y
    // ajustar esta ruta para que la notificación lo use:
    // icon: './icono-192.png',
    // badge: './icono-96.png',
  };

  event.waitUntil(self.registration.showNotification(titulo, opciones));
});

// ── CLIC EN LA NOTIFICACIÓN: abre o enfoca la app en la pantalla útil ──
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const datos = event.notification.data || {};
  let urlDestino = datos.url || './index.html';
  if (/^\.?\/?[a-z_]+\.html/.test(urlDestino) && !/index\.html/.test(urlDestino)) urlDestino = './paginas/' + urlDestino.replace(/^\.?\//,'');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      const archivoDestino = urlDestino.split('/').pop();
      for (const client of clientList) {
        if (client.url.includes(archivoDestino) && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(urlDestino);
    })
  );
});
