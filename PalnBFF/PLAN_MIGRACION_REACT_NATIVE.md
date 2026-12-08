# Plan de migración a React Native: TourGirls (Atracciones)

Plan para construir la app móvil del turista con Expo + TypeScript, según
[GUIA_MIGRACION_REACT_NATIVE_SOCIOS_RDA3.md](GUIA_MIGRACION_REACT_NATIVE_SOCIOS_RDA3.md) ("la guía").
Las rutas y reglas salen del código del repositorio. Las marcadas con ✔ se probaron además contra Azure el 2026-11-28,
solo con lecturas y sin sesión. No se creó ni canceló ninguna reserva.

## 1. Alcance

| Incluido | Excluido |
|---|---|
| Catálogo, detalle, turnos con cupos en vivo | Carrito (`cart*` existe en el backend, pero la guía lo prohíbe) |
| Iniciar sesión y crear cuenta (la compra lo exige) | Panel de administración, check-in del guía, reportes |
| Reserva directa con pago simulado | Transferencia bancaria (necesita enviar un comprobante aparte) |
| Mis Reservas, cancelación y voucher QR | Cupones, reseñas, facturas, perfil, recuperar contraseña |

**Regla de oro:** todo el código va en `mobile_react_native/`. No se toca backend, portal, contratos, CORS, workflows ni el
`package.json` raíz (la app **no** se agrega a `workspaces`). Esta carpeta `PalnBFF/` es solo documentación.

## 2. Arquitectura

```
App Expo ──HTTPS──> API Gateway (tourgirls-gateway-mm.azurewebsites.net)
                      ├─ /api/v3/auth/*   sesión → ms-identity
                      └─ /mobile/v1/*     todo lo demás → mobile-bff → ESB → microservicios
```

**Actualización:** la app ya no usa la Partner API ni GraphQL. Desde el paso 4 de
[PLAN_BFF_MOVIL.md](PLAN_BFF_MOVIL.md) habla con su propio BFF (`apps/mobile-bff`), que llama a las mismas operaciones
del ESB. La sesión sigue por `/api/v3/auth`. Las rutas actuales están en la §3 de ese plan; la §3 de este documento
describe la primera versión.

La compra llega al mismo `ms-booking` que usa el portal; solo cambia la puerta de entrada.

### Decisiones

| # | Decisión | Motivo |
|---|---|---|
| D1 | ~~Crear, ver y cancelar por REST v3; GraphQL para mis reservas y métodos de pago~~. **Ahora:** todo por el BFF móvil (`/mobile/v1`) con `Bearer <JWT>` | Una sola API pensada para la app, errores siempre en ProblemDetails y caché del catálogo. La compra sigue siendo un `POST` a reservas, como pide la guía |
| D2 | Nunca usar `X-API-Key` en la app | Es la credencial del socio: se podría extraer del APK y daría sus permisos |
| D3 | Variable `EXPO_PUBLIC_API_URL` con el **origen**, sin `/api/v3` | De ahí se derivan `${origen}/api/v3` (sesión) y `${origen}/mobile/v1` (BFF) |
| D4 | El QR contiene `voucher_qr_payload` **sin prefijo** | Ver §6.4: con el formato de ejemplo de la guía, el check-in responde `INVALID_VOUCHER` |
| D5 | Refresh token en `expo-secure-store`; access token en memoria | El refresh dura 7 días. No se guarda en AsyncStorage |
| D6 | Pantallas extra `Login` y `Registro` en el mismo stack | La guía (§5.2) pide implementar el login si la API protege rutas |

## 3. Tabla de rutas reales (§2.1 de la guía)

> **Primera versión.** La sesión (`/api/v3/auth`) sigue igual. El resto ahora va por el BFF móvil: ver la §3 de
> [PLAN_BFF_MOVIL.md](PLAN_BFF_MOVIL.md).

