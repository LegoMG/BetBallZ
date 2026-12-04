# BetBallZ

Casino virtual con temática Dragon Ball Z. Los usuarios se registran, inician sesión, recargan **Zeni** (créditos virtuales, sin dinero real) y consultan su saldo e historial de recargas. Cada usuario solo puede ver y modificar sus propios datos.

Proyecto de la Tarea 3: aplicación web integrada con Alpine.js, una API Express, MongoDB y autenticación con JWT.

- **URL pública:** `http://ELASTIC_IP_AQUI`
- **Elastic IP:** `ELASTIC_IP_AQUI`
- **Integrantes:** NOMBRE 1, NOMBRE 2
- **Proyecto seleccionado:** BetBallZ (casino virtual temática Dragon Ball Z)

> Los valores en MAYÚSCULAS se completan antes de entregar.

---

## 1. Arquitectura

```
 Navegador (HTML + CSS + Alpine.js + fetch)
        │
        │  HTTP (puerto 80)
        ▼
     Nginx ──────────────► sirve las vistas (.html, .css, .js, imágenes, JSON)
        │
        │  /api/*  (proxy inverso)
        ▼
 Express (Node.js, 127.0.0.1:3000)  ◄── administrado por PM2
        │
        │  mongodb://127.0.0.1:27017  (solo local)
        ▼
     MongoDB  (base `curso_web`)
```

- **Frontend:** vistas HTML con Bootstrap y Alpine.js. Se comunica con la API usando `fetch()`.
- **API:** Express. Valida los datos, firma y verifica los JWT, y aplica la autorización por usuario.
- **Base de datos:** MongoDB, que persiste los usuarios y las recargas.
- **Nginx:** entrega las vistas y redirige todo lo que empiece con `/api/` hacia Express.
- **PM2:** mantiene la API corriendo y la reinicia si se cae.

MongoDB y Express solo escuchan en `127.0.0.1`: no hay acceso directo desde internet. La única entrada pública es Nginx.

## 2. Estructura del proyecto

```
.
├── README.md
├── .gitignore
├── api/
│   ├── server.js            API Express (rutas, JWT, MongoDB)
│   ├── package.json
│   └── package-lock.json
└── html/
    ├── index.html           Inicio (lobby)
    ├── Planeta.html         Catálogo de juegos (carga datos/juegos.json con fetch)
    ├── Iniciar.html         Inicio de sesión
    ├── Registrar.html       Registro de usuarios
    ├── boveda.html          Bóveda de Zeni: saldo, recargas e historial (protegida)
    ├── blackjack.html       Juego: Blackjack (fichas de práctica)
    ├── tragamonedas.html    Juego: Tragamonedas Shenlong (fichas de práctica)
    ├── style.css            Estilos del tema
    ├── js/app.js            Lógica Alpine.js (sesión, llamarApi, componentes)
    ├── datos/juegos.json    Catálogo de juegos
    └── Imagenes/            Logo y banner
```

## 3. Rutas de la API

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| POST | `/api/registro` | **Pública** | Crea una cuenta (usuario, correo, clave). |
| POST | `/api/login` | **Pública** | Valida credenciales y entrega un JWT. |
| GET | `/api/perfil` | Protegida (JWT) | Devuelve usuario, correo y estado del usuario del token. |
| GET | `/api/saldo` | Protegida (JWT) | Devuelve el saldo de Zeni del usuario del token. |
| GET | `/api/recargas` | Protegida (JWT) | Lista las recargas del usuario del token (más recientes primero). |
| POST | `/api/recargas` | Protegida (JWT) | Registra una recarga y suma Zeni al saldo del usuario del token. |

Códigos de respuesta: `200` correcto, `201` creado, `400` datos inválidos, `401` token ausente, inválido o vencido (o credenciales incorrectas), `404` usuario no encontrado, `409` usuario o correo ya registrado, `500` error interno.

Ninguna ruta recibe el identificador del usuario por parámetro o cuerpo: el servidor lo toma **solo del token verificado**. Por eso un usuario no puede pedir los datos de otro.

