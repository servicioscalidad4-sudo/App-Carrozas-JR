/* J.R. Carrozas — lógica de solicitud_apoyo.html (extraída del HTML sin cambios) */
// v12.23 — ya no necesitamos APPS_SCRIPT_URL suelto:
// todas las peticiones pasan por DB (db.js) con caché persistente
// de 6h, limitador de concurrencia y fallback ante saturación.

let sesion = {};
let filtroActual = 'disponibles';
let todasSolicitudes = [];
let solPendiente = null;

window.onload = async function() {
    sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
    if (!sesion.nombre) { window.location.href = '../index.html'; return; }

    var regional = sesion.regional || localStorage.getItem('jr_regional_usuario') || 'Pereira';
    document.getElementById('sub-info').textContent = sesion.nombre + ' · ' + regional;

    await cargar();
    setInterval(function () { if (!document.hidden) cargar(); }, 30000);
};

// 🔧 FIX: se envuelve sesion.usuario y sesion.rol con String(...) antes de
// llamar .toLowerCase(), porque si vienen guardados en localStorage como
// algo distinto a texto (número, boolean, etc.), (valor || '') no los
// convierte en string vacío y .toLowerCase() truena.
function irAtras() {
    var esAdmin = String(sesion.usuario||'').toLowerCase() === 'admin' || String(sesion.rol||'').toLowerCase() === 'admin';
    var esCoord = String(sesion.rol||'').toLowerCase().indexOf('coordinador') >= 0;
    window.location.href = esAdmin ? 'dashboard.html' : esCoord ? 'panel_coordinador.html' : 'panel_conductor.html';
}

async function cargar() {
    // v12.23 — invalidar caché local de solicitudes para que cada
    // visita a esta pantalla vea las solicitudes más recientes.
    // Se invalida la hoja pero no el resto del caché global.
    if (window.DB) DB.invalidarCache('solicitud_apoyo');
    try {
        const resultado = await DB.obtenerHoja('solicitud_apoyo');
        if (!resultado.ok) throw new Error(resultado.error || 'Error al cargar solicitudes');
        const data = resultado.data;

        todasSolicitudes = (Array.isArray(data) ? data : []).sort(function(a, b) {
            return String(b.created_at || '').localeCompare(String(a.created_at || ''));
        });

        renderLista();
        actualizarBadge();
    } catch(e) {
        document.getElementById('lista').innerHTML =
            '<div class="empty"><div class="icon">❌</div><p>Error al cargar</p><small>' + e.message + '</small></div>';
    }
}