| Función | Método y ruta | Entrada | Respuesta |
|---|---|---|---|
| Listar catálogo ✔ | `POST /api/v3/atracciones/search` | `{ query?, categoria_id?, page, limit }`, `limit` ≤ 50 | `{ metadata: { total_results, page, total_pages… }, data: [...] }` |
| Detalle ✔ | `GET /api/v3/atracciones/{id}` | código público o slug | objeto |
| Disponibilidad ✔ | `GET /api/v3/atracciones/{id}/disponibilidad` | `?date=YYYY-MM-DD` | `{ time_slots: [...] }` (`[]` si no hay turnos) |
| Categorías ✔ | `GET /api/v3/atracciones/categorias` | ninguna | `[...]` |
| Registro | `POST /api/v3/auth/registro` | `{ correo, password, nombre, apellido, documento, telefono? }` | 201, usuario |
| Login | `POST /api/v3/auth/login` | `{ correo, password }` | `{ access_token, expires_in, refresh_token, usuario }` |
| Renovar sesión | `POST /api/v3/auth/refresh` | `{ refresh_token }` | igual que login, con refresh **nuevo** |
| Cerrar sesión | `POST /api/v3/auth/logout` | Bearer | 204 |
| Métodos de pago ✔ | GraphQL `paymentListMethods` | `{}` | `[{ id, codigo, nombre, requiere_datos }]` |
| Crear reserva | `POST /api/v3/atracciones/reservas` | Bearer, cabecera `Idempotency-Key` (UUID) y body de §6.2 | 201, reserva y cabecera `Location` |
| Mis reservas | GraphQL `bookingListReservations` | `{ page, limit }`, `limit` ≤ 50 | `{ total_results, items }` |
| Ver reserva | `GET /api/v3/atracciones/reservas/{id}` | Bearer; `id` = `reservation_id` | reserva |
| Cancelar | `POST /api/v3/atracciones/reservas/{id}/cancel` | Bearer, `Idempotency-Key` y `{ reason, solicitante: "CLIENTE" }` | 200, reserva `CANCELLED` |

No se usa `GET /api/v3/atracciones` para el catálogo: su respuesta no trae fotos, calificación ni cancelación ✔.
`bookingListReservations` sin token responde 401 ✔.

Crear reserva por REST:

```http
POST /api/v3/atracciones/reservas
Authorization: Bearer <access_token>
Idempotency-Key: <UUID v4>
X-Correlation-Id: <UUID>
Content-Type: application/json
```

Con JWT de usuario la reserva queda con canal `WEB` y pertenece a ese usuario, por lo que aparece en Mis Reservas. La
clave va solo en la **cabecera**: no hace falta `idempotency_key` en el body, y si se envía debe ser idéntica.

**Campo `tarjeta`:** no está en el YAML v3, pero `CreateReservaRequestV3` no prohíbe campos adicionales y la Partner API
reenvía el body completo. Sin él, una compra web con tarjeta responde `CARD_DATA_REQUIRED`. **Probado en local en la fase 1**
(backend real, PostgreSQL efímero): 201, tarjeta guardada y reserva `CONFIRMED` tras el webhook. No hace falta el respaldo GraphQL.

Una compra rechazada al iniciar el pago deja una reserva `CANCELLED` visible en Mis Reservas. Por eso la pantalla de
Confirmación debe validar los datos de la tarjeta antes de enviar.

Lecturas por GraphQL (`POST /graphql`):

```graphql
query MisReservas($input: JSON) { bookingListReservations(input: $input) }
query Metodos($input: JSON) { paymentListMethods(input: $input) }
```

## 4. Estructura

