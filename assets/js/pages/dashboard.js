/* J.R. Carrozas — lógica de dashboard.html (extraída del HTML sin cambios) */
    const norm = s => String(s || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

    // ── FORMATEO DE FECHAS ──────────────────────────────
    // Convierte cualquier valor de fecha (Date, ISO string, "dd/mm/yyyy", etc.)
    // a un formato legible "dd/mm/yyyy" sin la hora ni el timezone.
    function formatearFecha(valor) {
        if (!valor) return '---';

        // Si ya viene como texto tipo "dd/mm/yyyy" lo dejamos tal cual
        if (typeof valor === 'string' && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(valor.trim())) {
            return valor.trim();
        }

        let fecha = (valor instanceof Date) ? valor : new Date(valor);

        if (isNaN(fecha.getTime())) {
            // No se pudo interpretar como fecha real: devolvemos el texto original
            return String(valor);
        }

        // Usamos los componentes UTC para evitar que el desfase de zona horaria
        // (guardado como medianoche UTC) recorra la fecha al día anterior/siguiente.
        const dia   = String(fecha.getUTCDate()).padStart(2, '0');
        const mes   = String(fecha.getUTCMonth() + 1).padStart(2, '0');
        const anio  = fecha.getUTCFullYear();

        return dia + '/' + mes + '/' + anio;
    }

    // Notificaciones vigentes para la campana nacional (ya filtradas
    // por DB.obtenerNotificaciones(null, {todas:true}), que es la
    // única fuente de verdad — aquí no se vuelve a filtrar por
    // regional porque el admin debe ver las de TODO el país).
    let notisNacional = [];
    let intervaloCampana = null;

    window.onload = async () => {
        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || 'null');
        if (!sesion) { window.location.href = "../index.html"; return; }

        const rol = norm(sesion.rol);
        const usr = norm(sesion.usuario);
        const esAdmin = rol === 'admin' || rol === 'administracion' || usr === 'admin' || usr === 'administracion';
        const esCoord = rol === 'coordinador';

        if (!esAdmin) {
            window.location.href = esCoord ? 'panel_coordinador.html' : 'panel_conductor.html';
            return;
        }

        document.getElementById('user-name').innerText = sesion.nombre || "Admin J.R.";
        await Promise.all([cargarFlota(), cargarLlegadas(), cargarChecklists(), cargarAverias(), cargarNotificacionesNacional()]);

        // Polling igual que en el panel de coordinador: cada 17s se
        // refresca la campana (sin websockets).
        intervaloCampana = setInterval(function () { if (!document.hidden) cargarNotificacionesNacional(); }, 17000);
    };

    // ══════════════════════════════════════════════
    // CAMPANA — NOTIFICACIONES DE TODAS LAS REGIONALES
    // ══════════════════════════════════════════════
    // Usa DB.obtenerNotificaciones(null, {todas:true, ...}) — vista
    // nacional sin filtro de regional, pensada solo para admin.
    async function cargarNotificacionesNacional() {
        try {
            const [resNotis, resAbiertos] = await Promise.all([
                DB.obtenerNotificaciones(null, { todas: true, soloNoLeidas: true }),
                DB.obtenerPlacasConTrasladoActivo()
            ]);

            if (!resNotis.ok) {
                console.warn('No se pudieron cargar las notificaciones nacionales:', resNotis.error);
                return;
            }

            const idsAbiertos = new Set(
                (resAbiertos && resAbiertos.ok ? resAbiertos.data : [])
                    .map(t => String(t.id_salida || '').trim())
                    .filter(Boolean)
            );

            // Igual que en panel_coordinador: las de "cierre_pendiente"
            // solo se muestran si ese servicio sigue realmente abierto,
            // así la campana se limpia sola al registrar la Llegada.
            // Se excluyen los avisos informativos por regional (una por cada
            // salida / vehículo en tránsito): son cientos y no requieren acción
            // del administrador. La campana nacional muestra lo accionable.
            const TIPOS_INFORMATIVOS = ['salida_operativa', 'vehiculo_en_transito'];
            const relevantes = resNotis.data.filter(n => {
                const tipo = normTexto_(n.tipo);
                if (TIPOS_INFORMATIVOS.indexOf(tipo) !== -1) return false;
                if (tipo !== 'cierre_pendiente') return true;
                const idSalida = String(n.id_salida_ref || '').trim();
                return idSalida ? idsAbiertos.has(idSalida) : true;
            });

            // Salidas abiertas (sin llegada y no saneadas) que no tienen ya una
            // notificación de cierre: se listan para poder cerrarlas desde aquí.
            const conNoti = new Set(relevantes
                .filter(n => normTexto_(n.tipo) === 'cierre_pendiente')
                .map(n => String(n.id_salida_ref || '').trim()));

            const abiertas = (resAbiertos && resAbiertos.ok ? resAbiertos.data : [])
                .filter(t => !conNoti.has(String(t.id_salida || '').trim()))
                .map(t => ({
                    id: 'abierta-' + t.id_salida,
                    tipo: 'salida_abierta',
                    placa: t.placa,
                    regional: t.regional,
                    id_salida_ref: t.id_salida,
                    titulo: 'Salida sin cerrar — ' + t.placa,
                    cuerpo: 'Salió el ' + formatearFecha(t.fecha) + ' a las ' + (t.hora_de_salida || '--:--') +
                            '. Conductor: ' + (t.conductor || 's/d') + '.'
                }));

            notisNacional = relevantes.concat(abiertas);
            renderCampana();
        } catch (e) {
            console.warn('No se pudieron cargar las notificaciones nacionales:', e.message);
        }
    }

    function normTexto_(s) {
        return (s || '').toString().toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    const ICONOS_POR_TIPO = {
        cierre_pendiente:  '🚨',
        salida_abierta:    '🚨',
        averia_reportada:  '⚠️',
        apoyo_aceptado:    '🤝',
        apoyo_solicitado:  '📤',
    };

    function renderCampana() {
        const badge = document.getElementById('badge-campana');
        const lista = document.getElementById('campana-lista');

        if (notisNacional.length > 0) {
            badge.style.display = 'flex';
            badge.innerText = notisNacional.length > 9 ? '9+' : notisNacional.length;
        } else {
            badge.style.display = 'none';
        }

        if (notisNacional.length === 0) {
            lista.innerHTML = '<div class="campana-vacio">✅ Sin notificaciones pendientes en ninguna regional.</div>';
            return;
        }

        lista.innerHTML = notisNacional.map(n => {
            const icono = ICONOS_POR_TIPO[n.tipo] || '🔔';
            const titulo = n.titulo || (n.placa ? icono + ' ' + n.placa : icono + ' Notificación');
            const detalle = n.cuerpo || [
                n.conductor ? 'Conductor: ' + n.conductor : '',
                n.hora_salida ? 'Salió a las ' + n.hora_salida : ''
            ].filter(Boolean).join(' · ');

            const idSeguro = String(n.id || '').replace(/'/g, '');
            const placaSegura = String(n.placa || '').replace(/'/g, '');
            const esCierre = normTexto_(n.tipo) === 'cierre_pendiente';
            const accion = esCierre && placaSegura
                ? `irARegistrarLlegada('${placaSegura}', '${idSeguro}')`
                : `marcarNotificacionLeida('${idSeguro}')`;
            const cta = esCierre && placaSegura ? 'Tocar para registrar la llegada →' : 'Tocar para marcar como leída ✓';
            const regionalTag = n.regional ? `<span class="ci-regional-tag">${n.regional}</span>` : '';

            // Salidas pendientes de cierre: botones para poner la carroza
            // operativa (sanea la salida) o registrar la llegada real.
            if ((esCierre || n.tipo === 'salida_abierta') && placaSegura) {
                return `
                <div class="campana-item" style="cursor:default;">
                    <div class="ci-placa">${icono} ${titulo} ${regionalTag}</div>
                    <div class="ci-detalle">${detalle || 'Sin más detalles'}</div>
                    <div class="ci-botones">
                        <button class="ci-btn ci-btn-op" onclick="ponerOperativa('${placaSegura}')">✅ Poner operativa</button>
                        <button class="ci-btn" onclick="irARegistrarLlegada('${placaSegura}', '${idSeguro}')">🏁 Registrar llegada</button>
                    </div>
                </div>`;
            }

            return `
                <div class="campana-item" onclick="${accion}">
                    <div class="ci-placa">${icono} ${titulo} ${regionalTag}</div>
                    <div class="ci-detalle">${detalle || 'Sin más detalles'}</div>
                    <div class="ci-cta">${cta}</div>
                </div>`;
        }).join('');
    }

    function toggleCampana() {
        document.getElementById('campana-dropdown').classList.toggle('visible');
    }

    // Cierra el dropdown al tocar fuera de él
    document.addEventListener('click', function(e) {
        const wrap = document.getElementById('campana-wrap');
        const dropdown = document.getElementById('campana-dropdown');
        if (wrap && dropdown && !wrap.contains(e.target)) {
            dropdown.classList.remove('visible');
        }
    });

    // Al tocar una notificación de "servicio sin cerrar", el admin va
    // directo a registro_llegada.html con la placa preseleccionada
    // (sin importar de qué regional sea), y se marca como leída.
    function irARegistrarLlegada(placa, idNotificacion) {
        if (idNotificacion && !String(idNotificacion).startsWith('abierta-')) marcarNotificacionLeida(idNotificacion, true);
        window.location.href = 'registro_llegada.html?placa=' + encodeURIComponent(placa);
    }

    // Deja la carroza Disponible y sanea sus salidas pendientes de cierre
    async function ponerOperativa(placa) {
        if (!confirm('¿Poner la carroza ' + placa + ' como OPERATIVA?\n\nLa salida pendiente quedará saneada sin registrar llegada.')) return;
        const res = await DB.ponerOperativa(placa);
        if (!res.ok) { alert('No se pudo poner operativa: ' + res.error); return; }
        await Promise.all([cargarFlota(), cargarNotificacionesNacional()]);
    }

    async function marcarNotificacionLeida(id, silencioso) {
        if (!id) return;
        if (String(id).startsWith('abierta-')) return;
        try {
            await DB.marcarNotificacionLeida(id);
            notisNacional = notisNacional.filter(n => String(n.id) !== String(id));
            renderCampana();
        } catch (e) {
            if (!silencioso) console.warn('No se pudo marcar la notificación como leída:', e.message);
        }
    }

    async function marcarTodasLeidas(e) {
        if (e) e.stopPropagation();
        const pendientes = notisNacional.slice();
        if (!pendientes.length) return;
        notisNacional = [];
        renderCampana();
        for (const n of pendientes) {
            if (String(n.id).startsWith('abierta-')) continue;
            try { await DB.marcarNotificacionLeida(n.id); } catch (err) { /* se reintentará en el próximo polling */ }
        }
    }

    async function cargarFlota() {
        const { data } = await DB.obtenerFlota();
        const tbody = document.getElementById('tabla-flota');
        if (data && data.length > 0) {
            tbody.innerHTML = data.map(c => {
                const est = (c.estado || "").trim();
                let clase = 'serv';
                if (est === 'Disponible') clase = 'disp';
                if (est.includes('Taller')) clase = 'tall';
                return '<tr>' +
                    '<td><b>' + c.placa + '</b></td>' +
                    '<td class="col-modelo">' + (c.modelo || '---') + '</td>' +
                    '<td>' + Number(c.kilometraje_actual || 0).toLocaleString() + ' KM</td>' +
                    '<td><span class="status-pill ' + clase + '">● ' + (c.estado || 'S/E') + '</span></td>' +
                    '</tr>';
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;">Sin vehículos</td></tr>';
        }
    }

    // ══════════════════════════════════════════════
    // MODAL DE SALIDAS: se carga solo al abrirlo (así no se
    // descarga la tabla de traslados cada vez que se abre el panel).
    // Muestra las 10 más recientes; el buscador filtra sobre todas
    // las cargadas y "Ver 10 más" va ampliando la lista.
    // ══════════════════════════════════════════════
    let TRASLADOS = [];
    let SALIDAS_FILTRADAS = [];
    let SALIDAS_VISIBLES = 10;
    const PASO_SALIDAS = 10;
    let DETALLE_ACTUAL = null;

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    function formatearHora(v) {
        if (!v) return '---';
        const s = String(v);
        if (/^\d{1,2}:\d{2}/.test(s)) return s.substring(0, 5);
        const d = new Date(s);
        if (isNaN(d.getTime())) return s;
        return d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    function formatearKm(v) {
        if (v === '' || v == null) return '---';
        const n = Number(v);
        return isNaN(n) ? esc(v) : n.toLocaleString('es-CO') + ' km';
    }

    async function abrirModalSalidas() {
        document.getElementById('modal-salidas').classList.add('abierto');
        document.body.style.overflow = 'hidden';
        if (!TRASLADOS.length) {
            document.getElementById('lista-salidas-modal').innerHTML = '<p class="vacio">Cargando salidas...</p>';
        }
        try {
            const res = await DB.obtenerTrasladosRecientes(500);
            TRASLADOS = res.data || [];
        } catch (e) { TRASLADOS = []; }
        poblarRegionales();
        filtrarSalidas();
    }
    function cerrarModalSalidas() {
        document.getElementById('modal-salidas').classList.remove('abierto');
        if (!document.getElementById('modal-detalle').classList.contains('abierto')) document.body.style.overflow = '';
    }

    function poblarRegionales() {
        const sel = document.getElementById('filtro-regional');
        const actual = sel.value;
        const regs = [...new Set(TRASLADOS.map(t => String(t.regional || '').trim()).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b));
        sel.innerHTML = '<option value="">Todas las regionales</option>' +
            regs.map(r => '<option value="' + esc(r) + '">' + esc(r) + '</option>').join('');
        sel.value = regs.includes(actual) ? actual : '';
    }

    function filtrarSalidas() {
        const texto    = norm(document.getElementById('buscador').value);
        const regional = norm(document.getElementById('filtro-regional').value);
        SALIDAS_FILTRADAS = TRASLADOS.filter(t => {
            const okTexto = !texto || [
                t.placa, t.conductor, t.nombre_del_fallecido, t.origen, t.destino,
                t.motivo_de_salida, t.id_salida, formatearFecha(t.fecha)
            ].some(v => norm(v).includes(texto));
            const okRegional = !regional || norm(t.regional) === regional;
            return okTexto && okRegional;
        });
        SALIDAS_VISIBLES = PASO_SALIDAS;
        renderSalidas();
    }

    function renderSalidas() {
        const cont = document.getElementById('lista-salidas-modal');
        const info = document.getElementById('resultados-info');
        const btnMas = document.getElementById('btn-mas-salidas');
        const total = SALIDAS_FILTRADAS.length;
        const visibles = SALIDAS_FILTRADAS.slice(0, SALIDAS_VISIBLES);

        if (!total) {
            cont.innerHTML = '<p class="vacio">No hay salidas que coincidan 🔍</p>';
            info.textContent = '';
            btnMas.style.display = 'none';
            return;
        }
        cont.innerHTML = visibles.map((t, i) =>
            '<div class="salida-item" onclick="abrirDetalle(' + i + ')">' +
                '<div class="salida-placa">' + esc(t.placa || '---') + '</div>' +
                '<div class="salida-info">' +
                    '<b>' + esc(t.nombre_del_fallecido || t.motivo_de_salida || 'Sin nombre') + '</b>' +
                    '<small>' + esc(t.origen || '---') + ' ➔ ' + esc(t.destino || '---') + ' · ' + esc(t.conductor || '---') + '</small>' +
                '</div>' +
                '<div class="salida-lado">' +
                    '<span class="salida-fecha">' + esc(formatearFecha(t.fecha)) + '<br>' + esc(formatearHora(t.hora_de_salida)) + '</span>' +
                    '<button class="btn-wa" onclick="event.stopPropagation(); enviarWASalida(SALIDAS_FILTRADAS[' + i + '])">WA</button>' +
                '</div>' +
            '</div>'
        ).join('');

        info.textContent = 'Mostrando ' + visibles.length + ' de ' + total + (total !== 1 ? ' salidas' : ' salida');
        const restantes = total - visibles.length;
        btnMas.style.display = restantes > 0 ? 'block' : 'none';
        btnMas.textContent = 'Ver ' + Math.min(PASO_SALIDAS, restantes) + ' más (' + restantes + ' restantes)';
    }
    function verMasSalidas() { SALIDAS_VISIBLES += PASO_SALIDAS; renderSalidas(); }

    function limpiarBusqueda() {
        document.getElementById('buscador').value = '';
        document.getElementById('filtro-regional').value = '';
        filtrarSalidas();
    }

    // ── DETALLE COMPLETO DE UN TRASLADO ──
    function abrirDetalle(i) {
        const t = SALIDAS_FILTRADAS[i];
        if (!t) return;
        DETALLE_ACTUAL = t;

        const campo = (label, valor, ancho) =>
            '<div class="det-campo' + (ancho ? ' ancho' : '') + '"><small>' + label + '</small><span>' +
            (valor === '' || valor == null ? '---' : valor) + '</span></div>';

        const enRuta = !String(t.hora_de_ingreso || '').trim();
        const estado = enRuta
            ? '<span class="status-pill serv">● En ruta</span>'
            : '<span class="status-pill disp">● Completado</span>';

        const kits = { 'completo': '✅ Completo', 'incompleto': '⚠️ Incompleto', 'no-tiene': '🚫 Sin kit' };
        const kit = kits[t.kit_carretera] || esc(t.kit_carretera);

        const fotos = [['imagen1', 'Foto 1'], ['imagen2', 'Foto 2'], ['imagen3', 'Foto 3'], ['imagen4', 'Foto 4'], ['firma', 'Firma']]
            .filter(([k]) => /^(https?:|data:image)/.test(String(t[k] || '')))
            .map(([k, nombre]) => '<img src="' + esc(t[k]) + '" alt="' + nombre + '" class="' + (k === 'firma' ? 'firma' : '') + '" onclick="abrirLightbox(this.src)">')
            .join('');

        document.getElementById('det-titulo').textContent = '🚗 ' + (t.placa || 'Salida') + ' · ' + formatearFecha(t.fecha);
        document.getElementById('det-body').innerHTML =
            '<div class="det-seccion"><h3>Estado</h3><div class="det-grid">' +
                campo('Estado del servicio', estado) +
                campo('ID de salida', esc(t.id_salida)) +
            '</div></div>' +

            '<div class="det-seccion"><h3>Servicio</h3><div class="det-grid">' +
                campo('Motivo', esc(t.motivo_de_salida)) +
                campo('N° prestación', esc(t.numero_prestacion)) +
                campo('Fallecido', esc(t.nombre_del_fallecido), true) +
                campo('Lugar de recogida', esc(t.clinica_hospital_o_rsd), true) +
                campo('Origen', esc(t.origen)) +
                campo('Destino', esc(t.destino)) +
            '</div></div>' +

            '<div class="det-seccion"><h3>Responsables</h3><div class="det-grid">' +
                campo('Regional', esc(t.regional)) +
                campo('Coordinador en turno', esc(t.coordinador_en_turno)) +
                campo('Conductor', esc(t.conductor)) +
                campo('Teléfono', esc(t.nnum_telefono)) +
            '</div></div>' +

            '<div class="det-seccion"><h3>Vehículo, kilometraje y horas</h3><div class="det-grid">' +
                campo('Placa', '<b>' + esc(t.placa) + '</b>') +
                campo('Kit de carretera', kit) +
                campo('Hora de salida', esc(formatearHora(t.hora_de_salida))) +
                campo('Hora de ingreso', t.hora_de_ingreso ? esc(formatearHora(t.hora_de_ingreso)) : '<i style="color:#f97316">Aún no regresa</i>') +
                campo('KM salida', formatearKm(t.km__salida)) +
                campo('KM ingreso', formatearKm(t.km__ingreso)) +
                campo('Total recorrido', formatearKm(t.total_km), true) +
            '</div></div>' +

            '<div class="det-seccion"><h3>Observaciones</h3><div class="det-grid">' +
                campo('', esc(t.observaciones || 'Sin novedades'), true) +
            '</div></div>' +

            (fotos ? '<div class="det-seccion"><h3>Fotos y firma</h3><div class="det-fotos">' + fotos + '</div></div>' : '');

        document.getElementById('modal-detalle').classList.add('abierto');
        document.body.style.overflow = 'hidden';
    }
    function cerrarDetalle() {
        document.getElementById('modal-detalle').classList.remove('abierto');
        if (!document.getElementById('modal-salidas').classList.contains('abierto')) document.body.style.overflow = '';
    }
    function abrirLightbox(src) {
        document.getElementById('lightbox-img').src = src;
        document.getElementById('lightbox').classList.add('abierto');
    }
    function cerrarLightbox() { document.getElementById('lightbox').classList.remove('abierto'); }

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (document.getElementById('lightbox').classList.contains('abierto')) cerrarLightbox();
        else if (document.getElementById('modal-detalle').classList.contains('abierto')) cerrarDetalle();
        else if (document.getElementById('modal-salidas').classList.contains('abierto')) cerrarModalSalidas();
    });

    async function cargarLlegadas() {
        const { data } = await DB.obtenerHoja('Llegadas');
        const tbody = document.getElementById('lista-llegadas');
        if (data && data.length > 0) {
            const ordenadas = data.slice().sort((a, b) => String(b.created_at || b.fecha || '').localeCompare(String(a.created_at || a.fecha || '')));
            tbody.innerHTML = ordenadas.slice(0, 15).map(l => {
                const estado = (l.estado_entrega || '').trim();
                const clase  = /orden/i.test(estado) ? 'disp' : (estado ? 'serv' : 'tall');
                return '<tr>' +
                    '<td>' + formatearFecha(l.fecha) + '</td>' +
                    '<td><b>' + (l.placa || '---') + '</b></td>' +
                    '<td>' + (l.hora_ingreso || '---') + '</td>' +
                    '<td>' + (l.total_km ? Number(l.total_km).toLocaleString() + ' KM' : '---') + '</td>' +
                    '<td><span class="status-pill ' + clase + '">● ' + (estado || 'S/E') + '</span></td>' +
                    '</tr>';
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Sin llegadas recientes</td></tr>';
        }
    }

    async function cargarChecklists() {
        const { data } = await DB.obtenerHoja('Checklist_Salida');
        const tbody = document.getElementById('lista-checklist');
        if (data && data.length > 0) {
            const ordenadas = data.slice().sort((a, b) => String(b.FECHA || '').localeCompare(String(a.FECHA || '')) || String(b.HORA_SALIDA || '').localeCompare(String(a.HORA_SALIDA || '')));
            tbody.innerHTML = ordenadas.slice(0, 15).map(c => {
                const abierto = !c.HORA_ENTRADA || String(c.HORA_ENTRADA).trim() === '';
                const estado  = (c.ESTADO_VEHICULO || '').trim();
                const clase   = abierto ? 'serv' : (estado && !/incompleto|sin kit|falta/i.test(estado) ? 'disp' : 'tall');
                return '<tr>' +
                    '<td>' + formatearFecha(c.FECHA) + '</td>' +
                    '<td><b>' + (c.PLACA || '---') + '</b></td>' +
                    '<td class="col-modelo">' + (c.CONDUCTOR || '---') + '</td>' +
                    '<td style="font-size:11px;">' + (c.HORA_SALIDA || '---') + ' ➔ ' + (c.HORA_ENTRADA || (abierto ? '<b style="color:var(--rojo)">en ruta</b>' : '---')) + '</td>' +
                    '<td><span class="status-pill ' + clase + '">● ' + (estado || (abierto ? 'En ruta' : 'S/E')) + '</span></td>' +
                    '</tr>';
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Sin checklists recientes</td></tr>';
        }
    }

    async function cargarAverias() {
        // Fuente: hoja "carrozas" (columna estado_parque_automotor) +
        // detalle de la novedad en "historial_novedad_completa".
        const { data, error } = await DB.obtenerAveriasDesdeFlota();
        const div = document.getElementById('lista-averias');
        if (error) console.warn('cargarAverias:', error);

        if (data && data.length > 0) {
            div.innerHTML = data.map(av => {
                const fechaAv  = av.fecha ? formatearFecha(av.fecha) : '';
                const detalle  = av.observaciones ? (' — ' + av.observaciones) : '';
                const dias     = (av.dias_en_taller && Number(av.dias_en_taller) > 0) ? (av.dias_en_taller + ' días en taller') : '';
                const metaInfo = [fechaAv, av.regional, av.reportado_por, dias].filter(Boolean).join(' · ');
                return '<div class="averia-item">' +
                        '<b>' + (av.placa_vehiculo || '---') + '</b>' +
                        '<small>' + (av.tipo_falla || '---') + detalle + '</small>' +
                        (metaInfo ? '<span>' + metaInfo + '</span>' : '') +
                    '</div>';
            }).join('');
        } else {
            div.innerHTML = "<p style='text-align:center; font-size:13px;'>Sin novedades 👍</p>";
        }
    }

    // Mismo formato de mensaje que registro_salida.html y mis_salidas.html
    function enviarWASalida(t) {
        if (!t) return;
        const hora = new Date().getHours();
        const saludo = hora < 12 ? "*Buenos Días* ☀️" : hora < 18 ? "*Buenas Tardes* 🌤️" : "*Buenas Noches* 🌙";

        let estadoCarroza = "✅ Todo En Orden";
        if (t.kit_carretera === 'incompleto') estadoCarroza = "⚠️ Pendientes en Kit";
        else if (t.kit_carretera === 'no-tiene') estadoCarroza = "🚨 Sin Kit de Carretera";

        const msg = saludo + "\n\n" +
            "*REPORTE DE SALIDA DE CARROZA* 🚗💨\n" +
            "───────────────────\n" +
            "*Regional:* "      + (t.regional || '---') + "\n" +
            "*Fecha:* "         + formatearFecha(t.fecha) + "\n" +
            "*Coordinador:* "   + (t.coordinador_en_turno || '---') + "\n" +
            "*Hora Salida:* "   + formatearHora(t.hora_de_salida) + "\n" +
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

    function cerrarSesion() {
        localStorage.clear();
        window.location.href = "../index.html";
    }
