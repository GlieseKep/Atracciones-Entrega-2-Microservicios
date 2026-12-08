# Plan: BFF de la app móvil (mobile-bff)

Plan para dar a la app móvil ([PLAN_MIGRACION_REACT_NATIVE.md](PLAN_MIGRACION_REACT_NATIVE.md)) su propio Backend For
Frontend. Estado: **plan aprobado para revisión, sin código todavía.** Las rutas y formatos salen del código del repositorio.

## 1. Objetivo y alcance

Un componente nuevo, `apps/mobile-bff`, pensado solo para la vista del cliente en móvil: catálogo, detalle, compra,
mis reservas, voucher y cancelación. Su fin es que la app sea más rápida (menos viajes desde el celular, respuestas
más chicas, caché del catálogo público).

**No** se programan APIs nuevas ni lógica de negocio: el BFF solo llama a operaciones que **ya existen** en el ESB.
No se modifican los microservicios, el ESB, GraphQL ni la Partner API.

## 2. Arquitectura

Mismo patrón que el portal web con su BFF (GraphQL): una sola pasada por el Gateway y, detrás, el ESB.

```
Web:    Navegador → Gateway ─/graphql──> GraphQL (BFF web)      ─┐
                                                                 ├─> ESB → microservicios
Móvil:  App       → Gateway ─/mobile/*─> mobile-bff (BFF móvil) ─┘
Sesión: App       → Gateway ─/api/v3/auth─> ms-identity   (igual que la web, sin BFF)
```

| # | Decisión | Motivo |
|---|---|---|
| A1 | El BFF llama al **ESB**, no a GraphQL ni a la Partner API | Un BFF no depende de otro BFF; es lo mismo que hace GraphQL |
| A2 | El Gateway autentica `/mobile/*` y firma el principal interno, como ya hace con `/graphql` | La autenticación queda en un solo lugar; el BFF no la reimplementa |
| A3 | La sesión (login, registro, refresh, logout) sigue por `/api/v3/auth` | Ya funciona así para la web; no aporta nada pasarla por el BFF |
| A4 | El BFF **nunca** vuelve a llamar al Gateway | Evita el doble salto, el doble conteo del límite por IP y que todos los usuarios queden con la IP 127.0.0.1 |
| A5 | Corre en la misma App Service, arrancado por `tools/launcher.mjs` | Se mantiene el despliegue actual (un proceso más) |

## 3. Operaciones del ESB que usa (todas existen)

| Ruta del BFF | Operación del ESB | Hoy la app la obtiene de |
|---|---|---|
| `GET /mobile/v1/categorias` | `catalog.listCategories` | Partner API |
| `GET /mobile/v1/atracciones?texto&categoria&pagina` | `catalog.searchAttractions` | Partner API |
| `GET /mobile/v1/atracciones/:id` | `catalog.getAttraction` | Partner API |
| `GET /mobile/v1/metodos-pago` | `payment.listMethods` (sin `TRANSFER`) | GraphQL |
| `GET /mobile/v1/atracciones/:id/turnos?fecha` | `inventory.getAvailability` | Partner API |
| `POST /mobile/v1/reservas` | `booking.createReservation` (idempotente) | Partner API |
| `GET /mobile/v1/reservas?pagina` | `booking.listReservations` | GraphQL |
| `GET /mobile/v1/reservas/:id` | `booking.getReservation` | Partner API |
| `POST /mobile/v1/reservas/:id/cancelar` | `booking.cancelReservation` (idempotente) | Partner API |

Revisión de pantallas: cada una hace una sola lectura principal (Detalle: ficha + turnos, que cambian con la fecha y
se sondean cada 10 s; Confirmación: métodos de pago), así que en la fase 1 no hay llamadas que agrupar. La ganancia
viene de la caché del BFF (categorías, ficha, métodos de pago), de que la app ya no use GraphQL y de la fase 2 (4.5).

## 4. Revisión de formatos de respuesta

### 4.1 Hallazgo principal

