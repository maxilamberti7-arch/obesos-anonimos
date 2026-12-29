# Obesos Anónimos 💪

App instalable para el reto: 20 flexiones por día con video, multa de $2.000 al que falta, licencias votadas por el grupo, resumen mensual de deudas y avisos en el teléfono.

- **Web**: GitHub Pages (gratis)
- **Datos y videos**: Supabase (plan gratis)
- **Avisos y limpieza**: GitHub Actions (gratis)

Mientras `config.js` esté vacío, la app abre en **modo demo** con datos de ejemplo.

---

## Puesta en marcha (unos 20 minutos, una sola vez)

### 1. Supabase
1. Entrá a https://supabase.com → **New project** (región São Paulo). Guardá la contraseña de la base donde quieras; la app no la usa.
2. Menú **SQL Editor → New query** → pegá todo el contenido de `supabase/schema.sql` → **Run**. Tiene que decir "Success".
3. Menú **Project Settings → API** y copiá:
   - **Project URL**
   - **Publishable key** (Settings → API Keys)
   - **Secret key** (misma pantalla; es secreta: solo va en los secrets de GitHub, nunca en el código)

### 2. Claves de los avisos push
En una terminal con Node instalado:
```
npx web-push generate-vapid-keys
```
Devuelve una **Public Key** y una **Private Key**.

### 3. Configurar la app
Abrí `config.js` y completá `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `VAPID_PUBLIC_KEY` (la pública).

### 4. GitHub
1. Creá un repositorio **público** (por ejemplo `reto-flexiones`) y subí todos los archivos de esta carpeta, incluida la carpeta oculta `.github`.
2. **Settings → Pages** → Source: *Deploy from a branch* → `main` y `/ (root)` → Save.
3. **Settings → Secrets and variables → Actions → New repository secret**, cuatro veces:

   | Nombre | Valor |
   |---|---|
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_SERVICE_KEY` | Secret key (`sb_secret_...`) |
   | `VAPID_PUBLIC` | Public Key |
   | `VAPID_PRIVATE` | Private Key |

4. **Settings → Actions → General → Workflow permissions** → *Read and write permissions* (para el commit mensual que mantiene activos los horarios).

A los 2 minutos la app queda en `https://TU_USUARIO.github.io/reto-flexiones/`.

### 5. Crear el grupo
1. Abrí el link. El **primero que entra crea el grupo y queda como admin**: elegís tu nombre, tu PIN y el **código de invitación**.
2. En **Más → Administración** revisá las reglas (fecha de inicio: por defecto 1 de enero de 2027) y cargá los **datos de la cuenta** para transferir.
3. Pasales a tus amigos el link y el código de invitación.

### 6. En cada teléfono
- **Android (Chrome)**: menú ⋮ → *Instalar app*. Abrila → **Más → Activar avisos**.
- **iPhone (Safari)**: Compartir → *Agregar a inicio*. Abrila **desde ese ícono** → **Más → Activar avisos**. En iPhone los avisos solo funcionan con la app instalada.

Para probar los avisos: en GitHub, pestaña **Actions → Avisos → Run workflow → test**.

---

## Cómo funciona

| Tema | Regla |
|---|---|
| Día | Cierra a las 00:00 de Argentina. El día de hoy no es multa hasta que termina. |
| Castigo | $2.000 por día sin video (editable). Al entrar a la app después de faltar, aparece el sello rojo CASTIGO. |
| Inicio | Las multas corren desde la fecha de inicio. Quien se suma después arranca al día siguiente de sumarse. |
| Licencias | Se piden desde la app, con fechas y motivo. Se aprueban cuando vota a favor **más de la mitad del resto**. Con 5 miembros: 3 de 4. Con 2 votos en contra queda rechazada. |
| Videos | Se graban desde la app en baja resolución (unos 3 a 4 MB). También se puede subir uno ya grabado (hasta 50 MB). |
| Retención | Los videos se borran a los 7 días, **salvo** los que tengan ★ y el primer video de cada persona en cada mes. |
| Descarga | Cada video tiene un botón ⬇ para bajarlo al teléfono mientras siga guardado. |
| Las flexiones del mes | Resumen mensual en formato historias: números del grupo, premios (Gigachad, Moroso, Madrugador, Sobre la hora, Licenciado, El Zorro), video del mes y deudas. Se abre desde **Tabla** o desde el aviso del día 1. Cada placa se guarda o comparte como imagen. |
| Fotos de los premios | Cada premio del resumen mensual puede llevar una foto fija en lugar del emoji. Se define en `config.js > PREMIOS` (hoy los siete premios tienen foto). |
| Fondo | Fotos del grupo (`fondos/zorro.jpg`, `fondos/fiesta.jpg`, `fondos/espejo.jpg`, `fondos/dieta.jpg`) flotando de fondo y como polaroids en la pantalla de entrada. Para sumar o cambiar: subilas a `fondos/` y listalas en `config.js > STICKERS`. Si la lista queda vacía, vuelven los emojis. |
| Estrellas | 5 por persona por mes, no se puede destacar el video propio. Son la materia prima del resumen de fin de año. |
| Avisos | 9:00 (con frase trucha firmada por El Zorro, editables en `scripts/frases.mjs`), 20:00 y 23:00 a quien todavía no cumplió. Día 1 a las 10:00: deuda del mes anterior. GitHub puede demorarlos algunos minutos. |
| Pagos | El admin registra cada pago en **Deudas**; la deuda baja sola. |
| Correcciones | El admin toca un día en **Tabla** para darlo por cumplido o anularlo. |

Para cambiar los horarios de los avisos, editá los `cron` de `.github/workflows/avisos.yml` (están en UTC: Argentina + 3 horas) y la tabla `BY_CRON` de `scripts/notify.mjs`.

## Seguridad, en criollo
- La app solo puede **leer**. Todo lo que escribe pasa por funciones que verifican nombre + PIN, y el PIN se guarda cifrado.
- Tras 8 PIN incorrectos, ese usuario se bloquea 15 minutos.
- Cualquiera con el link puede ver nombres, cumplimientos y videos. Es un nivel de seguridad pensado para un grupo de amigos, no para datos sensibles.
- Si alguien olvida el PIN, el admin se lo cambia en **Más → Miembros → PIN**.

## Archivos
```
index.html · styles.css · app.js     la app
api.js                               conexión con Supabase (y datos de la demo)
wrapped.js                           Las flexiones del mes (historias y placas)
logic.js                             reglas de multas, rachas y licencias
config.js                            tus claves públicas
sw.js · manifest.webmanifest · icons instalación y avisos
supabase/schema.sql                  base de datos
scripts/notify.mjs · cleanup.mjs     avisos y limpieza de videos
scripts/test.mjs                     pruebas de las reglas (npm test)
.github/workflows/                   horarios automáticos
```
