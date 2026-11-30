import * as SecureStore from 'expo-secure-store';
import type { Json, Usuario } from '../types';
import { esObjeto } from '../types';

/** Almacén cifrado de la sesión. Si el dispositivo no puede guardar, la sesión dura mientras la app esté abierta. */

const CLAVE = 'tourgirls.sesion';

// Las escrituras van en orden: un borrado nunca queda debajo de un guardado que empezó antes.
let cola: Promise<void> = Promise.resolve();

function enCola(tarea: () => Promise<void>): Promise<void> {
  cola = cola.then(tarea).catch(() => undefined);
  return cola;
}

export function guardarSesion(datos: { refresh: string; usuario: Usuario }): Promise<void> {
  return enCola(() => SecureStore.setItemAsync(CLAVE, JSON.stringify(datos)));
}

export function borrarSesion(): Promise<void> {
  return enCola(() => SecureStore.deleteItemAsync(CLAVE));
}

export async function leerSesion(): Promise<{ refresh: string; usuario: Json } | null> {
  await cola;
  try {
    const texto = await SecureStore.getItemAsync(CLAVE);
    const datos: unknown = texto ? JSON.parse(texto) : null;
    if (esObjeto(datos) && typeof datos.refresh === 'string' && datos.refresh !== '' && esObjeto(datos.usuario)) {
      return { refresh: datos.refresh, usuario: datos.usuario };
    }
  } catch {
    // Ilegible: se trata como si no hubiera sesión.
  }
  return null;
}
