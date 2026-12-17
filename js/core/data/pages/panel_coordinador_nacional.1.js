/* J.R. Carrozas — lógica de panel_coordinador_nacional.html (extraída del HTML sin cambios) */
// Rol permitido para este panel. Solo el coordinador nacional puede
// entrar aquí — el valor debe coincidir tal cual con el campo "rol"
// de la hoja "usuarios" (comparación sin distinguir mayúsculas/tildes
// ni espacios extra, para tolerar variaciones menores de captura).
const ROL_PERMITIDO_PANEL = 'coordinador nacional';
function normRolLocal(s){
    return String(s || '').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}

(function verificarAccesoPanel(){
    const sesionRaw = localStorage.getItem('usuario_sesion');
    if (!sesionRaw) {
        window.location.replace('../index.html');
        return;
    }
    let sesion;
    try {
        sesion = JSON.parse(sesionRaw);
    } catch(e) {
        localStorage.removeItem('usuario_sesion');
        window.location.replace('../index.html');
        return;
    }
    // 🔒 Restricción de rol: solo coordinador nacional entra a este panel.
    // Otros roles (conductor, coordinador regional, etc.) son redirigidos
    // a index.html, igual que si no tuvieran sesión.
    if (normRolLocal(sesion.rol) !== normRolLocal(ROL_PERMITIDO_PANEL)) {
        window.location.replace('../index.html');
    }
})();

(function bloquearBotonAtras(){
    history.pushState(null, '', location.href);
    window.addEventListener('popstate', function(){
        history.pushState(null, '', location.href);
    });
})();
