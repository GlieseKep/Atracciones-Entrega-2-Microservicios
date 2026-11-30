import { esObjeto, type Json } from '../types';
import { ApiError } from './errors';

/** Respuesta sin sentido: cuenta como fallo del servidor, así que la operación se puede reintentar. */
export const ilegible = () => new ApiError('respuesta', 'El servidor devolvió una respuesta que no se pudo leer.', { status: 502 });

/** Exige un objeto: un cuerpo vacío o HTML con estado 200 es un error, no una ficha sin datos. */
export function objetoDe(data: unknown): Json {
  if (esObjeto(data)) return data;
  throw ilegible();
}

/** Exige una lista (o un sobre con ella), para no confundir una respuesta rota con "No hay servicios". */
export function conLista(data: unknown, ...claves: string[]): unknown {
  if (Array.isArray(data) || (esObjeto(data) && claves.some((k) => Array.isArray(data[k])))) return data;
  throw ilegible();
}