```
mobile_react_native/
├── App.tsx   app.json   eas.json   .gitignore   .env.example
└── src/
    ├── config.ts               origen, URL derivadas, tiempos
    ├── api/
    │   ├── client.ts           Axios, X-Correlation-Id, Bearer, refresh, REST y graphql()
    │   ├── errors.ts           ProblemDetails y errors[] de GraphQL → ApiError
    │   ├── auth.ts   catalogo.ts   reservas.ts   pagos.ts
    ├── types/index.ts          interfaces y normalizadores tolerantes
    ├── auth/AuthContext.tsx    sesión y SecureStore
    ├── hooks/                  useSondeo.ts   useMutacionIdempotente.ts
    ├── utils/                  fechas.ts   dinero.ts   validacion.ts
    ├── components/             Estados, Contador, ChipTurno, BadgeEstado, SelectorFecha
    ├── navigation/AppNavigator.tsx
    └── screens/                Catalogo, Detalle, Confirmacion, VoucherQr, MisReservas, Login, Registro
```

### Qué se porta del portal

Se **copia y adapta** (no se importa, para mantener la app aislada) desde `AtraccionesService-web/src/`:

| Origen | Destino | Cambio |
|---|---|---|
| `types/*.ts` | `types/index.ts` | Solo los del turista |
| `utils/api.ts` | `api/errors.ts` | Mismos códigos y mensajes |
| `features/auth/session.ts` | `auth/AuthContext.tsx` | SecureStore en vez de solo memoria |
| `utils/idempotency.ts` | `hooks/useMutacionIdempotente.ts` | `Crypto.randomUUID()` de `expo-crypto` |
| `hooks/usePolling.ts` | `hooks/useSondeo.ts` | `AppState` y foco de pantalla en vez de `document.hidden` |
| `utils/dates.ts`, `formatters.ts`, `validation.ts`, `features/attractions/slots.ts` | `utils/` | Sin `zod`, con funciones de validación simples |
| `styles/tokens.css` | constantes de tema | Marca `#c94d6b`, texto `#332326`, fondo `#fff9f7` |

## 5. Navegación

```
Catálogo ──> Detalle ──> Confirmación ──> VoucherQr
   │                         │ sin sesión: Login / Registro y vuelve con la selección
   └── cabecera: "Mis Reservas" ──> VoucherQr
```

Solo `native-stack`, sin pestañas inferiores. Tras comprar, se reemplaza `Confirmación` para que "atrás" no permita
reenviar. "Cerrar sesión" va en la cabecera de Mis Reservas.

## 6. Reglas por pantalla

### 6.1 Catálogo y detalle
- `FlatList` con cuatro estados (cargando, error, vacío, datos), pull-to-refresh y sondeo silencioso cada **12 s**.
- El catálogo actual tiene 25 atracciones ✔ y la búsqueda devuelve 10 por defecto. Pedir `limit: 50` y, si `total_pages` > 1, cargar el resto al llegar al final. Sin esto, una atracción nueva podría no verse en la evaluación.
- El sondeo refresca todas las páginas cargadas, no solo la primera.
- El detalle se cachea 30 s en el servidor, así que un cambio puede tardar ese tiempo en verse.
- Precio de referencia: `price.adult`. En las tarifas por boleto, **0 es "Gratis"**, no "no disponible": casi todas las atracciones tienen `infant: 0` ✔. No aplicar a los boletos la regla `precio > 0` del normalizador de la guía.
- Puede haber itinerario, inclusiones o calificación vacíos ✔: se oculta la sección.

### 6.2 Selección y confirmación
- Fecha mínima: hoy en `America/Guayaquil`. Enviar `YYYY-MM-DD` armado con la fecha local, nunca con `toISOString()`, que puede cambiar el día.
- Chips de turno con cupos, refrescados cada **10 s**. Deshabilitados si `AGOTADO`, si hay 0 cupos o menos que boletos.
- Contadores Adulto (mínimo 1), Niño, Tercera edad e Infante. **El infante ocupa cupo.** Suma ≤ cupos del turno.
- El total es una estimación; el definitivo es `total_price` de la respuesta.
- Titular precargado del perfil. Validar nombre y apellido, correo, teléfono (`09XXXXXXXX` o E.164) y documento.
- Métodos: los que devuelva `paymentListMethods`, menos `TRANSFER`. Con tarjeta se piden marca, titular, **últimos 4 dígitos**, mes y año. Nunca el número completo ni el CVV.

