// Cocina: recetario personal. Vistas por hash:
//   #/            todas las recetas: tarjeta principal, estado, búsqueda y lista
//   #/platos, #/postres, #/masas   lo mismo, solo con ese tipo
//   #/receta/ID   ficha
//   #/nueva       alta
//   #/editar/ID   edición
//   #/ajustes     Google Drive, importar y exportar
const CATEGORIAS = {
  plato: { nombre: 'Plato', plural: 'Platos', ruta: 'platos' },
  postre: { nombre: 'Postre', plural: 'Postres', ruta: 'postres' },
  masa: { nombre: 'Masa', plural: 'Masas', ruta: 'masas' },
};
const vista = document.getElementById('vista');
let urlsFotos = [];
let filtro = { texto: '', categoria: '', estado: '' };
let ultimaLista = '#/'; // a dónde vuelven la ficha y el formulario
let wakeLock = null;

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (s) => normal(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'receta';
const hoy = () => new Date().toISOString().slice(0, 10);
const fecha = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const tipo = (r) => (CATEGORIAS[r.categoria] ? r.categoria : 'plato');
const cat = (r) => CATEGORIAS[tipo(r)];
const ultimaVez = (r) => (r.cocinada || []).slice(-1)[0] || '';

function haceCuanto(iso) {
  const dias = Math.round((new Date(hoy()) - new Date(iso)) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  if (dias < 30) return `hace ${Math.round(dias / 7)} sem.`;
  return fecha(iso);
}
// Mensaje temporal. Con `deshacer`, lleva un botón que ejecuta esa función.
function aviso(texto, { ms = 7000, deshacer } = {}) {
  const el = document.getElementById('aviso');
  el.innerHTML = `<span>${esc(texto)}</span>`;
  if (deshacer) {
    const b = document.createElement('button');
    b.textContent = 'Deshacer';
    b.addEventListener('click', () => { el.hidden = true; deshacer(); });
    el.append(b);
  }
  el.hidden = false;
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
  const enlace = document.querySelector('#nav [data-ruta="ajustes"]');
  if (enlace) {
    const pendiente = Drive.configurado() && textoSync !== 'Al día';
    enlace.classList.toggle('pendiente', pendiente);
    if (pendiente) enlace.setAttribute('aria-label', `Ajustes. Google Drive: ${textoSync}`);
    else enlace.removeAttribute('aria-label');
  }
  const cifra = document.getElementById('estado-drive');
  if (cifra) cifra.textContent = textoSync;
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
    if (!silencioso || !e.reconectar) aviso(e.message);
  }
  pintarEstado();
}

// ---------- piezas ----------
function imagen(r, foto) {
  return foto
    ? `<img src="${foto}" alt="" loading="lazy" style="${estiloEncuadre(r.encuadre)}">`
    : ICONOS[tipo(r)];
}
function fila(r, foto) {
  const cuando = (r.cocinada || []).length ? haceCuanto(ultimaVez(r)) : 'por estrenar';
  return `<li><a class="fila" href="#/receta/${encodeURIComponent(r.id)}">
    <span class="mini">${imagen(r, foto)}</span>
    <span class="txt"><b>${esc(r.nombre)}</b><small>${cat(r).nombre} · ${cuando}</small></span>
  </a></li>`;
}
// Título de pantalla, con el acento y el modo claro u oscuro a la derecha.
const cabecera = (titulo) => `<header class="superior">
    <h1>${titulo}</h1>
    <button class="icono" data-tema="acento" aria-label="Color de acento" title="Color de acento">${ICONOS.acento}</button>
    <button class="icono" data-tema="modo" aria-label="Cambiar entre modo claro y oscuro" title="Modo claro u oscuro">${ICONOS.modo}</button>
  </header>`;
vista.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tema]');
  if (!b) return;
  if (b.dataset.tema === 'modo') Tema.cambiarModo(); else elegirAcento();
});

