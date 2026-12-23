// Cocina: recetario personal. Vistas por hash:
//   #/            inicio: búsqueda, categorías, últimas cocinadas y rejilla
//   #/receta/ID   ficha
//   #/nueva       alta
//   #/editar/ID   edición
//   #/ajustes     Google Drive, importar y exportar
const CATEGORIAS = { plato: { nombre: 'Plato', plural: 'Platos', emoji: '🍲' }, postre: { nombre: 'Postre', plural: 'Postres', emoji: '🍰' }, masa: { nombre: 'Masa', plural: 'Masas', emoji: '🥖' } };
const vista = document.getElementById('vista');
let urlsFotos = [];
let filtro = { texto: '', categoria: '' };
let wakeLock = null;

const ICONOS = {
  buscar: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  atras: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
  cerrar: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  editar: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  sol: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  nube: '<svg viewBox="0 0 24 24"><path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4 12a4 4 0 0 0 2 7z"/></svg>',
  camara: '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
};

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (s) => normal(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'receta';
const hoy = () => new Date().toISOString().slice(0, 10);
const fecha = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const cat = (r) => CATEGORIAS[r.categoria] || CATEGORIAS.plato;
const claseCat = (r) => (CATEGORIAS[r.categoria] ? r.categoria : 'plato');
const ultimaVez = (r) => (r.cocinada || []).slice(-1)[0] || '';

function haceCuanto(iso) {
  const dias = Math.round((new Date(hoy()) - new Date(iso)) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  if (dias < 30) return `hace ${Math.round(dias / 7)} sem.`;
  return fecha(iso);
}
function saludo() {
  const h = new Date().getHours();
  return h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
}

function aviso(texto, ms = 2600) {
  const el = document.getElementById('aviso');
  el.textContent = texto; el.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { el.hidden = true; }, ms);
}
function liberarFotos() { urlsFotos.forEach(URL.revokeObjectURL); urlsFotos = []; }
async function urlFoto(id) {
  const b = await DB.foto(id);
  if (!b) return null;
  const u = URL.createObjectURL(b); urlsFotos.push(u); return u;
}
async function visibles() { return (await DB.todas()).filter((r) => !r.borrada); }

// Reduce la foto a 1280 px de lado como máximo y la guarda en JPEG.
async function comprimir(archivo) {
  const bmp = await createImageBitmap(archivo);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

// ---------- encuadre de la foto ----------
// La foto se guarda entera; r.encuadre solo dice qué parte se ve al recortarla:
// x, y en % (como object-position) y zoom desde 1. Sin encuadre, queda centrada.
const ZOOM_MAX = 3;
const entre = (n, min, max) => Math.min(max, Math.max(min, n));
function leerEncuadre(e) {
  const num = (v, def) => (Number.isFinite(v) ? v : def);
  const { x, y, zoom } = e || {};
  return { x: entre(num(x, 50), 0, 100), y: entre(num(y, 50), 0, 100), zoom: entre(num(zoom, 1), 1, ZOOM_MAX) };
}
function estiloEncuadre(e) {
  const { x, y, zoom } = leerEncuadre(e);
  return `object-position:${x}% ${y}%;transform-origin:${x}% ${y}%;transform:scale(${zoom})`;
}
// Permite arrastrar la foto dentro de su marco (o moverla con las flechas). Modifica `enc`.
function activarEncuadre(marco, img, enc) {
  const pintar = () => { img.style.cssText = estiloEncuadre(enc); };
  const mover = (dx, dy) => {
    if (!img.naturalWidth) return;
    const k = Math.max(marco.clientWidth / img.naturalWidth, marco.clientHeight / img.naturalHeight) * enc.zoom;
    const sobraX = img.naturalWidth * k - marco.clientWidth, sobraY = img.naturalHeight * k - marco.clientHeight;
    if (sobraX > 1) enc.x = entre(enc.x - (dx / sobraX) * 100, 0, 100);
    if (sobraY > 1) enc.y = entre(enc.y - (dy / sobraY) * 100, 0, 100);
    pintar();
  };
  let ultimo = null;
  marco.addEventListener('pointerdown', (e) => {
    if (ultimo || e.button !== 0) return;
    ultimo = { id: e.pointerId, x: e.clientX, y: e.clientY };
    marco.setPointerCapture(e.pointerId);
  });
  marco.addEventListener('pointermove', (e) => {
    if (!ultimo || e.pointerId !== ultimo.id) return;
    mover(e.clientX - ultimo.x, e.clientY - ultimo.y);
    ultimo.x = e.clientX; ultimo.y = e.clientY;
  });
  const soltar = (e) => { if (ultimo && e.pointerId === ultimo.id) ultimo = null; };
  marco.addEventListener('pointerup', soltar);
  marco.addEventListener('pointercancel', soltar);
  marco.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!d) return;
    e.preventDefault(); mover(...d);
  });
  pintar();
  return pintar;
}