```jsonc
// body de POST /api/v3/atracciones/reservas
{
  "attraction_id": "3GdwkIAEDKjp",
  "slot_id": "slot-20261205-0800",   // debe coincidir con date y time
  "date": "2026-12-05",
  "time": "08:00 a.m.",              // tal como llegó en el turno
  "adult_count": 2, "child_count": 0, "senior_count": 0, "infant_count": 0,
  "customer": { "full_name": "", "email": "", "phone": "", "document_type": "CEDULA", "document_id": "" },
  "payment_method": { "method": "CREDIT_CARD" },
  "tarjeta": { "marca": "VISA", "ultimos4": "4242", "titular": "", "mes": 12, "anio": 2028, "pais": "EC" }
}
```

### 6.3 Idempotencia y timeouts
1. La clave se crea una vez por intento (`useRef`) y se asocia al payload: mismo payload, misma clave; si cambia, clave nueva.
2. Doble toque: bloqueo con un `ref` síncrono. Un `useState` no alcanza a bloquear dos toques seguidos.
3. Timeout de **45 s** en compra y cancelación, 20 s en lecturas. El ESB en Azure puede tardar hasta **60 s** en la compra (20 s × `ESB_TIMEOUT_FACTOR=3`), por lo que un timeout en la app **no** significa que falló.
4. Tras timeout, error de red, 429 o 5xx: conservar clave y payload, y ofrecer Reintentar.
5. `IDEMPOTENCY_IN_PROGRESS`: esperar unos segundos y reintentar con la misma clave. El servidor da por abandonada una solicitud a los 2 minutos.
6. La respuesta repetida es la guardada la primera vez: tras recibirla, releer con `GET /api/v3/atracciones/reservas/{id}`.
7. Decidir por el `code` del ProblemDetails, no solo por el estado HTTP: la Partner API ajusta los estados que el contrato no documenta (en cancelar, un 503 sale como 500 y un 422 como 400).
8. `IDEMPOTENCY_CONFLICT`: la clave se usó con otro body. Revisar Mis Reservas antes de generar una nueva.
9. `OUT_OF_STOCK` o `SLOT_TIME_MISMATCH`: volver a elegir turno, con clave nueva.

### 6.4 Voucher QR
- Valor del QR: `voucher_qr_payload`. El check-in lo separa por `.` y verifica una firma HMAC. Un QR con `BOOKING-RESERVA:<código>` o con un prefijo no pasa esa verificación.
- `reservation_code` (`DEC-XXXXXX`) se muestra como texto debajo.
- El pago se confirma por un webhook asíncrono, así que la compra puede volver como `PENDING`. Se muestra "Confirmando pago…" y se consulta la reserva cada 5 s hasta que cambie. El QR se muestra solo en `CONFIRMED` y `CHECKED_IN`.

### 6.5 Mis Reservas y cancelación
- Sondeo cada 12 s con `epochRef`: al cancelar o refrescar se incrementa y se descartan las respuestas anteriores.
- No usar el filtro `estado` del servidor: se aplica después de paginar y puede devolver páginas incompletas.
- Cancelar solo si `status === 'CONFIRMED'` y faltan ≥ 24 h. Una `PENDING` no se puede cancelar.
- Inicio del turno: combinar `date` y `time` (`08:00 a.m.`) en UTC-5. `new Date(date)` de la guía no sirve porque ignora la hora.
- Motivo de 1 a 500 caracteres y confirmación previa. Al terminar: pintar `CANCELLED`, recargar y mostrar el reembolso que devolvió la API.

