/* J.R. Carrozas — lógica de index.html (extraída del HTML sin cambios) */
const norm = s => String(s || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

// ══════════════════════════════════════════════════════════
//  DESTINOS POR ROL
//  👉 Si tu panel del Gestor de Flotas se llama distinto,
//     cambia SOLO esta línea.
// ══════════════════════════════════════════════════════════
const PANEL_ADMIN          = 'paginas/dashboard.html';
const PANEL_GESTOR_FLOTA   = 'paginas/panel_automotor.html';
const PANEL_COORDINADOR    = 'paginas/panel_coordinador.html';
const PANEL_CONDUCTOR      = 'paginas/panel_conductor.html';

// Decide a qué pantalla va cada usuario. Normaliza mayúsculas, tildes,
// guiones bajos y espacios, así "Gestor de Flotas JR", "gestor_flota",
// "GESTOR FLOTA JR", etc. llegan al mismo destino.
function rutaPorRol(rolCrudo, usuarioCrudo) {
    const rol = norm(rolCrudo).replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const usr = norm(usuarioCrudo);

    if (rol === 'admin' || rol === 'administrador' || usr === 'admin') return PANEL_ADMIN;
    if (rol.includes('gestor') && rol.includes('flota')) return PANEL_GESTOR_FLOTA;
    if (rol === 'coordinador') return PANEL_COORDINADOR;
    return PANEL_CONDUCTOR;
}

// db.js devuelve esErrorConexion; versiones anteriores usaban esFalloConexion.
// Se aceptan ambos para que un fallo de red nunca se confunda con
// "usuario o contraseña incorrectos".
function esFalloDeConexion(res) {
    return !!(res && (res.esErrorConexion || res.esFalloConexion));
}

function mostrarError(msg) {
    const d = document.getElementById('error-msg');
    d.innerText = msg; d.style.display = 'block';
}

// ══════════════════════════════════════════════════════════
//  RELOJ, FECHA Y SALUDO DINÁMICO
// ══════════════════════════════════════════════════════════
function actualizarReloj() {
    const ahora = new Date();
    const horaNum = ahora.getHours();
    const saludoEl = document.getElementById('saludo-dinamico');

    if (horaNum >= 6 && horaNum < 12) {
        saludoEl.innerText = "¡Buenos días!";
    } else if (horaNum >= 12 && horaNum < 18) {
        saludoEl.innerText = "¡Buenas tardes!";
    } else {
        saludoEl.innerText = "¡Buenas noches!";
    }

    const opcionesFecha = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
    document.getElementById('display-fecha').innerText = ahora.toLocaleDateString('es-ES', opcionesFecha);
    document.getElementById('display-hora').innerText  = ahora.toLocaleTimeString('es-ES', { hour12: true });
}

// ══════════════════════════════════════════════════════════
//  LOGO
// ══════════════════════════════════════════════════════════
let logoNuevoBase64 = null;

(async function iniciarApp() {
    actualizarReloj();
    setInterval(actualizarReloj, 1000);

    const logoLocal = localStorage.getItem('jr_logo_app');
    if (logoLocal) aplicarLogo(logoLocal);

    try {
        const res = await DB.obtenerLogo();
        if (res.ok && res.logo) {
            aplicarLogo(res.logo);
            localStorage.setItem('jr_logo_app', res.logo);
        } else if (res.ok && !res.logo) {
            localStorage.removeItem('jr_logo_app');
            aplicarLogo(null);
        }
    } catch(e) {
        console.warn('No se pudo cargar logo del servidor:', e);
    }
})();

function aplicarLogo(base64) {
    const box   = document.getElementById('logo-box');
    const texto = document.getElementById('logo-texto');
    const imgVieja = box.querySelector('img');
    if (imgVieja) imgVieja.remove();

    if (base64 && base64.length > 10) {
        texto.style.display = 'none';
        const img = document.createElement('img');
        img.src = base64;
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:20px;';
        box.insertBefore(img, box.firstChild);
    } else {
        texto.style.display = 'block';
    }
}

function intentarCambiarLogo() {
    document.getElementById('va-usuario').value  = '';
    document.getElementById('va-password').value = '';
    document.getElementById('va-error').style.display = 'none';
    document.getElementById('modal-verificar-admin').classList.add('open');
    setTimeout(() => document.getElementById('va-usuario').focus(), 120);
}

function cerrarVerificarAdmin() {
    document.getElementById('modal-verificar-admin').classList.remove('open');
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('va-password').addEventListener('keydown', e => {
        if (e.key === 'Enter') verificarAdmin();
    });
    // Enter en la contraseña del login también inicia sesión
    document.getElementById('pass').addEventListener('keydown', e => {
        if (e.key === 'Enter') login();
    });
});

