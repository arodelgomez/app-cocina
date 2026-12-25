# Cocina: recetario personal (PWA)

App web instalable en Android. HTML, CSS y JavaScript sin dependencias ni compilación:
se publica tal cual con GitHub Pages en https://arodelgomez.github.io/app-cocina/

Este repositorio es público y contiene solo la app. Las recetas y las fotos se guardan en
el móvil y en tu Google Drive: no subas aquí los JSON de recetas.

## Publicar (una vez)
Settings → Pages → Source: **Deploy from a branch** → rama `main`, carpeta `/ (root)` → Save.
Después, cada cambio que llegue a `main` se publica solo. Al cambiar archivos de la app,
sube el número de `VERSION` en `sw.js` para que los móviles descarguen la versión nueva.

## Archivos
- `index.html`, `styles.css`, `app.js`: interfaz (lista, búsqueda, detalle, alta/edición, ajustes).
- `tema.js`: color de acento y modo claro u oscuro (paletas del sistema «Estilo de mis apps»).
- `iconos.js`: iconos de Material Symbols (Google, licencia Apache 2.0).
- `db.js`: copia local en IndexedDB (funciona sin conexión).
- `drive.js`: sincronización con Google Drive (permiso `drive.file`).
- `sw.js`: service worker que guarda la app en caché para uso offline.
- `fuentes/`: Google Sans, incluida para que también funcione sin conexión.
- `manifest.webmanifest`, `icons/`: instalación en la pantalla de inicio.
- `config.js`: ID de cliente OAuth (opcional; también se puede poner en Ajustes).

## En Google Drive
```
Cocina/
  <receta>.json      una receta por archivo
  indice.json        resumen de todas
  fotos/<receta>.jpg
```

## Configurar Google Cloud (una vez)
1. https://console.cloud.google.com → crear un proyecto (p. ej. "Cocina").
2. APIs y servicios → Biblioteca → activar **Google Drive API**.
3. Google Auth Platform (pantalla de consentimiento): tipo **Externo**, nombre "Cocina",
   tu correo de soporte. En Público, añade tu cuenta como **usuario de prueba**.
4. Clientes → Crear cliente → **Aplicación web**. En "Orígenes de JavaScript autorizados"
   pon `https://arodelgomez.github.io` (solo el dominio, sin `/app-cocina` ni barra final).
5. Copia el ID de cliente (`….apps.googleusercontent.com`) y pégalo en la app: Ajustes →
   ID de cliente OAuth → Guardar ID → Conectar con Google Drive.

## Formato de receta
```json
{ "id": "pan-pita", "nombre": "Pan pita", "categoria": "masa",
  "etiquetas": ["pan"], "raciones": "", "fuente": "",
  "ingredientes": ["## Sección opcional", "1 kg de harina"],
  "pasos": ["Mezclar…"], "notas": "", "cocinada": ["2026-12-13"] }
```

Si la foto se ha recolocado al editar, la receta guarda además
`"encuadre": { "x": 50, "y": 40, "zoom": 1.3 }` (`x`, `y` en %). La foto original no se recorta.
