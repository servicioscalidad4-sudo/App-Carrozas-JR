/* J.R. Carrozas — lógica de panel_conductor.html (extraída del HTML sin cambios) */
    const norm = str => String(str || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

    let userSesion        = {};
    let solicitudActivaId = null;

    window.onload = async () => {
        const sesionRaw = localStorage.getItem('usuario_sesion');
        if (!sesionRaw) { window.location.href = "../index.html"; return; }

        try {
            const user = JSON.parse(sesionRaw);
            userSesion = user;
            const rol = norm(user.rol);
            const usr = norm(user.usuario);

            if (rol.includes('admin') || rol.includes('administracion') || usr.includes('admin')) {
                window.location.href = "dashboard.html"; return;
            }
            if (rol.includes('coordinador')) {
                window.location.href = "panel_coordinador.html"; return;
            }

            const nombre = user.nombre || "Conductor";
            const nombreLimpio = nombre
                .replace(/^conductor\s+/i, '')
                .replace(/^director\s+de\s+orquesta\s+/i, '')
                .trim();
            document.getElementById('txt-conductor').innerText = "¡Hola, " + nombreLimpio + "!";

            // 🆕 Prioridad para el conductor: lo primero que necesita ver al
            // entrar es si tiene una Salida abierta o su última Llegada — se
            // carga y se espera ANTES que el resto, así esos datos llegan
            // primero (y quedan en caché) aunque el backend esté lento.
            await cargarSalidasRecientes(nombre);

            // El resto (mi carroza, averías, monitor de flota, apoyos) se
            // carga después, en paralelo, sin bloquear lo prioritario.
            cargarMiCarroza(user);
            cargarResumenAverias(nombre);
            cargarMonitorFlota();
            verificarApoyosPendientes(user);

        } catch(e) {
            console.error("Error sesión:", e);
            window.location.href = "../index.html";
        }
    };

    async function cargarMiCarroza(user) {
        const infoEl = document.getElementById('mi-carroza-info');
        const placaAsignada = user.placa_asignada || '';

        if (!placaAsignada || placaAsignada === 'Ninguna') {
            infoEl.innerHTML = `
                <div style="padding:8px 0;">
                    <div style="font-size:30px; margin-bottom:8px;">🚗</div>
                    <div style="color:#94a3b8; font-size:13px; margin-bottom:14px;">Sin carroza asignada</div>
                    <button onclick="abrirModalCarroza()" class="btn-asignar">+ Asignarme una carroza</button>
                </div>`;
            return;
        }

        try {
            const res = await DB.obtenerFlota();
            const c = (res.data || []).find(x => norm(x.placa) === norm(placaAsignada));
            if (!c) throw new Error('no encontrada');

            let estadoColor = '#10b981'; let estadoBg = '#ecfdf5';
            if ((c.estado||'').includes('Taller'))  { estadoColor = '#ef4444'; estadoBg = '#fef2f2'; }
            if ((c.estado||'').includes('Servicio')) { estadoColor = '#3b82f6'; estadoBg = '#eff6ff'; }

            infoEl.innerHTML = `
                <div class="carroza-row">
                    <div class="carroza-icono">🚗</div>
                    <div style="flex:1;">
                        <div class="carroza-placa">${c.placa}</div>
                        <div class="carroza-detalle">${c.modelo || 'S/M'} · ${c.tipo_vehiculo || 'S/T'}</div>
                        <div class="carroza-km">📍 ${c.sede_intercambio || c.sede_asignada || 'S/S'} &nbsp;·&nbsp; 🛣️ ${Number(c.kilometraje_actual||0).toLocaleString()} KM</div>
                    </div>
                    <span class="estado-pill" style="background:${estadoBg}; color:${estadoColor};">
                        ${(c.estado||'S/E').toUpperCase()}
                    </span>
                </div>
                <button onclick="abrirModalCarroza()" class="btn-cambiar-carroza">🔄 Cambiar carroza</button>`;
        } catch(e) {
            infoEl.innerHTML = `
                <div class="empty-state">
                    No se pudo cargar la carroza asignada.<br>
                    <button onclick="abrirModalCarroza()" class="btn-asignar" style="margin-top:12px;">Seleccionar carroza</button>
                </div>`;
        }
    }

    async function abrirModalCarroza() {
        document.getElementById('modal-carroza').classList.add('open');
        const sel = document.getElementById('sel-nueva-carroza');
        sel.innerHTML = '<option value="">Cargando flota...</option>';

        const regionalUser = userSesion.regional || '';
        const res = await DB.obtenerFlota();

        // 🆕 Comparación normalizada (sin tildes/mayúsculas/espacios): antes
        // era "ubi === regionalUser", una igualdad EXACTA que fallaba en
        // silencio si el dato guardado tenía distinta tilde, mayúscula o
        // espacio que el de la hoja "carrozas" — dejando al conductor sin
        // ver ninguna carroza de su propia regional.
        const flota = (res.data || []).filter(c => {
            const ubi = c.sede_intercambio || c.sede_asignada;
            return norm(ubi) === norm(regionalUser);
        });

        if (flota.length > 0) {
            sel.innerHTML = '<option value="">— Selecciona tu placa —</option>' +
                flota.map(c => {
                    const enTaller = (c.estado || '').includes('Taller');
                    return `<option value="${c.placa}" ${enTaller ? 'disabled' : ''}>
                        ${c.placa} — ${c.modelo || 'S/M'} (${c.tipo_vehiculo || 'S/T'})${enTaller ? ' 🔧 EN TALLER' : ''}
                    </option>`;
                }).join('');
        } else {
            sel.innerHTML = '<option value="">Sin vehículos en tu regional</option>';
        }
    }

    function cerrarModalCarroza() {
        document.getElementById('modal-carroza').classList.remove('open');
    }

    async function confirmarCambioCarroza() {
        const sel   = document.getElementById('sel-nueva-carroza');
        const placa = sel.value;
        if (!placa) { alert("Selecciona una placa"); return; }

        const btn = document.getElementById('btn-confirmar-carroza');
        btn.disabled = true; btn.innerText = "GUARDANDO...";

        try {
            await DB.actualizarCarroza(placa, { conductor_asignado: userSesion.nombre });
            await DB.actualizar('usuarios', { placa_asignada: placa }, 'usuario', userSesion.usuario);

            userSesion.placa_asignada = placa;
            localStorage.setItem('usuario_sesion', JSON.stringify(userSesion));
            DB.invalidarCache('carrozas');
            DB.invalidarCache('usuarios');

            cerrarModalCarroza();
            cargarMiCarroza(userSesion);
        } catch(e) {
            alert("Error al guardar: " + e.message);
        } finally {
            btn.disabled = false; btn.innerText = "CONFIRMAR";
        }
    }

    function mostrarPush(notif) {
        document.getElementById('push-titulo').textContent = notif.titulo || '🤝 Nueva solicitud de apoyo';
        document.getElementById('push-body').textContent   = notif.cuerpo || 'Hay una nueva solicitud para tu regional.';
        document.getElementById('push-aceptada-banner').classList.remove('visible');
        document.getElementById('push-btn-ver').disabled    = false;
        document.getElementById('push-btn-ver').textContent = '👀 VER SOLICITUD';
        document.getElementById('push-overlay').classList.add('visible');
        document.getElementById('push-notif').classList.add('visible');
        if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
    }

    function cerrarPush() {
        document.getElementById('push-overlay').classList.remove('visible');
        document.getElementById('push-notif').classList.remove('visible');
        solicitudActivaId = null;
    }
    function ignorarPush() { cerrarPush(); }
    function verSolicitud() { cerrarPush(); window.location.href = 'solicitud_apoyo.html'; }

    async function verificarApoyosPendientes(user) {
        try {
            const regional = norm(user.regional || '');
            const { data } = await DB.query
                .from('solicitud_apoyo').select('id, alcance, regional_solicitante').eq('estado', 'pendiente');
            const visibles = (data || []).filter(s => {
                const alcance = norm(s.alcance);
                const regSol  = norm(s.regional_solicitante);
                return alcance === 'nacional' || alcance === regional || regSol === regional;
            });
            const badge      = document.getElementById('badge-apoyo');
            const badgeTexto = document.getElementById('badge-texto');
            if (visibles.length > 0) {
                badge.style.display      = 'flex';
                badge.textContent        = visibles.length;
                badgeTexto.style.display = 'block';
                badgeTexto.textContent   = visibles.length === 1 ? '1 pendiente' : visibles.length + ' pendientes';
            } else {
                badge.style.display      = 'none';
                badgeTexto.style.display = 'none';
            }
        } catch(e) {}
    }

    async function cargarSalidasRecientes(nombre) {
        const tabla = document.getElementById('tabla-salidas');
        const { ok, data } = await DB.obtenerTrasladosRecientes(200);

        if (!ok || !data || data.length === 0) {
            tabla.innerHTML = '<tr><td colspan="3" class="empty-state">Sin registros.</td></tr>';
            return;
        }

        const nombreBusqueda = norm(nombre);
        const misSalidas = data
            .filter(s => norm(s.conductor).includes(nombreBusqueda))
            .slice(0, 5);

        if (misSalidas.length === 0) {
            tabla.innerHTML = '<tr><td colspan="3" class="empty-state">No tienes salidas registradas.</td></tr>';
            return;
        }

        tabla.innerHTML = misSalidas.map(s => {
            let fechaCorta = "---";
            if (s.fecha) {
                const partes = String(s.fecha).split('/');
                if (partes.length === 3) {
                    fechaCorta = partes[0].padStart(2,'0') + '/' + partes[1].padStart(2,'0');
                } else {
                    const f = new Date(s.fecha);
                    if (!isNaN(f.getTime())) {
                        fechaCorta = String(f.getDate()).padStart(2,'0') + '/' + String(f.getMonth()+1).padStart(2,'0');
                    }
                }
            }

            let horaCorta = "";
            if (s.hora_de_salida) {
                const txt = String(s.hora_de_salida).trim();
                if (/^\d{1,2}:\d{2}/.test(txt)) {
                    horaCorta = txt.substring(0, 5);
                } else {
                    const h = new Date(txt);
                    if (!isNaN(h.getTime())) {
                        horaCorta = h.getHours().toString().padStart(2,'0') + ':' + h.getMinutes().toString().padStart(2,'0');
                    } else {
                        horaCorta = txt.substring(0, 5);
                    }
                }
            }

            return `
            <tr>
              <td style="width:85px;">
                <b style="font-size:15px; color:var(--azul);">${s.placa || 'S/P'}</b><br>
                <span style="font-size:10px; color:var(--gris); font-weight:700;">🏙️ ${s.regional || ''}</span>
              </td>
              <td>
                <div style="font-size:12px; font-weight:700; color:#334155;">🕊️ ${s.nombre_del_fallecido || 'S/N'}</div>
                <div style="font-size:11px; color:var(--gris);">📍 ${s.destino || 'Local'}</div>
              </td>
              <td style="text-align:right;">
                <div style="font-size:11px; font-weight:800; color:#1e293b; margin-bottom:4px;">
                    ${fechaCorta} <span style="color:#94a3b8; font-weight:400;">|</span> ${horaCorta}
                </div>
                <span class="servicio-pill">${(s.motivo_de_salida || 'SERVICIO').toUpperCase()}</span>
              </td>
            </tr>`;
        }).join('');
    }

    async function cargarResumenAverias(nombre) {
        const tabla = document.getElementById('tabla-averias');
        try {
            const { ok, data } = await DB.obtenerTodasAverias(50);
            if (!ok || !data || data.length === 0) {
                tabla.innerHTML = '<tr><td colspan="3" class="empty-state">No tienes reportes pendientes.</td></tr>';
                return;
            }
            const nombreBusqueda = norm(nombre);
            const misAverias = data
                .filter(av => norm(av.reportado_por || '').includes(nombreBusqueda))
                .slice(0, 5);

            if (misAverias.length === 0) {
                tabla.innerHTML = '<tr><td colspan="3" class="empty-state">No tienes reportes pendientes.</td></tr>';
                return;
            }
            tabla.innerHTML = misAverias.map(av => {
                let fechaTxt = '---';
                if (av.created_at) {
                    try { fechaTxt = new Date(av.created_at).toLocaleDateString('es-CO'); } catch(e) { fechaTxt = av.fecha || '---'; }
                } else if (av.fecha) { fechaTxt = av.fecha; }
                return '<tr>' +
                    '<td><b style="color:var(--azul);">' + (av.placa_vehiculo || '---') + '</b></td>' +
                    '<td style="font-size:11px; color:var(--gris);">' + fechaTxt + '</td>' +
                    '<td style="text-align:right;"><span class="falla-pill">' + (av.tipo_falla || 'FALLA').toUpperCase() + '</span></td>' +
                    '</tr>';
            }).join('');
        } catch(e) {
            tabla.innerHTML = '<tr><td colspan="3" class="empty-state">Error al cargar averías.</td></tr>';
        }
    }

    async function cargarMonitorFlota() {
        const tabla = document.getElementById('tabla-monitor');
        try {
            const { ok, data } = await DB.obtenerFlota();
            if (!ok || !data || data.length === 0) {
                tabla.innerHTML = '<tr><td colspan="3" class="empty-state">Sin datos de flota.</td></tr>';
                return;
            }
            tabla.innerHTML = data.map(c => {
                let cls = 'pill-disponible';
                const est = c.estado || 'S/E';
                if (est.includes('Taller'))  cls = 'pill-taller';
                if (est.includes('Ruta') || est.includes('Servicio')) cls = 'pill-ruta';
                return '<tr>' +
                    '<td><b>' + c.placa + '</b></td>' +
                    '<td style="font-size:11px; color:var(--gris);">' + Number(c.kilometraje_actual||0).toLocaleString() + ' KM</td>' +
                    '<td style="text-align:right;"><span class="status-pill ' + cls + '">● ' + est.toUpperCase() + '</span></td>' +
                    '</tr>';
            }).join('');
        } catch(e) {
            tabla.innerHTML = '<tr><td colspan="3" class="empty-state">Error al cargar flota.</td></tr>';
        }
    }

    function cerrarSesion() { localStorage.clear(); window.location.href = "../index.html"; }