async function verificarAdmin() {
    const u   = document.getElementById('va-usuario').value.trim();
    const p   = document.getElementById('va-password').value.trim();
    const err = document.getElementById('va-error');
    const btn = document.getElementById('btn-va-confirmar');

    if (!u || !p) {
        err.textContent = 'Ingresa usuario y contraseña';
        err.style.display = 'block';
        return;
    }

    btn.disabled = true; btn.innerText = 'VERIFICANDO...';
    err.style.display = 'none';

    try {
        const res = await DB.login(u, p);
        if (res.ok && res.data) {
            const rol = norm(res.data.rol || '');
            const usr = norm(res.data.usuario || u);
            const esAdmin = rol === 'admin' || rol === 'administrador' || usr === 'admin';

            if (esAdmin) {
                cerrarVerificarAdmin();
                abrirModalLogo();
            } else {
                err.textContent = 'Este usuario no tiene permisos de administrador';
                err.style.display = 'block';
            }
        } else if (esFalloDeConexion(res)) {
            err.textContent = res.error || 'No se pudo conectar con el servidor. Verifica tu conexión e intenta de nuevo.';
            err.style.display = 'block';
        } else {
            err.textContent = 'Usuario o contraseña incorrectos';
            err.style.display = 'block';
        }
    } catch(e) {
        err.textContent = 'Error de conexión con el servidor';
        err.style.display = 'block';
    } finally {
        btn.disabled = false; btn.innerText = '✅ VERIFICAR';
    }
}

function abrirModalLogo() {
    const logoActual = localStorage.getItem('jr_logo_app');
    const previewWrap = document.getElementById('logo-preview-wrap');
    previewWrap.innerHTML = '';
    if (logoActual && logoActual.length > 10) {
        const img = document.createElement('img');
        img.src = logoActual;
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
        previewWrap.appendChild(img);
    } else {
        previewWrap.innerHTML = '<span style="color:white;font-size:30px;font-weight:900;">JR</span>';
    }
    document.getElementById('logo-estado').style.display = 'none';
    logoNuevoBase64 = null;
    document.getElementById('modal-logo').classList.add('open');
}

