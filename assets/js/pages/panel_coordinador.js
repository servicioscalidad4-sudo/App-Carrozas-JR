/* J.R. Carrozas — lógica de panel_coordinador.html (extraída del HTML sin cambios) */
    let userSesion = {};
    const norm = str => String(str || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

    // Lista en memoria de notificaciones vigentes para la campana de
    // esta regional (ya filtradas por DB.obtenerNotificaciones, que es
    // la única fuente de verdad — nunca se filtra "a mano" aquí).
    let notisRegional = [];
    let intervaloCampana = null;

    window.onload = async () => {
        const sesionRaw = localStorage.getItem('usuario_sesion');
        if (!sesionRaw) { window.location.href = "../index.html"; return; }
        
        userSesion = JSON.parse(sesionRaw);
        const rol = norm(userSesion.rol);
        if (!rol.includes('coordinador')) { window.location.href = "panel_conductor.html"; return; }

        if (!userSesion.regional) {
            console.warn('⚠️ Este usuario no tiene una "regional" asignada — las notificaciones y tablas regionales quedarán vacías. Revisa el registro de este coordinador.');
        }

        // SALUDO NOMBRE COMPLETO
        document.getElementById('txt-nombre').innerText = "Hola, " + (userSesion.nombre || "Coordinador/a");
        document.getElementById('txt-reg-desc').innerText = "📍 Regional: " + (userSesion.regional || "Sin regional asignada");
        document.getElementById('campana-titulo-regional').innerText = "⚠️ " + (userSesion.regional || "Tu regional");

        await Promise.all([cargarApoyos(), cargarAverias(), cargarTraslados(), cargarTanqueos(), cargarFlota(), verificarBadges(), cargarNotificacionesRegional()]);
        activarRealtime();
        // Polling de la campana:
        // Polling de la campana: como el backend no tiene websockets,
        // (sin websockets reales), se refresca cada 17s en vez de
        // depender de un canal en vivo — así el coordinador ve nuevas
        // alertas y ve desaparecer las que ya se resolvieron, sin
        // recargar la página.
        intervaloCampana = setInterval(function () { if (!document.hidden) cargarNotificacionesRegional(); }, 17000);
    };

    // ══════════════════════════════════════════════
    // CAMPANA — NOTIFICACIONES DE LA REGIONAL
    // ══════════════════════════════════════════════
    // Usa DB.obtenerNotificaciones(regional) como ÚNICA fuente de
    // verdad para el filtrado — esa función ya resuelve de forma
    // robusta el dato heredado de "alcance" y garantiza que nunca se
    // mezclen notificaciones entre regionales distintas.
    async function cargarNotificacionesRegional() {
        if (!userSesion.regional) { renderCampana(); return; }
        try {
            const [resNotis, resAbiertos] = await Promise.all([
                DB.obtenerNotificaciones(userSesion.regional, { soloNoLeidas: true }),
                DB.obtenerPlacasConTrasladoActivo()
            ]);

            if (!resNotis.ok) {
                console.warn('No se pudieron cargar las notificaciones de la regional:', resNotis.error);
                return;
            }

            const idsAbiertos = new Set(
                (resAbiertos && resAbiertos.ok ? resAbiertos.data : [])
                    .map(t => String(t.id_salida || '').trim())
                    .filter(Boolean)
            );

            // Para las notificaciones de tipo "cierre_pendiente" (traen
            // id_salida_ref), solo se muestran si ese servicio sigue
            // realmente abierto — así la campana se limpia sola apenas
            // se registra la Llegada, sin depender de que alguien la
            // marque como leída a mano. El resto de tipos (avería,
            // apoyo aceptado, tanqueo innecesario, etc.) se muestran
            // siempre que no estén leídas.
            const relevantes = resNotis.data.filter(n => {
                if (normTexto_(n.tipo) !== 'cierre_pendiente') return true;
                const idSalida = String(n.id_salida_ref || '').trim();
                return idSalida ? idsAbiertos.has(idSalida) : true;
            });

            notisRegional = relevantes;
            renderCampana();
        } catch (e) {
            console.warn('No se pudieron cargar las notificaciones de la regional:', e.message);
        }
    }

    function normTexto_(s) {
        return (s || '').toString().toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    const ICONOS_POR_TIPO = {
        cierre_pendiente:     '🚨',
        averia_reportada:     '⚠️',
        apoyo_aceptado:       '🤝',
        apoyo_solicitado:     '📤',
        tanqueo_innecesario:  '⛽',
    };

    function renderCampana() {
        const badge = document.getElementById('badge-campana');
        const lista = document.getElementById('campana-lista');

        if (notisRegional.length > 0) {
            badge.style.display = 'flex';
            badge.innerText = notisRegional.length > 9 ? '9+' : notisRegional.length;
        } else {
            badge.style.display = 'none';
        }

        // 🆕 Badge específico en la tarjeta "Tanqueos" — solo cuenta las
        // notificaciones de tipo "tanqueo_innecesario" pendientes de esta
        // regional. Se limpia sola apenas se marcan como leídas (desde la
        // propia campana), sin necesidad de tocar nada más.
        actualizarBadgeTanqueo();

        if (!userSesion.regional) {
            lista.innerHTML = '<div class="campana-vacio">⚠️ Tu usuario no tiene una regional asignada.<br>Contacta a Administración.</div>';
            return;
        }

        if (notisRegional.length === 0) {
            lista.innerHTML = '<div class="campana-vacio">✅ Sin notificaciones pendientes en ' + (userSesion.regional || 'tu regional') + '.</div>';
            return;
        }

        lista.innerHTML = notisRegional.map(n => {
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

            return `
                <div class="campana-item" onclick="${accion}">
                    <div class="ci-placa">${icono} ${titulo}</div>
                    <div class="ci-detalle">${detalle || 'Sin más detalles'}</div>
                    <div class="ci-cta">${cta}</div>
                </div>`;
        }).join('');
    }

    // 🆕 Actualiza el badge rojo de la tarjeta "Tanqueos" con el número
    // de notificaciones de tipo "tanqueo_innecesario" aún no leídas en
    // esta regional. Al marcarlas como leídas desde la campana (arriba),
    // notisRegional se actualiza y este badge desaparece solo.
    function actualizarBadgeTanqueo() {
        const badge = document.getElementById('badge-tanqueo');
        if (!badge) return;
        const pendientes = notisRegional.filter(n => normTexto_(n.tipo) === 'tanqueo_innecesario');
        if (pendientes.length > 0) { badge.style.display = 'flex'; badge.innerText = pendientes.length; }
        else { badge.style.display = 'none'; }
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

    // Al tocar una notificación de "servicio sin cerrar", se va directo
    // a registro_llegada.html con la placa preseleccionada, y de paso se
    // marca la notificación como leída (aunque también se limpia sola
    // cuando la Llegada se guarde, por si el coordinador solo la mira
    // sin llegar a completar el registro).
    function irARegistrarLlegada(placa, idNotificacion) {
        if (idNotificacion) marcarNotificacionLeida(idNotificacion, true);
        window.location.href = 'registro_llegada.html?placa=' + encodeURIComponent(placa);
    }

    async function marcarNotificacionLeida(id, silencioso) {
        if (!id) return;
        try {
            await DB.marcarNotificacionLeida(id);
            notisRegional = notisRegional.filter(n => String(n.id) !== String(id));
            renderCampana();
        } catch (e) {
            if (!silencioso) console.warn('No se pudo marcar la notificación como leída:', e.message);
        }
    }

    async function marcarTodasLeidas(e) {
        if (e) e.stopPropagation();
        const pendientes = notisRegional.slice();
        if (!pendientes.length) return;
        notisRegional = [];
        renderCampana();
        for (const n of pendientes) {
            try { await DB.marcarNotificacionLeida(n.id); } catch (err) { /* se reintentará en el próximo polling */ }
        }
    }

    async function cargarApoyos() {
        const { data } = await DB.query.from('solicitud_apoyo').select('*').eq('coordinador', userSesion.nombre).order('created_at',{ascending:false}).limit(3);
        const t = document.getElementById('tabla-apoyos');
        if(!data || data.length === 0) { t.innerHTML = '<tr><td>Sin solicitudes activas.</td></tr>'; return; }
        t.innerHTML = data.map(s => `<tr><td><b>${s.origen} ➔ ${s.destino}</b></td><td style="text-align:right;"><span class="status-pill pill-${s.estado}">${s.estado}</span></td></tr>`).join('');
    }

    // Filtro regional normalizado (sin depender de mayúsculas/tildes)
    // para las tablas de abajo, en vez de un .eq() exacto que podría
    // fallar por diferencias de formato entre hojas.
    function filtrarPorRegional(rows, campoRegional) {
        const miRegional = norm(userSesion.regional);
        if (!miRegional) return [];
        return (rows || []).filter(r => norm(r[campoRegional]) === miRegional);
    }

    async function cargarAverias() {
        const { data } = await DB.query.from('Averias').select('*').order('created_at',{ascending:false});
        const propias = filtrarPorRegional(data, 'regional').slice(0, 3);
        const t = document.getElementById('tabla-averias');
        if(propias.length === 0) { t.innerHTML = '<tr><td>Sin averías reportadas.</td></tr>'; return; }
        t.innerHTML = propias.map(av => `<tr><td><b>${av.placa_vehiculo}</b><br><small>${av.tipo_falla}</small></td><td style="text-align:right; font-size:11px;">${new Date(av.created_at).toLocaleDateString()}</td></tr>`).join('');
    }

    async function cargarTraslados() {
        const { data } = await DB.query.from('Traslado').select('*').order('id_salida',{ascending:false});
        const propios = filtrarPorRegional(data, 'regional').slice(0, 3);
        const t = document.getElementById('tabla-traslados');
        if(propios.length === 0) { t.innerHTML = '<tr><td>Sin traslados hoy.</td></tr>'; return; }
        t.innerHTML = propios.map(tr => `<tr><td><b>${tr.placa}</b></td><td style="text-align:right; font-size:11px;">${tr.origen} ➔ ${tr.destino}</td></tr>`).join('');
    }

    // Cargar últimos 3 tanqueos de la regional del coordinador
    async function cargarTanqueos() {
        const { data } = await DB.query.from('Tanqueo').select('*').order('created_at', {ascending:false});
        const propios = filtrarPorRegional(data, 'REGIONAL').slice(0, 3);
        const t = document.getElementById('tabla-tanqueos');
        if (propios.length === 0) { t.innerHTML = '<tr><td>Sin tanqueos registrados.</td></tr>'; return; }
        t.innerHTML = propios.map(tq => `
            <tr>
                <td>
                    <b>${tq.CARROZA || tq.PLACA}</b><br>
                    <small>${tq.ESTACION_SERVICIO || ''} · ${tq.CIUDAD || ''}</small>
                </td>
                <td style="text-align:right;">
                    <b>${tq.GALONES || 0} gal</b><br>
                    <small style="color:#64748b;">$${Number(tq.VALOR_TOTAL||0).toLocaleString('es-CO')}</small>
                </td>
            </tr>`).join('');
    }

    // Cálculo de combustible estimado restante por carroza
    // Fórmula: galones restantes = galones del último tanqueo - (km recorridos desde ese tanqueo / rendimiento)
    function calcularCombustible(carroza, tanqueos) {
        const rendimiento = Number(carroza.rendimiento_km_gal || carroza.ultimo_rendimiento_km_gal) || 25;
        const capacidad = Number(carroza.capacidad_galones) || 55;
        const kmActual = Number(carroza.kilometraje_actual) || 0;

        const ultimo = (tanqueos || [])
            .filter(t => norm(t.PLACA) === norm(carroza.placa))
            .sort((a,b) => String(b.FECHA||'').localeCompare(String(a.FECHA||'')))[0];

        if (!ultimo) return { porcentaje: null, color: '#94a3b8', texto: 'Sin datos' };

        const galonesLlenado = Number(ultimo.GALONES) || 0;
        const kmEnTanqueo = Number(ultimo.KILOMETRAJE) || kmActual;
        const kmRecorridos = Math.max(0, kmActual - kmEnTanqueo);
        const galonesConsumidos = kmRecorridos / rendimiento;
        const galonesRestantes = Math.max(0, galonesLlenado - galonesConsumidos);

        let porcentaje = Math.round((galonesRestantes / capacidad) * 100);
        porcentaje = Math.min(100, Math.max(0, porcentaje));

        const color = porcentaje <= 25 ? '#ef4444' : (porcentaje <= 50 ? '#f59e0b' : '#10b981');
        return { porcentaje, color, texto: porcentaje + '%' };
    }

    async function cargarFlota() {
        const { data: carrozasTodas } = await DB.query.from('carrozas').select('*').order('placa');
        const { data: tanqueos } = await DB.query.from('Tanqueo').select('*').order('created_at', {ascending:false});

        // Estado de flota: se muestra la de la regional del coordinador.
        // La regional REAL y actual de una carroza es sede_intercambio
        // si tiene una (viene de un traslado temporal a otra regional);
        // si no, es sede_asignada. Esta es la MISMA lógica que ya usa
        // index.html al listar placas en el registro — si aquí solo se
        // mirara sede_asignada, cualquier carroza con un intercambio
        // activo desaparecería del panel de su regional real.
        const miRegional = norm(userSesion.regional);
        const carrozas = (carrozasTodas || []).filter(c => {
            const ubicacionReal = c.sede_intercambio || c.sede_asignada;
            return norm(ubicacionReal) === miRegional;
        });

        const t = document.getElementById('tabla-flota');
        if (!carrozas.length) {
            t.innerHTML = '<tr><td>Sin carrozas registradas en tu regional.</td></tr>';
            console.warn(
                '⚠️ "Estado de Flota General" quedó vacío para la regional "' + userSesion.regional + '". ' +
                'Verifica que las carrozas en la hoja "carrozas" tengan sede_asignada (o sede_intercambio) ' +
                'escrito EXACTAMENTE como "' + userSesion.regional + '".',
                carrozasTodas
            );
            return;
        }

        t.innerHTML = carrozas.map(c => {
            const estado = c.estado || '';
            let cls = estado.includes('Taller') ? 'pill-taller' : estado.includes('Disponible') ? 'pill-disponible' : 'pill-ruta';
            const comb = calcularCombustible(c, tanqueos);
            const fuelHtml = comb.porcentaje === null
                ? `<small style="color:#94a3b8;">⛽ sin registro</small>`
                : `<div class="fuel-wrap">
                       <span class="fuel-pct" style="color:${comb.color};">⛽ ${comb.texto}</span>
                       <div class="fuel-bar-mini"><div class="fuel-fill" style="width:${comb.porcentaje}%; background:${comb.color};"></div></div>
                   </div>`;
            return `<tr>
                        <td><b>${c.placa}</b></td>
                        <td style="text-align:right;">
                            <span class="status-pill ${cls}">● ${estado || 'Sin estado'}</span>
                            ${fuelHtml}
                        </td>
                    </tr>`;
        }).join('');
    }

    async function verificarBadges() {
        const reg = norm(userSesion.regional);
        const { data } = await DB.query.from('solicitud_apoyo').select('*').eq('estado', 'pendiente');
        const vis = (data || []).filter(s => {
            const alcance = norm(s.alcance);
            const esGlobal = alcance === 'nacional' || alcance === 'global' || alcance === 'todas';
            const regionalSolicitante = norm(s.regional_solicitante || s.regional);
            return esGlobal || (reg && regionalSolicitante === reg);
        });
        const b = document.getElementById('badge-apoyo');
        if (vis.length > 0) { b.style.display = 'flex'; b.innerText = vis.length; } else { b.style.display = 'none'; }
    }

    // El canal Realtime es un stub de compatibilidad (este backend es
    // El canal Realtime es un stub de compatibilidad (la API no usa websockets) — se deja
    // conectado por si en el futuro se migra a un backend con soporte
    // real de Realtime, pero la campana NO depende de esto: usa el
    // polling de cargarNotificacionesRegional() de arriba.
    function activarRealtime() {
        DB.query.channel('coord-push').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificaciones_apoyo' }, payload => {
            const n = payload.new;
            const alcance = norm(n.alcance);
            const esGlobal = alcance === 'nacional' || alcance === 'global' || alcance === 'todas';
            if (esGlobal || norm(n.regional) === norm(userSesion.regional)) {
                document.getElementById('push-titulo').innerText = n.titulo;
                document.getElementById('push-body').innerText = n.cuerpo;
                document.getElementById('push-overlay').classList.add('visible');
                document.getElementById('push-notif').classList.add('visible');
                verificarBadges();
                cargarNotificacionesRegional();
            }
        }).subscribe();
    }

    function cerrarPush() { document.getElementById('push-overlay').classList.remove('visible'); document.getElementById('push-notif').classList.remove('visible'); }
    function cerrarSesion() { localStorage.clear(); window.location.href = "../index.html"; }