| Estado de la API | Texto | Cancelar | QR |
|---|---|---|---|
| `PENDING` | Pago pendiente | No | No |
| `CONFIRMED` | Confirmada | Si faltan ≥ 24 h | Sí |
| `CHECKED_IN` | Check-in realizado | No | Sí |
| `COMPLETED` | Completada | No | No |
| `CANCELLED` | Cancelada | No | No |
| `EXPIRED` | Vencida | No | No |

### 6.6 Sesión
- Access token de 15 min: se renueva 30 s antes de vencer, o una vez ante un 401.
- **Cada refresh token sirve una sola vez.** Una única renovación a la vez (promesa compartida), y guardar el nuevo en SecureStore antes de seguir.
- En REST, un 401 llega como estado HTTP. GraphQL, en cambio, puede devolver **HTTP 200 con `errors[]`**: mirar siempre `errors[0].extensions.status` y `reason`. Un 401 ahí también cierra la sesión o pide renovarla.
- Si la renovación falla por red, no se borra la sesión. Solo se borra si el servidor la rechaza.
- Límite del Gateway: 300 solicitudes por minuto e IP por defecto, en `/graphql` y `/auth` (las rutas `/api/v3/atracciones` no tienen ese límite). Detener los sondeos al perder foco o ir a segundo plano.

## 7. Fases

| Fase | Trabajo | Terminada cuando |
|---|---|---|
| **0. Preparación** | Rama `feature/mobile-react-native`, proyecto Expo, dependencias, `.gitignore`, `eas.json` | Abre en un celular y `git status` no muestra cambios fuera de la carpeta, salvo esta documentación |
| **1. Base HTTP** | `config`, `client`, `errors`, tipos y normalizadores. Prueba del `POST` REST con JWT y `tarjeta` en el entorno local | El catálogo real se lee, un id inexistente muestra el `detail` (404) y la prueba responde 201, o se adopta el respaldo de §3 |
| **2. Catálogo** | Pantalla, búsqueda, categorías, paginación, sondeo | Se ven todas las atracciones; sin red aparece Reintentar |
| **3. Detalle y turnos** | Ficha, fecha, chips, contadores | Día sin turnos, agotado y cupos insuficientes se ven bien |
| **4. Sesión** | Login, registro, renovación, cierre | Cerrar y abrir la app conserva la sesión; pasan 15 min y sigue funcionando |
| **5. Compra** | Confirmación, pago, idempotencia | Doble toque y reintento tras corte de red crean **una** reserva |
| **6. Voucher y reservas** | QR, lista, cancelación | El check-in del portal acepta el QR; al cancelar no rebota el estado |
| **7. Verificación y APK** | `tsc`, pruebas de §9, EAS | El APK carga datos de Azure en un celular real |

Orden: 0 → 1 → (2 → 3 en paralelo con 4) → 5 → 6 → 7.

## 8. Instalación y APK

Un comando por línea en PowerShell. Desde la raíz del repositorio:

```powershell
npx create-expo-app mobile_react_native --template blank-typescript
cd mobile_react_native
npx expo install @react-navigation/native @react-navigation/native-stack react-native-screens react-native-safe-area-context
npx expo install react-native-svg react-native-qrcode-svg @react-native-community/datetimepicker expo-crypto expo-secure-store
npm install axios
npx expo install --check
npx tsc --noEmit
```

`expo-secure-store` es la única dependencia añadida a las de la guía. Antes de empezar, comprobar que el Expo Go instalado
admite la versión del SDK creada.

**Cuidado con `.env` en EAS:** está en `.gitignore`, así que puede no subirse a la compilación en la nube y el APK quedaría
con la URL de respaldo. Por eso la URL, que es pública, se fija en `eas.json`:

```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "android": { "buildType": "apk" },
      "env": { "EXPO_PUBLIC_API_URL": "https://tourgirls-gateway-mm.azurewebsites.net" }
    }
  }
}
```