La Partner API **no transforma** las respuestas de estas operaciones: las reenvía tal como salen del ESB
(`apps/partner-api/src/handlers/catalog.ts`: *"Catalog, Inventory y Coupon ya responden con las formas del contrato:
aquí solo se enruta"*; `handlers/reservations.ts`: *"Booking aplica las reglas del contrato… la Partner API solo
enruta y fija los códigos HTTP"*). GraphQL tampoco: cada campo devuelve el JSON del servicio.

Conclusión: **lo que el BFF recibe del ESB es lo mismo que la app recibe hoy.** Los normalizadores de la app
(`mobile_react_native/src/types/index.ts`) siguen sirviendo sin cambios en la fase 1.

### 4.2 Lo que hoy hace la Partner API y el BFF debe replicar

| Operación | Lo que agrega la Partner API | Qué hace el BFF |
|---|---|---|
| `createReservation` | Exige `Idempotency-Key`, la copia al cuerpo como `idempotency_key` y la pasa al ESB; responde **201** | Igual: exige la cabecera, la copia al cuerpo y responde 201 |
| `cancelReservation` | Arma `{ idempotency_key, id, reason, solicitante }` con `solicitante = 'CLIENTE'` para usuarios | Igual, con `solicitante` fijo en `CLIENTE` (la app solo cancela como cliente) |
| `getAttraction`, `listCategories` | Caché (Redis o memoria) y `Cache-Control` público | Caché propia con `createCache` de platform |
| `getAvailability` | `Cache-Control: no-store` (tiempo real) | Igual, sin caché |
| Todas | Valida la petición contra el OpenAPI v3 y traduce los errores del validador | Ver 4.3 |

### 4.3 Lo que se pierde al no pasar por la Partner API

- **Validación contra el contrato OpenAPI.** Las reglas de negocio (turno, fecha, pasajeros, idempotencia) las aplica
  Booking, así que siguen vigentes, igual que para la web. El BFF valida solo lo suyo: tipos de `pagina`, formato de
  `fecha` (`YYYY-MM-DD`), presencia y formato UUID de `Idempotency-Key`.
- **Ajuste de códigos HTTP del contrato** (`ContractStatuses`). La app decide por `code` (`OUT_OF_STOCK`,
  `IDEMPOTENCY_IN_PROGRESS`…) y no por `status`, así que no le afecta. El BFF responde con el estado que trae el ESB.
- **Alias en español** (`atraccion_id`, `fecha`, `hora`). La app ya envía los nombres en inglés.

### 4.4 Errores

`EsbClient` ya convierte los errores de los servicios en `AppError`, y `createHttpService` los responde como
ProblemDetails. Resultado: **todos los errores del BFF salen en ProblemDetails**, también los que antes llegaban como
`errors[]` de GraphQL. La app puede borrar `desdeGraphql`.

### 4.5 Fase 2 (opcional): respuestas recortadas

Una vez estable, el BFF puede devolver solo los campos que leen los normalizadores de la app y mover esa normalización
al servidor (la app queda más simple y recibe menos bytes). Se deja fuera de la fase 1 para no cambiar dos cosas a la vez.

## 5. Cambios por componente

| Componente | Cambio |
|---|---|
| `apps/mobile-bff` (nuevo) | `config.ts`, `routes.ts`, `app.ts`, `main.ts`, `index.ts`. Express con `createHttpService`, `EsbClient`, `verifyInternalPrincipal` y `createCache` de `@atracciones/platform`. Puerto **3400**. |
| Gateway | `MOBILE_BFF_URL` opcional (como `GRAPHQL_URL`). Si existe: `/mobile/*` entra en `authentication()` y se envía por `proxy()`. Sin la variable, nada cambia. |
| `tools/launcher.mjs` | Proceso `mobile-bff` (`:3400`) y `MOBILE_BFF_URL` en el env del Gateway |
| `tools/package-microservices.mjs` | `apps/mobile-bff` en `APPS` |
| `.github/workflows/deploy-azure.yml` | `apps/mobile-bff` en `tsc -b` y en `paths` |
| Monorepo | `workspaces` del `package.json` raíz, `tsconfig.build.json` y `package-lock.json` (con `npm install`; si no, `npm ci` falla en CI) |
| `start-microservices.ps1` | Entrada `mobile-bff` y `MOBILE_BFF_URL` en el Gateway |
| App móvil | `config.ts`: `${origen}/mobile/v1` además de `${origen}/api/v3` (solo para auth). `client.ts`: sin `consultar` (GraphQL). `src/api/*`: rutas nuevas con las mismas firmas, así que las pantallas no cambian. `errors.ts`: sin `desdeGraphql`. |
| Docs | `mobile_react_native/AGENTS.md` (la regla "nunca modificar fuera de `mobile_react_native/`" ya no aplica a este plan), `PLAN_MIGRACION_REACT_NATIVE.md` §2 y la tabla de patrones del `README.md` |

## 6. Plazos, límite y memoria

- **Plazos:** el BFF espera lo que el `EsbClient` ya tiene configurado en el launcher (`ESB_CALL_TIMEOUT_MS` = 65 s;
  peor caso de una compra ≈ 60 s). Es un tope, no la duración normal. La app mantiene sus 45 s y reintenta con la
  misma `Idempotency-Key`, que Booking deduplica.
- **Límite por IP:** `/mobile/*` cae en el límite del Gateway como `/graphql`, una sola vez por petición (A4).
- **Memoria:** un proceso Node más en la App Service, tope de 128 MB (`--max-old-space-size`). Revisar el uso de
  memoria del plan en el portal de Azure antes de desplegar.

## 7. Pruebas

- **Unitarias del BFF** (`apps/mobile-bff/test/*.unit.test.ts`): `FakeHttpServer` como ESB. Cada ruta llama a la
  operación correcta con la entrada correcta; `Idempotency-Key` obligatoria y copiada al cuerpo; `solicitante` fijo;
  métodos de pago sin `TRANSFER`; errores del ESB salen como ProblemDetails; caché del catálogo.
- **Gateway** (`apps/gateway/test/app.unit.test.ts`): `/mobile/*` llega al BFF con principal firmado; sin
  `MOBILE_BFF_URL` responde 404; un `x-internal-principal` del cliente no llega al BFF con credencial.
- **App:** `npx tsc --noEmit`, `npx expo lint` y prueba manual en local: catálogo → detalle → compra → mis reservas →
  voucher → cancelar.

## 8. Orden de trabajo

1. `apps/mobile-bff` y sus pruebas.
2. Ruta `/mobile/*` en el Gateway y su prueba.
3. Launcher, empaquetado, workflow, workspaces y lockfile.
4. App móvil.
5. Documentación.

## 9. Riesgo conocido

**DEFECTO-01** (`Calidad/DEFECTOS_ENCONTRADOS.md`): una petición **anónima** conserva el `x-internal-principal` que
mande el cliente. Afecta hoy a `/graphql` y a la Partner API, y afectaría igual a `/mobile/*`. Este plan no lo corrige
(es del Gateway), pero el BFF solo acepta el principal verificado con `verifyInternalPrincipal`, así que un valor
inventado sin firma válida se descarta.

## 10. Detalle del paso 3: arranque, empaquetado y despliegue

Solo configuración: no cambia código de servicios, ESB, GraphQL, Partner API ni Gateway.

| Archivo | Cambio |
|---|---|
| `tools/launcher.mjs` | `PORTS['mobile-bff'] = 3400`; proceso `mobile-bff` (`apps/mobile-bff/dist/main.js`, 128 MB, antes del Gateway); `MOBILE_BFF_URL` en el env del Gateway |
| `tools/package-microservices.mjs` | `apps/mobile-bff` en `APPS` y en el comentario de uso |
| `.github/workflows/deploy-azure.yml` | `apps/mobile-bff/**` en `paths` y `apps/mobile-bff` en `tsc -b` |
| `tsconfig.build.json` | Referencia a `apps/mobile-bff` |
| `package.json` (raíz) | `apps/mobile-bff` en `workspaces` |
| `package-lock.json` | Lo regenera `npm install` en la raíz (lo ejecuta el usuario) |
| `start-microservices.ps1` | Entrada `mobile-bff` y `MOBILE_BFF_URL = 'http://127.0.0.1:3400'` en el Gateway |

`INTERNAL_TOKEN_SECRET`, `SERVICE_TOKEN` y `REDIS_URL` el BFF los hereda del entorno, igual que GraphQL.

**Verificación:** `npx tsc -b packages/platform apps/mobile-bff apps/gateway`, pruebas unitarias del BFF y del Gateway, y
`node tools/package-microservices.mjs` debe incluir `mobile-bff` en `out/microservices`.

**Despliegue (lo hace el usuario):** GitHub → Actions → "Desplegar en Azure App Service" → *Run workflow* sobre la rama
`feature/mobile-bff`. Un push a `main` también despliega, pero además redespliega el portal web. Después:
`GET https://tourgirls-gateway-mm.azurewebsites.net/mobile/v1/categorias` debe responder 200 en lugar de 404.

## 11. Detalle del paso 4: la app usa el BFF

El BFF ya responde en Azure (`/mobile/v1/categorias` 200, `/mobile/v1/reservas` sin sesión 401). Solo cambian archivos
de `mobile_react_native/src`; las pantallas no se tocan porque las funciones conservan su firma.

| Archivo | Cambio |
|---|---|
| `src/config.ts` | `MOBILE_V1 = ${origen}/mobile/v1`; se quita `GRAPHQL_URL`. `API_V3` queda solo para la sesión (`/auth`) |
| `src/api/client.ts` | `rest` recibe la base (`/api/v3` para auth, `/mobile/v1` para el resto); se borra `consultar` (GraphQL) |
| `src/api/catalogo.ts` | `GET /atracciones?texto&categoria&pagina`, `GET /atracciones/:id`, `GET /atracciones/:id/turnos?fecha`, `GET /categorias` |
| `src/api/reservas.ts` | `POST /reservas`, `GET /reservas?pagina&limite`, `GET /reservas/:id`, `POST /reservas/:id/cancelar` con `{ motivo }` |
| `src/api/pagos.ts` | `GET /metodos-pago` (se mantiene el filtro de `TRANSFER` en la app como respaldo) |
| `src/api/errors.ts` | Se quita `desdeGraphql`: todo llega como ProblemDetails |
| `src/api/auth.ts` | Sin cambios de rutas; usa la base `/api/v3` |

**Detalle a corregir:** al cancelar, el BFF lee `motivo`; la app hoy envía `reason`. Se envía `motivo`.

**Formatos:** el BFF reenvía lo que devuelve el ESB, igual que la Partner API y GraphQL (§4.1), así que los
normalizadores de `src/types/index.ts` no cambian.

**Verificación:** `npx tsc --noEmit`; prueba del cliente contra Azure en lecturas (catálogo, detalle, turnos, métodos de
pago y 401 en reservas sin sesión); el flujo con sesión (compra, mis reservas, voucher, cancelar) lo prueba el usuario con
una cuenta de prueba, porque escribe en producción. Después, APK nuevo.

**Rama:** `feature/mobile-bff` ya se unió a `main`; el trabajo sigue en una rama nueva (`feature/app-usa-bff`).
