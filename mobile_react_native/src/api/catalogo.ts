import { extraerLista, normalizarCategoria, normalizarDetalle, normalizarPagina, normalizarTurnos } from '../types';
import type { Atraccion, AtraccionDetalle, Categoria, Pagina, Turno } from '../types';
import { bff } from './client';
import { conLista, objetoDe } from './leer';

/** Catálogo público (BFF móvil). Ninguna función devuelve datos de respaldo: el error llega a la pantalla. */

/** El BFF pide siempre páginas de este tamaño (el máximo que admite Catalog). */
export const LIMITE_PAGINA = 50;

export interface Filtros {
  texto?: string;
  categoriaId?: string;
  pagina?: number;
}

export async function buscarAtracciones({ texto, categoriaId, pagina = 1 }: Filtros = {}, signal?: AbortSignal): Promise<Pagina<Atraccion>> {
  const params = { texto: texto?.trim() || undefined, categoria: categoriaId || undefined, pagina };
  return normalizarPagina(conLista(await bff.get('/atracciones', { params, signal, publica: true }), 'data', 'items', 'results'));
}

export async function obtenerAtraccion(id: string, signal?: AbortSignal): Promise<AtraccionDetalle> {
  return normalizarDetalle(objetoDe(await bff.get(`/atracciones/${encodeURIComponent(id)}`, { signal, publica: true })));
}

/** `fecha` en `YYYY-MM-DD`. Lista vacía = no hay turnos ese día. */
export async function obtenerTurnos(id: string, fecha: string, signal?: AbortSignal): Promise<Turno[]> {
  const data = await bff.get(`/atracciones/${encodeURIComponent(id)}/turnos`, { params: { fecha }, signal, publica: true });
  return normalizarTurnos(conLista(data, 'time_slots', 'turnos'));
}

export async function listarCategorias(signal?: AbortSignal): Promise<Categoria[]> {
  return extraerLista(conLista(await bff.get('/categorias', { signal, publica: true }), 'data')).map(normalizarCategoria);
}
