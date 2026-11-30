import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Boletos, Tarifas } from '../types';

/** Lo elegido en el detalle: todo lo que necesita la reserva. */
export type Seleccion = {
  atraccionId: string;
  nombre: string;
  tarifas: Tarifas;
  fecha: string;
  slotId: string;
  hora: string;
  boletos: Boletos;
};

export type Rutas = {
  Catalogo: undefined;
  Detalle: { id: string; nombre: string };
  Confirmacion: Seleccion;
  Voucher: { id: string };
  MisReservas: undefined;
  /** `destino`: la reserva que se retoma al entrar. */
  Login: { destino?: Seleccion; correo?: string; aviso?: string } | undefined;
  Registro: { destino?: Seleccion } | undefined;
};

export type PropsPantalla<R extends keyof Rutas> = NativeStackScreenProps<Rutas, R>;

/** Tras iniciar sesión: sigue con la reserva pendiente o vuelve a donde estaba. */
export function irTrasSesion(navigation: NativeStackNavigationProp<Rutas>, destino: Seleccion | undefined): void {
  if (destino) navigation.replace('Confirmacion', destino);
  else if (navigation.canGoBack()) navigation.goBack();
  else navigation.replace('Catalogo');
}
