import { extraerLista, normalizarMetodoPago, type MetodoPago } from '../types';
import { consultar } from './client';
import { conLista } from './leer';

/** Métodos de pago de la API. Sin transferencia: necesita enviar un comprobante, fuera del alcance de la app. */
export async function listarMetodosPago(signal?: AbortSignal): Promise<MetodoPago[]> {
  const data = conLista(await consultar('paymentListMethods', {}, { signal, publica: true }));
  return extraerLista(data).map(normalizarMetodoPago).filter((m) => m.codigo !== '' && m.codigo !== 'TRANSFER');
}