## 4. Colecciones de MongoDB (base `curso_web`)

### `usuarios`

```json
{
  "_id": "ObjectId",
  "usuario": "Goku99",
  "usuarioNormalizado": "goku99",
  "correo": "goku@correo.com",
  "correoNormalizado": "goku@correo.com",
  "claveHash": "$2b$12$...",
  "activo": true,
  "saldo": 200,
  "creadoEn": "Date"
}
```

- `claveHash`: hash bcrypt (costo 12). La contraseña nunca se guarda ni se devuelve.
- Índices únicos en `usuarioNormalizado` y `correoNormalizado`.
- `saldo` se crea con la primera recarga (si no existe, la API devuelve 0).

### `recargas`

```json
{
  "_id": "ObjectId",
  "usuarioId": "ObjectId del dueño",
  "cantidad": 100,
  "total": 50000,
  "metodo": "Transferencia",
  "creadoEn": "Date"
}
```

- `usuarioId` asocia cada recarga con su dueño. Todas las consultas filtran por el `usuarioId` que viene del token.
- Índice `{ usuarioId: 1, creadoEn: -1 }`.
- El total (`cantidad × 500`) lo calcula el servidor, nunca el navegador.

## 5. Flujo de JWT

1. El usuario envía su usuario o correo y su clave a `POST /api/login`.
2. La API busca al usuario y compara la clave con `bcrypt.compare`. Si falla, responde `401`.
3. Si es correcta, firma un JWT con `JWT_SECRET`, con vencimiento de **2 horas**. El token contiene `sub` (el `_id` del usuario) y `usuario`.
4. El navegador guarda el token (`localStorage`, clave `tokenJwt`).
5. Cada petición a una ruta protegida envía la cabecera `Authorization: Bearer <token>` (función `llamarApi` de `js/app.js`).
6. El middleware `exigirToken` verifica la firma y el vencimiento. Si falta, es inválido o venció, responde `401`. Si es válido, guarda el id en `req.usuarioId` y la ruta usa solo ese id.
7. Si la API responde `401` a una petición con token, el frontend cierra la sesión y pide iniciar sesión de nuevo.

La clave de firma vive solo en una variable de entorno del servidor. No está en el repositorio ni llega al navegador.

## 6. Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `JWT_SECRET` | Sí | Clave para firmar y verificar los JWT. La API **no arranca** si falta. |
| `MONGODB_URI` | No | Conexión a MongoDB. Por defecto `mongodb://127.0.0.1:27017`. |

No se incluyen valores. Para generar un `JWT_SECRET` aleatorio:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 7. Ejecución

### En local

```bash
cd api
npm install
export JWT_SECRET="una-clave-larga-y-aleatoria"
node server.js          # API en 127.0.0.1:3000
```

Con MongoDB corriendo en `127.0.0.1:27017`. Las vistas de `html/` se sirven con cualquier servidor estático que redirija `/api/` a `127.0.0.1:3000`.

### Despliegue en AWS (EC2 con Elastic IP)

**Nginx** sirve la carpeta `html/` y redirige `/api/` hacia Express (ejemplo; ajusta las rutas):

```nginx
server {
    listen 80;
    root /home/ubuntu/html;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Comprobar y recargar la configuración: `sudo nginx -t && sudo systemctl reload nginx`.

**PM2** administra la API:

```bash
# Iniciar (la primera vez), pasando el secreto por entorno
cd /home/ubuntu/api
JWT_SECRET="..." pm2 start server.js --name api-usuarios
pm2 save                                   # recuerda la configuración
pm2 startup                                # arranque automático al reiniciar el servidor