// ---------- estado de Drive ----------
let textoSync = '';
async function pintarEstado(texto) {
  if (texto) textoSync = texto;
  else if (!Drive.configurado()) textoSync = 'En este móvil';
  else {
    const pendientes = (await DB.todas()).filter((r) => r.sucia || r.borrada || !r.driveId).length;
    if (!Drive.conectado()) textoSync = pendientes ? `${pendientes} sin subir` : 'Sin conectar';
    else textoSync = !navigator.onLine ? 'Sin conexión' : pendientes ? `${pendientes} pendientes` : 'Al día';
  }
  const el = document.getElementById('estado-sync');
  if (el) {
    el.querySelector('span').textContent = textoSync;
    el.classList.toggle('ok', textoSync === 'Al día');
  }
}

async function sincronizar({ silencioso = false } = {}) {
  if (!Drive.configurado()) { if (!silencioso) aviso('Configura Google Drive en Ajustes'); return; }
  if (!navigator.onLine) { if (!silencioso) aviso('Sin conexión: se subirá cuando vuelva'); return pintarEstado(); }
  try {
    if (!Drive.conectado()) {
      if (silencioso) return pintarEstado();
      await Drive.conectar();
    }
    const r = await Drive.sincronizar((t) => pintarEstado(t.replace(/…$/, '…')));
    if (!silencioso) aviso(`Drive al día · ${r.subidas} subidas, ${r.bajadas} descargadas`);
    if (r.bajadas || r.borradas) router();
  } catch (e) {
    console.error(e);
    if (!silencioso || !e.reconectar) aviso(e.message, 5000);
  }
  pintarEstado();
}

// ---------- piezas ----------
function imagen(r, foto, tamano = '') {
  return foto
    ? `<img src="${foto}" alt="" loading="lazy" style="${estiloEncuadre(r.encuadre)}">`
    : `<span class="emoji ${tamano}" aria-hidden="true">${cat(r).emoji}</span>`;
}
function tarjeta(r, foto) {
  const veces = (r.cocinada || []).length;
  return `<a class="tarjeta" href="#/receta/${encodeURIComponent(r.id)}">
    <div class="img ${foto ? '' : claseCat(r) + ' fondo-cat'}">
      ${imagen(r, foto)}
      <span class="insignia">${cat(r).nombre}</span>
      ${veces ? `<span class="veces">×${veces}</span>` : ''}
    </div>
    <h3>${esc(r.nombre)}</h3>
    <div class="sub">${veces ? `Última vez ${haceCuanto(ultimaVez(r))}` : 'Por estrenar'}</div>
  </a>`;
}

