/** `US$ 9.50`. */
export function formatoDinero(monto: number, moneda = 'USD'): string {
  return `${moneda === 'USD' ? 'US$' : moneda} ${monto.toFixed(2)}`;
}

/** Tarifa de un boleto: 0 es "Gratis" y `null`, un dato que la API no envió. */
export function formatoPrecio(monto: number | null, moneda = 'USD'): string {
  if (monto === null) return 'Precio no disponible';
  return monto === 0 ? 'Gratis' : formatoDinero(monto, moneda);
}