`config.ts` debe fallar con un mensaje claro si falta la variable, sin una URL inventada de respaldo.

```powershell
npx eas-cli login
npx eas-cli build -p android --profile preview
```

EAS sube código a un servicio externo. Como la app está dentro de un repositorio mayor, revisar qué archivos incluye la
subida antes de confirmarla.

## 9. Pruebas de aceptación

| # | Prueba | Resultado esperado |
|---|---|---|
| 1 | Crear una atracción en el panel web | Aparece en la app por sondeo o pull-to-refresh |
| 2 | Búsqueda sin resultados | "No hay servicios disponibles" y Reintentar |
| 3 | Modo avión en cada pantalla | Error con Reintentar; el sondeo no borra lo mostrado |
| 4 | Agotar un turno desde el portal | El chip se deshabilita en unos 10 s |
| 5 | Doble toque en Confirmar | Una sola reserva y un solo descuento de cupos |
| 6 | Cortar la red durante la compra y reintentar | Misma reserva, sin duplicado |
| 7 | Boletos con infante | El infante descuenta cupo y se cobra su tarifa |
| 8 | Compra con tarjeta | Pasa de `PENDING` a `CONFIRMED` sola y muestra el QR |
| 9 | Escanear el QR en el check-in | Aceptado, sin `INVALID_VOUCHER` |
| 10 | Cancelar con más de 24 h | `CANCELLED`, reembolso visible y cupos devueltos |
| 11 | Reserva a menos de 24 h | Sin botón Cancelar |
| 12 | Cancelar durante un sondeo lento | La tarjeta no vuelve a `CONFIRMED` |
| 13 | Celular con otra zona horaria | Fecha, turno y regla de 24 h correctos |
| 14 | Buscar `X-API-Key`, `service_role`, `cart` y `admin` en `src/` | Sin resultados |

Las pruebas 4 a 10 escriben en **producción**: usar una cuenta y una atracción de prueba, y cancelar las reservas al
terminar. Las que reciben check-in ya no se pueden cancelar.

## 10. Riesgos

| Riesgo | Mitigación |
|---|---|
| Un push a `main` dispara `azure-static-web-apps-*.yml`, que **no filtra rutas** y redespliega el portal aunque solo cambie la app | Trabajar en la rama. Un PR hacia `main` también lo ejecuta: abrirlo solo cuando el equipo lo decida |
| `deploy-azure.yml` (backend) | Filtra rutas y `mobile_react_native/` no está en ellas. No tocar el `package-lock.json` raíz, que sí lo dispara |
| Metro toma paquetes del `node_modules` raíz | No agregar la app a `workspaces`; si hay versiones duplicadas, revisar con `npx expo-doctor` |
| Primera petición lenta en Azure | Estado de carga visible y timeout de 20 s con Reintentar |
| CORS en Expo Web | No cambiar el backend: probar en Expo Go, emulador o APK |
| El profesor exige el QR `BOOKING-RESERVA:` literal | Confirmarlo con él antes de la fase 6 (ver §11) |

## 11. Por confirmar

1. **D4:** el ejemplo de QR de la guía no funciona con nuestro check-in. La misma guía pide usar el identificador real del backend.
2. **D6:** Login y Registro no aparecen en el flujo mínimo de la guía, aunque §5.2 los permite.
3. El check-in móvil del guía no se migra: sigue en la web.

## 12. Checklist de entrega

- [ ] `git status` sin cambios fuera de `mobile_react_native/` (aparte de `PalnBFF/`).
- [ ] La app usa solo las rutas de §3.
- [ ] Sin carrito, administración, mocks, valores inventados ni pestañas inferiores.
- [ ] Sin claves ni secretos en el código.
- [ ] `npx tsc --noEmit` y `npx expo install --check` sin errores.
- [ ] Pruebas de §9 superadas en un celular real con el APK.