# Operación diaria
pm2 list                                   # estado
pm2 logs api-usuarios --lines 20 --nostream
pm2 restart api-usuarios --update-env      # reiniciar (aplicando variables de entorno)
pm2 stop api-usuarios                      # detener
pm2 start api-usuarios                     # volver a iniciar
```

**Seguridad de red:** en el grupo de seguridad de AWS solo deben estar abiertos los puertos 22 (SSH) y 80 (HTTP). El puerto de MongoDB (27017) y el de la API (3000) **no** deben estar expuestos. Se comprueba con `sudo ss -tlnp | grep -E "27017|3000"` (deben aparecer solo en `127.0.0.1`) y revisando las reglas de entrada del grupo de seguridad en la consola de AWS.

**Resultado de la verificación:** _(pegar aquí la salida de `ss` y indicar las reglas del grupo de seguridad)_

## 8. Pruebas y resultados

Las pruebas se ejecutan desde la terminal del servidor. Se asume la API en `127.0.0.1:3000` (o la URL pública cambiando el host por `http://ELASTIC_IP_AQUI`; Nginx redirige `/api/`).

### 8.1 Registro e inicio de sesión (datos válidos e inválidos)

```bash
# Registro válido -> 201
curl -s -i -X POST http://127.0.0.1:3000/api/registro -H "Content-Type: application/json" \
  -d '{"usuario":"prueba1","correo":"prueba1@correo.com","clave":"clave12345"}'

# Registro inválido (clave corta) -> 400
curl -s -i -X POST http://127.0.0.1:3000/api/registro -H "Content-Type: application/json" \
  -d '{"usuario":"prueba2","correo":"prueba2@correo.com","clave":"123"}'

# Registro repetido -> 409
curl -s -i -X POST http://127.0.0.1:3000/api/registro -H "Content-Type: application/json" \
  -d '{"usuario":"prueba1","correo":"prueba1@correo.com","clave":"clave12345"}'

# Login válido -> 200 con token
curl -s -i -X POST http://127.0.0.1:3000/api/login -H "Content-Type: application/json" \
  -d '{"identificador":"prueba1","clave":"clave12345"}'

# Login con clave incorrecta -> 401
curl -s -i -X POST http://127.0.0.1:3000/api/login -H "Content-Type: application/json" \
  -d '{"identificador":"prueba1","clave":"incorrecta"}'
```

**Resultado:** _(pegar aquí lo obtenido)_

### 8.2 Las rutas internas rechazan solicitudes sin un JWT válido

```bash
curl -i http://127.0.0.1:3000/api/perfil
curl -i http://127.0.0.1:3000/api/saldo
curl -i http://127.0.0.1:3000/api/recargas
curl -i -X POST http://127.0.0.1:3000/api/recargas -H "Content-Type: application/json" \
  -d '{"cantidad":100,"metodo":"Transferencia"}'
```

Esperado: `401 Unauthorized` y `{"mensaje":"Falta el token. Inicia sesión."}` en las cuatro.

**Resultado observado (03-12-2026):** `GET /api/perfil` sin token respondió `HTTP/1.1 401 Unauthorized` con `{"mensaje":"Falta el token. Inicia sesión."}`. _(completar con las otras tres rutas)_

### 8.3 Token inválido o vencido no permite acceder

```bash
# Token inventado -> 401
curl -i http://127.0.0.1:3000/api/perfil -H "Authorization: Bearer abc"

# Token firmado con otra clave -> 401
cd /home/ubuntu/api
FALSO=$(node -e "console.log(require('jsonwebtoken').sign({sub:'507f1f77bcf86cd799439011'},'clave-falsa',{expiresIn:'1h'}))")
curl -i http://127.0.0.1:3000/api/perfil -H "Authorization: Bearer $FALSO"

# Token vencido: se firma con la clave real pero con 1 segundo de vida
VENCIDO=$(node -e "console.log(require('jsonwebtoken').sign({sub:'507f1f77bcf86cd799439011'},process.env.JWT_SECRET,{expiresIn:'1s'}))")
sleep 2
curl -i http://127.0.0.1:3000/api/perfil -H "Authorization: Bearer $VENCIDO"
```

(Para el token vencido, `JWT_SECRET` debe estar definida en esa terminal: `export JWT_SECRET="..."`.)

Esperado: `401` y `{"mensaje":"Token inválido o vencido."}` en los tres casos.

**Resultado observado (03-12-2026):** con `Authorization: Bearer abc` la API respondió `HTTP/1.1 401 Unauthorized`. _(completar con los otros dos casos)_

