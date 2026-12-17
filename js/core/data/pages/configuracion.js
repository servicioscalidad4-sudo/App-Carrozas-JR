/* J.R. Carrozas — lógica de configuracion.html (extraída del HTML sin cambios) */
// ── PROTECCIÓN ──
window.onload = async () => {
    const s = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');
    const esAdmin = (s.usuario||'').toLowerCase()==='admin' || (s.rol||'').toLowerCase()==='admin';
    if (!s.nombre || !esAdmin) { window.location.href='../index.html'; return; }
    cargarConfigGuardada();
    cargarUsuarios();
    renderRegionales();
    cargarSistema();
};

// ── NAV ──
function mostrar(id, el) {
    document.querySelectorAll('.seccion').forEach(s => s.classList.remove('activa'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.getElementById('sec-' + id).classList.add('activa');
    el.classList.add('active');
}

// ── TOAST ──
function toast(msg, color) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.style.background = color || '#1e293b';
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2800);
}

// ── APARIENCIA ──
function previewLogo(input) {
    const file = input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        // 🆕 FIX: el logo se comprime antes de guardarlo (igual que las
        // fotos de las demás pantallas) para evitar que una imagen pesada
        // exceda la cuota de localStorage o quede muy lenta de cargar en
        // cada pantalla que la usa (config-aplicar.js la inserta en todos
        // los headers).
        const img = new Image();
        img.onload = () => {
            const maxW   = 400;
            const escala = Math.min(1, maxW / img.width);
            const canvas = document.createElement('canvas');
            canvas.width  = Math.max(1, Math.round(img.width  * escala));
            canvas.height = Math.max(1, Math.round(img.height * escala));
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/png');

            const preview = document.getElementById('logo-preview');
            preview.src = dataUrl; preview.style.display = 'block';
            try {
                localStorage.setItem('jr_logo', dataUrl);
            } catch (err) {
                console.error('No se pudo guardar el logo:', err);
                alert('No se pudo guardar el logo (imagen muy pesada). Prueba con otra imagen.');
            }
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function aplicarTema(p, a, el) {
    document.querySelectorAll('.tema-card').forEach(t => t.classList.remove('sel'));
    el.classList.add('sel');
    document.getElementById('color-primario').value = p;
    document.getElementById('color-acento').value = a;
    actualizarColor();
}

function actualizarColor() {
    const p = document.getElementById('color-primario').value;
    const a = document.getElementById('color-acento').value;
    document.getElementById('hex-primario').style.background = p;
    document.getElementById('hex-primario').textContent = p;
    document.getElementById('hex-acento').style.background = a;
    document.getElementById('hex-acento').textContent = a;
    document.getElementById('preview-bar').style.background = p;
}

function guardarApariencia() {
    const cfg = {
        color_primario:  document.getElementById('color-primario').value,
        color_acento:    document.getElementById('color-acento').value,
        nombre_empresa:  document.getElementById('nombre-empresa').value,
        slogan:          document.getElementById('slogan-empresa').value
    };
    localStorage.setItem('jr_config_apariencia', JSON.stringify(cfg));
    toast('✅ Apariencia guardada — recarga cualquier página para ver los cambios', '#10b981');
}

function cargarConfigGuardada() {
    const cfg = JSON.parse(localStorage.getItem('jr_config_apariencia') || '{}');
    if (cfg.color_primario) { document.getElementById('color-primario').value = cfg.color_primario; }
    if (cfg.color_acento)   { document.getElementById('color-acento').value = cfg.color_acento; }
    if (cfg.nombre_empresa) { document.getElementById('nombre-empresa').value = cfg.nombre_empresa; }
    if (cfg.slogan)         { document.getElementById('slogan-empresa').value = cfg.slogan; }
    const logo = localStorage.getItem('jr_logo');
    if (logo) { const img = document.getElementById('logo-preview'); img.src = logo; img.style.display = 'block'; }
    actualizarColor();
}

// ── USUARIOS ──
let usersData = [];
async function cargarUsuarios() {
    try {
        const { data, error } = await DB.query.from('usuarios').select('*').order('id');
        if (error) throw error;
        usersData = data || [];
        renderUsuarios();
    } catch(e) {
        document.getElementById('lista-usuarios').innerHTML = '<p style="color:red;font-size:13px;padding:10px;">Error: '+e.message+'</p>';
    }
}
function renderUsuarios() {
    document.getElementById('s-total').textContent = usersData.length;
    document.getElementById('s-cond').textContent  = usersData.filter(u=>(u.rol||'conductor')==='conductor').length;
    document.getElementById('s-admin').textContent = usersData.filter(u=>(u.rol||'')==='admin'||(u.usuario||'')==='admin').length;
    const colors = ['#1e3a8a','#7c3aed','#065f46','#9f1239','#0c4a6e','#d97706'];
    document.getElementById('lista-usuarios').innerHTML = usersData.map((u,i) => {
        const rol = u.rol || (u.usuario==='admin'?'admin':'conductor');
        const badge = rol==='admin'?'badge-admin':rol==='coordinador'?'badge-coordinador':'badge-conductor';
        // 🆕 FIX: antes se insertaba JSON.stringify(u) directo dentro de un
        // atributo onclick='...' (comillas simples). Si el nombre de un
        // usuario tenía un apóstrofe (ej. "O'Neill"), esa comilla cerraba
        // el atributo antes de tiempo y rompía el botón "Editar" (y en
        // algunos casos el resto de la fila). Se escapan las comillas
        // simples como entidad HTML (&#39;) — el navegador las decodifica
        // ANTES de interpretar el JS del onclick, así que el JSON llega
        // intacto.
        const uJsonSeguro = JSON.stringify(u).replace(/'/g, '&#39;');
        return '<div class="usuario-row">'+
            '<div style="display:flex;align-items:center;gap:10px;">'+
                '<div class="avatar" style="background:'+colors[i%colors.length]+'">'+((u.nombre||'U')[0].toUpperCase())+'</div>'+
                '<div><div class="u-nombre">'+(u.nombre||'---')+'</div>'+
                '<div class="u-sub">@'+(u.usuario||'---')+' · '+(u.telefono||'Sin tel.')+'</div></div>'+
            '</div>'+
            '<div style="display:flex;align-items:center;gap:6px;">'+
                '<span class="badge '+badge+'">'+rol+'</span>'+
                '<button class="btn-sm btn-edit" onclick=\'abrirModal('+uJsonSeguro+')\'>Editar</button>'+
                '<button class="btn-sm btn-del-u" onclick="eliminarUsuario('+JSON.stringify(u.id)+',\''+encodeURIComponent(u.nombre||'')+'\')">✕</button>'+
            '</div>'+
        '</div>';
    }).join('') || '<p style="text-align:center;color:#94a3b8;padding:20px;font-size:13px;">Sin usuarios</p>';
}
function abrirModal(u) {
    document.getElementById('m-id').value       = u ? u.id : '';
    document.getElementById('modal-titulo').textContent = u ? '✏️ Editar Usuario' : '➕ Nuevo Usuario';
    document.getElementById('m-nombre').value   = u ? (u.nombre||'') : '';
    document.getElementById('m-usuario').value  = u ? (u.usuario||'') : '';
    document.getElementById('m-usuario').disabled = !!u;
    document.getElementById('m-password').value = '';
    document.getElementById('m-password').placeholder = u ? 'Dejar vacío para no cambiarla' : '••••';
    document.getElementById('m-tel').value      = u ? (u.telefono||'') : '';
    document.getElementById('m-rol').value      = u ? (u.rol||'conductor') : 'conductor';
    document.getElementById('modal-bg').classList.add('open');
}
function cerrarModal() {
    document.getElementById('modal-bg').classList.remove('open');
    document.getElementById('m-usuario').disabled = false;
}
async function guardarUsuario() {
    const id = document.getElementById('m-id').value;
    const datos = {
        nombre:   document.getElementById('m-nombre').value.trim(),
        usuario:  document.getElementById('m-usuario').value.trim(),
        password: document.getElementById('m-password').value.trim(),
        telefono: document.getElementById('m-tel').value.trim(),
        rol:      document.getElementById('m-rol').value
    };
    if (!datos.nombre || !datos.usuario || (!id && !datos.password)) { toast('⚠️ Completa los campos obligatorios','#f59e0b'); return; }
    try {
        let res;
        if (id) {
            const cambios = {nombre:datos.nombre,telefono:datos.telefono,rol:datos.rol};
            if (datos.password) cambios.password = datos.password;   // vacío = no cambiarla
            res = await DB.query.from('usuarios').update(cambios).eq('id',id);
        } else {
            // El servidor genera el id del usuario y guarda la contraseña cifrada.
            res = await DB.query.from('usuarios').insert([datos]);
        }
        if (res.error) throw res.error;
        toast('✅ Usuario guardado','#10b981');
        cerrarModal(); cargarUsuarios();
    } catch(e) { toast('❌ '+e.message,'#ef4444'); }
}
async function eliminarUsuario(id, nombre) {
    if (!confirm('¿Eliminar a "'+decodeURIComponent(nombre)+'"?')) return;
    const {error} = await DB.query.from('usuarios').delete().eq('id',id);
    if (error) { toast('❌ '+error.message,'#ef4444'); return; }
    toast('🗑️ Usuario eliminado','#ef4444');
    cargarUsuarios();
}

// ── PERMISOS ──
function guardarPermisos() {
    const p = {
        conductor:   { salidas:document.getElementById('p1').checked, averias:document.getElementById('p2').checked, flota:document.getElementById('p3').checked, historial:document.getElementById('p4').checked },
        coordinador: { traslados:document.getElementById('p5').checked, llegadas:document.getElementById('p6').checked, taller:document.getElementById('p7').checked }
    };
    localStorage.setItem('jr_permisos', JSON.stringify(p));
    toast('✅ Permisos guardados','#10b981');
}

// ── REGIONALES ──
let regionales = JSON.parse(localStorage.getItem('jr_regionales') || '["Pereira","Armenia","Manizales","Cali"]');
function renderRegionales() {
    const div = document.getElementById('lista-regionales');
    if (!regionales.length) { div.innerHTML='<p style="color:#94a3b8;font-size:13px;text-align:center;padding:10px;">Sin regionales</p>'; return; }
    div.innerHTML = regionales.map((r,i) => {
        const nombre = typeof r==='object' ? r.nombre : r;
        const sub    = typeof r==='object' ? ((r.tel||'')+(r.dir?' · '+r.dir:'')) : '';
        return '<div class="usuario-row">'+
            '<div style="display:flex;align-items:center;gap:10px;">'+
                '<div class="avatar" style="background:#0c4a6e;font-size:13px;">📍</div>'+
                '<div><div class="u-nombre">'+nombre+'</div>'+(sub?'<div class="u-sub">'+sub+'</div>':'')+'</div>'+
            '</div>'+
            '<button class="btn-sm btn-del-u" onclick="eliminarRegional('+i+')">✕</button>'+
        '</div>';
    }).join('');
}
function agregarRegional() {
    const ciudad = document.getElementById('r-ciudad').value.trim();
    if (!ciudad) { toast('⚠️ Escribe el nombre de la ciudad','#f59e0b'); return; }
    regionales.push({ nombre:ciudad, tel:document.getElementById('r-tel').value.trim(), dir:document.getElementById('r-dir').value.trim() });
    localStorage.setItem('jr_regionales', JSON.stringify(regionales));
    document.getElementById('r-ciudad').value=''; document.getElementById('r-tel').value=''; document.getElementById('r-dir').value='';
    renderRegionales(); toast('✅ Regional agregada','#10b981');
}
function eliminarRegional(i) {
    if (!confirm('¿Eliminar esta regional?')) return;
    regionales.splice(i,1); localStorage.setItem('jr_regionales', JSON.stringify(regionales));
    renderRegionales(); toast('🗑️ Regional eliminada','#ef4444');
}

// ── SISTEMA ──
function cargarSistema() {
    document.getElementById('wa-coord').value  = localStorage.getItem('jr_wa_coord')  || '';
    document.getElementById('wa-log').value    = localStorage.getItem('jr_wa_log')    || '';
    document.getElementById('km-limite').value = localStorage.getItem('jr_km_limite') || '5000';
}
function guardarSistema() {
    localStorage.setItem('jr_wa_coord',  document.getElementById('wa-coord').value);
    localStorage.setItem('jr_wa_log',    document.getElementById('wa-log').value);
    localStorage.setItem('jr_km_limite', document.getElementById('km-limite').value);
    toast('✅ Configuración guardada','#10b981');
}
// ── SERVIDOR DE DATOS (API + MySQL de la empresa) ──
async function pintarEstadoBackend() {
    const el = document.getElementById('bd-estado');
    if (!el) return;
    const url = window.API_URL || '(no configurada)';
    el.innerHTML = '<b style="color:var(--texto);">API:</b> ' + url + '<br><b style="color:var(--texto);">Base de datos:</b> MySQL';
}
async function probarServidores() {
    toast('⏳ Probando…', '#0ea5e9');
    try {
        const r = await DB.testConexion();
        if (r && r.ok) alert('✅ Servidor responde: ' + (r.mensaje || 'OK'));
        else alert('❌ El servidor no respondió: ' + ((r && (r.error || r.mensaje)) || 'sin respuesta'));
    } catch (e) { alert('❌ El servidor no respondió: ' + e.message); }
}
window.addEventListener('load', () => { try { pintarEstadoBackend(); } catch (e) {} });

function limpiarCache() {
    ['jr_config_apariencia','jr_permisos','jr_regionales','jr_logo','jr_km_limite','jr_wa_coord','jr_wa_log']
        .forEach(k => localStorage.removeItem(k));
    toast('🗑️ Caché limpiado','#64748b');
    setTimeout(() => location.reload(), 1000);
}