function previsualizarLogo(input) {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const imagen = new Image();
        imagen.onload = () => {
            const canvas = document.createElement('canvas');
            const MAX = 300;
            let w = imagen.width, h = imagen.height;
            if (w > MAX || h > MAX) {
                if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
                else       { w = Math.round(w * MAX / h); h = MAX; }
            }
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(imagen, 0, 0, w, h);
            logoNuevoBase64 = canvas.toDataURL('image/jpeg', 0.7);

            const previewWrap = document.getElementById('logo-preview-wrap');
            previewWrap.innerHTML = '';
            const img = document.createElement('img');
            img.src = logoNuevoBase64;
            img.style.cssText = 'width:100%;height:100%;object-fit:cover;';
            previewWrap.appendChild(img);
        };
        imagen.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function mostrarEstadoLogo(msg, tipo) {
    const el = document.getElementById('logo-estado');
    const colores = {
        ok:    { bg: '#ecfdf5', color: '#065f46' },
        error: { bg: '#fff1f2', color: '#e11d48' },
        info:  { bg: '#eff6ff', color: '#1e40af' },
    };
    const c = colores[tipo] || colores.info;
    el.style.background = c.bg;
    el.style.color = c.color;
    el.textContent = msg;
    el.style.display = 'block';
}

async function guardarLogo() {
    if (!logoNuevoBase64) {
        mostrarEstadoLogo('⚠️ Primero selecciona una imagen', 'error');
        return;
    }
    const btn = document.getElementById('btn-guardar-logo');
    btn.disabled = true; btn.innerText = '⏳ GUARDANDO...';
    mostrarEstadoLogo('Guardando en el servidor...', 'info');

    try {
        const res = await DB.guardarLogo(logoNuevoBase64);
        if (res.ok) {
            aplicarLogo(logoNuevoBase64);
            localStorage.setItem('jr_logo_app', logoNuevoBase64);
            mostrarEstadoLogo('✅ Logo guardado correctamente', 'ok');
            setTimeout(() => {
                document.getElementById('modal-logo').classList.remove('open');
                logoNuevoBase64 = null;
            }, 1800);
        } else {
            mostrarEstadoLogo('❌ Error al guardar', 'error');
        }
    } catch(e) {
        mostrarEstadoLogo('❌ Error de conexión', 'error');
    } finally {
        btn.disabled = false; btn.innerText = '✅ GUARDAR';
    }
}

async function resetearLogo() {
    if (!confirm('¿Quitar el logo personalizado?')) return;
    const btn = document.getElementById('btn-guardar-logo');
    btn.disabled = true;
    try {
        await DB.eliminarLogo();
        localStorage.removeItem('jr_logo_app');
        aplicarLogo(null);
        document.getElementById('modal-logo').classList.remove('open');
    } catch(e) {
        alert('Error: ' + e.message);
    } finally {
        btn.disabled = false;
    }
}

// ── LOGIN ────────────────────────────────────────────────
async function login() {
    const u   = document.getElementById('user').value.trim();
    const p   = document.getElementById('pass').value.trim();
    const btn = document.getElementById('btn-login');

    if (!u || !p) { mostrarError("Ingresa usuario y contraseña"); return; }
    btn.disabled = true; btn.innerText = "VERIFICANDO...";
    document.getElementById('error-msg').style.display = 'none';

    try {
        const res = await DB.login(u, p);
        if (res.ok && res.data) {
            localStorage.setItem('usuario_sesion', JSON.stringify(res.data));
            const destino = rutaPorRol(res.data.rol, res.data.usuario || u);
            console.log('🔐 Login OK → rol:', JSON.stringify(res.data.rol), '→', destino);
            window.location.href = destino;
            return; // la página se va; no restablecer el botón
        } else if (esFalloDeConexion(res)) {
            mostrarError(res.error || "No se pudo conectar con el servidor. Verifica tu conexión e intenta de nuevo.");
        } else {
            mostrarError("Usuario o contraseña incorrectos");
        }
    } catch(e) {
        console.error('Error en login:', e);
        mostrarError("Error de conexión con el servidor");
    }
    btn.disabled = false; btn.innerText = "INGRESAR AL SISTEMA";
}

// ── REGISTRO ─────────────────────────────────────────────
function abrirRegistro() { document.getElementById('modal-registro').classList.add('open'); }
function cerrarRegistro() { document.getElementById('modal-registro').classList.remove('open'); }

// ── POLÍTICA DE TRATAMIENTO DE DATOS ──────────────────────
function abrirPolitica(e) {
    if (e) e.preventDefault();
    document.getElementById('modal-politica').classList.add('open');
}

function onCambioRegional() {
    const placaActual = document.getElementById('r-placa').value;
    if (placaActual) limpiarCarroza();
}

async function ejecutarRegistro() {
    const btn      = document.getElementById('btn-registrar');
    const nombre   = document.getElementById('r-nombre').value.trim();
    const usuario  = document.getElementById('r-usuario').value.trim();
    const telefono = document.getElementById('r-telefono').value.trim();
    const password = document.getElementById('r-password').value.trim();
    const rol      = document.getElementById('r-rol').value;
    const regional = document.getElementById('r-regional').value;
    const aceptaDatos = document.getElementById('r-acepta-datos').checked;

    if (!nombre || !usuario || !password || !rol || !regional) {
        alert("Todos los campos marcados con * son obligatorios"); return;
    }

    if (!aceptaDatos) {
        alert("Debes aceptar la Política de Tratamiento de Datos Personales para poder registrarte.");
        return;
    }

    const placaExistente = document.getElementById('r-placa').value;
    const placaNueva     = document.getElementById('r-placa-nueva').value.trim().toUpperCase();
    const placaFinal     = placaExistente || placaNueva || 'Ninguna';

    btn.disabled = true; btn.innerText = "PROCESANDO...";

    try {
        const res = await DB.registrarUsuario({
            // 🆕 id = cédula, igual que en los usuarios creados manualmente
            // en la base de datos (la tabla usa la cédula como id de texto).
            id: usuario,
            nombre, usuario, password, telefono, rol, regional, placa_asignada: placaFinal,
            // Trazabilidad de la autorización de tratamiento de datos —
            // queda registrada con fecha/hora exacta de aceptación.
            acepta_tratamiento_datos: true,
            fecha_aceptacion_datos: new Date().toISOString(),
        });
        if (res.ok) {
            if (placaExistente) {
                await DB.actualizar('carrozas', { conductor_asignado: nombre }, 'placa', placaExistente);
            }
            alert("¡Registro exitoso! Ya puedes iniciar sesión.");
            cerrarRegistro();
            document.getElementById('user').value = usuario;
            document.getElementById('pass').value = password;
        } else {
            throw new Error(res.error || "No se pudo conectar con el servidor");
        }
    } catch(e) {
        alert("Error en el registro: " + e.message);
    } finally {
        btn.disabled = false; btn.innerText = "REGISTRARME";
    }
}

// ── MODAL CARROZA ─────────────────────────────────────────
async function abrirModalCarroza() {
    document.getElementById('modal-carroza').classList.add('open');
    switchTab('existente');
    await cargarPlacasEnModal();
}

async function cargarPlacasEnModal() {
    const sel = document.getElementById('sel-placa-existente');
    const regionalSel = document.getElementById('r-regional').value;
    if (!regionalSel) { sel.innerHTML = '<option value="">⚠️ Selecciona primero tu regional</option>'; return; }
    sel.innerHTML = '<option value="">Cargando flota...</option>';
    try {
        const res = await DB.obtenerFlota();
        if (res.ok && res.data.length > 0) {
            const flota = res.data.filter(c => {
                const ubi = c.sede_intercambio || c.sede_asignada;
                return ubi === regionalSel;
            });
            if (flota.length > 0) {
                sel.innerHTML = '<option value="">— Selecciona tu placa —</option>' +
                    flota.map(c => {
                        const enTaller = (c.estado || '').includes('Taller');
                        return `<option value="${c.placa}" ${enTaller ? 'disabled style="color:#ef4444;"' : ''}>
                            ${c.placa} — ${c.modelo || 'S/M'} (${c.tipo_vehiculo || 'S/T'})${enTaller ? ' 🔧 EN TALLER' : ''}
                        </option>`;
                    }).join('');
            } else {
                sel.innerHTML = '<option value="">Sin carrozas en tu regional</option>';
            }
        } else {
            sel.innerHTML = '<option value="">No hay carrozas disponibles</option>';
        }
    } catch(e) {
        sel.innerHTML = '<option value="">Error al cargar — intenta de nuevo</option>';
    }
}

function cerrarModalCarroza() { document.getElementById('modal-carroza').classList.remove('open'); }

function switchTab(tab) {
    document.getElementById('panel-existente').style.display = tab === 'existente' ? 'block' : 'none';
    document.getElementById('panel-nueva').style.display     = tab === 'nueva'     ? 'block' : 'none';
    document.getElementById('tab-existente').className = 'tab-btn ' + (tab === 'existente' ? 'activo' : 'inactivo');
    document.getElementById('tab-nueva').className     = 'tab-btn ' + (tab === 'nueva'     ? 'activo' : 'inactivo');
}

async function confirmarCarroza() {
    const btn = document.getElementById('btn-confirmar-carroza');
    const sel = document.getElementById('sel-placa-existente');
    const nPlaca   = document.getElementById('n-placa').value.trim().toUpperCase();
    const nModelo  = document.getElementById('n-modelo').value.trim();
    const nombre   = document.getElementById('r-nombre').value.trim();
    const regional = document.getElementById('r-regional').value;

    btn.disabled = true; btn.innerText = "GUARDANDO...";

    try {
        if (document.getElementById('panel-existente').style.display !== 'none') {
            if (!sel.value) { alert("Selecciona una placa"); return; }
            document.getElementById('r-placa').value = sel.value;
            mostrarBadgeCarroza('🚗 ' + sel.options[sel.selectedIndex].text.trim());
            cerrarModalCarroza();
        } else {
            if (!nPlaca)  { alert("Escribe la placa");  return; }
            if (!nModelo) { alert("Escribe el modelo"); return; }
            const res = await DB.insertar('carrozas', {
                placa: nPlaca, modelo: nModelo, estado: 'Disponible',
                conductor_asignado: nombre || '', sede_asignada: regional || '',
                sede_intercambio: '', kilometraje_actual: 0, kilometraje_inicial: 0,
                tipo_vehiculo: 'RECOLECCION', created_at: new Date().toISOString(),
            });
            if (!res.ok) throw new Error(res.error || 'Error al registrar carroza');
            document.getElementById('r-placa-nueva').value = nPlaca;
            mostrarBadgeCarroza('🚗 ' + nPlaca + ' — ' + nModelo + ' ✅ Registrada');
            cerrarModalCarroza();
        }
    } catch(e) {
        alert("Error: " + e.message);
    } finally {
        btn.disabled = false; btn.innerText = "CONFIRMAR";
    }
}

function mostrarBadgeCarroza(texto) {
    document.getElementById('carroza-badge-texto').textContent = texto;
    document.getElementById('carroza-badge').style.display = 'flex';
    document.getElementById('btn-agregar-carroza').style.display = 'none';
}

function limpiarCarroza() {
    document.getElementById('r-placa').value       = '';
    document.getElementById('r-placa-nueva').value = '';
    document.getElementById('carroza-badge').style.display       = 'none';
    document.getElementById('btn-agregar-carroza').style.display = 'block';
}
