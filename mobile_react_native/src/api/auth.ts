import { normalizarSesion, normalizarUsuario, type SesionRespuesta, type Usuario } from '../types';
import { rest } from './client';
import { ApiError } from './errors';
import { objetoDe } from './leer';

export interface DatosRegistro {
  correo: string;
  password: string;
  nombre: string;
  apellido: string;
  documento: string;
  telefono?: string;
}

function sesionDe(data: unknown): SesionRespuesta {
  const sesion = normalizarSesion(data);
  if (!sesion) throw new ApiError('respuesta', 'El servidor no devolvió una sesión válida.', { status: 502 });
  return sesion;
}

const correoNormal = (correo: string) => correo.trim().toLowerCase();

export async function iniciarSesion(correo: string, password: string): Promise<SesionRespuesta> {
  return sesionDe(await rest.post('/auth/login', { correo: correoNormal(correo), password }, { publica: true }));
}

export async function registrar(datos: DatosRegistro): Promise<Usuario> {
  return normalizarUsuario(objetoDe(await rest.post('/auth/registro', { ...datos, correo: correoNormal(datos.correo) }, { publica: true })));
}

/** El refresh token sirve una sola vez: la respuesta trae uno nuevo que hay que guardar de inmediato. */
export async function renovarSesion(refreshToken: string): Promise<SesionRespuesta> {
  return sesionDe(await rest.post('/auth/refresh', { refresh_token: refreshToken }, { publica: true }));
}

/** Revoca en el servidor la sesión de ese token. */
export async function cerrarSesion(token: string): Promise<void> {
  await rest.post('/auth/logout', {}, { token });
}
