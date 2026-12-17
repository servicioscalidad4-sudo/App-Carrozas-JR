/* J.R. Carrozas — lógica de inspeccion.html (extraída del HTML sin cambios) */
    // ══════════════════════════════════════════════════════
    // ESTADO GLOBAL COMPARTIDO ENTRE LAS DOS VISTAS
    // ══════════════════════════════════════════════════════
    let flotaGlobal = [];
    let conductoresGlobal = [];
    let inspeccionEditandoId = null; // null = modo "nueva inspección"

    let todasLasInspecciones = [];
    let filtradas = [];
    let paginaActual = 0;
    const POR_PAGINA = 20;

    const norm = s => String(s || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // Regresa al panel correcto según el ROL guardado en la sesión
    function volverPanel() {
      const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || 'null');
      const usr = norm(sesion && sesion.usuario);
      const rol = norm(sesion && sesion.rol).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

      if (rol === 'admin' || rol === 'administrador' || usr === 'admin') {
        window.location.href = 'dashboard.html';
      } else if (rol.includes('flota') || rol.includes('automotor')) {
        window.location.href = 'panel_automotor.html';
      } else if (rol === 'coordinador') {
        window.location.href = 'panel_coordinador.html';
      } else {
        window.location.href = 'panel_conductor.html';
      }
    }

    // ══════════════════════════════════════════════════════
    // 🆕 CAMBIO DE VISTA DENTRO DE LA MISMA PÁGINA
    // (antes esto eran dos archivos distintos; ahora solo se
    // muestra/oculta cada bloque, sin recargar ni navegar)
    // ══════════════════════════════════════════════════════
    function mostrarListado() {
      document.getElementById('vistaFormulario').classList.add('hidden');
      document.getElementById('vistaLista').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function mostrarFormulario() {
      document.getElementById('vistaLista').classList.add('hidden');
      document.getElementById('vistaFormulario').classList.remove('hidden');

      // 🆕 FIX FIRMA: cuando la página carga, este formulario está oculto
      // (display:none) y por eso el canvas se inicializa con tamaño 0x0.
      // Al mostrar el formulario recalculamos el tamaño real del canvas
      // para que sí se pueda dibujar sobre él.
      if (firmaPads.CONDUCTOR) firmaPads.CONDUCTOR.resize();
      if (firmaPads.INSPECTOR) firmaPads.INSPECTOR.resize();

      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function volverAlListado() {
      mostrarListado();
      cargarInspecciones(true); // refresca por si se guardó algo
    }

    function nuevaInspeccion() {
      inspeccionEditandoId = null;
      resetearFormulario();
      document.getElementById('tituloFormulario').textContent = '📋 Nueva Inspección de Vehículo';
      document.getElementById('btnGuardar').textContent = 'Guardar Registro Completo';
      mostrarFormulario();
    }

    async function abrirFormularioEditar(id) {
      inspeccionEditandoId = id;
      document.getElementById('tituloFormulario').textContent = '📋 Editar Inspección de Vehículo';
      document.getElementById('btnGuardar').textContent = 'Actualizar Registro';
      document.getElementById('msg').innerHTML = '';
      mostrarFormulario();
      await cargarInspeccionParaEditar(id);
    }

    // Deja el formulario limpio y listo para una inspección nueva
    // (se usa al entrar por "➕ Nueva Inspección")
    function resetearFormulario() {
      document.getElementById('formInspeccion').reset();

      borrarFirma('CONDUCTOR');
      borrarFirma('INSPECTOR');

      document.querySelectorAll('.estado-item').forEach(sel => {
        sel.selectedIndex = 0;
        sel.setAttribute('data-val', sel.value);
      });
      document.querySelectorAll('.fecha-vence').forEach(inp => inp.value = '');
      document.querySelectorAll('.obs').forEach(inp => inp.value = '');
      marcarAlerta();

      document.getElementById('panelEstado').classList.remove('show');
      document.getElementById('panelEstado').innerHTML = '';
      document.getElementById('bannerAutoConfirma').classList.add('hidden');
      document.getElementById('bannerConfirma').classList.add('hidden');
      document.getElementById('camposDetallados').classList.remove('hidden');
      document.getElementById('TIPO_INSPECCION').value = 'COMPLETA';

      document.getElementById('PLACA').value = '';
      document.getElementById('MODELO').value = '';
      document.getElementById('AÑO').value = '';
      document.getElementById('TIPO_VEHICULO').value = '';
      document.getElementById('CONDUCTOR_ASIGNADO').value = '';
      document.getElementById('asignarConductorBox').classList.add('hidden');
      document.getElementById('SEDE').value = '';
      document.getElementById('KILOMETRAJE').value = '';
      document.getElementById('CONDUCTOR').value = '';
      document.getElementById('OBSERVACIONES_GENERALES').value = '';

      const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || 'null');
      document.getElementById('INSPECTOR').value = sesion ? sesion.nombre : '';
      document.getElementById('REGIONAL').value = (sesion && sesion.regional) || 'General';
      document.getElementById('FECHA').value = new Date().toLocaleDateString('es-CO');
      document.getElementById('HORA').value = new Date().toTimeString().slice(0, 5);

      if (sesion && sesion.placa_asignada) {
        document.getElementById('PLACA').value = sesion.placa_asignada;
        if (document.getElementById('PLACA').value) llenarDatosVehiculo();
      }
    }

    const LOGO_BASE64 = "data:image/png;base64,PLACEHOLDER";

    // ══════════════════════════════════════════════════════
    // DEFINICIÓN DE CHECKLISTS (basado en la ficha en papel)
    // ══════════════════════════════════════════════════════
    const OPCIONES_ESTADO = [
      { v:'BUENO',   t:'✅ BUENO' },
      { v:'REGULAR', t:'🟡 REGULAR' },
      { v:'MALO',    t:'🔴 MALO' },
      { v:'NA',      t:'N/A — No aplica' },
    ];
    const OPCIONES_VIGENCIA = [
      { v:'VIGENTE', t:'✅ VIGENTE' },
      { v:'VENCIDO', t:'🔴 VENCIDO' },
      { v:'NA',      t:'N/A — No aplica' },
    ];

    const SECCIONES = {
      'sec-luces': [
        ['LUCES_ESTACIONAMIENTO','Luces de estacionamiento'],
        ['LUCES_BAJAS','Luces bajas'],
        ['LUCES_ALTAS','Luces altas'],
        ['LUCES_FRENO','Luces de freno'],
        ['LUCES_REVERSA','Luz de marcha atrás / reversa'],
        ['DIRECCIONAL_DERECHA','Direccional derecha'],
        ['DIRECCIONAL_IZQUIERDA','Direccional izquierda'],
        ['LUCES_EMERGENCIA','Luces de emergencia'],
      ],
      'sec-frenos': [
        ['FRENO_MANO','Freno de mano'],
        ['PEDAL_FRENO','Pedal de freno'],
        ['LIQUIDO_FRENOS','Líquido de frenos'],
      ],
      'sec-neumaticos': [
        ['LLANTA_DELANTERA_DERECHA','Llanta delantera derecha'],
        ['LLANTA_DELANTERA_IZQUIERDA','Llanta delantera izquierda'],
        ['LLANTA_TRASERA_DERECHA','Llanta trasera derecha'],
        ['LLANTA_TRASERA_IZQUIERDA','Llanta trasera izquierda'],
        ['LLANTA_REPUESTO','Llanta de repuesto'],
        ['PRESION_LLANTAS','Nivel de aire / presión'],
      ],
      'sec-motor': [
        ['ACEITE_MOTOR','Aceite motor'],
        ['REFRIGERANTE','Agua radiador / refrigerante'],
        ['MANGUERAS','Mangueras'],
        ['CORREAS','Correas'],
        ['BATERIA','Batería / agua batería'],
        ['LIQUIDO_DIRECCION','Líquido de dirección'],
        ['LIQUIDO_LAVAPARABRISAS','Líquido lavaparabrisas'],
      ],
      'sec-accesorios': [
        ['LIMPIAPARABRISAS','Limpiapararisas'],
        ['CINTURON_SEGURIDAD','Cinturón de seguridad'],
        ['ESPEJO_INTERIOR','Espejo interior'],
        ['ESPEJO_DERECHO','Espejo lateral derecho'],
        ['ESPEJO_IZQUIERDO','Espejo lateral izquierdo'],
        ['BOCINA','Bocina / pito de retroceso'],
        ['ANTENA','Antena'],
        ['AIRE_ACONDICIONADO','Aire acondicionado'],
        ['CALEFACCION','Calefacción'],
        ['RADIO','Radio'],
        ['ENCENDEDOR','Encendedor / puerto de carga'],
        ['BOTIQUIN','Botiquín (completo)'],
        ['GATO','Gato'],
        ['CRUCETA','Cruceta'],
        ['TRIANGULOS','Triángulos'],
        ['HERRAMIENTAS','Herramientas'],
        ['CHALECO_REFLECTIVO','Chaleco reflectivo'],
        ['TACO_BLOQUEO','Taco de bloqueo'],
        ['TARJETA_PROPIEDAD','Tarjeta de propiedad'],
      ],
      'sec-carroceria': [
        ['CAPO','Capó'],
        ['TECHO','Techo'],
        ['PARABRISAS','Parabrisas'],
        ['VIDRIO_DELANTERO','Vidrio delantero'],
        ['VIDRIO_TRASERO','Vidrio trasero'],
        ['PUERTA_DELANTERA_DERECHA','Puerta delantera derecha'],
        ['PUERTA_DELANTERA_IZQUIERDA','Puerta delantera izquierda'],
        ['PUERTA_TRASERA_DERECHA','Puerta trasera derecha'],
        ['PUERTA_TRASERA_IZQUIERDA','Puerta trasera izquierda'],
        ['PARACHOQUES_DELANTERO','Parachoques delantero'],
        ['PARACHOQUES_TRASERO','Parachoques trasero'],
        ['GUARDABARROS','Guardabarros'],
        ['QUINTA_RUEDA','Quinta rueda'],
        ['PINTURA','Pintura general'],
        ['CARROCERIA','Carrocería (golpes / rayones)'],
        ['TUBO_ESCAPE','Tubo de escape'],
        ['LIMPIEZA_GENERAL','Limpieza general'],
      ],
      'sec-funerario': [
        ['COGINERIA','Cojinería'],
        ['PLANCHON','Planchón'],
        ['CUREÑA','Cureña'],
        ['DIVISION','División'],
        ['PASACINTAS','Pasacintas'],
        ['COMPARTIMIENTO_FUNERARIO','Compartimiento funerario / bandeja'],
      ],
    };

    const DOCUMENTOS = [
      ['SOAT','SOAT / Seguro Obligatorio'],
      ['TECNOMECANICA','Tecnomecánica / Revisión Técnica'],
      ['POLIZA_TODO_RIESGO','Póliza Todo Riesgo / Seguro a Terceros'],
      ['EXTINTOR','Extintor'],
    ];

    function crearFilaChecklist(id, label) {
      const row = document.createElement('div');
      row.className = 'check-row';
      const opts = OPCIONES_ESTADO.map(o => `<option value="${o.v}">${o.t}</option>`).join('');
      row.innerHTML = `
        <div class="item-label">${label}</div>
        <select id="${id}_ESTADO" class="estado-item" onchange="this.setAttribute('data-val', this.value); marcarAlerta()" data-val="BUENO">${opts}</select>
        <input type="text" class="obs" id="${id}_OBS" placeholder="Observación (opcional)">
      `;
      row.querySelector('select').setAttribute('data-val','BUENO');
      return row;
    }

    function crearFilaDocumento(id, label) {
      const row = document.createElement('div');
      row.className = 'check-row doc-row';
      const opts = OPCIONES_VIGENCIA.map(o => `<option value="${o.v}">${o.t}</option>`).join('');
      row.innerHTML = `
        <div class="item-label">${label}</div>
        <select id="${id}_ESTADO" class="estado-item" onchange="this.setAttribute('data-val', this.value); marcarAlerta()" data-val="VIGENTE">${opts}</select>
        <input type="date" class="fecha-vence" id="${id}_VENCE" title="Fecha de vencimiento">
        <input type="text" class="obs" id="${id}_OBS" placeholder="Observación (opcional)">
      `;
      row.querySelector('select').setAttribute('data-val','VIGENTE');
      return row;
    }

    function construirChecklists() {
      Object.keys(SECCIONES).forEach(contId => {
        const cont = document.getElementById(contId);
        SECCIONES[contId].forEach(([id, label]) => cont.appendChild(crearFilaChecklist(id, label)));
      });
      const contDocs = document.getElementById('sec-documentos');
      DOCUMENTOS.forEach(([id, label]) => contDocs.appendChild(crearFilaDocumento(id, label)));
    }

    function marcarAlerta() {
      const malos = Array.from(document.querySelectorAll('.estado-item'))
        .filter(s => s.value === 'MALO' || s.value === 'VENCIDO' || s.value === 'REGULAR');
      const div = document.getElementById('resumenAlertas');
      if (malos.length === 0) { div.textContent = ''; return; }
      div.textContent = `⚠️ ${malos.length} ítem(s) marcados en Regular/Malo/Vencido — revise las observaciones antes de guardar.`;
    }

    // ══════════════════════════════════════════════════════
    // FIRMA DIGITAL CON EL DEDO / MOUSE (canvas)
    // ══════════════════════════════════════════════════════
    const firmaPads = {};

    function initFirmaPad(nombre) {
      const sufijo = nombre === 'CONDUCTOR' ? 'Conductor' : 'Inspector';
      const wrap = document.getElementById('wrapFirma' + sufijo);
      const canvas = document.getElementById('padFirma' + sufijo);
      const placeholder = document.getElementById('placeholderFirma' + sufijo);
      const hiddenInput = document.getElementById('FIRMA_' + nombre);
      const ctx = canvas.getContext('2d');

      function resize() {
        const rect = wrap.getBoundingClientRect();
        // 🆕 Si el contenedor todavía no tiene tamaño real (por ejemplo
        // porque la vista está oculta en ese momento), no tocamos el
        // canvas: se volverá a llamar a resize() cuando sea visible.
        if (!rect.width || !rect.height) return;

        const ratio = window.devicePixelRatio || 1;
        const dataUrlPrevio = hiddenInput.value;
        canvas.width = rect.width * ratio;
        canvas.height = rect.height * ratio;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(1, 0, 0, 1, 0, 0); // evita acumular escalas al llamar resize() varias veces
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#16233d';
        if (dataUrlPrevio) {
          const img = new Image();
          img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
          img.src = dataUrlPrevio;
        }
      }
      resize();
      window.addEventListener('resize', resize);

      let dibujando = false;

      function pos(e) {
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return { x: clientX - rect.left, y: clientY - rect.top };
      }

      function iniciar(e) {
        e.preventDefault();
        dibujando = true;
        placeholder.style.display = 'none';
        wrap.classList.add('firmado');
        const p = pos(e);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
      }
      function mover(e) {
        if (!dibujando) return;
        e.preventDefault();
        const p = pos(e);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      function terminar() {
        if (!dibujando) return;
        dibujando = false;
        hiddenInput.value = canvas.toDataURL('image/png');
      }

      canvas.addEventListener('mousedown', iniciar);
      canvas.addEventListener('mousemove', mover);
      window.addEventListener('mouseup', terminar);
      canvas.addEventListener('touchstart', iniciar, { passive: false });
      canvas.addEventListener('touchmove', mover, { passive: false });
      canvas.addEventListener('touchend', terminar);

      // 🆕 se guarda "resize" para poder recalcular el tamaño del canvas
      // cada vez que la vista del formulario se vuelve a mostrar.
      firmaPads[nombre] = { canvas, ctx, placeholder, wrap, hiddenInput, resize };
    }

    function pintarFirmaGuardada(nombre, dataUrl) {
      const p = firmaPads[nombre];
      if (!p || !dataUrl) return;

      // 🆕 aseguramos que el canvas ya tenga su tamaño real antes de pintar
      p.resize();

      const img = new Image();
      img.onload = () => {
        const rect = p.wrap.getBoundingClientRect();
        p.ctx.drawImage(img, 0, 0, rect.width, rect.height);
      };
      img.src = dataUrl;
      p.hiddenInput.value = dataUrl;
      p.placeholder.style.display = 'none';
      p.wrap.classList.add('firmado');
    }

    function borrarFirma(nombre) {
      const p = firmaPads[nombre];
      if (!p) return;
      p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
      p.hiddenInput.value = '';
      p.placeholder.style.display = 'block';
      p.wrap.classList.remove('firmado');
    }

    // ══════════════════════════════════════════════════════
    // CARGA INICIAL DE LA PÁGINA
    // ══════════════════════════════════════════════════════
    window.onload = async () => {
      construirChecklists();

      const sesion = JSON.parse(localStorage.getItem('usuario_sesion'));
      if (!sesion) { window.location.href = '../index.html'; return; }

      document.getElementById('INSPECTOR').value = sesion.nombre;
      document.getElementById('REGIONAL').value = sesion.regional || 'General';
      document.getElementById('FECHA').value = new Date().toLocaleDateString('es-CO');
      document.getElementById('HORA').value = new Date().toTimeString().slice(0,5);

      initFirmaPad('CONDUCTOR');
      initFirmaPad('INSPECTOR');

      // 🆕 Intento silencioso de precargar/reparar jsPDF apenas abre la
      // página, para que al presionar "Descargar PDF" ya esté listo.
      asegurarLibreriasPDF().catch(e => console.warn('Aviso: jsPDF no se pudo precargar, se reintentará al generar el PDF.', e));

      try {
        const res = await DB.obtenerFlota();
        if (res.ok) {
          flotaGlobal = res.data;
          const sel = document.getElementById('PLACA');
          flotaGlobal.forEach(v => {
            let opt = document.createElement('option');
            opt.value = v.placa;
            opt.textContent = v.placa + (v.modelo ? ' — ' + v.modelo : '');
            sel.appendChild(opt);
          });
        }
      } catch(e) { console.error("Error cargando flota", e); }

      try {
        const { data } = await DB.query.from('usuarios').select();
        conductoresGlobal = (data || []).filter(u => norm(u.rol).includes('conductor'));

        const listaEntrega = document.getElementById('listaConductoresEntrega');
        if (listaEntrega) {
          listaEntrega.innerHTML = conductoresGlobal
            .map(c => `<option value="${c.nombre || c.usuario}"></option>`)
            .join('');
        }
      } catch (e) { console.error('Error cargando conductores', e); }

      // 🆕 Enlace directo (?id=...): abre el formulario en modo edición
      // sobre esa inspección puntual. Sin el parámetro, se ve el listado.
      const params = new URLSearchParams(window.location.search);
      const idEditar = params.get('id');
      if (idEditar) {
        await abrirFormularioEditar(idEditar);
      } else {
        await cargarInspecciones(false);
      }
    };

    async function llenarDatosVehiculo() {
      const placa = document.getElementById('PLACA').value;
      const v = flotaGlobal.find(item => item.placa === placa);
      const panel = document.getElementById('panelEstado');

      if (!v) { panel.classList.remove('show'); panel.innerHTML=''; return; }

      document.getElementById('MODELO').value = v.modelo || '';
      document.getElementById('AÑO').value = v.anio || '';
      document.getElementById('TIPO_VEHICULO').value = v.tipo_vehiculo || '';
      document.getElementById('CONDUCTOR_ASIGNADO').value = v.conductor_asignado || '—';
      actualizarBoxAsignarConductor(v);
      if (v.sede_asignada && !document.getElementById('SEDE').value) {
        document.getElementById('SEDE').value = v.sede_asignada.trim();
      }
      const kmInput = document.getElementById('KILOMETRAJE');
      if (v.kilometraje_actual) {
        kmInput.placeholder = `Último registrado: ${Number(v.kilometraje_actual).toLocaleString('es-CO')} km`;
        kmInput.min = v.kilometraje_actual;
      }

      panel.innerHTML = '<div class="estado-item-panel"><div class="titulo">Estado del vehículo</div><div class="valor">Cargando…</div></div>';
      panel.classList.add('show');
      try {
        const estado = await DB.obtenerEstadoCarroza(placa);
        if (estado.ok) {
          panel.innerHTML = `
            <div class="estado-item-panel">
              <div class="titulo">Combustible</div>
              <div class="valor">${estado.nivel_combustible} ${estado.porcentaje_combustible}%</div>
              <div class="sub">${estado.combustible_galones} / ${estado.capacidad_galones} gal aprox.</div>
            </div>
            <div class="estado-item-panel">
              <div class="titulo">Rendimiento</div>
              <div class="valor">${estado.alerta_rendimiento.emoji} ${estado.rendimiento_ultimo_km_gal ? estado.rendimiento_ultimo_km_gal + ' km/gal' : 'Sin datos'}</div>
              <div class="sub">${estado.alerta_rendimiento.texto}</div>
            </div>
            <div class="estado-item-panel">
              <div class="titulo">Aceite motor</div>
              <div class="valor">${estado.estado_aceite.emoji} ${estado.estado_aceite.faltan !== null ? estado.estado_aceite.faltan + ' km' : 'N/D'}</div>
              <div class="sub">${estado.estado_aceite.texto}</div>
            </div>
            <div class="estado-item-panel">
              <div class="titulo">Kilometraje registrado</div>
              <div class="valor">${estado.kilometraje_actual.toLocaleString('es-CO')} km</div>
            </div>
          `;
        } else {
          panel.classList.remove('show'); panel.innerHTML='';
        }
      } catch(e) { panel.classList.remove('show'); panel.innerHTML=''; }

      // No sugerir modo Confirmación automáticamente si estamos EDITANDO
      // una inspección existente, para no pisar el TIPO_INSPECCION guardado.
      if (inspeccionEditandoId) return;

      const banner = document.getElementById('bannerAutoConfirma');
      try {
        const check = await DB.verificarInspeccionHoy(placa);
        if (check && check.existe) {
          banner.classList.remove('hidden');
          banner.innerHTML = `ℹ️ Ya existe una inspección completa hoy para esta placa. Se sugiere modo <strong>CONFIRMACIÓN</strong> — puede cambiarlo si necesita hacer la inspección completa de nuevo.`;
          document.getElementById('TIPO_INSPECCION').value = 'CONFIRMACION';
          toggleModo(false);
        } else {
          banner.classList.add('hidden');
          document.getElementById('TIPO_INSPECCION').value = 'COMPLETA';
          toggleModo(false);
        }
      } catch(e) { banner.classList.add('hidden'); }
    }

    function actualizarBoxAsignarConductor(v) {
      const box = document.getElementById('asignarConductorBox');
      const sel = document.getElementById('SELECT_CONDUCTOR_ASIGNAR');
      const tieneConductor = v && v.conductor_asignado && String(v.conductor_asignado).trim() !== '';

      if (tieneConductor) { box.classList.add('hidden'); return; }

      sel.innerHTML = '<option value="">— Seleccione conductor —</option>' +
        conductoresGlobal.map(c => `<option value="${c.nombre || c.usuario}">${c.nombre || c.usuario}</option>`).join('');
      box.classList.remove('hidden');
    }

    async function asignarConductor(btn) {
      const placa = document.getElementById('PLACA').value;
      const nombre = document.getElementById('SELECT_CONDUCTOR_ASIGNAR').value;
      if (!placa || !nombre) { alert('Seleccione un conductor de la lista.'); return; }

      const original = btn.textContent;
      btn.disabled = true; btn.textContent = 'Asignando...';

      try {
        const res = await DB.actualizarCarroza(placa, { conductor_asignado: nombre });
        if (res.ok) {
          const v = flotaGlobal.find(item => item.placa === placa);
          if (v) v.conductor_asignado = nombre;
          document.getElementById('CONDUCTOR_ASIGNADO').value = nombre;
          document.getElementById('asignarConductorBox').classList.add('hidden');
          DB.invalidarCache('carrozas');
        } else {
          alert('No se pudo asignar el conductor: ' + (res.error || 'error desconocido'));
        }
      } catch (e) {
        alert('Error al asignar conductor.');
      } finally {
        btn.disabled = false; btn.textContent = original;
      }
    }

    function toggleModo() {
      const modo = document.getElementById('TIPO_INSPECCION').value;
      const seccion = document.getElementById('camposDetallados');
      const banner = document.getElementById('bannerConfirma');

      if (modo === 'CONFIRMACION') {
        seccion.classList.add('hidden');
        banner.classList.remove('hidden');
      } else {
        seccion.classList.remove('hidden');
        banner.classList.add('hidden');
      }
    }

    // ══════════════════════════════════════════════════════
    // CARGAR UNA INSPECCIÓN EXISTENTE PARA EDITARLA
    // ══════════════════════════════════════════════════════
    async function cargarInspeccionParaEditar(id) {
      if (typeof DB.obtenerInspeccion !== 'function') {
        alert('No se puede cargar la inspección para editar: falta actualizar db.js (DB.obtenerInspeccion).');
        return;
      }

      try {
        const res = await DB.obtenerInspeccion(id);
        if (!res || !res.ok || !res.data) {
          alert('No se pudo cargar la inspección para editar.');
          return;
        }
        const data = res.data;

        if (data.PLACA) {
          document.getElementById('PLACA').value = data.PLACA;
          await llenarDatosVehiculo();
        }

        if (data.TIPO_INSPECCION) {
          document.getElementById('TIPO_INSPECCION').value = data.TIPO_INSPECCION;
          toggleModo();
        }

        Object.keys(data).forEach(key => {
          if (key === 'ID' || key === 'PLACA' || key === 'TIPO_INSPECCION') return;
          if (key === 'FIRMA_CONDUCTOR' || key === 'FIRMA_INSPECTOR') return;
          if (key === 'FECHA') return; // 🆕 se procesa aparte, ver normalizarFechaCampo()
          const el = document.getElementById(key);
          if (el) el.value = data[key] ?? '';
        });

        // 🆕 FIX FECHA: reconvierte a DD/MM/AAAA si llegó en otro formato
        if (data.FECHA !== undefined) {
          document.getElementById('FECHA').value = normalizarFechaCampo(data.FECHA);
        }

        document.querySelectorAll('.estado-item').forEach(sel => {
          sel.setAttribute('data-val', sel.value);
        });
        marcarAlerta();

        if (data.FIRMA_CONDUCTOR) pintarFirmaGuardada('CONDUCTOR', data.FIRMA_CONDUCTOR);
        if (data.FIRMA_INSPECTOR) pintarFirmaGuardada('INSPECTOR', data.FIRMA_INSPECTOR);
      } catch (e) {
        console.error('Error cargando inspección para editar', e);
        alert('Error al cargar la inspección para editar.');
      }
    }

    async function guardarInspeccion() {
      const btn = document.getElementById('btnGuardar');
      const msg = document.getElementById('msg');

      const placa = document.getElementById('PLACA').value;
      const km = document.getElementById('KILOMETRAJE').value;
      // 🆕 La firma del conductor ya NO es obligatoria: muchas veces
      // el conductor firma después, al llegar a la sede.
      if (!placa || !km) {
        msg.innerHTML = '<p style="color:red; text-align:center;">⚠️ Placa y Kilometraje son obligatorios.</p>';
        return;
      }

      const esEdicion = !!inspeccionEditandoId;
      btn.disabled = true;
      btn.textContent = esEdicion ? 'Actualizando...' : 'Enviando...';

      const form = document.getElementById('formInspeccion');
      const dataFinal = {};
      dataFinal['ID'] = inspeccionEditandoId || Date.now();

      form.querySelectorAll('input, select, textarea').forEach(el => {
        if (el.id) dataFinal[el.id] = el.value;
      });

      try {
        let res;
        if (esEdicion) {
          if (typeof DB.actualizarInspeccion !== 'function') {
            throw new Error('DB.actualizarInspeccion no existe en db.js todavía.');
          }
          res = await DB.actualizarInspeccion(inspeccionEditandoId, dataFinal);
        } else {
          res = await DB.guardarInspeccion(dataFinal);
        }

        if (res.ok) {
          msg.innerHTML = esEdicion
            ? '<p style="color:green; text-align:center;">✅ Inspección actualizada con éxito.</p>'
            : '<p style="color:green; text-align:center;">✅ Inspección guardada con éxito.</p>';
          // 🆕 En vez de salir de la app, se vuelve al listado (dentro
          // de la misma página) para poder seguir viendo/editando.
          setTimeout(() => { volverAlListado(); }, 1600);
        } else {
          throw new Error("Respuesta fallida del servidor");
        }
      } catch (e) {
        console.error(e);
        msg.innerHTML = '<p style="color:red; text-align:center;">❌ Error al guardar. Verifique su conexión.</p>';
        btn.disabled = false;
        btn.textContent = esEdicion ? 'Actualizar Registro' : 'Guardar Registro Completo';
      }
    }

    // ══════════════════════════════════════════════════════
    // GENERACIÓN DE PDF DE LA INSPECCIÓN ACTUAL (con membrete)
    // ══════════════════════════════════════════════════════
    function val(id) {
      const el = document.getElementById(id);
      if (!el) return '';
      return limpiarTextoPDF(el.value || '');
    }

    // 🆕 FIX TEXTO CORRUPTO EN PDF ("Ø5Þ..."): la fuente estándar que usa
    // jsPDF (Helvetica) sabe dibujar letras con tilde y ñ perfectamente,
    // pero NO sabe dibujar emojis ni símbolos raros (✅, 🔧, checks, etc.).
    // Cuando aparecía uno de esos caracteres en un campo (Sede, una
    // observación, el nombre del inspector...), la fuente no solo fallaba
    // en ESE caracter: arrastraba basura visual en el resto del texto.
    // Esta función quita justo esos caracteres problemáticos ANTES de
    // mandar el texto al PDF, dejando intactas las tildes, la ñ, ¿, ¡,
    // comillas tipográficas y guiones largos (esos sí los dibuja bien).
    function limpiarTextoPDF(v) {
      if (v === null || v === undefined) return '';
      let s = String(v);
      try { s = s.normalize('NFC'); } catch (e) {}
      s = s
        .replace(/[\u{10000}-\u{10FFFF}]/gu, '') // emojis y cualquier símbolo fuera del plano básico de Unicode
        .replace(/[\u2190-\u2BFF]/g, '')          // flechas, símbolos técnicos/misceláneos, dingbats, checks ✅❌⚠️, etc.
        .replace(/[\uFE00-\uFE0F]/g, '')          // selectores de variación (acompañan a muchos emoji)
        .replace(/[\u200D\u200B]/g, '')           // zero-width joiner / zero-width space (invisibles, rompen la fuente)
        .replace(/\uFFFD/g, '');                  // caracter de "reemplazo" de datos ya corruptos
      return s.replace(/[ \t]{2,}/g, ' ').trim();
    }

    // 🆕 FIX FECHA MAL FORMATEADA AL EDITAR ("2026-07-28 02:00:00" en vez
    // de "28/07/2026"): a veces la celda llega en formato
    // "AAAA-MM-DD" o "AAAA-MM-DD HH:MM:SS" en lugar del "DD/MM/AAAA" que
    // usa el resto de la app. Esto la reconvierte al abrir para editar.
    function normalizarFechaCampo(valor) {
      const s = String(valor || '').trim();
      if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) return s; // ya viene bien
      const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) return `${m[3]}/${m[2]}/${m[1]}`;
      return s; // formato desconocido: se deja tal cual para no perder el dato
    }

    function estadoTexto(v) {
      const map = { BUENO:'BUENO', REGULAR:'REGULAR', MALO:'MALO', NA:'N/A',
                    VIGENTE:'VIGENTE', VENCIDO:'VENCIDO' };
      return map[v] || v || '';
    }

    function estadoColorPDF(v) {
      if (v === 'BUENO' || v === 'VIGENTE') return [31, 157, 92];
      if (v === 'REGULAR') return [185, 121, 10];
      if (v === 'MALO' || v === 'VENCIDO') return [199, 58, 52];
      return [100, 110, 137];
    }

    function filasChecklistPDF(idsAndLabels, esDocumento) {
      return idsAndLabels.map(([id, label]) => {
        const estado = val(id + '_ESTADO');
        const obs = val(id + '_OBS');
        if (esDocumento) {
          const vence = val(id + '_VENCE');
          return [label, estadoTexto(estado), vence || '—', obs || ''];
        }
        return [label, estadoTexto(estado), obs || ''];
      });
    }

    // 🆕 Carga robusta de jsPDF / jsPDF-AutoTable.
    // Si el <script> del <head> falló al cargar (bloqueador de contenido,
    // sin internet en ese instante, CDN caído, etc.), esto reintenta con
    // una CDN alterna justo antes de generar el PDF, en lugar de fallar
    // silenciosamente con "Cannot destructure property 'jsPDF'...".
    function cargarScript(src) {
      return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('No se pudo cargar el script: ' + src));
        document.head.appendChild(s);
      });
    }

    async function asegurarLibreriasPDF() {
      // Ya están listas (caso normal)
      if (window.jspdf && window.jspdf.jsPDF) {
        // aseguramos que autoTable esté enganchado al prototipo
        const probe = new window.jspdf.jsPDF();
        if (typeof probe.autoTable === 'function') return;
      }

      const fuentes = [
        {
          jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.umd.min.js',
          autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js'
        },
        {
          jspdf: 'https://unpkg.com/jspdf@2.5.2/dist/jspdf.umd.min.js',
          autotable: 'https://unpkg.com/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.js'
        },
      ];

      let ultimoError = null;
      for (const fuente of fuentes) {
        try {
          if (!window.jspdf || !window.jspdf.jsPDF) {
            await cargarScript(fuente.jspdf);
          }
          const probe = new window.jspdf.jsPDF();
          if (typeof probe.autoTable !== 'function') {
            await cargarScript(fuente.autotable);
          }
          const probe2 = new window.jspdf.jsPDF();
          if (window.jspdf && window.jspdf.jsPDF && typeof probe2.autoTable === 'function') {
            return; // listo
          }
        } catch (e) {
          ultimoError = e;
        }
      }
      throw ultimoError || new Error('No se pudieron cargar las librerías necesarias para generar el PDF.');
    }

    async function generarPDFInspeccion() {
      const btn = document.getElementById('btnPDF');
      const placa = document.getElementById('PLACA').value;

      if (!placa) {
        alert('Seleccione una placa antes de generar el PDF.');
        return;
      }

      const originalTxt = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Generando PDF...';

      try {
        await asegurarLibreriasPDF();
      } catch (e) {
        console.error('Error cargando librerías de PDF:', e);
        alert('❌ No se pudo cargar la librería para generar el PDF.\n\nVerifique su conexión a internet, o que un bloqueador de anuncios/contenido no esté impidiendo cargar cdnjs.cloudflare.com o unpkg.com. Intente nuevamente.');
        btn.disabled = false;
        btn.textContent = originalTxt;
        return;
      }

      try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'pt', format: 'letter' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        const margin = 40;
        let y = 40;

        try { doc.addImage(LOGO_BASE64, 'PNG', margin, y, 34, 36); } catch (e) {}
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(18, 58, 138);
        doc.text('JARDINES DEL RENACER', margin + 45, y + 16);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 110, 137);
        doc.text('Formato de Inspección Vehicular  ·  Generado el ' + new Date().toLocaleString('es-CO'), margin + 45, y + 30);
        y += 52;

        const tipoTxt = limpiarTextoPDF(document.getElementById('TIPO_INSPECCION').selectedOptions[0].text);
        doc.setFillColor(77, 77, 77);
        doc.rect(margin, y, pageW - 2 * margin, 30, 'F');
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
        doc.text('INSPECCIÓN DE VEHÍCULO — ' + tipoTxt, pageW / 2, y + 19, { align: 'center' });
        y += 30;
        doc.setDrawColor(18, 58, 138); doc.setLineWidth(2);
        doc.line(margin, y, pageW - margin, y);
        y += 18;

        const datosGenerales = [
          ['Placa', val('PLACA'), 'Vehículo', val('MODELO')],
          ['Año', val('AÑO'), 'Tipo de servicio', val('TIPO_VEHICULO')],
          ['Conductor (entrega)', val('CONDUCTOR') || '—', 'Conductor asignado', val('CONDUCTOR_ASIGNADO')],
          ['Fecha', val('FECHA'), 'Hora', val('HORA')],
          ['Kilometraje', val('KILOMETRAJE'), 'Regional', val('REGIONAL')],
          ['Sede', val('SEDE'), 'Nivel combustible', val('NIVEL_COMBUSTIBLE')],
        ];
        doc.autoTable({
          startY: y,
          margin: { left: margin, right: margin },
          body: datosGenerales,
          theme: 'plain',
          styles: { fontSize: 8.5, cellPadding: 3, textColor: [22, 35, 61] },
          columnStyles: {
            0: { fontStyle: 'bold', textColor: [100, 110, 137], cellWidth: 80 },
            2: { fontStyle: 'bold', textColor: [100, 110, 137], cellWidth: 100 },
          },
        });
        y = doc.lastAutoTable.finalY + 12;

        function tituloSeccion(txt) {
          if (y > pageH - 70) { doc.addPage(); y = 40; }
          doc.setFillColor(18, 58, 138);
          doc.rect(margin, y, pageW - 2 * margin, 20, 'F');
          doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
          doc.text(txt, margin + 6, y + 14);
          y += 26;
        }

        function tablaChecklistPDF(rows, esDocumento) {
          const head = esDocumento
            ? [['Ítem', 'Estado', 'Vence', 'Observación']]
            : [['Ítem', 'Estado', 'Observación']];
          doc.autoTable({
            startY: y,
            margin: { left: margin, right: margin },
            head, body: rows,
            theme: 'grid',
            styles: { fontSize: 8, cellPadding: 4, textColor: [22, 35, 61], lineColor: [201, 218, 242], lineWidth: 0.6 },
            headStyles: { fillColor: [47, 111, 237], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
            alternateRowStyles: { fillColor: [243, 247, 253] },
            columnStyles: esDocumento
              ? { 0: { cellWidth: 170, fontStyle: 'bold' }, 1: { cellWidth: 60 }, 2: { cellWidth: 70 } }
              : { 0: { cellWidth: 190, fontStyle: 'bold' }, 1: { cellWidth: 60 } },
            didParseCell: (data) => {
              if (data.section === 'body' && data.column.index === 1) {
                data.cell.styles.textColor = estadoColorPDF(data.cell.raw);
                data.cell.styles.fontStyle = 'bold';
              }
            },
          });
          y = doc.lastAutoTable.finalY + 12;
        }

        const modo = document.getElementById('TIPO_INSPECCION').value;

        if (modo === 'CONFIRMACION') {
          if (y > pageH - 70) { doc.addPage(); y = 40; }
          doc.setFillColor(255, 249, 230);
          doc.setDrawColor(185, 121, 10);
          doc.rect(margin, y, pageW - 2 * margin, 32, 'FD');
          doc.setTextColor(133, 100, 4); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
          doc.text('MODO CONFIRMACIÓN: se asume buen estado según la inspección previa.', margin + 8, y + 20);
          y += 44;
        } else {
          tituloSeccion('2. Sistema de Luces');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-luces']), false);

          tituloSeccion('3. Sistema de Frenos');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-frenos']), false);

          tituloSeccion('4. Neumáticos');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-neumaticos']), false);

          tituloSeccion('5. Niveles y Motor');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-motor']), false);

          tituloSeccion('6. Documentos y Vigencias');
          tablaChecklistPDF(filasChecklistPDF(DOCUMENTOS, true), true);

          tituloSeccion('7. Accesorios y Cabina');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-accesorios']), false);

          tituloSeccion('8. Exterior y Carrocería');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-carroceria']), false);

          tituloSeccion('9. Equipamiento Funerario');
          tablaChecklistPDF(filasChecklistPDF(SECCIONES['sec-funerario']), false);
        }

        tituloSeccion('11. Cierre de Inspección');

        const obsGenerales = val('OBSERVACIONES_GENERALES') || '— Sin novedades reportadas —';
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(100, 110, 137);
        doc.text('OBSERVACIONES GENERALES / NOVEDADES', margin, y);
        y += 12;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(22, 35, 61);
        const obsLines = doc.splitTextToSize(obsGenerales, pageW - 2 * margin);
        doc.text(obsLines, margin, y);
        y += obsLines.length * 12 + 14;

        if (y > pageH - 100) { doc.addPage(); y = 40; }

        const estadoFinal = limpiarTextoPDF(document.getElementById('ESTADO_INSPECCION').selectedOptions[0].text);
        doc.setFillColor(243, 247, 253); doc.setDrawColor(201, 218, 242);
        doc.rect(margin, y, pageW - 2 * margin, 26, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(22, 35, 61);
        doc.text('ESTADO FINAL:  ' + estadoFinal, margin + 8, y + 17);
        y += 40;

        if (y > pageH - 140) { doc.addPage(); y = 40; }

        const anchoFirma = (pageW - 2 * margin - 20) / 2;
        const altoFirma = 60;

        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(100, 110, 137);
        doc.text('FIRMA CONDUCTOR', margin, y);
        doc.text('FIRMA INSPECTOR', margin + anchoFirma + 20, y);
        y += 8;

        doc.setDrawColor(201, 218, 242); doc.setLineWidth(0.6);
        doc.rect(margin, y, anchoFirma, altoFirma);
        doc.rect(margin + anchoFirma + 20, y, anchoFirma, altoFirma);

        const firmaConductor = val('FIRMA_CONDUCTOR');
        const firmaInspector = val('FIRMA_INSPECTOR');

        if (firmaConductor) {
          try { doc.addImage(firmaConductor, 'PNG', margin + 4, y + 4, anchoFirma - 8, altoFirma - 8); } catch(e) {}
        } else {
          doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(150, 150, 150);
          doc.text('Sin firma', margin + anchoFirma / 2, y + altoFirma / 2, { align: 'center' });
        }

        if (firmaInspector) {
          try { doc.addImage(firmaInspector, 'PNG', margin + anchoFirma + 24, y + 4, anchoFirma - 8, altoFirma - 8); } catch(e) {}
        } else {
          doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(150, 150, 150);
          doc.text('Sin firma', margin + anchoFirma + 20 + anchoFirma / 2, y + altoFirma / 2, { align: 'center' });
        }

        y += altoFirma + 14;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(22, 35, 61);
        doc.text('Conductor (entrega): ' + (val('CONDUCTOR') || '—') + '   |   Inspector: ' + (val('INSPECTOR') || '—'), margin, y);

        const totalPages = doc.internal.getNumberOfPages();
        for (let i = 1; i <= totalPages; i++) {
          doc.setPage(i);
          doc.setDrawColor(201, 218, 242); doc.setLineWidth(0.6);
          doc.line(margin, pageH - 30, pageW - margin, pageH - 30);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 110, 137);
          doc.text(`Jardines del Renacer  ·  Placa ${placa}  ·  Página ${i} de ${totalPages}`, pageW / 2, pageH - 18, { align: 'center' });
        }

        const nombreArchivo = `Inspeccion_${placa}_${val('FECHA').replace(/\//g, '-')}.pdf`;

        const blob = doc.output('blob');
        const file = new File([blob], nombreArchivo, { type: 'application/pdf' });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'Inspección Vehicular ' + placa,
            text: 'Inspección vehicular ' + placa + ' — ' + val('FECHA'),
          });
        } else {
          doc.save(nombreArchivo);
        }
      } catch (e) {
        console.error(e);
        alert('❌ No se pudo generar el PDF. Intente nuevamente.');
      } finally {
        btn.disabled = false;
        btn.textContent = originalTxt;
      }
    }

    // ══════════════════════════════════════════════════════
    // LÓGICA DE LA VISTA "LISTADO DE INSPECCIONES"
    // ══════════════════════════════════════════════════════
    async function cargarInspecciones(forzarRefresco) {
      const cont = document.getElementById('contenedorLista');
      cont.innerHTML = '<div class="cargando">Cargando inspecciones…</div>';
      document.getElementById('txtResumen').textContent = 'Cargando inspecciones…';

      try {
        if (forzarRefresco && DB.invalidarCache) DB.invalidarCache('Inspeccion_Vehiculo');

        if (typeof DB.obtenerInspecciones !== 'function') {
          cont.innerHTML = '<div class="error-box">⚠️ Falta actualizar db.js: DB.obtenerInspecciones no existe todavía. Reemplaza db.js por la versión corregida (v12.21).</div>';
          document.getElementById('txtResumen').textContent = '';
          return;
        }

        const res = await DB.obtenerInspecciones(500);
        if (!res.ok) {
          cont.innerHTML = `<div class="error-box">❌ No se pudieron cargar las inspecciones: ${res.error || 'error desconocido'}</div>`;
          document.getElementById('txtResumen').textContent = '';
          return;
        }

        todasLasInspecciones = res.data || [];
        llenarSelectRegionales();
        paginaActual = 0;
        aplicarFiltros();
      } catch (e) {
        cont.innerHTML = `<div class="error-box">❌ Error inesperado: ${e.message}</div>`;
        document.getElementById('txtResumen').textContent = '';
      }
    }

    function llenarSelectRegionales() {
      const sel = document.getElementById('fRegional');
      const actual = sel.value;
      const regionales = Array.from(new Set(
        todasLasInspecciones.map(r => (r.REGIONAL || '').trim()).filter(Boolean)
      )).sort((a, b) => a.localeCompare(b));

      sel.innerHTML = '<option value="">Todas</option>' +
        regionales.map(r => `<option value="${r}">${r}</option>`).join('');
      if (regionales.includes(actual)) sel.value = actual;
    }

    function aplicarFiltros() {
      const placaTxt   = norm(document.getElementById('fPlaca').value).replace(/[^a-z0-9]/g, '');
      const regional   = document.getElementById('fRegional').value;
      const estado     = document.getElementById('fEstado').value;
      const textoLibre = norm(document.getElementById('fTexto').value);

      filtradas = todasLasInspecciones.filter(r => {
        const okPlaca = !placaTxt || norm(r.PLACA).replace(/[^a-z0-9]/g, '').includes(placaTxt);
        const okReg   = !regional || (r.REGIONAL || '').trim() === regional;
        const okEst   = !estado || (r.ESTADO_INSPECCION || '').trim() === estado;
        const okTexto = !textoLibre ||
          norm(r.CONDUCTOR).includes(textoLibre) ||
          norm(r.INSPECTOR).includes(textoLibre);
        return okPlaca && okReg && okEst && okTexto;
      });

      paginaActual = 0;
      renderLista();
    }

    function limpiarFiltros() {
      document.getElementById('fPlaca').value = '';
      document.getElementById('fRegional').value = '';
      document.getElementById('fEstado').value = '';
      document.getElementById('fTexto').value = '';
      aplicarFiltros();
    }

    function badgeEstado(estado) {
      const e = (estado || '').trim();
      if (e === 'OK') return '<span class="badge-estado badge-ok">✅ Operativo</span>';
      if (e === 'REVISIÓN' || e === 'REVISION') return '<span class="badge-estado badge-revision">⚠️ Revisión</span>';
      if (e === 'NO OPERATIVO') return '<span class="badge-estado badge-notaller">❌ No operativo</span>';
      return '<span class="badge-estado badge-nd">— Sin estado</span>';
    }

    function escapeHtml(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function renderLista() {
      const cont = document.getElementById('contenedorLista');
      const total = filtradas.length;

      document.getElementById('txtResumen').innerHTML =
        `<strong>${total}</strong> inspección(es) encontrada(s) de ${todasLasInspecciones.length} en total`;

      if (total === 0) {
        cont.innerHTML = '<div class="vacio">No hay inspecciones que coincidan con los filtros.</div>';
        document.getElementById('paginacion').style.display = 'none';
        return;
      }

      const inicio = paginaActual * POR_PAGINA;
      const pagina = filtradas.slice(inicio, inicio + POR_PAGINA);

      cont.innerHTML = '<div class="lista"></div>';
      const lista = cont.querySelector('.lista');

      pagina.forEach(r => {
        const div = document.createElement('div');
        div.className = 'insp-card';
        div.onclick = () => abrirFormularioEditar(r.ID);

        const modo = (r.TIPO_INSPECCION || 'COMPLETA') === 'CONFIRMACION' ? 'Confirmación' : 'Completa';

        div.innerHTML = `
          <div class="insp-main">
            <div class="insp-titulo">
              <span class="insp-placa">🚐 ${escapeHtml(r.PLACA || '—')}</span>
              ${badgeEstado(r.ESTADO_INSPECCION)}
              <span class="insp-modo">${modo}</span>
            </div>
            <div class="insp-sub">
              <span>📅 ${escapeHtml(r.FECHA || '—')} · ${escapeHtml(r.HORA || '—')}</span>
              <span>🏢 ${escapeHtml(r.REGIONAL || '—')}</span>
              <span>🧑‍✈️ ${escapeHtml(r.CONDUCTOR || '—')}</span>
              <span>🔧 Inspector: ${escapeHtml(r.INSPECTOR || '—')}</span>
              ${r.KILOMETRAJE ? `<span>🛣️ ${Number(r.KILOMETRAJE).toLocaleString('es-CO')} km</span>` : ''}
            </div>
          </div>
          <div class="insp-acciones">
            <button class="btn-editar" onclick="event.stopPropagation(); abrirFormularioEditar('${String(r.ID || '').replace(/'/g, "\\'")}')">✏️ Ver / Editar</button>
          </div>
        `;
        lista.appendChild(div);
      });

      const totalPaginas = Math.ceil(total / POR_PAGINA);
      const pag = document.getElementById('paginacion');
      if (totalPaginas > 1) {
        pag.style.display = 'flex';
        document.getElementById('txtPagina').textContent = `Página ${paginaActual + 1} de ${totalPaginas}`;
        document.getElementById('btnAnterior').disabled = paginaActual === 0;
        document.getElementById('btnSiguiente').disabled = paginaActual >= totalPaginas - 1;
      } else {
        pag.style.display = 'none';
      }
    }

    function cambiarPagina(delta) {
      paginaActual += delta;
      renderLista();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  
