// Sincronización con Google Drive.
// Permiso: drive.file (la app solo ve los archivos que ella misma crea).
// Estructura en Drive:
//   Cocina/                 carpeta principal
//   Cocina/<id>.json        una receta por archivo
//   Cocina/indice.json      resumen de todas las recetas
//   Cocina/fotos/<id>.jpg   foto de cada receta
const Drive = (() => {
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const CARPETA = 'application/vnd.google-apps.folder';
  const CAMPOS_LOCALES = ['driveId', 'fotoDriveId', 'sucia', 'fotoSucia', 'borrada'];

  let tokenClient = null;
  let token = null;
  try { token = JSON.parse(localStorage.getItem('cocina.token') || 'null'); } catch (_) { token = null; }

  function clientId() {
    return localStorage.getItem('cocina.clientId') || (window.COCINA_CONFIG || {}).googleClientId || '';
  }
  function configurado() { return !!clientId(); }
  function conectado() { return !!(token && token.expira > Date.now() + 60000); }
  function haConectadoAntes() { return localStorage.getItem('cocina.drive') === '1'; }

  function cargarGIS() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = ok;
      s.onerror = () => mal(new Error('No se pudo cargar el inicio de sesión de Google (¿sin conexión?)'));
      document.head.appendChild(s);
    });
  }

  // Debe llamarse desde un toque del usuario (abre la ventana de Google).
  async function conectar() {
    if (!configurado()) throw new Error('Falta el ID de cliente de Google. Ponlo en Ajustes.');
    await cargarGIS();
    return new Promise((ok, mal) => {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId(),
        scope: SCOPE,
        callback: (resp) => {
          if (resp.error) return mal(new Error(resp.error_description || resp.error));
          token = { valor: resp.access_token, expira: Date.now() + (resp.expires_in - 30) * 1000 };
          localStorage.setItem('cocina.token', JSON.stringify(token));
          localStorage.setItem('cocina.drive', '1');
          ok();
        },
        error_callback: (err) => mal(new Error(err.message || err.type || 'Inicio de sesión cancelado')),
      });
      tokenClient.requestAccessToken({ prompt: haConectadoAntes() ? '' : 'consent' });
    });
  }

  function desconectar() {
    if (token && window.google && google.accounts) google.accounts.oauth2.revoke(token.valor, () => {});
    token = null;
    localStorage.removeItem('cocina.token');
    localStorage.removeItem('cocina.drive');
  }

  async function api(url, opciones = {}) {
    if (!conectado()) throw Object.assign(new Error('Sesión de Google caducada'), { reconectar: true });
    const r = await fetch(url, {
      ...opciones,
      headers: { Authorization: 'Bearer ' + token.valor, ...(opciones.headers || {}) },
    });
    if (r.status === 401) {
      token = null; localStorage.removeItem('cocina.token');
      throw Object.assign(new Error('Sesión de Google caducada'), { reconectar: true });
    }
    if (!r.ok) throw new Error('Drive respondió ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r;
  }
  const json = async (url, op) => (await api(url, op)).json();

  async function buscar(q, campos = 'id,name,modifiedTime,appProperties') {
    const res = [];
    let pagina = '';
    do {
      const p = new URLSearchParams({ q, fields: `nextPageToken,files(${campos})`, pageSize: '1000', spaces: 'drive' });
      if (pagina) p.set('pageToken', pagina);
      const d = await json(`${API}/files?${p}`);
      res.push(...d.files);
      pagina = d.nextPageToken;
    } while (pagina);
    return res;
  }

  async function carpeta(nombre, padre) {
    const q = `name='${nombre}' and mimeType='${CARPETA}' and trashed=false` + (padre ? ` and '${padre}' in parents` : '');
    const hay = await buscar(q, 'id,name');
    if (hay.length) return hay[0].id;
    const d = await json(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: nombre, mimeType: CARPETA, parents: padre ? [padre] : undefined }),
    });
    return d.id;
  }

  // Crea (sin id) o reemplaza (con id) un archivo con subida multipart.
  async function subir({ id, nombre, padre, mime, contenido, appProperties }) {
    const meta = { name: nombre, mimeType: mime, appProperties };
    if (!id) meta.parents = [padre];
    const b = 'cocina' + Math.random().toString(36).slice(2);
    const cuerpo = new Blob([
      `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`, JSON.stringify(meta),
      `\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`, contenido, `\r\n--${b}--`,
    ]);
    const url = `${UPLOAD}/files${id ? '/' + id : ''}?uploadType=multipart&fields=id`;
    const d = await json(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: cuerpo });
    return d.id;
  }

  async function borrar(id) {
    try { await api(`${API}/files/${id}`, { method: 'DELETE' }); }
    catch (e) { if (!/ 404/.test(e.message)) throw e; }
  }

  function limpia(r) {
    const c = { ...r };
    CAMPOS_LOCALES.forEach((k) => delete c[k]);
    c.foto = r.fotoDriveId ? { archivo: `fotos/${r.id}.jpg` } : null;
    return c;
  }

  let enCurso = null;
  function sincronizar(alProgresar = () => {}) {
    if (!enCurso) enCurso = _sincronizar(alProgresar).finally(() => { enCurso = null; });
    return enCurso;
  }

  async function _sincronizar(alProgresar) {
    alProgresar('Buscando la carpeta Cocina…');
    const raiz = await carpeta('Cocina');
    const fotos = await carpeta('fotos', raiz);
    await DB.ponerMeta('carpetaId', raiz);

    const remotos = (await buscar(`'${raiz}' in parents and trashed=false and mimeType='application/json'`))
      .filter((f) => f.name !== 'indice.json');
    const porDriveId = new Map(remotos.map((f) => [f.id, f]));
    const porCocinaId = new Map(remotos.map((f) => [(f.appProperties && f.appProperties.cocinaId) || f.name.replace(/\.json$/, ''), f.id]));
    const locales = await DB.todas();
    const porId = new Map(locales.map((r) => [r.id, r]));
    let bajadas = 0, subidas = 0, borradas = 0;

    // 1. Traer lo nuevo o cambiado en Drive.
    for (const f of remotos) {
      const idReceta = (f.appProperties && f.appProperties.cocinaId) || f.name.replace(/\.json$/, '');
      const local = porId.get(idReceta);
      const fechaRemota = (f.appProperties && f.appProperties.actualizado) || f.modifiedTime;
      if (local && (local.sucia || local.borrada) && local.actualizado >= fechaRemota) continue;
      if (local && !local.sucia && local.driveId === f.id && local.actualizado >= fechaRemota) continue;
      alProgresar(`Descargando ${idReceta}…`);
      const r = await json(`${API}/files/${f.id}?alt=media`);
      const nueva = { ...r, id: idReceta, driveId: f.id, sucia: false, fotoSucia: false, borrada: false, fotoDriveId: null };
      if (r.foto) {
        const fs = await buscar(`'${fotos}' in parents and name='${idReceta}.jpg' and trashed=false`, 'id');
        if (fs.length) {
          nueva.fotoDriveId = fs[0].id;
          const blob = await (await api(`${API}/files/${fs[0].id}?alt=media`)).blob();
          await DB.guardarFoto(idReceta, blob);
        }
      } else {
        await DB.quitarFoto(idReceta);
      }
      nueva.tieneFoto = !!nueva.fotoDriveId;
      await DB.guardar(nueva);
      porId.set(idReceta, nueva);
      bajadas++;
    }

    // 2. Lo que se borró en Drive desde otro dispositivo.
    for (const r of [...porId.values()]) {
      if (r.driveId && !porDriveId.has(r.driveId) && !r.sucia && !r.borrada) {
        await DB.quitar(r.id); await DB.quitarFoto(r.id);
        porId.delete(r.id); borradas++;
      }
    }

    // 3. Subir cambios locales.
    for (const r of [...porId.values()]) {
      if (r.borrada) {
        alProgresar(`Borrando ${r.nombre}…`);
        if (r.driveId) await borrar(r.driveId);
        if (r.fotoDriveId) await borrar(r.fotoDriveId);
        await DB.quitar(r.id); await DB.quitarFoto(r.id);
        porId.delete(r.id); borradas++;
        continue;
      }
      if (!r.sucia && r.driveId) continue;
      alProgresar(`Subiendo ${r.nombre}…`);
      if (r.fotoSucia || (r.fotoDriveId == null && r.tieneFoto)) {
        const blob = await DB.foto(r.id);
        if (blob) {
          r.fotoDriveId = await subir({ id: r.fotoDriveId, nombre: `${r.id}.jpg`, padre: fotos, mime: 'image/jpeg', contenido: blob, appProperties: { cocinaId: r.id } });
        } else if (r.fotoDriveId) {
          await borrar(r.fotoDriveId); r.fotoDriveId = null;
        }
      }
      r.driveId = await subir({
        id: r.driveId && porDriveId.has(r.driveId) ? r.driveId : (porCocinaId.get(r.id) || null),
        nombre: `${r.id}.json`, padre: raiz, mime: 'application/json',
        contenido: JSON.stringify(limpia(r), null, 1),
        appProperties: { cocinaId: r.id, actualizado: r.actualizado },
      });
      r.sucia = false; r.fotoSucia = false;
      await DB.guardar(r);
      subidas++;
    }

    // 4. Índice.
    if (bajadas || subidas || borradas || !(await DB.meta('indiceId'))) {
      alProgresar('Actualizando el índice…');
      const indice = {
        app: 'cocina', actualizado: new Date().toISOString(),
        recetas: [...porId.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).map((r) => ({
          id: r.id, nombre: r.nombre, categoria: r.categoria, etiquetas: r.etiquetas || [],
          archivo: `${r.id}.json`, foto: r.fotoDriveId ? `fotos/${r.id}.jpg` : null,
          vecesCocinada: (r.cocinada || []).length, actualizado: r.actualizado,
        })),
      };
      const existentes = await buscar(`'${raiz}' in parents and name='indice.json' and trashed=false`, 'id');
      const id = await subir({ id: existentes[0] && existentes[0].id, nombre: 'indice.json', padre: raiz, mime: 'application/json', contenido: JSON.stringify(indice, null, 1) });
      await DB.ponerMeta('indiceId', id);
    }

    const cuando = new Date().toISOString();
    await DB.ponerMeta('ultimaSync', cuando);
    return { bajadas, subidas, borradas, cuando };
  }

  return { configurado, conectado, haConectadoAntes, conectar, desconectar, sincronizar, clientId };
})();
