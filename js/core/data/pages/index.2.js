/* J.R. Carrozas — lógica de index.html (extraída del HTML sin cambios) */
// ── SERVICE WORKER ──
// Apenas se detecta una versión nueva instalada, se le pide que tome el
// control de inmediato (SKIP_WAITING) y se recarga la página UNA sola vez.
if ('serviceWorker' in navigator) {
    let recargandoPorSW = false;

    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => {
                console.log('✅ SW J.R. registrado:', reg.scope);

                if (reg.waiting) {
                    reg.waiting.postMessage('SKIP_WAITING');
                }

                reg.addEventListener('updatefound', () => {
                    const nuevoSW = reg.installing;
                    if (!nuevoSW) return;
                    nuevoSW.addEventListener('statechange', () => {
                        if (nuevoSW.state === 'installed' && navigator.serviceWorker.controller) {
                            nuevoSW.postMessage('SKIP_WAITING');
                        }
                    });
                });
            })
            .catch(err => console.error('❌ Error SW:', err));
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (recargandoPorSW) return;
        recargandoPorSW = true;
        window.location.reload();
    });
}

// ── PWA INSTALL ──
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const yaInstaladaEv = window.matchMedia('(display-mode: standalone)').matches
                       || window.navigator.standalone === true;
    if (!yaInstaladaEv && !sessionStorage.getItem('pwa_descartada')) {
        document.getElementById('pwa-install-bar').classList.add('visible');
    }
});

window.addEventListener('appinstalled', () => {
    document.getElementById('pwa-install-bar').classList.remove('visible');
    deferredPrompt = null;
    console.log('✅ PWA instalada correctamente');
});

async function instalarPWA() {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
            document.getElementById('pwa-install-bar').classList.remove('visible');
        }
        deferredPrompt = null;
    } else {
        mostrarInstruccionesManuales();
    }
}

function ocultarBarraPWA() {
    document.getElementById('pwa-install-bar').classList.remove('visible');
    sessionStorage.setItem('pwa_descartada', '1');
}

function mostrarInstruccionesManuales() {
    const ua = navigator.userAgent.toLowerCase();
    let pasos = '';

    if (/iphone|ipad|ipod/.test(ua)) {
        pasos = `
            <div class="pwa-paso"><div class="pwa-paso-num">1</div><span>Abre esta página en <strong>Safari</strong> (no Chrome ni Firefox)</span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">2</div><span>Toca el ícono de <strong>compartir</strong> <em>(cuadro con flecha ↑)</em> en la barra inferior</span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">3</div><span>Desplázate y toca <strong>"Agregar a pantalla de inicio"</strong></span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">4</div><span>Toca <strong>Agregar</strong> ✅</span></div>`;
    } else if (/samsungbrowser/.test(ua)) {
        pasos = `
            <div class="pwa-paso"><div class="pwa-paso-num">1</div><span>Toca el ícono de <strong>menú</strong> (☰) abajo a la derecha</span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">2</div><span>Toca <strong>"Agregar página a"</strong></span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">3</div><span>Selecciona <strong>"Pantalla de inicio"</strong> ✅</span></div>`;
    } else if (/firefox/.test(ua)) {
        pasos = `
            <div class="pwa-paso"><div class="pwa-paso-num">1</div><span>Toca el ícono de <strong>menú</strong> (⋮) arriba a la derecha</span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">2</div><span>Toca <strong>"Instalar"</strong> o <strong>"Agregar a pantalla de inicio"</strong> ✅</span></div>`;
    } else {
        pasos = `
            <div class="pwa-paso"><div class="pwa-paso-num">1</div><span>Toca el ícono de <strong>menú</strong> (⋮ tres puntos) en tu navegador</span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">2</div><span>Busca <strong>"Agregar a pantalla de inicio"</strong> o <strong>"Instalar App"</strong></span></div>
            <div class="pwa-paso"><div class="pwa-paso-num">3</div><span>Confirma y listo ✅</span></div>`;
    }

    document.getElementById('pwa-pasos-contenido').innerHTML = pasos;
    document.getElementById('modal-pwa-manual').classList.add('open');
    document.getElementById('pwa-install-bar').classList.remove('visible');
}

// Si en 3 segundos no hubo beforeinstallprompt (Samsung, Firefox, iOS),
// mostrar la barra igual para que puedan ver las instrucciones manuales.
const yaInstalada = window.matchMedia('(display-mode: standalone)').matches
                 || window.navigator.standalone === true;

setTimeout(() => {
    if (yaInstalada) return;
    if (!deferredPrompt && !sessionStorage.getItem('pwa_descartada')) {
        const bar = document.getElementById('pwa-install-bar');
        if (!bar.classList.contains('visible')) {
            bar.classList.add('visible');
        }
    }
}, 3000);
