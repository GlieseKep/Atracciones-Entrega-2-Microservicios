import { extraerLista, normalizarCategoria, normalizarDetalle, normalizarPagina, normalizarTurnos } from '../types';
import type { Atraccion, AtraccionDetalle, Categoria, Pagina, Turno } from '../types';
import { rest } from './client';
import { conLista, objetoDe } from './leer';

/** Catálogo público (Partner API). Ninguna función devuelve datos de respaldo: el error llega a la pantalla. */

/** Máximo que admite el contrato. */
export const LIMITE_PAGINA = 50;

export interface Filtros {
  texto?: string;
  categoriaId?: string;
  pagina?: number;
}

export async function buscarAtracciones({ texto, categoriaId, pagina = 1 }: Filtros = {}, signal?: AbortSignal): Promise<Pagina<Atraccion>> {
  const query = texto?.trim();
  const body = { ...(query ? { query } : {}), ...(categoriaId ? { categoria_id: categoriaId } : {}), page: pagina, limit: LIMITE_PAGINA };
  return normalizarPagina(conLista(await rest.post('/atracciones/search', body, { signal, publica: true }), 'data', 'items', 'results'));
}

export async function obtenerAtraccion(id: string, signal?: AbortSignal): Promise<AtraccionDetalle> {
  return normalizarDetalle(objetoDe(await rest.get(`/atracciones/${encodeURIComponent(id)}`, { signal, publica: true })));
}

/** `fecha` en `YYYY-MM-DD`. Lista vacía = no hay turnos ese día. */
export async function obtenerTurnos(id: string, fecha: string, signal?: AbortSignal): Promise<Turno[]> {
  const data = await rest.get(`/atracciones/${encodeURIComponent(id)}/disponibilidad`, { params: { date: fecha }, signal, publica: true });
  return normalizarTurnos(conLista(data, 'time_slots', 'turnos'));
}

export async function listarCategorias(signal?: AbortSignal): Promise<Categoria[]> {
  return extraerLista(conLista(await rest.get('/atracciones/categorias', { signal, publica: true }), 'data')).map(normalizarCategoria);
}
