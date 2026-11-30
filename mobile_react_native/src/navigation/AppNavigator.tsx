import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import { useSesion } from '../auth/AuthContext';
import { cerrarSesion } from '../auth/sesion';
import CatalogoScreen from '../screens/CatalogoScreen';
import ConfirmacionScreen from '../screens/ConfirmacionScreen';
import DetalleScreen from '../screens/DetalleScreen';
import LoginScreen from '../screens/LoginScreen';
import MisReservasScreen from '../screens/MisReservasScreen';
import RegistroScreen from '../screens/RegistroScreen';
import VoucherScreen from '../screens/VoucherScreen';
import { colores } from '../theme';
import type { Rutas } from './rutas';

const Stack = createNativeStackNavigator<Rutas>();

/** Única navegación de la app: un native-stack, sin pestañas. */
export default function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerTintColor: colores.texto, headerStyle: { backgroundColor: colores.blanco } }}>
      <Stack.Screen name="Catalogo" component={CatalogoScreen} options={({ navigation }) => ({ title: 'TourGirls', headerRight: () => <Accion texto="Mis Reservas" onPress={() => navigation.navigate('MisReservas')} /> })} />
      <Stack.Screen name="Detalle" component={DetalleScreen} options={({ route }) => ({ title: route.params.nombre })} />
      <Stack.Screen name="Confirmacion" component={ConfirmacionScreen} options={{ title: 'Confirmar reserva' }} />
      <Stack.Screen name="Voucher" component={VoucherScreen} options={{ title: 'Tu reserva' }} />
      <Stack.Screen name="MisReservas" component={MisReservasScreen} options={{ title: 'Mis Reservas', headerRight: () => <CerrarSesion /> }} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Iniciar sesión' }} />
      <Stack.Screen name="Registro" component={RegistroScreen} options={{ title: 'Crear cuenta' }} />
    </Stack.Navigator>
  );
}

function Accion({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.accion}>
      <Text style={styles.accionTexto}>{texto}</Text>
    </Pressable>
  );
}

function CerrarSesion() {
  const { estado } = useSesion();
  if (estado !== 'activa') return null;
  const confirmar = () =>
    Alert.alert('¿Cerrar sesión?', undefined, [
      { text: 'No', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: cerrarSesion },
    ]);
  return <Accion texto="Cerrar sesión" onPress={confirmar} />;
}

const styles = StyleSheet.create({
  accion: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  accionTexto: { color: colores.marca, fontWeight: '700' },
});
