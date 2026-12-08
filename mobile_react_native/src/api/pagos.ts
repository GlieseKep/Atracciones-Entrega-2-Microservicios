import { extraerLista, normalizarMetodoPago, type MetodoPago } from '../types';
import { bff } from './client';
import { conLista } from './leer';

/** Métodos de pago. El BFF ya quita la transferencia; el filtro se mantiene por si cambia. */
export async function listarMetodosPago(signal?: AbortSignal): Promise<MetodoPago[]> {
  const data = conLista(await bff.get('/metodos-pago', { signal, publica: true }));
  return extraerLista(data).map(normalizarMetodoPago).filter((m) => m.codigo !== '' && m.codigo !== 'TRANSFER');
}