### 8.4 Un usuario no puede acceder a datos privados de otro

Con dos cuentas (`prueba1` y `prueba2`):

```bash
T1=$(curl -s -X POST http://127.0.0.1:3000/api/login -H "Content-Type: application/json" \
  -d '{"identificador":"prueba1","clave":"clave12345"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")
T2=$(curl -s -X POST http://127.0.0.1:3000/api/login -H "Content-Type: application/json" \
  -d '{"identificador":"prueba2","clave":"clave12345"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")

# prueba1 hace una recarga
curl -s -X POST http://127.0.0.1:3000/api/recargas -H "Authorization: Bearer $T1" \
  -H "Content-Type: application/json" -d '{"cantidad":100,"metodo":"Transferencia"}'

# prueba1 ve su recarga y su saldo
curl -s http://127.0.0.1:3000/api/recargas -H "Authorization: Bearer $T1"
curl -s http://127.0.0.1:3000/api/saldo -H "Authorization: Bearer $T1"

# prueba2 NO ve nada de prueba1: lista vacía y saldo 0
curl -s http://127.0.0.1:3000/api/recargas -H "Authorization: Bearer $T2"
curl -s http://127.0.0.1:3000/api/saldo -H "Authorization: Bearer $T2"
```

Esperado: `prueba1` ve su recarga y saldo 100; `prueba2` recibe `[]` y `{"saldo":0}`. La API no tiene ninguna ruta que acepte un id de usuario, así que no hay forma de pedir los datos de otro.

**Resultado:** _(pegar aquí lo obtenido)_

### 8.5 Los datos persisten después de reiniciar la API

```bash
curl -s http://127.0.0.1:3000/api/saldo -H "Authorization: Bearer $T1"
pm2 restart api-usuarios
sleep 2
curl -s http://127.0.0.1:3000/api/saldo -H "Authorization: Bearer $T1"
curl -s http://127.0.0.1:3000/api/recargas -H "Authorization: Bearer $T1"
```

Esperado: el saldo y el historial son los mismos antes y después del reinicio (los datos viven en MongoDB, no en la API).

**Resultado:** _(pegar aquí lo obtenido)_

### 8.6 El frontend publicado se comunica con la API mediante Nginx

1. Abrir `http://ELASTIC_IP_AQUI` en el navegador.
2. Registrar una cuenta, iniciar sesión y verificar que arriba aparece el nombre y el saldo.
3. Ir a la Bóveda, hacer una recarga y verificar que sube el saldo y aparece en el historial.
4. Desde la terminal, comprobar que `/api/` llega a Express a través de Nginx (sin token debe responder 401):

```bash
curl -i http://ELASTIC_IP_AQUI/api/perfil
```

**Resultado:** _(describir lo observado / adjuntar capturas)_

## 9. Seguridad: resumen

- Contraseñas con hash bcrypt (costo 12); nunca en texto plano ni en respuestas.
- JWT firmado, con vencimiento de 2 horas; clave en variable de entorno del servidor.
- Solo registro y login son públicos; el resto exige JWT y responde 401 si falta, es inválido o venció.
- Autorización en el servidor: cada consulta filtra por el id del token.
- Las respuestas de la API no incluyen hashes ni secretos.
- MongoDB y Express escuchan solo en `127.0.0.1`.
- Validación de datos en el navegador (comodidad) y en la API (seguridad).
- Límite de 20 KB al cuerpo de las peticiones JSON.

## 10. Juegos y trabajo futuro

Blackjack y Tragamonedas Shenlong funcionan con **fichas de práctica** guardadas en el navegador. No usan el saldo de Zeni ni dinero real. Esto es intencional: si el resultado de un juego se calculara en el navegador y luego se enviara a la API, cualquier usuario podría modificarlo. Para apostar Zeni de verdad, el servidor deberá decidir el resultado de cada partida (rutas protegidas y colección de apuestas); queda como trabajo futuro.

Otras mejoras posibles: validar la mayoría de edad también en la API, limitar intentos de inicio de sesión y servir el sitio por HTTPS.
