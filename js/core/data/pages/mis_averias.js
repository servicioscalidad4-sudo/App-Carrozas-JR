/* J.R. Carrozas — lógica de mis_averias.html (extraída del HTML sin cambios) */
// CORRECCIÓN: clave unificada 'usuario_sesion'
const sesion = JSON.parse(localStorage.getItem('usuario_sesion') || '{}');

async function cargarAverias() {
    const lista = document.getElementById('lista-averias');

    if (!sesion || !sesion.nombre) {
        window.location.href = '../index.html';
        return;
    }

    try {
        const { data, error } = await DB.query
            .from('Averias')
            .select('*')
            .ilike('reportado_por', `%${sesion.nombre}%`)
            .order('created_at', { ascending: false });

        if (error) throw error;

        if (!data || data.length === 0) {
            lista.innerHTML = `
                <div class="loader">
                    <p>📭 No tienes reportes registrados.</p>
                    <small>Los reportes que envíes aparecerán aquí.</small>
                </div>`;
            return;
        }

        lista.innerHTML = data.map(av => {
            const fechaFormateada = av.created_at 
                ? new Date(av.created_at).toLocaleDateString('es-CO') + ' ' + 
                  new Date(av.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
                : 'Fecha pendiente';

            return `
                <div class="card-averia">
                    <div class="info-row">
                        <span class="placa">🚗 ${av.placa_vehiculo || '---'}</span>
                        <span class="fecha">${fechaFormateada}</span>
                    </div>
                    <div class="falla">⚠️ ${av.tipo_falla || '---'}</div>
                    <div class="descripcion">
                        <strong>Síntomas:</strong><br>
                        ${av.descripcion_sintomas || 'Sin descripción detallada.'}
                    </div>
                    ${av.regional ? `<span class="regional-tag">${av.regional}</span>` : ''}
                    <button class="btn-wa" onclick='reenviarWhatsApp(${JSON.stringify(av).replace(/'/g,"&#39;")})'>
                        📱 REENVIAR POR WHATSAPP
                    </button>
                </div>`;
        }).join('');

    } catch (err) {
        console.error("Error al cargar:", err);
        lista.innerHTML = `<div class="loader" style="color:red;">❌ No se pudieron cargar tus reportes.<br><small>${err.message}</small></div>`;
    }
}

function reenviarWhatsApp(av) {
    const msj = `*🚨 REPORTE DE AVERÍA J.R.*\n\n` +
        `🚗 *Vehículo:* ${av.placa_vehiculo}\n` +
        `*Falla:* ${av.tipo_falla}\n` +
        `*Regional:* ${av.regional || '---'}\n` +
        `*Reportado por:* ${sesion.nombre}\n` +
        `📝 *Síntomas:* ${av.descripcion_sintomas || '---'}\n\n` +
        `_Historial de App J.R._`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msj)}`, '_blank');
}

window.onload = cargarAverias;
