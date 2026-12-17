/* J.R. Carrozas — lógica de panel_automotor.html (extraída del HTML sin cambios) */
(function verificarAccesoPanel(){
    const sesionRaw = localStorage.getItem('usuario_sesion');
    if (!sesionRaw) {
        window.location.replace('../index.html');
        return;
    }
    try {
        JSON.parse(sesionRaw);
    } catch(e) {
        localStorage.removeItem('usuario_sesion');
        window.location.replace('../index.html');
    }
})();

(function bloquearBotonAtras(){
    history.pushState(null, '', location.href);
    window.addEventListener('popstate', function(){
        history.pushState(null, '', location.href);
    });
})();
