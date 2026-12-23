// Almacén local (IndexedDB): copia offline de las recetas y sus fotos.
// Campos de sincronización que solo existen en local:
//   driveId, fotoDriveId: archivos en Drive
//   sucia: hay cambios sin subir; fotoSucia: la foto cambió
//   borrada: borrada en local, pendiente de borrar en Drive
const DB = (() => {
  let conexion;
  function abrir() {
    if (conexion) return conexion;
    conexion = new Promise((ok, mal) => {
      const req = indexedDB.open('cocina', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('recetas', { keyPath: 'id' });
        db.createObjectStore('fotos');
        db.createObjectStore('meta');
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => mal(req.error);
    });
    return conexion;
  }
  async function op(store, modo, fn) {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const tx = db.transaction(store, modo);
      const r = fn(tx.objectStore(store));
      tx.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error);
    });
  }
  return {
    todas: () => op('recetas', 'readonly', (s) => s.getAll()),
    obtener: (id) => op('recetas', 'readonly', (s) => s.get(id)),
    guardar: (r) => op('recetas', 'readwrite', (s) => s.put(r)),
    quitar: (id) => op('recetas', 'readwrite', (s) => s.delete(id)),
    foto: (id) => op('fotos', 'readonly', (s) => s.get(id)),
    guardarFoto: (id, blob) => op('fotos', 'readwrite', (s) => s.put(blob, id)),
    quitarFoto: (id) => op('fotos', 'readwrite', (s) => s.delete(id)),
    meta: (k) => op('meta', 'readonly', (s) => s.get(k)),
    ponerMeta: (k, v) => op('meta', 'readwrite', (s) => s.put(v, k)),
  };
})();