// ---------- vistas ----------
async function vistaLista() {
  const recetas = (await visibles()).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const fotos = new Map();
  await Promise.all(recetas.filter((r) => r.tieneFoto).map(async (r) => fotos.set(r.id, await urlFoto(r.id))));
  const recientes = recetas.filter((r) => (r.cocinada || []).length).sort((a, b) => ultimaVez(b).localeCompare(ultimaVez(a))).slice(0, 8);

  vista.innerHTML = `
    <header class="cabecera">
      <div>
        <p class="saludo">${saludo()}</p>
        <h1 class="titular">¿Qué cocinamos hoy?</h1>
      </div>
      <a href="#/ajustes" class="pastilla-sync" id="estado-sync" title="Google Drive">${ICONOS.nube}<span>${esc(textoSync)}</span></a>
    </header>
    <div class="buscador">${ICONOS.buscar}
      <input type="search" id="q" placeholder="Buscar receta, ingrediente…" value="${esc(filtro.texto)}" aria-label="Buscar" autocomplete="off">
    </div>
    <div class="chips" role="group" aria-label="Categoría">
      <button class="chip" data-cat="" aria-pressed="${!filtro.categoria}">Todas</button>
      ${Object.entries(CATEGORIAS).map(([k, c]) => `<button class="chip" data-cat="${k}" aria-pressed="${filtro.categoria === k}">${c.emoji} ${c.plural}</button>`).join('')}
    </div>
    <section id="recientes"></section>
    <div class="seccion-tit"><h2 id="tit-lista">Todas las recetas</h2><span id="cuenta"></span></div>
    <div class="rejilla" id="lista"></div>`;
  pintarEstado();
  const ul = document.getElementById('lista');
  const secRec = document.getElementById('recientes');

  function pintar() {
    const q = normal(filtro.texto).trim();
    const lista = recetas.filter((r) => (!filtro.categoria || r.categoria === filtro.categoria)
      && (!q || q.split(/\s+/).every((p) => normal([r.nombre, (r.etiquetas || []).join(' '), (r.ingredientes || []).join(' '), r.fuente].join(' ')).includes(p))));
    const mostrarRecientes = !q && !filtro.categoria && recientes.length;
    secRec.innerHTML = mostrarRecientes ? `<div class="seccion-tit"><h2>Cocinadas hace poco</h2></div>
      <div class="carrusel">${recientes.map((r) => tarjeta(r, fotos.get(r.id))).join('')}</div>` : '';
    document.getElementById('tit-lista').textContent = q ? 'Resultados' : filtro.categoria ? CATEGORIAS[filtro.categoria].plural : 'Todas las recetas';
    document.getElementById('cuenta').textContent = recetas.length ? `${lista.length}` : '';
    if (!recetas.length) {
      ul.innerHTML = `<div class="vacio"><span class="grande">🍳</span>Todavía no hay recetas.<div class="acciones" style="justify-content:center"><a class="btn acento" href="#/nueva">Añadir la primera</a><a class="btn" href="#/ajustes">Importar</a></div></div>`;
      return;
    }
    ul.innerHTML = lista.length ? lista.map((r) => tarjeta(r, fotos.get(r.id))).join('')
      : `<div class="vacio"><span class="grande">🔍</span>Nada coincide con «${esc(filtro.texto)}».</div>`;
  }
  pintar();
  document.getElementById('q').addEventListener('input', (e) => { filtro.texto = e.target.value; pintar(); });
  vista.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    filtro.categoria = b.dataset.cat;
    vista.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintar();
  }));
}

