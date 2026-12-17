/* J.R. Carrozas — lógica de mis_salidas.html (extraída del HTML sin cambios) */
const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');

/* ── FORMATO FECHA — maneja todos los formatos que llegan del servidor ── */
function formatFecha(str) {
    if (!str) return '---';

    // Ya está bien: DD/MM/YYYY
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) return str;

    // ISO corto: YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [y, m, d] = str.split('-');
        return d + '/' + m + '/' + y;
    }

    // ISO largo o con zona horaria: "Thu May 28 2026 02:00:00 GMT-0500..."
    // Usamos UTC para evitar que el offset cambie el día
    try {
        const ts = Date.parse(str);
        if (!isNaN(ts)) {
            const d = new Date(ts);
            // Extraer partes en UTC para no desplazar el día por zona horaria
            const dd = String(d.getUTCDate()).padStart(2, '0');
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const yy = d.getUTCFullYear();
            return dd + '/' + mm + '/' + yy;
        }
    } catch(e) {}

    return str; // fallback: devolver como está
}

function formatHora(str) {
    if (!str) return '---';
    if (/^\d{2}:\d{2}/.test(str)) return str.substring(0, 5);
    const d = new Date(str);
    if (isNaN(d)) return str;
    return d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true });
}

/* ── CARGAR SALIDAS ── */
async function cargarSalidas() {
    const lista = document.getElementById('lista-salidas');
    if (!sesion.nombre) { window.location.href = '../index.html'; return; }

    try {
        const { data, error } = await DB.query
            .from('Traslado')
            .select('*')
            .ilike('conductor', '%' + sesion.nombre + '%')
            .order('id_salida', { ascending: false });

        if (error) throw new Error(error.message);

        // Deduplicar por id_salida (por si acaso)
        const vistos = new Set();
        const unicos = (data || []).filter(t => {
            if (vistos.has(t.id_salida)) return false;
            vistos.add(t.id_salida);
            return true;
        });

        if (unicos.length === 0) {
            lista.innerHTML = '<div class="loader"><p>📭 No tienes salidas registradas.</p></div>';
            return;
        }

        lista.innerHTML = unicos.map(t => {
            const motivo  = t.motivo_de_salida || 'Servicio';
            const ruta    = (t.origen && t.destino)
                ? t.origen + ' ➔ ' + t.destino
                : (t.origen || t.destino || 'Sin ruta');
            const kmTotal = (t.km__salida && t.km__ingreso)
                ? (parseInt(t.km__ingreso) - parseInt(t.km__salida)) + ' KM'
                : '---';
            const dataAttr = JSON.stringify(t).replace(/'/g, "&#39;");

            return `<div class="card-salida">
                <div class="salida-top">
                    <div>
                        <div class="placa">🚗 ${t.placa || 'S/P'}</div>
                        <span class="motivo">${motivo}</span>
                    </div>
                    <div class="fecha">
                        ${formatFecha(t.fecha)}<br>
                        ${formatHora(t.hora_de_salida)}
                    </div>
                </div>

                ${t.nombre_del_fallecido ? `<div class="ruta">⚱️ <b>${t.nombre_del_fallecido}</b></div>` : ''}
                <div class="ruta">📍 ${ruta}</div>

                <div class="detalle-grid">
                    <div class="detalle-item">KM Salida<b>${t.km__salida || '---'}</b></div>
                    <div class="detalle-item">KM Ingreso<b>${t.km__ingreso || '---'}</b></div>
                    <div class="detalle-item">Total Recorrido<b>${kmTotal}</b></div>
                    <div class="detalle-item">Coordinador<b>${t.coordinador_en_turno || '---'}</b></div>
                </div>

                ${t.observaciones ? `<div class="ruta" style="margin-top:8px;font-size:12px;color:#64748b;">📝 ${t.observaciones}</div>` : ''}

                <div class="btn-row">
                    <button class="btn-editar" onclick="abrirModal(this)" data-t='${dataAttr}'>
                        ✏️ Editar
                    </button>
                    <button class="btn-wa" onclick="enviarWA(this)" data-t='${dataAttr}'>
                        <span>💬</span> Reenviar WhatsApp
                    </button>
                </div>
            </div>`;
        }).join('');

    } catch (err) {
        lista.innerHTML = `<div class="loader" style="color:red;">❌ Error: ${err.message}</div>`;
    }
}

/* ── ABRIR MODAL ── */
function abrirModal(btn) {
    const t = JSON.parse(btn.getAttribute('data-t').replace(/&#39;/g, "'"));

    document.getElementById('edit_id').value             = t.id_salida || '';
    document.getElementById('edit_placa').value           = t.placa || '';
    document.getElementById('edit_hora_salida').value     = t.hora_de_salida ? t.hora_de_salida.substring(0,5) : '';
    document.getElementById('edit_motivo').value          = t.motivo_de_salida || 'SERVICIO';
    document.getElementById('edit_fallecido').value       = t.nombre_del_fallecido || '';
    document.getElementById('edit_clinica').value         = t.clinica_hospital_o_rsd || '';
    document.getElementById('edit_prestacion').value      = t.numero_prestacion || '';
    document.getElementById('edit_origen').value          = t.origen || '';
    document.getElementById('edit_destino').value         = t.destino || '';
    document.getElementById('edit_km_salida').value       = t.km__salida || '';
    document.getElementById('edit_kit').value             = t.kit_carretera || 'completo';
    document.getElementById('edit_observaciones').value   = t.observaciones || '';

    document.getElementById('modalOverlay').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function cerrarModal() {
    document.getElementById('modalOverlay').classList.remove('active');
    document.body.style.overflow = '';
}

document.getElementById('modalOverlay').addEventListener('click', function(e) {
    if (e.target === this) cerrarModal();
});

/* ── GUARDAR — usa DB.actualizarTraslado() de db.js ── */
async function guardarCambios() {
    const btn = document.getElementById('btnGuardar');
    btn.disabled = true;
    btn.textContent = '⏳ Guardando...';

    const idSalida = document.getElementById('edit_id').value;

    const payload = {
        placa:          document.getElementById('edit_placa').value.trim(),
        hora_salida:    document.getElementById('edit_hora_salida').value,
        motivo:         document.getElementById('edit_motivo').value,
        fallecido:      document.getElementById('edit_fallecido').value.trim(),
        clinica:        document.getElementById('edit_clinica').value.trim(),
        prestacion:     document.getElementById('edit_prestacion').value.trim(),
        origen:         document.getElementById('edit_origen').value.trim(),
        destino:        document.getElementById('edit_destino').value.trim(),
        km_salida:      document.getElementById('edit_km_salida').value,
        kit_carretera:  document.getElementById('edit_kit').value,
        observaciones:  document.getElementById('edit_observaciones').value.trim(),
        // Mantener datos del conductor de sesión
        conductor:      sesion.nombre  || '',
        nnum_telefono:  sesion.telefono || '',
        regional:       sesion.regional || '',
    };

    const res = await DB.actualizarTraslado(idSalida, payload);

    if (res.ok) {
        mostrarToast('✅ Cambios guardados correctamente', 'ok');
        cerrarModal();
        await cargarSalidas(); // refrescar lista
    } else {
        mostrarToast('❌ Error: ' + (res.error || 'Intenta de nuevo'), 'err');
    }

    btn.disabled = false;
    btn.textContent = '💾 Guardar Cambios';
}

/* ── WHATSAPP ── */
function enviarWA(btn) {
    const t = JSON.parse(btn.getAttribute('data-t').replace(/&#39;/g, "'"));

    const hora = new Date().getHours();
    const saludo = hora < 12 ? "*Buenos Días* ☀️" : hora < 18 ? "*Buenas Tardes* 🌤️" : "*Buenas Noches* 🌙";

    let estadoCarroza = "✅ Todo En Orden";
    if (t.kit_carretera === 'incompleto') estadoCarroza = "⚠️ Pendientes en Kit";
    else if (t.kit_carretera === 'no-tiene') estadoCarroza = "🚨 Sin Kit de Carretera";

    const msg = saludo + "\n\n" +
        "*REPORTE DE SALIDA DE CARROZA* 🚗💨\n" +
        "───────────────────\n" +
        "*Regional:* "      + (t.regional || '---') + "\n" +
        "*Fecha:* "         + formatFecha(t.fecha)  + "\n" +
        "*Coordinador:* "   + (t.coordinador_en_turno || '---') + "\n" +
        "*Hora Salida:* "   + formatHora(t.hora_de_salida) + "\n" +
        "*Placa:* "         + (t.placa || '---') + "\n" +
        "*Motivo:* "        + (t.motivo_de_salida || '---') + "\n" +
        "*Fallecido:* "     + (t.nombre_del_fallecido || '---') + "\n" +
        "*Recogida:* "      + (t.clinica_hospital_o_rsd || '---') + "\n" +
        "*Origen:* "        + (t.origen || '---') + "\n" +
        "*Destino:* "       + (t.destino || '---') + "\n" +
        "*KM Salida:* "     + (t.km__salida || '---') + "\n" +
        "*Kit Carretera:* " + (t.kit_carretera || '---') + "\n" +
        "*Conductor:* "     + (t.conductor || '---') + "\n" +
        "*Teléfono:* "      + (t.nnum_telefono || '---') + "\n" +
        "───────────────────\n" +
        "*📝 Observaciones:* " + (t.observaciones || 'Sin novedades') + "\n\n" +
        "*Estado del Vehículo:* " + estadoCarroza;

    const esMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const url = (esMobile ? "https://wa.me/" : "https://web.whatsapp.com/send") + "?text=" + encodeURIComponent(msg);
    window.open(url, '_blank');
}

/* ── TOAST ── */
function mostrarToast(msg, tipo = '') {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast show ' + tipo;
    setTimeout(() => { t.className = 'toast'; }, 3500);
}

window.onload = cargarSalidas;
