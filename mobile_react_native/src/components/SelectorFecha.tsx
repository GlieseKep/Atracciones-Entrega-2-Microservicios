import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from '../theme';
import { aIso, desdeIso, formatoFecha, hoyEcuador } from '../utils/fechas';

interface Props {
  /** `YYYY-MM-DD` o `null` si todavía no se elige. */
  valor: string | null;
  onCambio: (iso: string) => void;
}

/** Calendario nativo con fecha mínima hoy (Ecuador). En Android es un diálogo; en iOS se despliega debajo. */
export function SelectorFecha({ valor, onCambio }: Props) {
  const [abierto, setAbierto] = useState(false);
  const hoy = hoyEcuador();
  // La comparación final es por texto: si el calendario dejara pasar un día anterior, se ignora.
  const elegir = (fecha: Date) => {
    const iso = aIso(fecha);
    if (iso >= hoyEcuador()) onCambio(iso);
  };
  const comunes = { value: desdeIso(valor ?? hoy), minimumDate: inicioDelDia(hoy) };

  const abrir = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ ...comunes, mode: 'date', onValueChange: (_e, fecha) => elegir(fecha) });
    } else setAbierto((v) => !v);
  };

  return (
    <View>
      <Pressable onPress={abrir} accessibilityRole="button" style={({ pressed }) => [styles.boton, pressed && styles.presionado]}>
        <Text style={[styles.texto, !valor && styles.sinElegir]}>{valor ? formatoFecha(valor) : 'Seleccionar fecha'}</Text>
      </Pressable>
      {abierto && Platform.OS === 'ios' ? (
        <DateTimePicker {...comunes} mode="date" display="inline" locale="es-EC" accentColor={colores.marca} onValueChange={(_e, fecha) => elegir(fecha)} />
      ) : null}
    </View>
  );
}

function inicioDelDia(iso: string): Date {
  const f = desdeIso(iso);
  f.setHours(0, 0, 0, 0);
  return f;
}

const styles = StyleSheet.create({
  boton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 18, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.pastilla, backgroundColor: colores.blanco },
  presionado: { opacity: 0.7 },
  texto: { color: colores.texto, fontSize: 16, fontWeight: '600' },
  sinElegir: { color: colores.textoSuave, fontWeight: '400' },
});