function elegirAcento() {
  const d = document.getElementById('acentos');
  let elegido = Tema.acento();
  d.innerHTML = `<h2 id="acentos-tit">Color de acento</h2>
    <div class="muestras" role="group" aria-labelledby="acentos-tit">
      ${Object.entries(Tema.ACENTOS).map(([k, [nombre]]) => {
        const [claro, oscuro] = Tema.muestra(k);
        return `<button data-acento="${k}" style="--t:light-dark(${claro},${oscuro})"><i>${ICONOS.check}</i>${nombre}</button>`;
      }).join('')}
    </div>
    <div class="ejemplo" aria-hidden="true"><div class="principal">
      <p class="frase">Recetas cocinadas</p><p class="cifra">12 de 26</p><div class="progreso"><i style="width:46%"></i></div>
    </div></div>
    <div class="acciones fin"><button class="btn texto" id="acento-no">Cancelar</button><button class="btn" id="acento-si">Guardar</button></div>`;
  const pintar = () => {
    Tema.tenir(d, elegido);
    d.querySelectorAll('[data-acento]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.acento === elegido)));
  };
  d.querySelectorAll('[data-acento]').forEach((b) => b.addEventListener('click', () => { elegido = b.dataset.acento; pintar(); }));
  d.querySelector('#acento-no').addEventListener('click', () => d.close());
  d.querySelector('#acento-si').addEventListener('click', () => { Tema.ponerAcento(elegido); d.close(); });
  d.onclick = (e) => { if (e.target === d) d.close(); };
  pintar();
  d.showModal();
}

function pintarNav() {
  const destinos = [['', 'Todas', 'todas'], ...Object.entries(CATEGORIAS).map(([k, c]) => [c.ruta, c.plural, k]), ['ajustes', 'Ajustes', 'ajustes']];
  document.getElementById('nav').innerHTML = destinos.map(([ruta, nombre, icono]) =>
    `<a href="#/${ruta}" data-ruta="${ruta}"><span class="ic">${ICONOS[icono]}</span>${nombre}</a>`).join('');
  document.getElementById('mas').innerHTML = ICONOS.mas;
}

// ---------- vistas ----------
const ESTADOS = { '': 'Todas', estrenar: 'Por estrenar', cocinadas: 'Cocinadas' };
const ORDENES = {
  recientes: ['Recientes', (a, b) => ultimaVez(b).localeCompare(ultimaVez(a)) || a.nombre.localeCompare(b.nombre, 'es')],
  nombre: ['Nombre', (a, b) => a.nombre.localeCompare(b.nombre, 'es')],
};
async function vistaLista() {
  const recetas = await visibles();
  const fotos = new Map();
  await Promise.all(recetas.filter((r) => r.tieneFoto).map(async (r) => fotos.set(r.id, await urlFoto(r.id))));
  let orden = ORDENES[localStorage.getItem('cocina.orden')] ? localStorage.getItem('cocina.orden') : 'recientes';
  const hecha = (r) => (r.cocinada || []).length > 0;

  const delTipo = recetas.filter((r) => !filtro.categoria || r.categoria === filtro.categoria);
  const hechas = delTipo.filter(hecha);
  const ultima = hechas.slice().sort(ORDENES.recientes[1])[0];
  const c = CATEGORIAS[filtro.categoria];
  const plural = c ? c.plural : 'Recetas';
  const femenino = !c || filtro.categoria === 'masa';

  vista.innerHTML = `
    ${cabecera(plural)}
    <section class="principal">
      <p class="frase">${plural} ${femenino ? 'cocinadas' : 'cocinados'}</p>
      <p class="cifra">${hechas.length} de ${delTipo.length}</p>
      <div class="progreso" aria-hidden="true"><i style="width:${delTipo.length ? (hechas.length / delTipo.length) * 100 : 0}%"></i></div>
      <p>${ultima ? `Lo último: ${esc(ultima.nombre)}, ${haceCuanto(ultimaVez(ultima))}` : 'Cuando cocines algo, apúntalo en su receta.'}</p>
    </section>
    <div class="segmentos" role="group" aria-label="Estado">
      ${Object.entries(ESTADOS).map(([k, n]) => `<button data-estado="${k}">${ICONOS.check}${n}</button>`).join('')}
    </div>
    <div class="cabecera"><h2 id="cuenta" aria-live="polite"></h2>
      <select id="orden" class="chip" aria-label="Ordenar">${Object.entries(ORDENES).map(([k, [n]]) => `<option value="${k}" ${k === orden ? 'selected' : ''}>${n}</option>`).join('')}</select>
    </div>
    <div class="busca">${ICONOS.buscar}<input type="search" id="q" placeholder="Buscar receta o ingrediente" value="${esc(filtro.texto)}" aria-label="Buscar" autocomplete="off"></div>
    <ul class="lista" id="lista"></ul>`;
  const ul = document.getElementById('lista');

  function pintar() {
    const q = normal(filtro.texto).trim();
    vista.querySelectorAll('[data-estado]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.estado === filtro.estado)));
    const lista = delTipo.filter((r) => (!filtro.estado || hecha(r) === (filtro.estado === 'cocinadas'))
      && (!q || q.split(/\s+/).every((p) => normal([r.nombre, (r.etiquetas || []).join(' '), (r.ingredientes || []).join(' '), r.fuente].join(' ')).includes(p))))
      .sort(ORDENES[orden][1]);
    document.getElementById('cuenta').textContent = lista.length === 1 ? '1 receta' : `${lista.length} recetas`;
    if (lista.length) ul.innerHTML = lista.map((r) => fila(r, fotos.get(r.id))).join('');
    else {
      const [titulo, detalle] = !recetas.length ? ['Todavía no hay recetas', 'Pulsa + para añadir la primera o importa un archivo en Ajustes.']
        : q ? [`Nada coincide con «${esc(filtro.texto.trim())}»`, 'Prueba con otra palabra o con un ingrediente.']
        : !delTipo.length ? [`Todavía no hay ${plural.toLowerCase()}`, 'Pulsa + para añadir la primera receta.']
        : filtro.estado === 'cocinadas' ? ['Aún no has cocinado nada de aquí', 'Al cocinar una receta, ábrela y pulsa «La he cocinado hoy».']
        : ['No queda nada por estrenar', 'Pulsa + para añadir otra receta.'];
      ul.innerHTML = `<li class="vacio"><b>${titulo}</b>${detalle}</li>`;
    }
  }
  pintar();
  document.getElementById('q').addEventListener('input', (e) => { filtro.texto = e.target.value; pintar(); });
  document.getElementById('orden').addEventListener('change', (e) => { orden = e.target.value; localStorage.setItem('cocina.orden', orden); pintar(); });
  vista.querySelectorAll('[data-estado]').forEach((b) => b.addEventListener('click', () => { filtro.estado = b.dataset.estado; pintar(); }));
}

// Separa las líneas en bloques según los títulos «## »: [{ titulo, lineas }]
function bloques(lineas) {
  const res = [];
  for (const l of lineas) {
    if (l.startsWith('## ')) res.push({ titulo: l.slice(3), lineas: [] });
    else { if (!res.length) res.push({ titulo: '', lineas: [] }); res[res.length - 1].lineas.push(l); }
  }
  return res;
}
const pintarBloques = (lineas, etiqueta, clase, item) => bloques(lineas).map((b) =>
  (b.titulo ? `<h2 class="grupo">${esc(b.titulo)}</h2>` : '')
  + (b.lineas.length ? `<${etiqueta} class="lista ${clase}">${b.lineas.map(item).join('')}</${etiqueta}>` : '')).join('');

function recetaPerdida() {
  vista.innerHTML = `<div class="superior"><a class="icono" href="${ultimaLista}" aria-label="Volver">${ICONOS.atras}</a></div>
    <div class="tarjeta vacio"><b>Esta receta ya no está</b>Puede que la hayas borrado desde otro dispositivo.</div>`;
}

async function vistaReceta(id) {
  const r = await DB.obtener(id);
  if (!r || r.borrada) { return recetaPerdida(); }
  const foto = r.tieneFoto ? await urlFoto(r.id) : null;
  const cocinada = r.cocinada || [];
  const ing = r.ingredientes || [], pasos = r.pasos || [];
  const yaHoy = cocinada.includes(hoy());

  const datos = [r.raciones, cocinada.length ? `${cocinada.length === 1 ? 'Cocinada 1 vez' : `Cocinada ${cocinada.length} veces`}, ${cocinada.length === 1 ? '' : 'la última '}${haceCuanto(ultimaVez(r))}` : 'Por estrenar'].filter(Boolean);

  const credito = r.fotoCredito;

  vista.innerHTML = `<article>
    <div class="superior">
      <a class="icono" href="${ultimaLista}" aria-label="Volver">${ICONOS.atras}</a>
      <span class="hueco"></span>
      ${'wakeLock' in navigator ? `<button class="icono" id="pantalla" aria-pressed="${!!wakeLock}" aria-label="Mantener la pantalla encendida" title="Mantener la pantalla encendida">${ICONOS.pantalla}</button>` : ''}
      <a class="icono" href="#/editar/${encodeURIComponent(r.id)}" aria-label="Editar" title="Editar">${ICONOS.editar}</a>
    </div>
    ${foto ? `<div class="foto">${imagen(r, foto)}</div>` : ''}
    <div class="principal">
      <p class="frase">${cat(r).nombre}</p>
      <h1 class="nombre">${esc(r.nombre)}</h1>
      <p>${esc(datos.join(' · '))}</p>
    </div>
    ${foto && credito ? `<p class="credito">Foto: ${esc(credito.autor)} · ${credito.pagina && /^https:\/\//.test(credito.pagina) ? `<a href="${esc(credito.pagina)}" target="_blank" rel="noopener">${esc(credito.licencia)}, ${esc(credito.fuente || '')}</a>` : esc(credito.licencia)}. Foto de referencia, no de tu plato.</p>` : ''}
    <div class="fijos"><div class="segmentos" role="tablist">
      ${[['ing', 'Ingredientes'], ['pasos', 'Preparación'], ['mas', 'Notas']].map(([k, n], i) => `<button role="tab" data-p="${k}" aria-selected="${!i}">${ICONOS.check}${n}</button>`).join('')}
    </div></div>
    <section data-panel="ing">
      ${ing.length ? pintarBloques(ing, 'ul', 'ingredientes', (l) => `<li><label><input type="checkbox"><span>${esc(l)}</span></label></li>`)
        : '<div class="tarjeta vacio"><b>Sin ingredientes</b>Añádelos al editar la receta.</div>'}
    </section>
    <section data-panel="pasos" class="pasos" hidden>
      ${pasos.length ? pintarBloques(pasos, 'ol', '', (l) => `<li><button class="paso" aria-pressed="false"><span class="mi">${ICONOS.check}</span><span>${esc(l)}</span></button></li>`)
        + '<p class="sub nota">Toca un paso para marcarlo como hecho.</p>'
        : '<div class="tarjeta vacio"><b>Sin preparación</b>Añádela al editar la receta.</div>'}
    </section>
    <section data-panel="mas" hidden>
      ${r.notas ? `<div class="tarjeta notas">${esc(r.notas)}</div>` : '<div class="tarjeta vacio"><b>Sin notas</b>Añádelas al editar la receta.</div>'}
      <dl class="datos lista">
        <div><dt>Cocinada</dt><dd>${cocinada.length ? cocinada.slice().reverse().map(fecha).join('<br>') : 'Todavía no'}</dd></div>
        ${r.fuente ? `<div><dt>Fuente</dt><dd>${esc(r.fuente)}</dd></div>` : ''}
        ${(r.etiquetas || []).length ? `<div><dt>Etiquetas</dt><dd>${esc(r.etiquetas.join(', '))}</dd></div>` : ''}
      </dl>
      <div class="acciones fin"><button class="btn peligro" id="borrar">Borrar receta</button></div>
    </section>
    <div class="barra-accion">
      <button class="btn" id="cocinada" ${yaHoy ? 'disabled' : ''}>${ICONOS.check} ${yaHoy ? 'Cocinada hoy' : 'La he cocinado hoy'}</button>
    </div>
  </article>`;

  vista.querySelectorAll('.segmentos button').forEach((b) => b.addEventListener('click', () => {
    vista.querySelectorAll('.segmentos button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    vista.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== b.dataset.p; });
  }));
  vista.querySelectorAll('.paso').forEach((li) => li.addEventListener('click', () => li.setAttribute('aria-pressed', String(li.getAttribute('aria-pressed') !== 'true'))));
  document.getElementById('cocinada').addEventListener('click', async () => {
    if ((r.cocinada || []).includes(hoy())) return;
    r.cocinada = [...(r.cocinada || []), hoy()];
    await guardarCambios(r);
    aviso('Apuntado: cocinada hoy.');
    vistaReceta(id);
  });
  document.getElementById('borrar').addEventListener('click', async () => {
    const copia = { ...r }, blob = await DB.foto(r.id);
    r.borrada = true; r.actualizado = new Date().toISOString();
    await DB.guardar(r);
    location.hash = ultimaLista;
    // Se borra de Drive cuando ya no se puede deshacer.
    const subir = setTimeout(() => sincronizar({ silencioso: true }), 7000);
    aviso('Receta borrada.', { deshacer: async () => {
      clearTimeout(subir);
      // Si otra sincronización ya la quitó de Drive, se vuelve a subir como nueva.
      if (!(await DB.obtener(id))) {
        delete copia.driveId; delete copia.fotoDriveId;
        if (blob) { await DB.guardarFoto(id, blob); copia.fotoSucia = true; }
      }
      await guardarCambios(copia);
      router();
    } });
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
  if (id && !existente) { return recetaPerdida(); }
  const r = existente || { nombre: '', categoria: 'plato', etiquetas: [], ingredientes: [], pasos: [], notas: '', raciones: '', fuente: '', cocinada: [] };
  const foto = r.tieneFoto ? await urlFoto(r.id) : null;
  let nuevaFoto; // undefined: sin cambios; null: quitar; Blob: nueva
  const volver = id ? '#/receta/' + encodeURIComponent(id) : ultimaLista;
  let encuadre = leerEncuadre(r.encuadre);
  vista.innerHTML = `<form class="editar" novalidate>
    <div class="barra-form">
      <a class="icono" href="${volver}" aria-label="Cancelar">${ICONOS.cerrar}</a>
      <h1>${id ? 'Editar receta' : 'Nueva receta'}</h1>
      <button class="btn" type="submit">Guardar</button>
    </div>
    <div id="zona-foto"></div>
    <input type="file" id="f-foto" accept="image/*" hidden>
    <label class="etq-campo" for="f-nombre">Nombre</label>
    <input type="text" class="campo" id="f-nombre" required value="${esc(r.nombre)}" placeholder="Tarta de queso" aria-describedby="e-nombre">
    <p class="error" id="e-nombre" hidden>Escribe un nombre para poder guardarla.</p>
    <span class="etq-campo" id="t-cat">Categoría</span>
    <div class="cats" role="radiogroup" aria-labelledby="t-cat">${Object.entries(CATEGORIAS).map(([k, c]) => `<label><input type="radio" name="cat" value="${k}" ${r.categoria === k ? 'checked' : ''}><span>${ICONOS.check}${c.nombre}</span></label>`).join('')}</div>
    <div class="dos">
      <div><label class="etq-campo" for="f-rac">Raciones</label><input type="text" class="campo" id="f-rac" value="${esc(r.raciones)}" placeholder="4 personas"></div>
      <div><label class="etq-campo" for="f-fuente">Fuente</label><input type="text" class="campo" id="f-fuente" value="${esc(r.fuente)}" placeholder="Libro, web…"></div>
    </div>
    <label class="etq-campo" for="f-etq">Etiquetas <span class="ayuda">Separadas por comas</span></label>
    <input type="text" class="campo" id="f-etq" value="${esc((r.etiquetas || []).join(', '))}" placeholder="pan, masa madre">
    <label class="etq-campo" for="f-ing">Ingredientes <span class="ayuda">Uno por línea. Con «## Título» empieza una sección</span></label>
    <textarea class="campo" id="f-ing" placeholder="500 g de harina&#10;300 g de agua">${esc((r.ingredientes || []).join('\n'))}</textarea>
    <label class="etq-campo" for="f-pasos">Preparación <span class="ayuda">Un paso por línea</span></label>
    <textarea class="campo" id="f-pasos" style="min-height:224px" placeholder="Mezclar la harina y el agua…">${esc((r.pasos || []).join('\n'))}</textarea>
    <label class="etq-campo" for="f-notas">Notas</label>
    <textarea class="campo" id="f-notas" style="min-height:104px" placeholder="Trucos, cambios, con qué servirla…">${esc(r.notas)}</textarea>
  </form>`;
  const $ = (s) => vista.querySelector(s);
  function pintarFoto(url) {
    if (!url) {
      $('#zona-foto').innerHTML = `<label class="selector-foto" for="f-foto"><div class="vacia">${ICONOS.foto}Añadir foto</div></label>`;
      return;
    }
    $('#zona-foto').innerHTML = `
      <div class="selector-foto encuadrar" id="marco" tabindex="0" role="group" aria-label="Encuadre de la foto: arrastra o usa las flechas para moverla">
        <img src="${url}" alt="" draggable="false"><span class="cambiar">Arrastra para centrar</span>
      </div>
      <label class="zoom-foto"><span>Zoom</span><input type="range" id="f-zoom" min="1" max="${ZOOM_MAX}" step="0.05" value="${encuadre.zoom}"></label>
      <div class="acciones acciones-foto">
        <label class="btn tonal" for="f-foto">Cambiar foto</label>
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
    } catch (_) { aviso('No se ha podido leer la foto. Prueba con otra.'); }
  });

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = $('#f-nombre').value.trim();
    $('#e-nombre').hidden = !!nombre;
    $('#f-nombre').setAttribute('aria-invalid', String(!nombre));
    if (!nombre) { $('#f-nombre').focus(); return; }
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
    aviso('Receta guardada.');
    location.hash = '#/receta/' + encodeURIComponent(r.id);
  });
}