async function vistaReceta(id) {
  const r = await DB.obtener(id);
  if (!r || r.borrada) { vista.innerHTML = '<div class="vacio"><span class="grande">🤷</span>Esta receta no existe.<div class="acciones" style="justify-content:center"><a class="btn" href="#/">Volver</a></div></div>'; return; }
  const c = cat(r);
  const foto = r.tieneFoto ? await urlFoto(r.id) : null;
  const cocinada = r.cocinada || [];
  const ing = r.ingredientes || [], pasos = r.pasos || [];
  const nIng = ing.filter((l) => !l.startsWith('## ')).length;
  const nPasos = pasos.filter((l) => !l.startsWith('## ')).length;
  const yaHoy = cocinada.includes(hoy());

  vista.innerHTML = `<article>
    <div class="heroe ${foto ? '' : claseCat(r) + ' fondo-cat'}">
      ${imagen(r, foto)}
      <div class="flotantes">
        <a class="redondo" href="#/" aria-label="Volver">${ICONOS.atras}</a>
        <a class="redondo" href="#/editar/${encodeURIComponent(r.id)}" aria-label="Editar">${ICONOS.editar}</a>
      </div>
    </div>
    <div class="hoja">
      <span class="categoria">${c.emoji} ${c.nombre}${r.raciones ? ' · ' + esc(r.raciones) : ''}</span>
      <h1>${esc(r.nombre)}</h1>
      ${r.fuente ? `<p class="fuente">De ${esc(r.fuente)}</p>` : ''}
      ${foto && r.fotoCredito ? `<p class="credito">Foto: ${esc(r.fotoCredito.autor)} · ${r.fotoCredito.pagina && /^https:\/\//.test(r.fotoCredito.pagina) ? `<a href="${esc(r.fotoCredito.pagina)}" target="_blank" rel="noopener">${esc(r.fotoCredito.licencia)}, ${esc(r.fotoCredito.fuente || '')}</a>` : esc(r.fotoCredito.licencia)}. Foto de referencia, no de tu plato.</p>` : ''}
      <div class="stats">
        <div class="stat"><b>${nIng}</b><span>ingredientes</span></div>
        <div class="stat"><b>${nPasos}</b><span>pasos</span></div>
        <div class="stat"><b>${cocinada.length}</b><span>${cocinada.length === 1 ? 'vez' : 'veces'}</span></div>
      </div>
      ${(r.etiquetas || []).length ? `<div class="etiquetas">${r.etiquetas.map((t) => `<span class="etq">#${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="segmentos" role="tablist">
        <button role="tab" data-p="ing" aria-selected="true">Ingredientes</button>
        <button role="tab" data-p="pasos" aria-selected="false">Preparación</button>
        <button role="tab" data-p="mas" aria-selected="false">Notas</button>
      </div>
      <section data-panel="ing">
        <ul class="ingredientes">${ing.map((l) => l.startsWith('## ')
          ? `<li class="grupo">${esc(l.slice(3))}</li>`
          : `<li><label><input type="checkbox"><span>${esc(l)}</span></label></li>`).join('')}</ul>
      </section>
      <section data-panel="pasos" hidden>
        <ol class="pasos">${pasos.map((l) => l.startsWith('## ')
          ? `<li class="grupo">${esc(l.slice(3))}</li>`
          : `<li class="paso">${esc(l)}</li>`).join('')}</ol>
        <p class="sub" style="text-align:center;margin-top:12px">Toca un paso para marcarlo como hecho</p>
      </section>
      <section data-panel="mas" hidden>
        ${r.notas ? `<div class="notas">${esc(r.notas)}</div>` : '<p class="sub">Sin notas. Puedes añadirlas al editar la receta.</p>'}
        <div class="historial"><h3>Historial</h3>
          <div class="sub">${cocinada.length ? cocinada.slice().reverse().map(fecha).join(' · ') : 'Todavía no la has cocinado.'}</div>
        </div>
        <div class="acciones" style="margin-top:24px"><button class="btn peligro" id="borrar">Borrar receta</button></div>
      </section>
    </div>
    <div class="barra-accion">
      ${'wakeLock' in navigator ? `<button class="btn icono" id="pantalla" aria-pressed="${!!wakeLock}" aria-label="Mantener la pantalla encendida" title="Mantener la pantalla encendida">${ICONOS.sol}</button>` : ''}
      <button class="btn prim" id="cocinada" ${yaHoy ? 'disabled' : ''}>${ICONOS.check} ${yaHoy ? 'Cocinada hoy' : 'La he cocinado hoy'}</button>
    </div>
  </article>`;

  vista.querySelectorAll('.segmentos button').forEach((b) => b.addEventListener('click', () => {
    vista.querySelectorAll('.segmentos button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    vista.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.p; });
  }));
  vista.querySelectorAll('.paso').forEach((li) => li.addEventListener('click', () => li.classList.toggle('hecho')));
  document.getElementById('cocinada').addEventListener('click', async () => {
    if ((r.cocinada || []).includes(hoy())) return;
    r.cocinada = [...(r.cocinada || []), hoy()];
    await guardarCambios(r);
    aviso('¡Apuntado! 👩‍🍳');
    vistaReceta(id);
  });
  document.getElementById('borrar').addEventListener('click', async () => {
    if (!confirm(`¿Borrar «${r.nombre}»? También se borrará de Google Drive.`)) return;
    r.borrada = true; r.actualizado = new Date().toISOString();
    await DB.guardar(r);
    location.hash = '#/';
    sincronizar({ silencioso: true });
  });
  const bp = document.getElementById('pantalla');
  if (bp) bp.addEventListener('click', async () => {
    try {
      if (wakeLock) { await wakeLock.release(); wakeLock = null; bp.setAttribute('aria-pressed', 'false'); aviso('La pantalla ya puede apagarse'); return; }
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; bp.setAttribute('aria-pressed', 'false'); });
      bp.setAttribute('aria-pressed', 'true');
      aviso('La pantalla se mantendrá encendida');
    } catch (e) { aviso('No se pudo mantener la pantalla encendida'); }
  });
}

async function guardarCambios(r) {
  r.actualizado = new Date().toISOString();
  r.sucia = true;
  await DB.guardar(r);
  pintarEstado();
  sincronizar({ silencioso: true });
}

async function vistaEditar(id) {
  const existente = id ? await DB.obtener(id) : null;
  if (id && !existente) { vista.innerHTML = '<div class="vacio">Esta receta no existe.</div>'; return; }
  const r = existente || { nombre: '', categoria: 'plato', etiquetas: [], ingredientes: [], pasos: [], notas: '', raciones: '', fuente: '', cocinada: [] };
  const foto = r.tieneFoto ? await urlFoto(r.id) : null;
  let nuevaFoto; // undefined: sin cambios; null: quitar; Blob: nueva
  const volver = id ? '#/receta/' + encodeURIComponent(id) : '#/';
  let encuadre = leerEncuadre(r.encuadre);
  vista.innerHTML = `<form class="editar" novalidate>
    <div class="barra-form">
      <a class="redondo" href="${volver}" aria-label="Cancelar">${ICONOS.cerrar}</a>
      <h1>${id ? 'Editar receta' : 'Nueva receta'}</h1>
      <button class="btn acento" type="submit">Guardar</button>
    </div>
    <div id="zona-foto"></div>
    <input type="file" id="f-foto" accept="image/*" hidden>
    <label class="etq-campo" for="f-nombre">Nombre</label>
    <input type="text" class="nombre" id="f-nombre" required value="${esc(r.nombre)}" placeholder="Tarta de queso">
    <label class="etq-campo">Categoría</label>
    <div class="cats">${Object.entries(CATEGORIAS).map(([k, c]) => `<label><input type="radio" name="cat" value="${k}" ${r.categoria === k ? 'checked' : ''}><span><i>${c.emoji}</i>${c.nombre}</span></label>`).join('')}</div>
    <div class="fila">
      <div><label class="etq-campo" for="f-rac">Raciones</label><input type="text" id="f-rac" value="${esc(r.raciones)}" placeholder="4 personas"></div>
      <div><label class="etq-campo" for="f-fuente">Fuente</label><input type="text" id="f-fuente" value="${esc(r.fuente)}" placeholder="Libro, web…"></div>
    </div>
    <label class="etq-campo" for="f-etq">Etiquetas <span class="ayuda">separadas por comas</span></label>
    <input type="text" id="f-etq" value="${esc((r.etiquetas || []).join(', '))}" placeholder="pan, masa madre">
    <label class="etq-campo" for="f-ing">Ingredientes <span class="ayuda">uno por línea · «## Título» para una sección</span></label>
    <textarea id="f-ing" placeholder="500 g de harina&#10;300 g de agua">${esc((r.ingredientes || []).join('\n'))}</textarea>
    <label class="etq-campo" for="f-pasos">Preparación <span class="ayuda">un paso por línea</span></label>
    <textarea id="f-pasos" style="min-height:220px" placeholder="Mezclar la harina y el agua…">${esc((r.pasos || []).join('\n'))}</textarea>
    <label class="etq-campo" for="f-notas">Notas</label>
    <textarea id="f-notas" style="min-height:90px" placeholder="Trucos, cambios, con qué servirla…">${esc(r.notas)}</textarea>
  </form>`;
  const $ = (s) => vista.querySelector(s);
  function pintarFoto(url) {
    if (!url) {
      $('#zona-foto').innerHTML = `<label class="selector-foto" for="f-foto"><div class="vacia">${ICONOS.camara}Añadir foto</div></label>`;
      return;
    }
    $('#zona-foto').innerHTML = `
      <div class="selector-foto encuadrar" id="marco" tabindex="0" role="group" aria-label="Encuadre de la foto: arrastra o usa las flechas para moverla">
        <img src="${url}" alt="" draggable="false"><span class="cambiar">Arrastra para centrar</span>
      </div>
      <label class="zoom-foto"><span>Zoom</span><input type="range" id="f-zoom" min="1" max="${ZOOM_MAX}" step="0.05" value="${encuadre.zoom}"></label>
      <div class="acciones acciones-foto">
        <label class="btn" for="f-foto">Cambiar foto</label>
        <button type="button" class="btn peligro" id="quitar-foto">Quitar foto</button>
      </div>`;
    const repintar = activarEncuadre($('#marco'), $('#marco img'), encuadre);
    $('#f-zoom').addEventListener('input', (e) => { encuadre.zoom = Number(e.target.value); repintar(); });
    $('#quitar-foto').addEventListener('click', () => { nuevaFoto = null; $('#f-foto').value = ''; pintarFoto(null); });
  }
  pintarFoto(foto);
  $('#f-foto').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      nuevaFoto = await comprimir(f);
      const u = URL.createObjectURL(nuevaFoto); urlsFotos.push(u);
      encuadre = leerEncuadre(null);
      pintarFoto(u);
    } catch (_) { aviso('No se pudo leer la foto'); }
  });

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#f-nombre').value.trim();
    if (!nombre) { aviso('Ponle un nombre a la receta'); $('#f-nombre').focus(); return; }
    const lineas = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!existente) {
      let base = slug(nombre), nid = base, n = 2;
      while (await DB.obtener(nid)) nid = `${base}-${n++}`;
      r.id = nid; r.creado = new Date().toISOString();
    }
    Object.assign(r, {
      nombre, categoria: (vista.querySelector('input[name=cat]:checked') || {}).value || 'plato',
      raciones: $('#f-rac').value.trim(), fuente: $('#f-fuente').value.trim(),
      etiquetas: $('#f-etq').value.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean),
      ingredientes: lineas($('#f-ing').value), pasos: lineas($('#f-pasos').value), notas: $('#f-notas').value.trim(),
    });
    if (nuevaFoto) { await DB.guardarFoto(r.id, nuevaFoto); r.tieneFoto = true; r.fotoSucia = true; r.fotoCredito = null; r.fotoUrl = null; }
    if (nuevaFoto === null) { await DB.quitarFoto(r.id); r.tieneFoto = false; r.fotoSucia = true; r.fotoCredito = null; r.fotoUrl = null; }
    r.encuadre = r.tieneFoto ? encuadre : null;
    await guardarCambios(r);
    aviso('Receta guardada');
    location.hash = '#/receta/' + encodeURIComponent(r.id);
  });
}

async function vistaAjustes() {
  const ultima = await DB.meta('ultimaSync');
  const total = (await visibles()).length;
  vista.innerHTML = `<header class="cabecera"><div><p class="saludo">${total} recetas</p><h1 class="titular">Ajustes</h1></div></header>
    <section class="grupo-ajustes">
      <h2>Google Drive</h2>
      ${Drive.configurado()
        ? `<p class="sub">${Drive.conectado() ? 'Conectado.' : 'No conectado ahora mismo.'} Tus recetas se guardan en la carpeta <b>Cocina</b> de tu Drive.
           ${ultima ? `<br>Última sincronización: ${new Date(ultima).toLocaleString('es-ES')}` : ''}</p>
           <div class="acciones">
             <button class="btn prim" id="sync">${Drive.conectado() ? 'Sincronizar ahora' : 'Conectar con Google Drive'}</button>
             ${Drive.conectado() ? '<button class="btn" id="salir">Desconectar</button>' : ''}
           </div>`
        : '<p class="sub">Falta el ID de cliente de Google. Mientras tanto, las recetas se guardan solo en este móvil.</p>'}
      <details ${Drive.configurado() ? '' : 'open'}>
        <summary class="sub">ID de cliente OAuth de Google</summary>
        <input type="text" class="campo" id="cid" value="${esc(Drive.clientId())}" placeholder="xxxxx.apps.googleusercontent.com">
        <div class="acciones"><button class="btn" id="guardar-cid">Guardar ID</button></div>
      </details>
    </section>
    <section class="grupo-ajustes">
      <h2>Importar y exportar</h2>
      <p class="sub">Importar un archivo JSON de Cocina añade sus recetas; si ya existe una igual, se actualiza.</p>
      <div class="acciones">
        <label class="btn">Importar JSON<input type="file" id="importar" accept="application/json,.json" hidden></label>
        <button class="btn" id="exportar">Exportar copia</button>
      </div>
    </section>
    <section class="grupo-ajustes">
      <h2>Instalar en el móvil</h2>
      <p class="sub">En Chrome para Android: menú ⋮ → <b>Añadir a pantalla de inicio</b> → <b>Instalar</b>. Funciona sin conexión y sube los cambios a Drive cuando vuelve la red.</p>
      <div class="acciones" id="instalar-caja" hidden><button class="btn acento" id="instalar">Instalar Cocina</button></div>
    </section>`;
  const $ = (s) => vista.querySelector(s);
  if ($('#sync')) $('#sync').addEventListener('click', async () => { await sincronizar(); vistaAjustes(); });
  if ($('#salir')) $('#salir').addEventListener('click', () => { Drive.desconectar(); pintarEstado(); vistaAjustes(); });
  $('#guardar-cid').addEventListener('click', () => {
    const v = $('#cid').value.trim();
    if (v) localStorage.setItem('cocina.clientId', v); else localStorage.removeItem('cocina.clientId');
    aviso('ID guardado'); pintarEstado(); vistaAjustes();
  });
  $('#importar').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await importar(JSON.parse(await f.text()), (t) => aviso(t, 60000));
      aviso(`${r.n} recetas importadas` + (r.fotos ? ` · ${r.fotos} fotos` : '') + (r.fallidas ? ` · ${r.fallidas} fotos sin descargar (¿sin conexión?)` : ''), 5000);
      vistaAjustes(); sincronizar({ silencioso: true });
    }
    catch (err) { aviso('Archivo no válido: ' + err.message, 5000); }
  });
  $('#exportar').addEventListener('click', exportar);
  if (window.eventoInstalar) {
    $('#instalar-caja').hidden = false;
    $('#instalar').addEventListener('click', async () => { window.eventoInstalar.prompt(); window.eventoInstalar = null; });
  }
}

async function importar(datos, alProgresar = () => {}) {
  const lista = Array.isArray(datos) ? datos : datos.recetas;
  if (!Array.isArray(lista)) throw new Error('no contiene recetas');
  let n = 0;
  const conFoto = [];
  for (const x of lista) {
    if (!x || !x.nombre) continue;
    const id = x.id ? slug(x.id) : slug(x.nombre);
    const previa = await DB.obtener(id);
    const r = {
      ...(previa || {}),
      id, nombre: String(x.nombre), categoria: CATEGORIAS[x.categoria] ? x.categoria : 'plato',
      etiquetas: (x.etiquetas || []).map(String), raciones: x.raciones || '', fuente: x.fuente || '',
      ingredientes: (x.ingredientes || []).map(String), pasos: (x.pasos || []).map(String), notas: x.notas || '',
      cocinada: [...new Set([...(previa && previa.cocinada) || [], ...(x.cocinada || [])])].sort(),
      creado: (previa && previa.creado) || x.creado || new Date().toISOString(),
      actualizado: new Date().toISOString(), sucia: true, borrada: false,
    };
    // Foto por enlace (p. ej. Wikimedia Commons): solo si la receta aún no tiene foto propia.
    if (/^https:\/\//.test(x.fotoUrl || '') && !(previa && previa.tieneFoto)) {
      r.fotoUrl = x.fotoUrl;
      r.fotoCredito = x.fotoCredito || null;
      conFoto.push(r);
    }
    await DB.guardar(r);
    n++;
  }
  let i = 0, fallidas = 0;
  for (const r of conFoto) {
    alProgresar(`Descargando fotos ${++i}/${conFoto.length}…`);
    try {
      const resp = await fetch(r.fotoUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error(resp.status);
      await DB.guardarFoto(r.id, await comprimir(await resp.blob()));
      Object.assign(r, { tieneFoto: true, fotoSucia: true });
      await DB.guardar(r);
    } catch (e) { console.warn('Foto no descargada', r.id, e); fallidas++; }
  }
  pintarEstado();
  return { n, fotos: conFoto.length - fallidas, fallidas };
}

async function exportar() {
  const recetas = (await visibles()).map(({ driveId, fotoDriveId, sucia, fotoSucia, borrada, tieneFoto, foto, ...r }) => r);
  const blob = new Blob([JSON.stringify({ app: 'cocina', version: 1, exportado: new Date().toISOString(), recetas }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `cocina-recetas-${hoy()}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- enrutado ----------
async function router() {
  liberarFotos();
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
  const [, ruta, id] = (location.hash || '#/').match(/^#\/([^/]*)\/?(.*)$/) || [];
  const idd = id ? decodeURIComponent(id) : '';
  const tab = ruta === 'ajustes' ? 'ajustes' : ruta ? '' : 'inicio';
  document.body.classList.toggle('sin-tabbar', !tab);
  document.querySelectorAll('#tabbar [data-tab]').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (ruta === 'receta') await vistaReceta(idd);
  else if (ruta === 'editar') await vistaEditar(idd);
  else if (ruta === 'nueva') await vistaEditar(null);
  else if (ruta === 'ajustes') await vistaAjustes();
  else await vistaLista();
  if (ruta) window.scrollTo(0, 0);
}

window.addEventListener('hashchange', router);
window.addEventListener('online', () => sincronizar({ silencioso: true }));
window.addEventListener('offline', () => pintarEstado());
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.eventoInstalar = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

router();
sincronizar({ silencioso: true });
