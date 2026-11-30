/** Las mismas reglas del backend, para avisar antes de enviar. Devuelven el mensaje o `null`; el servidor decide. */

const CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const TELEFONO = /^\+?[0-9]{7,15}$/;

export const errorCorreo = (v: string): string | null =>
  CORREO.test(v.trim()) && v.trim().length <= 160 ? null : 'Introduce un correo válido.';

export function errorTexto(v: string, campo: string, max = 120): string | null {
  const t = v.trim();
  return t === '' ? `Indica tu ${campo}.` : t.length > max ? `Máximo ${max} caracteres.` : null;
}

/** Bytes en UTF-8: el servidor limita la contraseña por bytes, y una tilde ocupa dos. */
function bytes(v: string): number {
  let n = 0;
  for (const c of v) {
    const p = c.codePointAt(0) ?? 0;
    n += p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4;
  }
  return n;
}

export const errorPassword = (v: string): string | null =>
  v.length < 8 ? 'Mínimo 8 caracteres.' : bytes(v) > 72 ? 'Es demasiado larga.' : null;

export const errorTelefonoOpcional = (v: string): string | null =>
  v.trim() === '' || TELEFONO.test(v.trim()) ? null : 'De 7 a 15 dígitos, con + opcional.';

/** Cédula ecuatoriana: provincia 01–24 (o 30), tercer dígito menor que 6 y dígito verificador módulo 10. */
export function esCedula(v: string): boolean {
  if (!/^\d{10}$/.test(v)) return false;
  const provincia = Number(v.slice(0, 2));
  if (!((provincia >= 1 && provincia <= 24) || provincia === 30) || Number(v[2]) >= 6) return false;
  let suma = 0;
  for (let i = 0; i < 9; i++) {
    const n = Number(v[i]) * (i % 2 === 0 ? 2 : 1);
    suma += n > 9 ? n - 9 : n;
  }
  return (10 - (suma % 10)) % 10 === Number(v[9]);
}

/**
 * Documento de la cuenta: cédula o pasaporte. El servicio acepta de 6 a 9 letras o dígitos, pero su base (`dom_documento`)
 * exige 1 o 2 letras y al menos 6 dígitos, y responde 500 con los demás: se avisa aquí en lugar de "error inesperado".
 */
export function errorDocumento(v: string): string | null {
  const d = v.trim().toUpperCase();
  if (d === '') return 'Indica tu cédula o pasaporte.';
  const valido = /^\d{10}$/.test(d) ? esCedula(d) : d.length <= 9 && /^[A-Z]{1,2}\d{6,8}$/.test(d);
  return valido ? null : 'Cédula no válida, o pasaporte sin 1 o 2 letras seguidas de 6 a 8 números.';
}

// ── Titular y tarjeta de la reserva ─────────────────────────────────────────

/** Letra de cualquier alfabeto con mayúsculas, sin depender de las clases Unicode del motor. */
const esLetra = (c: string): boolean => c.toLowerCase() !== c.toUpperCase();

/** Al menos dos palabras que empiecen con letra (admite tildes, apóstrofos, puntos y guiones). */
export function errorNombreCompleto(v: string): string | null {
  const palabras = v.trim().split(/\s+/);
  const bien = (p: string) => p !== '' && [...p].every((c, i) => esLetra(c) || (i > 0 && "'.-".includes(c)));
  if (palabras.length < 2 || !palabras.every(bien)) return 'Escribe nombre y apellido, solo con letras.';
  return v.trim().length > 120 ? 'Máximo 120 caracteres.' : null;
}

export const telefonoNormal = (v: string): string => v.replace(/[\s-]/g, '');

export const errorTelefonoTitular = (v: string): string | null =>
  /^(\+[1-9]\d{7,14}|09\d{8})$/.test(telefonoNormal(v)) ? null : 'Celular 09XXXXXXXX o internacional +593…';

/** RUC de 13 dígitos que no termina en 000: de persona natural (parte de una cédula), público (6) o privado (9). */
export function esRuc(v: string): boolean {
  if (!/^\d{13}$/.test(v) || v.endsWith('000')) return false;
  const tercero = Number(v[2]);
  return tercero < 6 ? esCedula(v.slice(0, 10)) : tercero === 6 || tercero === 9;
}

export function errorDocumentoTitular(tipo: 'CEDULA' | 'PASAPORTE' | 'RUC', v: string): string | null {
  const d = v.trim().toUpperCase();
  if (tipo === 'CEDULA') return esCedula(d) ? null : 'Cédula no válida.';
  if (tipo === 'RUC') return esRuc(d) ? null : 'RUC no válido (13 dígitos).';
  return /^[A-Z0-9]{6,9}$/.test(d) ? null : 'Pasaporte de 6 a 9 letras o dígitos.';
}

/** Se valida antes de enviar: si el pago se rechaza al iniciar, queda una reserva cancelada en el historial. */
export function errorTarjeta(t: { titular: string; ultimos4: string; mes: string; anio: string }, hoy = new Date()) {
  const mes = Number(t.mes);
  const anio = Number(t.anio);
  const mesValido = /^\d{1,2}$/.test(t.mes) && mes >= 1 && mes <= 12;
  const anioValido = /^\d{4}$/.test(t.anio) && anio <= hoy.getFullYear() + 20;
  const vencida = anioValido && (anio < hoy.getFullYear() || (mesValido && anio === hoy.getFullYear() && mes < hoy.getMonth() + 1));
  return {
    titular: t.titular.trim().length >= 3 ? null : 'Indica el titular de la tarjeta.',
    ultimos4: /^\d{4}$/.test(t.ultimos4) ? null : 'Los 4 últimos dígitos.',
    mes: mesValido ? null : 'Mes de 1 a 12.',
    anio: !anioValido ? 'Año no válido.' : vencida ? 'La tarjeta está vencida.' : null,
  };
}