async function vistaAjustes() {
  const ultima = await DB.meta('ultimaSync');
  const total = (await visibles()).length;
  const filaIcono = (icono, titulo, detalle) => `<span class="mi">${ICONOS[icono]}</span><span class="txt"><b>${titulo}</b><small>${detalle}</small></span>`;
  vista.innerHTML = `${cabecera('Ajustes')}
    <section class="principal">
      <p class="frase">Google Drive</p>
      <p class="cifra" id="estado-drive"></p>
      <p>${total === 1 ? '1 receta' : `${total} recetas`}${!Drive.configurado() ? '. Falta el ID de cliente de Google; mientras tanto se guardan solo aquí.'
        : ultima ? ` · Última copia: ${new Date(ultima).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '. Se guardan en la carpeta Cocina de tu Drive.'}</p>
    </section>
    ${Drive.configurado() ? `<div class="acciones">
      <button class="btn" id="sync">${Drive.conectado() ? 'Sincronizar ahora' : 'Conectar con Google Drive'}</button>
      ${Drive.conectado() ? '<button class="btn texto" id="salir">Desconectar</button>' : ''}
    </div>` : ''}
    <section class="seccion">
      <h2>Copia de tus recetas</h2>
      <ul class="lista">
        <li><label class="fila">${filaIcono('importar', 'Importar recetas', 'Desde un archivo JSON; si ya existe, se actualiza')}<input type="file" id="importar" accept="application/json,.json" hidden></label></li>
        <li><button class="fila" id="exportar">${filaIcono('exportar', 'Exportar copia', 'Descarga todas en un archivo JSON')}</button></li>
      </ul>
    </section>
    <section class="seccion">
      <h2>Configuración</h2>
      <ul class="lista">
        <li id="instalar-caja" hidden><button class="fila" id="instalar">${filaIcono('instalar', 'Instalar Cocina', 'Ábrela desde la pantalla de inicio, también sin conexión')}</button></li>
        <li id="instalar-ayuda"><details>
          <summary class="fila">${filaIcono('instalar', 'Instalar en el móvil', 'Funciona también sin conexión')}${ICONOS.abajo}</summary>
          <p class="dentro sub">En Chrome para Android, abre el menú ⋮, pulsa «Añadir a pantalla de inicio» y después «Instalar».</p>
        </details></li>
        <li><details ${Drive.configurado() ? '' : 'open'}>
          <summary class="fila">${filaIcono('clave', 'ID de cliente de Google', Drive.configurado() ? 'Configurado' : 'Sin configurar')}${ICONOS.abajo}</summary>
          <div class="dentro">
            <input type="text" class="campo" id="cid" value="${esc(Drive.clientId())}" placeholder="xxxxx.apps.googleusercontent.com" aria-label="ID de cliente OAuth de Google">
            <div class="acciones fin"><button class="btn tonal" id="guardar-cid">Guardar ID</button></div>
          </div>
        </details></li>
      </ul>
    </section>`;
  pintarEstado();
  const $ = (s) => vista.querySelector(s);
  if ($('#sync')) $('#sync').addEventListener('click', async () => { await sincronizar(); vistaAjustes(); });
  if ($('#salir')) $('#salir').addEventListener('click', () => { Drive.desconectar(); pintarEstado(); vistaAjustes(); });
  $('#guardar-cid').addEventListener('click', () => {
    const v = $('#cid').value.trim();
    if (v) localStorage.setItem('cocina.clientId', v); else localStorage.removeItem('cocina.clientId');
    aviso('ID guardado.'); pintarEstado(); vistaAjustes();
  });
  $('#importar').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const r = await importar(JSON.parse(await f.text()), (t) => aviso(t, { ms: 60000 }));
      aviso((r.n === 1 ? '1 receta importada' : `${r.n} recetas importadas`) + (r.fotos ? ` · ${r.fotos} fotos` : '') + (r.fallidas ? ` · ${r.fallidas} fotos sin descargar (¿sin conexión?)` : ''));
      vistaAjustes(); sincronizar({ silencioso: true });
    }
    catch (err) { aviso(`No se ha podido importar: ${err.message}. Elige un archivo exportado desde Cocina.`); }
  });
  $('#exportar').addEventListener('click', exportar);
  if (window.eventoInstalar) {
    $('#instalar-caja').hidden = false; $('#instalar-ayuda').hidden = true;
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
let hashActual = null;
const posiciones = {}; // desplazamiento de cada lista, para recuperarlo al volver de una receta
async function router() {
  const hash = location.hash || '#/';
  const [, ruta, id] = hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
  const idd = id ? decodeURIComponent(id) : '';
  const conNav = !['receta', 'editar', 'nueva'].includes(ruta);
  const esLista = conNav && ruta !== 'ajustes';
  const vuelve = hashActual !== null && /^#\/(receta|editar|nueva)/.test(hashActual);
  if (hashActual === ultimaLista) posiciones[hashActual] = window.scrollY;
  const y = hash === hashActual ? window.scrollY : esLista && vuelve ? posiciones[hash] || 0 : 0;
  hashActual = hash;
  if (esLista) ultimaLista = hash;

  liberarFotos();
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
  document.body.classList.toggle('sin-nav', !conNav);
  document.body.classList.toggle('sin-mas', !esLista);
  document.querySelectorAll('#nav a').forEach((a) => {
    if (conNav && a.getAttribute('href') === hash) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (ruta === 'receta') await vistaReceta(idd);
  else if (ruta === 'editar') await vistaEditar(idd);
  else if (ruta === 'nueva') await vistaEditar(null);
  else if (ruta === 'ajustes') await vistaAjustes();
  else {
    const [categoria] = Object.entries(CATEGORIAS).find(([, c]) => c.ruta === ruta) || [''];
    if (categoria !== filtro.categoria) Object.assign(filtro, { categoria, texto: '' });
    await vistaLista();
  }
  window.scrollTo(0, y);
}

window.addEventListener('hashchange', router);
window.addEventListener('online', () => sincronizar({ silencioso: true }));
window.addEventListener('offline', () => pintarEstado());
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.eventoInstalar = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

history.scrollRestoration = 'manual';
pintarNav();
pintarEstado();
router();
sincronizar({ silencioso: true });
