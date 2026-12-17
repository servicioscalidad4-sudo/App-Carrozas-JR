/* J.R. Carrozas — lógica de reporte_averia.html (extraída del HTML sin cambios) */
    let fotosArray = [];

    window.onload = async () => {
        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
        if (!sesion.nombre) { window.location.href = '../index.html'; return; }

        document.getElementById('reportado_por').value = sesion.nombre;
        const esAdmin = (sesion.usuario || '').toLowerCase() === 'admin' || (sesion.rol || '').toLowerCase() === 'admin';
        document.getElementById('rol-info').innerText = "SESIÓN: " + (esAdmin ? "ADMINISTRADOR" : "CONDUCTOR");

        // Pre-seleccionar regional del conductor
        if (sesion.regional) {
            const sel = document.getElementById('regional');
            for (let o of sel.options) { if (o.value === sesion.regional || o.text === sesion.regional) { sel.value = o.value; break; } }
        }

        const select = document.getElementById('vehiculo');
        try {
            const res = await DB.obtenerFlota();
            if (res.data && res.data.length > 0) {
                select.innerHTML = '<option value="">Seleccionar...</option>';
                res.data.forEach(v => {
                    const opt = document.createElement('option');
                    opt.value = v.placa + '|' + (v.modelo || 'Vehículo') + '|' + (v.kilometraje_actual || 0);
                    opt.textContent = v.placa + ' — ' + (v.modelo || '');
                    select.appendChild(opt);
                });
            } else {
                select.innerHTML = '<option value="">No hay flota registrada</option>';
            }
        } catch(err) {
            select.innerHTML = '<option value="">Error al conectar</option>';
        }
    };

    function irAtras() {
        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
        const norm = s => String(s || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
        const rol = norm(sesion.rol), usr = norm(sesion.usuario);
        if (rol === 'admin' || rol === 'administracion' || usr === 'admin') window.location.href = "dashboard.html";
        else if (rol === 'coordinador') window.location.href = "panel_coordinador.html";
        else window.location.href = "panel_conductor.html";
    }

    // 🆕 FIX BUG "Error al guardar con fotos pesadas": misma solución
    // aplicada en registro_salida.html — se comprime cada foto antes de
    // guardarla en fotosArray para no exceder los límites del
    // servidor al enviar el reporte.
    // 🆕 Compresión más agresiva (antes 1280px/0.72/700KB) para que las
    // fotos suban más rápido, sobre todo con señal débil en carretera.
    const FOTO_MAX_ANCHO = 1000;
    const FOTO_CALIDAD   = 0.60;
    const FOTO_MAX_CHARS = 400000;

    function comprimirImagen(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('No se pudo leer la imagen ' + file.name));
            reader.onload = (e) => {
                const img = new Image();
                img.onerror = () => reject(new Error('Imagen inválida: ' + file.name));
                img.onload = () => {
                    const escala  = Math.min(1, FOTO_MAX_ANCHO / img.width);
                    const canvas  = document.createElement('canvas');
                    canvas.width  = Math.max(1, Math.round(img.width  * escala));
                    canvas.height = Math.max(1, Math.round(img.height * escala));
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                    let calidad = FOTO_CALIDAD;
                    let dataUrl = canvas.toDataURL('image/jpeg', calidad);
                    let intentos = 0;
                    while (dataUrl.length > FOTO_MAX_CHARS && intentos < 3) {
                        calidad = Math.max(0.30, calidad - 0.15);
                        dataUrl = canvas.toDataURL('image/jpeg', calidad);
                        intentos++;
                    }
                    resolve(dataUrl);
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    async function procesarFotos(input) {
        const archivos = Array.from(input.files).slice(0, 4 - fotosArray.length);
        if (archivos.length === 0) return;

        document.getElementById('upload-text').innerText = '⏳ Procesando fotos...';

        for (const f of archivos) {
            try {
                const comprimida = await comprimirImagen(f);
                if (comprimida.length > FOTO_MAX_CHARS) {
                    alert('⚠️ La foto "' + f.name + '" sigue siendo muy pesada incluso después de comprimirla. Prueba con otra foto.');
                    continue;
                }
                fotosArray.push(comprimida);
            } catch (err) {
                console.error('Error comprimiendo foto:', err);
                alert('❌ No se pudo procesar la foto "' + f.name + '".');
            }
        }
        renderGaleria();
        input.value = '';
    }

    function renderGaleria() {
        document.getElementById('galeria').innerHTML = fotosArray.map((img, i) =>
            '<div class="thumb-wrap"><img src="' + img + '"><button class="btn-del" onclick="eliminarFoto(' + i + ')">×</button></div>'
        ).join('');
        document.getElementById('upload-text').innerText = fotosArray.length + ' de 4 fotos cargadas';
    }

    function eliminarFoto(i) { fotosArray.splice(i, 1); renderGaleria(); }

    async function guardarAveria() {
        const btn      = document.getElementById('btn-envio');
        const v_select = document.getElementById('vehiculo').value;
        const falla    = document.getElementById('tipo_falla').value;

        if (!v_select || !falla) { alert("Por favor selecciona el Vehículo y el Tipo de Falla"); return; }

        const partes  = v_select.split('|');
        const placa   = partes[0];
        const nombreV = partes[1] || 'Vehículo';

        btn.disabled = true;
        btn.innerHTML = '<span>⏳</span> ENVIANDO...';

        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');

        const datos = {
            reportado_por:        sesion.nombre,
            regional:             document.getElementById('regional').value,
            placa_vehiculo:       placa,
            tipo_vehiculo:        nombreV,
            tipo_falla:           falla,
            descripcion_sintomas: document.getElementById('sintomas').value,
            observaciones:        document.getElementById('observaciones').value,
            imagen1: fotosArray[0] || "",
            imagen2: fotosArray[1] || "",
            imagen3: fotosArray[2] || "",
            imagen4: fotosArray[3] || ""
        };

        try {
            // DB.guardarAveria() ya hace internamente:
            //   1. Insert en Averias
            //   2. Update carroza → 'En Taller'
            //   3. Insert en mantenimientos con estado_orden 'pendiente'
            const res = await DB.guardarAveria(datos);
            if (!res.ok) throw new Error(res.error?.message || res.error || 'Error desconocido');

            btn.innerHTML = '<span>✅</span> AVERÍA REGISTRADA';
            btn.style.background = "#16a34a";
            document.getElementById('orden-banner').style.display = 'block';

            setTimeout(() => irAtras(), 2500);

        } catch(e) {
            alert("Error: " + e.message);
            btn.disabled = false;
            btn.innerHTML = '<span>🚨</span> ENVIAR AVERÍA AL SISTEMA';
        }
    }

    function enviarWhatsAppAveria() {
        const v_select = document.getElementById('vehiculo').value;
        if (!v_select) return alert("Seleccione vehículo antes de enviar WhatsApp");
        const partes = v_select.split('|');
        const placa = partes[0], nombreV = partes[1] || '';
        const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
        const hora = new Date().getHours();
        const saludo = hora < 12 ? "Buenos días ☀️" : hora < 18 ? "Buenas tardes 🌤️" : "Buenas noches 🌙";
        const msj = saludo + "\n\n" +
            "*⚠️ REPORTE DE AVERÍA J.R.*\n\n" +
            "🚗 *Vehículo:* " + placa + " — " + nombreV + "\n" +
            "🔴 *Falla:* " + document.getElementById('tipo_falla').value + "\n" +
            "📍 *Regional:* " + document.getElementById('regional').value + "\n" +
            "👤 *Reportado por:* " + sesion.nombre + "\n" +
            "📝 *Síntomas:* " + (document.getElementById('sintomas').value || '---') + "\n" +
            "💬 *Obs:* " + (document.getElementById('observaciones').value || '---') + "\n\n" +
            "⚙️ _Orden de taller creada automáticamente en el sistema._";
        window.open("https://wa.me/?text=" + encodeURIComponent(msj), '_blank');
    }
