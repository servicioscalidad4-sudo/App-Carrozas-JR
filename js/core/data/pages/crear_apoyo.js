/* J.R. Carrozas — lógica de crear_apoyo.html (extraída del HTML sin cambios) */
    // v12.23 — ya no se usa APPS_SCRIPT_URL directo: todas las
    // peticiones pasan por DB (db.js) con caché persistente de 6h,
    // limitador de concurrencia y fallback ante saturación del servidor.

    let sesion = {}, urgencia = 'normal', alcance = 'regional', regionalEspecifica = '', conductoresWA = [], mensajeWA = '', enviados = new Set();
    const REGIONALES = ['Pereira','Risaralda','Quindío','Caldas','Antioquia','Valle Centro','Valle Norte','Valle Sur','C/ Marca','Tolima Norte','Palmira'];

    window.onload = () => {
        sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
        if (!sesion.nombre) { window.location.href = '../index.html'; return; }
        
        document.getElementById('c-coordinador').value = sesion.nombre;
        document.getElementById('c-regional').value = sesion.regional;
        document.getElementById('sub-info').textContent = sesion.nombre + ' · ' + sesion.regional;
        document.getElementById('c-fecha').valueAsDate = new Date();

        construirGridRegionales(sesion.regional);
        actualizarPreview();
        ['c-origen','c-destino','c-tipo','c-obs','c-fallecido','c-clinica','c-fecha','c-hora'].forEach(id => {
            document.getElementById(id).addEventListener('input', actualizarPreview);
        });
    };

    function construirGridRegionales(miReg) {
        document.getElementById('regionales-grid').innerHTML = REGIONALES.filter(r => r !== miReg).map(r => 
            `<button class="reg-btn" id="rbtn-${r}" onclick="selRegional('${r}')">${r}</button>`
        ).join('');
    }

    function selRegional(r) {
        regionalEspecifica = r;
        document.querySelectorAll('.reg-btn').forEach(b => b.classList.remove('sel'));
        document.getElementById('rbtn-'+r).classList.add('sel');
        contarConductores(r);
        actualizarPreview();
    }

    async function contarConductores(r) {
        const badge = document.getElementById('conductores-badge');
        badge.style.display = 'flex'; badge.className = 'conductores-badge loading';
        badge.innerHTML = `<div class="spinner-sm"></div> Verificando conductores en ${r}...`;
        try {
            // v12.23 — usa caché persistente de usuarios (ya calentado al abrir la app)
            const resultado = await DB.obtenerHoja('usuarios');
            const users = resultado.ok ? resultado.data : [];
            const count = users.filter(u => u.regional === r && u.rol === 'conductor' && u.telefono).length;
            badge.className = count > 0 ? 'conductores-badge ok' : 'conductores-badge cero';
            badge.innerHTML = count > 0 ? `<span class="c-num">${count}</span> conductores listos` : `⚠️ Sin conductores registrados en ${r}`;
        } catch(e) { badge.style.display = 'none'; }
    }

    function setAlcance(a) {
        alcance = a;
        ['regional','especifica','nacional'].forEach(x => document.getElementById('a-'+x).className = 'a-pill' + (x===a ? ' sel-'+x : ''));
        document.getElementById('regional-selector').className = 'regional-selector' + (a === 'especifica' ? ' visible' : '');
        actualizarPreview();
    }

    function setUrgencia(u) {
        urgencia = u;
        ['normal','urgente','critica'].forEach(x => document.getElementById('u-'+x).className = 'pill' + (x===u ? ' sel-'+x : ''));
        actualizarPreview();
    }

    function generarMensajePRO(datos) {
        const emojiU = urgencia === 'critica' ? '🚨' : urgencia === 'urgente' ? '⚡' : '✅';
        const labelU = urgencia.toUpperCase();
        
        let msg = `${emojiU} *SOLICITUD DE APOYO ${labelU}*\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `🏢 *Regional:* ${datos.regional_solicitante}\n`;
        msg += `👤 *Coordinador:* ${datos.coordinador}\n`;
        msg += `🚗 *Servicio:* ${datos.tipo_servicio}\n`;
        msg += `🚩 *Origen:* ${datos.origen}\n`;
        msg += `🏁 *Destino:* ${datos.destino}\n`;
        if(datos.nombre_fallecido) msg += `⚱️ *Fallecido:* ${datos.nombre_fallecido}\n`;
        if(datos.clinica_hospital) msg += `🏥 *Lugar:* ${datos.clinica_hospital}\n`;
        if(datos.fecha_servicio)   msg += `📅 *Fecha:* ${datos.fecha_servicio}\n`;
        if(datos.hora_requerida)   msg += `🕒 *Hora:* ${datos.hora_requerida}\n`;
        if(datos.observaciones)    msg += `📝 *Obs:* ${datos.observaciones}\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `👉 Entra a la app J.R. para aceptar este servicio.`;
        return msg;
    }


    function actualizarPreview() {
        const o = document.getElementById('c-origen').value || '?';
        const d = document.getElementById('c-destino').value || '?';
        const emoji = urgencia==='critica' ? '🚨' : urgencia==='urgente' ? '⚡' : '🤝';
        document.getElementById('push-titulo').textContent = `${emoji} Apoyo ${urgencia.toUpperCase()}`;
        document.getElementById('push-body').textContent = `🚩 ${o} → 🏁 ${d}`;
        let destTxt = alcance === 'regional' ? (sesion.regional || 'Mi Regional') : (alcance === 'especifica' ? (regionalEspecifica || 'Específica') : 'NACIONAL');
        document.getElementById('push-dest-txt').textContent = destTxt;
    }

    async function crearSolicitud() {
        const btn = document.getElementById('btn-crear');
        const origen = document.getElementById('c-origen').value.trim();
        const destino = document.getElementById('c-destino').value.trim();
        if (!origen || !destino) { toast('⚠️ Origen y Destino obligatorios', '#f59e0b'); return; }

        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> CALCULANDO ID Y GUARDANDO...';

        try {
            // v12.23 — leer solicitudes existentes via DB (caché + concurrencia)
            // Se invalida antes para que el ID siguiente sea correcto.
            DB.invalidarCache('solicitud_apoyo');
            const resLista = await DB.obtenerHoja('solicitud_apoyo');
            const filas = resLista.ok ? resLista.data : [];
            let n = 1;
            if (Array.isArray(filas) && filas.length > 0) {
                const nums = filas.map(f => {
                    const idStr = String(f.id || '');
                    return idStr.startsWith('S-') ? parseInt(idStr.replace('S-', '')) : parseInt(idStr);
                }).filter(val => !isNaN(val));
                n = nums.length > 0 ? Math.max(...nums) + 1 : filas.length + 1;
            }
            const nuevoId = 'S-' + n;

            const now = new Date();
            const created_at = now.getFullYear() + '-' +
                String(now.getMonth() + 1).padStart(2, '0') + '-' +
                String(now.getDate()).padStart(2, '0') + ' ' +
                String(now.getHours()).padStart(2, '0') + ':' +
                String(now.getMinutes()).padStart(2, '0');

            const datos = {
                id:                   nuevoId,
                created_at:           created_at,
                regional_solicitante: sesion.regional,
                coordinador:          sesion.nombre,
                tipo_servicio:        document.getElementById('c-tipo').value,
                nombre_fallecido:     document.getElementById('c-fallecido').value.trim(),
                clinica_hospital:     document.getElementById('c-clinica').value.trim(),
                origen:               origen,
                destino:              destino,
                fecha_servicio:       document.getElementById('c-fecha').value,
                hora_requerida:       document.getElementById('c-hora').value,
                alcance: alcance === 'especifica' ? regionalEspecifica : alcance === 'regional' ? sesion.regional : 'nacional',
                estado:               'pendiente',
                'conductor_aceptó':   '',
                placa_asignada:       '',
                observaciones:        document.getElementById('c-obs').value.trim(),
                urgencia:             urgencia
            };

            // v12.23 — guarda con DB.guardar()
            // (apiWrite con cola de concurrencia y reintento automático)
            const resInsert = await DB.guardar('solicitud_apoyo', datos, 'insert');
            if (!resInsert.ok) throw new Error(resInsert.error || 'Error al guardar');

            // Invalidar caché para que la lista se actualice en la próxima vista
            DB.invalidarCache('solicitud_apoyo');

            mensajeWA = generarMensajePRO(datos);
            toast('✅ Solicitud ' + nuevoId + ' Creada', '#10b981');

            const destReg = alcance === 'regional' ? sesion.regional : (alcance === 'especifica' ? regionalEspecifica : 'NACIONAL');
            abrirModalWA(destReg);

        } catch(e) {
            toast('❌ Error: ' + e.message, '#dc2626');
            btn.disabled = false;
            btn.innerHTML = '<span>📤</span> REINTENTAR';
        }
    }

    async function abrirModalWA(reg) {
        document.getElementById('modal-wa-bg').classList.add('open');
        document.getElementById('wa-msg-preview').textContent = mensajeWA;
        const list = document.getElementById('wa-list');
        list.innerHTML = '';
        document.getElementById('wa-loading').style.display = 'flex';
        
        try {
            // v12.23 — usa caché persistente (usuarios ya calentados)
            const resultado = await DB.obtenerHoja('usuarios');
            const users = resultado.ok ? resultado.data : [];
            conductoresWA = users.filter(u =>
                (reg === 'NACIONAL' || u.regional === reg) && u.rol === 'conductor' && u.telefono
            );
            document.getElementById('wa-loading').style.display = 'none';
            
            if (conductoresWA.length === 0) {
                list.innerHTML = '<p style="text-align:center; padding:20px; color:#64748b;">No hay conductores en esta regional.</p>';
                return;
            }

            list.innerHTML = conductoresWA.map((c, i) => `
                <div class="wa-conductor-item">
                    <div class="wa-conductor-avatar">${c.nombre[0]}</div>
                    <div class="wa-conductor-info">
                        <div class="wa-conductor-nombre" title="${c.nombre}">${c.nombre}</div>
                        <div class="wa-conductor-tel">📱 ${c.telefono}</div>
                    </div>
                    <a class="btn-wa-enviar" id="wabtn-${i}" href="https://api.whatsapp.com/send?phone=57${c.telefono}&text=${encodeURIComponent(mensajeWA)}" target="_blank" onclick="marcar(${i})">📲 Enviar</a>
                </div>`).join('');
        } catch(e) {
            list.innerHTML = '<p style="color:#dc2626; padding:20px;">Error al cargar lista: ' + e.message + '</p>';
        }
    }

    function enviarManual() {
        const tel = document.getElementById('wa-manual-tel').value.trim();
        if (!tel) { alert('Ingresa un teléfono válido'); return; }
        window.open(`https://api.whatsapp.com/send?phone=57${tel}&text=${encodeURIComponent(mensajeWA)}`, '_blank');
    }

    function marcar(i) {
        const b = document.getElementById('wabtn-' + i);
        b.textContent = '✅ Enviado';
        b.classList.add('btn-wa-enviado');
    }

    function cerrarModalWA() { window.location.href = 'panel_coordinador.html'; }

    function toast(m, c) {
        const t = document.getElementById('toast');
        t.textContent = m; t.style.background = c;
        t.classList.add('show');
        setTimeout(() => t.classList.remove('show'), 3500);
    }
