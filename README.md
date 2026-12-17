# App Carrozas J.R. — Jardines del Renacer

Aplicación web (PWA) para el control de carrozas: salidas/traslados, llegadas, checklist de salida, tanqueo,
inspección vehicular, averías, mantenimiento y solicitudes de apoyo.

**Edición MySQL.** Se comunica únicamente con la API PHP + MySQL de la empresa y no depende de ningún otro servicio de datos.

## Estructura del proyecto
```
/
├── index.html            Inicio de sesión (punto de entrada)
├── manifest.json         Configuración de la app instalable (PWA)
├── sw.js                 Service Worker (modo offline / actualización)
├── README.md
├── paginas/              Pantallas de la aplicación (panel, registro de salida/llegada, checklist, tanqueo, etc.)
└── assets/
    ├── css/pages/        Estilos de cada pantalla
    ├── img/              Logo e íconos
    └── js/
        ├── core/         config.js (API_URL), db.js (cargador), push-subscribe.js, config-aplicar.js
        ├── data/         db_mysql.js (conector con la API: sesión, lecturas, escrituras, imágenes)
        └── pages/        Lógica de cada pantalla
```

## Configuración
Único dato a editar: `assets/js/core/config.js` → `API_URL` (dirección del `index.php` de la API de la empresa).

## Publicar en GitHub Pages
1. Editar `API_URL`.
2. Subir TODO el contenido de esta carpeta al repositorio (Add files → Upload files).
3. En la API, `cors_origins` debe incluir `https://<usuario>.github.io`.
