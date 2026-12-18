/* J.R. Carrozas — lógica de flota.html (extraída del HTML sin cambios) */
    // ── ESTADO GLOBAL
    var editandoPlaca    = null;
    var flotaCache       = [];       // cache completa para filtrado local
    var placaEnPrestamo  = null;     // placa activa en el modal de préstamo
    var datosEnPrestamo  = null;     // objeto carroza activa en devolución

    // ── INIT
    document.getElementById('fecha_ingreso_empresa').valueAsDate = new Date();
    cargarFlota();

    // ══════════════════════════════════════════
    //  FORMULARIO REGISTRO / EDICIÓN
    // ══════════════════════════════════════════
    document.getElementById('form-carroza').onsubmit = async function(e) {
        e.preventDefault();
        var btn = document.getElementById('btn-guardar');
        btn.disabled = true;
        btn.innerText = 'GUARDANDO...';

        var estadoSeleccionado = document.getElementById('estado').value;
        var datos = {
            placa:                 document.getElementById('placa').value.toUpperCase().trim(),
            modelo:                document.getElementById('modelo').value,
            anio:                  parseInt(document.getElementById('anio').value) || null,
            fecha_ingreso_empresa: document.getElementById('fecha_ingreso_empresa').value || null,
            conductor_asignado:    document.getElementById('conductor_asignado').value,
            sede_asignada:         document.getElementById('sede_asignada').value,
            kilometraje_inicial:   parseInt(document.getElementById('kilometraje_inicial').value) || 0,
            kilometraje_actual:    parseInt(document.getElementById('kilometraje_actual').value) || 0,
            estado:                estadoSeleccionado,
            ultimo_mantenimiento:  document.getElementById('ultimo_mantenimiento').value || null,
            proximo_mantenimiento: document.getElementById('proximo_mantenimiento').value || null,
            observaciones:         document.getElementById('observaciones').value
        };

        // Si el vehículo pasa a "En Servicio" o "Disponible", limpiar el estado de Taller / Parque Automotor
        if (estadoSeleccionado === 'En Servicio' || estadoSeleccionado === 'Disponible') {
            datos.estado_parque_automotor = '';
        } else if (estadoSeleccionado === 'En Taller') {
            datos.estado_parque_automotor = 'TALLER';
        }

        var res;
        if (editandoPlaca) {
            var datosActualizar = Object.assign({}, datos);
            delete datosActualizar.placa;
            res = await DB.query.from('carrozas').update(datosActualizar).eq('placa', editandoPlaca);
        } else {
            res = await DB.query.from('carrozas').insert([datos]);
        }

        if (res.error) {
            alert('Error: ' + res.error.message);
            btn.disabled = false;
            btn.innerText = editandoPlaca ? 'ACTUALIZAR REGISTRO' : 'GUARDAR EN SISTEMA';
        } else {
            DB.invalidarCache('carrozas');
            alert(editandoPlaca ? '✅ Actualizado con éxito!' : '✅ Registrado con éxito!');
            cancelarEdicion();
            await cargarFlota();
        }
    };

    // ══════════════════════════════════════════
    //  CARGAR Y RENDERIZAR FLOTA
    // ══════════════════════════════════════════
    async function cargarFlota() {
        var filtroSede     = document.getElementById('filtro-sede').value.trim().toLowerCase();
        var filtroEstado   = document.getElementById('filtro-estado').value.trim();
        var filtroPrestamo = document.getElementById('filtro-prestamo').value;

        var res = await DB.query.from('carrozas').select('*').order('placa', { ascending: true });
        var data = res.data || [];
        flotaCache = data;

        // Aplicar filtros
        var filtrados = data.filter(function(c) {
            var coincideSede   = !filtroSede   || (c.sede_asignada || '').toLowerCase().includes(filtroSede);
            var coincideEstado = !filtroEstado || (c.estado || '') === filtroEstado;
            var tienePrestamo  = !!(c.sede_intercambio && String(c.sede_intercambio).trim() !== '');
            var coincidePrest  = !filtroPrestamo ||
                (filtroPrestamo === 'prestadas' && tienePrestamo) ||
                (filtroPrestamo === 'propias'   && !tienePrestamo);
            return coincideSede && coincideEstado && coincidePrest;
        });

        document.getElementById('badge-total').textContent = filtrados.length + ' vehículo' + (filtrados.length !== 1 ? 's' : '');

        var tbody = document.getElementById('tbody-flota');
        if (filtrados.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:30px;">Sin vehículos para mostrar.</td></tr>';
            return;
        }

        tbody.innerHTML = filtrados.map(function(c) {
            var tagClass = 'tag-servicio';
            if (c.estado === 'Disponible') tagClass = 'tag-disponible';
            if (c.estado === 'En Taller')  tagClass = 'tag-taller';

            var sedeIntercambio = (c.sede_intercambio || '').trim();
            var esPrestada      = sedeIntercambio !== '';

            // Columna sede intercambio
            var celdaIntercambio = esPrestada
                ? '<span class="badge-intercambio">🔄 ' + sedeIntercambio + '</span>'
                : '<span style="color:#cbd5e1; font-size:11px;">—</span>';

            // Botón de acción préstamo / devolución
            var btnAccion = esPrestada
                ? '<button class="btn-devolver" onclick="abrirModalDevolucion(\'' + c.placa + '\')">↩️ Devolver</button>'
                : '<button class="btn-prestamo" onclick="abrirModalPrestamo(\'' + c.placa + '\')">🔄 Préstamo</button>';

            // Datos JSON escapados para edición
            var cJson = JSON.stringify(c).replace(/'/g, "&#39;");

            return '<tr>' +
                '<td><b>' + c.placa + '</b><br><small style="color:#94a3b8;">' + (c.modelo || '---') + ' (' + (c.anio || '---') + ')</small></td>' +
                '<td>' + (c.conductor_asignado || '---') + '</td>' +
                '<td>' + Number(c.kilometraje_actual || 0).toLocaleString() + ' KM</td>' +
                '<td style="font-size:11px; font-weight:700; color:var(--azul);">' + (c.sede_asignada || '<span style="color:#cbd5e1;">—</span>') + '</td>' +
                '<td>' + celdaIntercambio + '</td>' +
                '<td><small style="color:#64748b;">Ú: ' + (c.ultimo_mantenimiento || '---') + '<br>P: ' + (c.proximo_mantenimiento || '---') + '</small></td>' +
                '<td><span class="tag ' + tagClass + '">' + (c.estado || 'S/E') + '</span></td>' +
                '<td style="white-space:nowrap;">' +
                    '<button class="btn-edit" onclick=\'prepararEdicion(' + cJson + ')\'>EDITAR</button>' +
                    btnAccion +
                '</td>' +
            '</tr>';
        }).join('');
    }

    // ══════════════════════════════════════════
    //  EDICIÓN DE CARROZA
    // ══════════════════════════════════════════
    function prepararEdicion(v) {
        editandoPlaca = v.placa;
        document.getElementById('contenedor-formulario').classList.add('edit-mode');
        document.getElementById('titulo-form').innerText = '📝 Editando: ' + v.placa;
        document.getElementById('btn-guardar').innerText = 'ACTUALIZAR REGISTRO';
        document.getElementById('btn-cancelar').style.display = 'block';
        document.getElementById('placa').disabled = true;

        document.getElementById('placa').value                 = v.placa                   || '';
        document.getElementById('modelo').value                = v.modelo                  || '';
        document.getElementById('anio').value                  = v.anio                    || '';
        document.getElementById('fecha_ingreso_empresa').value = v.fecha_ingreso_empresa   || '';
        document.getElementById('conductor_asignado').value    = v.conductor_asignado      || '';
        document.getElementById('sede_asignada').value         = v.sede_asignada           || '';
        document.getElementById('kilometraje_inicial').value   = v.kilometraje_inicial     || 0;
        document.getElementById('kilometraje_actual').value    = v.kilometraje_actual      || 0;
        document.getElementById('estado').value                = v.estado                  || 'Disponible';
        document.getElementById('ultimo_mantenimiento').value  = v.ultimo_mantenimiento    || '';
        document.getElementById('proximo_mantenimiento').value = v.proximo_mantenimiento   || '';
        document.getElementById('observaciones').value         = v.observaciones           || '';

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function cancelarEdicion() {
        editandoPlaca = null;
        document.getElementById('form-carroza').reset();
        document.getElementById('fecha_ingreso_empresa').valueAsDate = new Date();
        document.getElementById('contenedor-formulario').classList.remove('edit-mode');
        document.getElementById('titulo-form').innerText    = '🚚 Gestión de Carroza';
        document.getElementById('btn-guardar').innerText    = 'GUARDAR EN SISTEMA';
        document.getElementById('btn-cancelar').style.display = 'none';
        document.getElementById('placa').disabled           = false;
        document.getElementById('btn-guardar').disabled     = false;
    }

    // ══════════════════════════════════════════
    //  MODAL PRÉSTAMO
    // ══════════════════════════════════════════
    function abrirModalPrestamo(placa) {
        placaEnPrestamo = placa;
        var carroza = flotaCache.find(function(c) { return c.placa === placa; });
        var sedeOrigen = (carroza && carroza.sede_asignada) ? carroza.sede_asignada : 'Sin sede asignada';

        document.getElementById('modal-prestamo-subtitulo').textContent =
            'Carroza: ' + placa + '  |  Sede actual: ' + sedeOrigen;
        document.getElementById('modal-sede-destino').value    = '';
        document.getElementById('modal-motivo-prestamo').value = '';
        document.getElementById('modal-info-sede').style.display = 'none';
        document.getElementById('modal-btn-confirmar').disabled  = true;
        document.getElementById('modal-prestamo').classList.add('activo');
    }

    function cerrarModalPrestamo() {
        placaEnPrestamo = null;
        document.getElementById('modal-prestamo').classList.remove('activo');
    }

    function alCambiarSedeDestino() {
        var sede = document.getElementById('modal-sede-destino').value;
        var infoEl = document.getElementById('modal-info-sede');
        var btnOk  = document.getElementById('modal-btn-confirmar');

        if (sede) {
            infoEl.style.display = 'block';
            infoEl.innerHTML = '📍 La carroza quedará asignada temporalmente a <b>' + sede + '</b>.<br>' +
                'La sede original se conserva en <b>Sede Asignada</b> para poder devolverla.';
            btnOk.disabled = false;
        } else {
            infoEl.style.display = 'none';
            btnOk.disabled = true;
        }
    }

    async function confirmarPrestamo() {
        var sedeDestino = document.getElementById('modal-sede-destino').value;
        var motivo      = document.getElementById('modal-motivo-prestamo').value.trim();

        if (!sedeDestino || !placaEnPrestamo) return;

        var btnOk = document.getElementById('modal-btn-confirmar');
        btnOk.disabled   = true;
        btnOk.textContent = 'GUARDANDO...';

        var carroza     = flotaCache.find(function(c) { return c.placa === placaEnPrestamo; });
        var obsAnterior = (carroza && carroza.observaciones) ? carroza.observaciones : '';
        var obsNueva    = obsAnterior +
            (obsAnterior ? '\n' : '') +
            '[PRÉSTAMO ' + new Date().toLocaleDateString('es-CO') + '] → ' + sedeDestino +
            (motivo ? ' | Motivo: ' + motivo : '');

        var res = await DB.actualizarCarroza(placaEnPrestamo, {
            sede_intercambio: sedeDestino,
            observaciones:    obsNueva
        });

        if (res && res.ok === false) {
            alert('Error al guardar el préstamo: ' + (res.error || 'Error desconocido'));
        } else {
            cerrarModalPrestamo();
            await cargarFlota();
            alert('✅ Carroza ' + placaEnPrestamo + ' enviada en préstamo a ' + sedeDestino);
        }

        btnOk.disabled    = false;
        btnOk.textContent = 'CONFIRMAR PRÉSTAMO';
    }

    // ══════════════════════════════════════════
    //  MODAL DEVOLUCIÓN
    // ══════════════════════════════════════════
    function abrirModalDevolucion(placa) {
        var carroza = flotaCache.find(function(c) { return c.placa === placa; });
        if (!carroza) return;
        datosEnPrestamo = carroza;

        var sedeOrigen      = carroza.sede_asignada    || 'sede original';
        var sedeIntercambio = carroza.sede_intercambio || '—';

        document.getElementById('modal-dev-subtitulo').innerHTML =
            'Carroza: <b>' + placa + '</b><br>' +
            'Actualmente en: <b style="color:var(--naranja);">' + sedeIntercambio + '</b> → ' +
            'Regresa a: <b style="color:var(--verde);">' + sedeOrigen + '</b>';
        document.getElementById('modal-obs-devolucion').value = '';
        document.getElementById('modal-devolucion').classList.add('activo');
    }

    function cerrarModalDevolucion() {
        datosEnPrestamo = null;
        document.getElementById('modal-devolucion').classList.remove('activo');
    }

    async function confirmarDevolucion() {
        if (!datosEnPrestamo) return;

        var btnDev = document.getElementById('modal-btn-dev');
        btnDev.disabled    = true;
        btnDev.textContent = 'GUARDANDO...';

        var obs         = document.getElementById('modal-obs-devolucion').value.trim();
        var obsAnterior = datosEnPrestamo.observaciones || '';
        var obsNueva    = obsAnterior +
            (obsAnterior ? '\n' : '') +
            '[DEVOLUCIÓN ' + new Date().toLocaleDateString('es-CO') + '] ← Regresa de ' +
            (datosEnPrestamo.sede_intercambio || '—') + ' a ' + (datosEnPrestamo.sede_asignada || 'sede original') +
            (obs ? ' | ' + obs : '');

        var res = await DB.actualizarCarroza(datosEnPrestamo.placa, {
            sede_intercambio: '',
            observaciones:    obsNueva
        });

        if (res && res.ok === false) {
            alert('Error al registrar devolución: ' + (res.error || 'Error desconocido'));
        } else {
            var placaDev = datosEnPrestamo.placa;
            cerrarModalDevolucion();
            await cargarFlota();
            alert('✅ Carroza ' + placaDev + ' devuelta a su sede original.');
        }

        btnDev.disabled    = false;
        btnDev.textContent = 'CONFIRMAR DEVOLUCIÓN';
    }

    // Cerrar modales al hacer clic fuera
    document.getElementById('modal-prestamo').addEventListener('click', function(e) {
        if (e.target === this) cerrarModalPrestamo();
    });
    document.getElementById('modal-devolucion').addEventListener('click', function(e) {
        if (e.target === this) cerrarModalDevolucion();
    });