// ✅ CORREGIDO: "regional" como palabra = solicitud para la regional del solicitante
function solicitudEsParaMiRegional(s, miRegional) {
    var norm = function(str) {
        return String(str || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    };
    var alc    = norm(s.alcance || '');
    var reg    = norm(miRegional);
    var regSol = norm(s.regional_solicitante || '');

    return (
        alc === 'nacional' ||
        alc === reg ||
        (alc === 'regional' && regSol === reg)
    );
}

function actualizarBadge() {
    var miRegional = sesion.regional || localStorage.getItem('jr_regional_usuario') || 'Pereira';
    var pendientes = todasSolicitudes.filter(function(s) {
        return (s.estado||'').toLowerCase() === 'pendiente' && solicitudEsParaMiRegional(s, miRegional);
    }).length;
    var badge = document.getElementById('badge-pendientes');
    if (pendientes > 0) {
        badge.style.display = 'block';
        badge.textContent = pendientes + ' pendiente' + (pendientes > 1 ? 's' : '');
    } else {
        badge.style.display = 'none';
    }
}

function setFiltro(f, el) {
    filtroActual = f;
    document.querySelectorAll('.filtro').forEach(function(b) { b.classList.remove('on'); });
    el.classList.add('on');
    renderLista();
}

function renderLista() {
    var miRegional = sesion.regional || localStorage.getItem('jr_regional_usuario') || 'Pereira';
    var norm = function(str) {
        return String(str || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    };
    var lista = todasSolicitudes.slice();

    if (filtroActual === 'disponibles') {
        // Solo pendientes de mi regional
        lista = lista.filter(function(s) {
            return (s.estado||'').toLowerCase() === 'pendiente' && solicitudEsParaMiRegional(s, miRegional);
        });
    } else if (filtroActual === 'mi_regional') {
        // Todas (cualquier estado) de mi regional
        lista = lista.filter(function(s) {
            return solicitudEsParaMiRegional(s, miRegional);
        });
    } else if (filtroActual === 'nacional') {
        lista = lista.filter(function(s) {
            return norm(s.alcance) === 'nacional';
        });
    } else if (filtroActual === 'mis_aceptadas') {
        lista = lista.filter(function(s) {
            var ca = (s['conductor_aceptó'] || s['conductor_acepto'] || '').toLowerCase().trim();
            return ca === (sesion.nombre||'').toLowerCase().trim();
        });
    } else if (filtroActual === 'mis_solicitudes') {
        // 🆕 Solicitudes creadas por MÍ como coordinador(a), sin importar su estado
        lista = lista.filter(function(s) {
            return norm(s.coordinador) === norm(sesion.nombre || '');
        });
    }

    var div = document.getElementById('lista');
    if (!lista.length) {
        var icono = filtroActual === 'disponibles' ? '🎉' : filtroActual === 'mis_solicitudes' ? '📋' : '📭';
        var msg   = filtroActual === 'disponibles' ? 'Sin solicitudes pendientes para tu regional' :
                    filtroActual === 'mis_solicitudes' ? 'Aún no has creado solicitudes de apoyo' :
                    'Nada aquí todavía';
        div.innerHTML = '<div class="empty"><div class="icon">' + icono + '</div><p>' + msg + '</p><small>Actualiza en unos minutos</small></div>';
        return;
    }
    div.innerHTML = lista.map(function(s) { return renderCard(s, miRegional, filtroActual); }).join('');
}

function renderCard(s, miRegional, filtroActual) {
    var norm = function(str) {
        return String(str || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    };
    var yaAceptada      = (s.estado||'').toLowerCase() !== 'pendiente';
    var conductorAcepto = s['conductor_aceptó'] || s['conductor_acepto'] || '';
    var esLaMia         = norm(conductorAcepto) === norm(sesion.nombre||'');
    var tiempo          = tiempoAtras(s.created_at);

    var urgencia = (s.urgencia||'normal').toLowerCase();
    var barClass = urgencia === 'critica' ? 'bar-critica' : urgencia === 'urgente' ? 'bar-urgente' : 'bar-normal';
    var barIcon  = urgencia === 'critica' ? '🚨 CRÍTICA'  : urgencia === 'urgente' ? '⚡ URGENTE'  : '✅ Normal';
    var cardClass= urgencia === 'critica' ? 'critica'     : urgencia === 'urgente' ? 'urgente'    : '';

    var alcanceTag = '';
    if (norm(s.alcance) === 'nacional') {
        alcanceTag = '<span class="alcance-tag tag-nacional">🌎 Nacional</span>';
    } else if (norm(s.alcance) === norm(miRegional)) {
        alcanceTag = '<span class="alcance-tag tag-especifica">🎯 Para ' + miRegional + '</span>';
    } else if (norm(s.alcance) === 'regional') {
        alcanceTag = '<span class="alcance-tag tag-regional">📍 ' + (s.regional_solicitante||'Regional') + '</span>';
    } else {
        alcanceTag = '<span class="alcance-tag tag-regional">📍 ' + (s.alcance||'Regional') + '</span>';
    }

    var fechaLimpia = formatFecha(s.fecha_servicio);
    var horaLimpia  = formatHora(s.hora_requerida);
    var idSol       = String(s.id || '');

    var detalles = '';
    if (s.nombre_fallecido) detalles += '<div class="detalle-item"><div class="d-label">Fallecido</div><div class="d-val">⚱️ ' + s.nombre_fallecido + '</div></div>';
    if (s.clinica_hospital) detalles += '<div class="detalle-item"><div class="d-label">Lugar</div><div class="d-val">🏥 ' + s.clinica_hospital + '</div></div>';
    if (fechaLimpia)        detalles += '<div class="detalle-item"><div class="d-label">Fecha</div><div class="d-val">📅 ' + fechaLimpia + '</div></div>';
    if (horaLimpia)         detalles += '<div class="detalle-item"><div class="d-label">Hora</div><div class="d-val">🕒 ' + horaLimpia + '</div></div>';

    var boton = '';
    if (filtroActual === 'mis_solicitudes') {
        // 🆕 Vista de solo lectura para el coordinador que creó la solicitud
        if ((s.estado||'').toLowerCase() === 'pendiente') {
            boton = '<div class="sol-aceptada-info" style="background:#fffbeb;color:#92400e;">⏳ Pendiente · esperando conductor</div>';
        } else {
            boton = '<div class="sol-aceptada-info">✅ ' + estadoLabel(s.estado) + ' · Aceptó ' + (conductorAcepto || '---') + '</div>';
        }
    } else if (!yaAceptada) {
        boton = '<button class="btn-aceptar" id="btn-ac-' + idSol + '" onclick="pedirConfirmar(\'' + idSol + '\')"><span>🤝</span> ACEPTAR ESTE SERVICIO</button>';
    } else if (esLaMia) {
        boton = '<div class="sol-aceptada-info">✅ Aceptada por ti · Estado: ' + estadoLabel(s.estado) + '</div>';
    } else {
        boton = '<div class="sol-aceptada-info" style="background:#f1f5f9;color:var(--gris);">Aceptada por ' + (conductorAcepto||'otro conductor') + '</div>';
    }

    return '<div class="sol-card ' + cardClass + '">' +
        '<div class="sol-urgencia-bar ' + barClass + '">' + barIcon + alcanceTag + '</div>' +
        '<div class="sol-body">' +
            '<div class="sol-top">' +
                '<div>' +
                    '<div class="sol-regional">📍 ' + (s.regional_solicitante||'---') + '</div>' +
                    '<div style="font-size:11px;color:var(--gris);margin-top:2px;">Solicitado por ' + (s.coordinador||'---') + '</div>' +
                '</div>' +
                '<div class="sol-tiempo">' + tiempo + '</div>' +
            '</div>' +
            '<div class="sol-tipo">' + (s.tipo_servicio||'---') + '</div>' +
            '<div class="sol-ruta">' +
                '<div class="ciudad">🚩 ' + (s.origen||'---') + '</div>' +
                '<div class="flecha">➔</div>' +
                '<div class="ciudad" style="text-align:right;">🏁 ' + (s.destino||'---') + '</div>' +
            '</div>' +
            '<div class="sol-detalles">' + detalles + '</div>' +
            (s.observaciones ? '<div class="sol-obs">📝 ' + s.observaciones + '</div>' : '') +
            boton +
        '</div>' +
    '</div>';
}

function formatFecha(val) {
    if (!val || String(val).trim() === '') return '';
    var s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
    try {
        var d = new Date(s);
        if (!isNaN(d.getTime()) && d.getFullYear() > 1970 && d.getFullYear() < 2100) {
            return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
        }
    } catch(e) {}
    return s;
}

function formatHora(val) {
    if (!val || String(val).trim() === '') return '';
    var s = String(val).trim();
    if (/^\d{1,2}:\d{2}/.test(s)) return s.substring(0, 5);
    try {
        var d = new Date(s);
        if (!isNaN(d.getTime())) {
            if (d.getFullYear() <= 1900) {
                return String(d.getUTCHours()).padStart(2,'0') + ':' + String(d.getUTCMinutes()).padStart(2,'0');
            }
            return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
        }
    } catch(e) {}
    return s;
}

function pedirConfirmar(id) {
    solPendiente = todasSolicitudes.find(function(s) { return String(s.id) === String(id); });
    if (!solPendiente) { toast('⚠️ No se encontró la solicitud', '#f59e0b'); return; }

    var btnCard = document.getElementById('btn-ac-' + id);
    if (btnCard) btnCard.disabled = true;

    document.getElementById('modal-ruta-info').innerHTML =
        '🚩 ' + (solPendiente.origen||'---') + '  ➔  🏁 ' + (solPendiente.destino||'---') +
        (solPendiente.nombre_fallecido ? '<br><small style="font-weight:500;color:#64748b;">⚱️ ' + solPendiente.nombre_fallecido + '</small>' : '');

    document.getElementById('btn-confirmar-final').disabled = false;
    document.getElementById('btn-confirmar-final').textContent = '✅ ACEPTAR Y LLENAR SALIDA';
    document.getElementById('modal-bg').classList.add('open');
}

function cerrarModal() {
    document.getElementById('modal-bg').classList.remove('open');
    if (solPendiente) {
        var btnCard = document.getElementById('btn-ac-' + solPendiente.id);
        if (btnCard) btnCard.disabled = false;
    }
    solPendiente = null;
}

async function confirmarAceptar() {
    if (!solPendiente) return;

    var btn = document.getElementById('btn-confirmar-final');
    btn.disabled = true;
    btn.textContent = '⏳ Procesando...';

    try {
        if (!solPendiente.id) throw new Error('La solicitud no tiene ID válido');

        var res = await DB.actualizar(
            'solicitud_apoyo',
            { estado: 'aceptada', 'conductor_aceptó': sesion.nombre },
            'id',
            String(solPendiente.id)
        );

        if (!res || res.ok === false) throw new Error(res && res.error ? res.error : 'Error al actualizar solicitud');

        // Notificación interna (no crítico)
        try {
            await DB.insertar('notificaciones_apoyo', {
                tipo:      'apoyo_aceptado',
                titulo:    '✅ Apoyo Aceptado',
                cuerpo:    sesion.nombre + ' aceptó: ' + (solPendiente.origen||'') + ' → ' + (solPendiente.destino||''),
                regional:  solPendiente.regional_solicitante || '',
                alcance:   solPendiente.alcance || '',
                leido:     false,
                remitente: sesion.nombre,
                created_at: new Date().toISOString()
            });
        } catch(eN) { console.warn('Notif:', eN.message); }


        toast('✅ Apoyo aceptado — abriendo formulario...', '#10b981');

        var s = solPendiente;
        var params = new URLSearchParams({
            id:        String(s.id),
            fallecido: s.nombre_fallecido || '',
            recogida:  s.clinica_hospital || '',
            origen:    s.origen           || '',
            destino:   s.destino          || '',
            motivo:    s.tipo_servicio    || ''
        });

        cerrarModal();
        setTimeout(function() {
            window.location.href = 'registro_salida.html?' + params.toString();
        }, 900);

    } catch(e) {
        toast('❌ Error: ' + e.message, '#dc2626');
        btn.disabled = false;
        btn.textContent = '✅ ACEPTAR Y LLENAR SALIDA';
        if (solPendiente) {
            var btnCard = document.getElementById('btn-ac-' + solPendiente.id);
            if (btnCard) btnCard.disabled = false;
        }
    }
}

function estadoLabel(e) {
    var m = { pendiente:'Pendiente', aceptada:'Aceptada', en_curso:'En Curso', completada:'Completada' };
    return m[(e||'').toLowerCase()] || e;
}

function tiempoAtras(ts) {
    if (!ts) return '';
    var m = Math.floor((Date.now() - new Date(ts)) / 60000);
    if (m < 1)  return 'Ahora';
    if (m < 60) return 'Hace ' + m + 'min';
    var h = Math.floor(m/60);
    if (h < 24) return 'Hace ' + h + 'h';
    return 'Hace ' + Math.floor(h/24) + 'd';
}

function toast(msg, color) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.style.background = color || '#1e293b';
    t.classList.add('show');
    setTimeout(function() { t.classList.remove('show'); }, 3000);
}
