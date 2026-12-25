# Experiencia de instalación

Componente `src/components/InstallDayflow.tsx` (detección de capacidades, no solo user-agent):

| Estado | Cuándo | Qué ve el usuario |
|---|---|---|
| `checking` | Primer render | «Comprobando tu dispositivo…» |
| `installed` | `display-mode: standalone` o `navigator.standalone` o evento `appinstalled` | «Ya está instalada» + Abrir |
| `available` | Llegó `beforeinstallprompt` | Botón **Instalar DAYFLOW** (abre el diálogo nativo tras el clic) |
| `installing` | Diálogo abierto | Botón desactivado |
| `ios` | iPhone/iPad | Guía paso a paso (Compartir → Añadir a pantalla de inicio) |
| `instructions` | Sin evento de instalación | Instrucciones por navegador + «usar en el navegador» |
| `dismissed` | El usuario canceló el diálogo | Instrucciones, sin volver a insistir |

Nunca se muestra un botón «Instalar» que no funcione. La tarjeta dentro de la app (`InstallCard`, en «Hoy») se puede cerrar y no vuelve a salir (`localStorage: df_install_dismissed`, dato no sensible; se borra al cerrar sesión).

Verificado: Lighthouse 11 (Chrome) marca la app como instalable. En el navegador integrado del entorno de desarrollo no hay instalación, y se mostraron correctamente las instrucciones de respaldo. **No se ha probado el diálogo nativo en un móvil real.**
