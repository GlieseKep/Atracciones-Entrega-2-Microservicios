import * as authApi from '../api/auth';
import { conectarSesion, type Sesion } from '../api/client';
import { aApiError } from '../api/errors';
import { normalizarUsuario, type SesionRespuesta, type Usuario } from '../types';
import { borrarSesion, guardarSesion, leerSesion } from './almacen';

/**
 * Sesión de la app. El token de acceso (15 min) vive solo en memoria; el de renovación (7 días, de un solo uso), cifrado en
 * SecureStore. Está fuera de React para que el cliente HTTP la use sin depender de las pantallas.
 */

export interface EstadoSesion {
  /** `cargando`: todavía no se lee el almacén. */
  estado: 'cargando' | 'anonima' | 'activa';
  usuario: Usuario | null;
  /** La sesión se cerró porque el servidor ya no la acepta. */
  expirada: boolean;
}

/** Margen antes del vencimiento para renovar el token de acceso. */
const MARGEN_MS = 30_000;

let publico: EstadoSesion = { estado: 'cargando', usuario: null, expirada: false };
let acceso: { token: string; venceEn: number } | null = null;
let refresh: string | null = null;
/** Cambia al iniciar o cerrar sesión: lo que empezó antes ya no puede tocarla. */
let generacion = 0;
/** Tokens de acceso de la sesión actual. Un 401 de otra sesión no puede renovar ni cerrar esta. */
const propios = new Set<string>();
let renovacion: Promise<string | null> | null = null;
const oyentes = new Set<() => void>();

function publicar(cambio: EstadoSesion): void {
  publico = cambio;
  oyentes.forEach((f) => f());
}

export const obtenerEstado = (): EstadoSesion => publico;

export function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => void oyentes.delete(oyente);
}

/** Toma los tokens nuevos. Espera a que el de renovación quede guardado: el anterior ya no sirve. */
async function adoptar(s: SesionRespuesta): Promise<void> {
  acceso = { token: s.accessToken, venceEn: Date.now() + s.expiraEnSegundos * 1000 };
  propios.add(s.accessToken);
  refresh = s.refreshToken;
  publicar({ estado: 'activa', usuario: s.usuario, expirada: false });
  await guardarSesion({ refresh: s.refreshToken, usuario: s.usuario });
}

function limpiar(expirada: boolean): void {
  generacion++;
  acceso = null;
  refresh = null;
  renovacion = null;
  propios.clear();
  publicar({ estado: 'anonima', usuario: null, expirada });
  void borrarSesion();
}

/** Una sola renovación a la vez. `null` si el servidor rechazó la sesión; lanza si no se pudo consultar. */
function renovar(): Promise<string | null> {
  if (renovacion) return renovacion;
  const actual = refresh;
  if (!actual) return Promise.resolve(null);
  const g = generacion;
  const propia = (async () => {
    try {
      const nueva = await authApi.renovarSesion(actual);
      // Se cerró o cambió la sesión mientras tanto: estos tokens no se usan y se revocan.
      if (g !== generacion) {
        void authApi.cerrarSesion(nueva.accessToken).catch(() => undefined);
        return null;
      }
      await adoptar(nueva);
      return g === generacion ? nueva.accessToken : null;
    } catch (e) {
      const { status } = aApiError(e);
      if (status !== 400 && status !== 401 && status !== 403) throw e;
      if (g === generacion) limpiar(true);
      return null;
    }
  })();
  renovacion = propia;
  const soltar = () => {
    if (renovacion === propia) renovacion = null;
  };
  propia.then(soltar, soltar);
  return propia;
}

const puente: Sesion = {
  async token() {
    await restaurar();
    if (!refresh) return null;
    if (acceso && Date.now() < acceso.venceEn - MARGEN_MS) return acceso.token;
    const vigente = acceso;
    try {
      return await renovar();
    } catch (e) {
      // Sin poder renovar, el token sirve hasta que venza.
      if (vigente && Date.now() < vigente.venceEn) return vigente.token;
      throw e;
    }
  },
  async renovar(rechazado) {
    if (!propios.has(rechazado)) return null;
    // Otra petición ya la renovó: se usa ese token.
    if (acceso && acceso.token !== rechazado) return acceso.token;
    return renovar();
  },
  expirada(rechazado) {
    if (propios.has(rechazado)) limpiar(true);
  },
};

let restauracion: Promise<void> | null = null;

/** Lee la sesión guardada, una vez. No necesita red: el token de acceso se pide con la primera petición. */
export function restaurar(): Promise<void> {
  restauracion ??= (async () => {
    const g = generacion;
    const guardada = await leerSesion();
    if (g !== generacion || publico.estado !== 'cargando') return;
    if (guardada) {
      refresh = guardada.refresh;
      publicar({ estado: 'activa', usuario: normalizarUsuario(guardada.usuario), expirada: false });
    } else publicar({ estado: 'anonima', usuario: null, expirada: false });
  })();
  return restauracion;
}

export async function iniciarSesion(correo: string, password: string): Promise<void> {
  const nueva = await authApi.iniciarSesion(correo, password);
  generacion++;
  renovacion = null;
  propios.clear();
  await adoptar(nueva);
}

/** Cierra en el dispositivo de inmediato y avisa al servidor sin esperar: funciona aunque no haya red. */
export function cerrarSesion(): void {
  const token = acceso && Date.now() < acceso.venceEn ? acceso.token : null;
  const pendiente = refresh;
  const enCurso = renovacion;
  limpiar(false);
  // Con una renovación en curso, ella misma revoca los tokens que reciba.
  if (enCurso || (!token && !pendiente)) return;
  void (async () => {
    // Sin token vigente, se canjea el de renovación para poder revocar la sesión.
    const vigente = token ?? (await authApi.renovarSesion(pendiente as string)).accessToken;
    await authApi.cerrarSesion(vigente);
  })().catch(() => undefined);
}

conectarSesion(puente);
