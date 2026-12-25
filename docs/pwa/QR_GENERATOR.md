# Generador de QR

- Librería: `qrcode` (codificación estándar), corrección de errores **Q (25 %)**, zona tranquila de **4 módulos**, módulos `#111827` sobre blanco.
- Formatos (`/api/qr/<slug>?format=`): `svg`, `png` (2048 px), `png-transparent`, `svg-transparent`.
- Material imprimible (`/admin/qr-codes/<slug>/print?f=`): `a5`, `a4`, `story` (1080×1920), `post` (1080×1350). «Imprimir / Guardar PDF» usa el diálogo del navegador (tamaño de página A5/A4 por CSS).
- El QR nunca lleva logotipos ni dibujos encima; la decoración está en bloques separados.
- Destino: `APP_URL` + ruta aprobada (`/download`, `/register`, `/login`) + UTM. Sin `APP_URL` HTTPS, todo se marca **STAGING** (aviso, nombre de fichero `-STAGING`, banda «NO IMPRIMIR»). Nunca se inventa un dominio.
- Acceso: solo administradores (`DAYFLOW_ADMIN_EMAILS`).
