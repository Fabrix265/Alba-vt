# Panel de control

Maneja a Alba sin escribir comandos: ver su estado, lanzar expresiones, probar
escenas con su vista previa, activar o apagar reacciones automáticas, cambiar
de modo, silenciar la voz o los sonidos, dormirla y ejecutar el diagnóstico. Hay dos versiones con las
mismas funciones: **de escritorio** y **de terminal**.

El panel es un cliente más del bridge: no tiene lógica propia. Necesita que el
bridge esté arrancado con `npm start`.

## Abrirlo

```powershell
npm run panel             # ventana de escritorio
npm run panel:terminal    # en la terminal
npm run alba -- panel     # en la terminal (igual que el anterior)
```

En modo PNGTuber también se abre desde el icono de la bandeja → **Abrir panel
de control**. Si Electron no está instalado, `npm run panel` abre la versión de
terminal.

## Panel de escritorio

| Sección | Qué muestra o hace |
|---|---|
| Cabecera | Punto verde/rojo (conectado al bridge) y el modo actual |
| Estado | Despierta/dormida, escena, avatar (ventana o VTube Studio) y voz; casillas **Silenciar voz** y **Efectos de sonido**; botón **Dormir / despertar** y el atajo global configurado |
| Agentes | Quién envió eventos (opencode, claude-code, mcp…), cuántos, el último y hace cuánto |
| Acciones | Un botón por cada comando de `config/commands.json`. Los que pueden cerrar procesos (borde rojo) piden confirmación |
| Escenas | Vista previa del clip de cada escena (o su hotkey en VTuber) y botón **Probar**, que la pone como si el agente la provocara. La escena actual se resalta |
| Reacciones automáticas | Una casilla por regla de `config/rules.json`. Desmarcarla escribe `"enabled": false` en esa regla y se aplica al instante |
| Ajustes | Modo, voz, decir respuestas, estilo del globo, registro de eventos y sonidos. **Guardar y reiniciar** escribe `.env` y reinicia el bridge |
| Diagnóstico | Ejecuta `doctor` y muestra cada comprobación; abre `config/` y esta ayuda |

## Panel de terminal

```
 Alba · panel                                  ● conectada
 ──────────────────────────────────────────────────────────
 Alba    despierta · programando (coding)
 Modo    pngtuber
 Avatar  Ventana PNGTuber conectada
 Voz     Edge · es-MX-DaliaNeural

 Agentes
   opencode   41 eventos · tool.start (bash) · hace 3 s

 Acciones
   [1] good night            [2] ring ring             [3] lights out*
   [4] hello                 [5] focus                 [6] tea time
 ──────────────────────────────────────────────────────────
 tecla = acción · v voz · m modo · d doctor · r reiniciar · q salir
```

| Tecla | Acción |
|---|---|
| `1`–`9`, letras | Lanza el comando de esa tecla (los marcados con `*` piden confirmación) |
| `v` | Silenciar / activar la voz |
| `m` | Cambiar de modo (VTuber, PNGTuber, sin avatar) y reiniciar |
| `d` | Ejecutar `doctor` y mostrar avisos y errores |
| `r` | Reiniciar el bridge |
| `q` o Ctrl+C | Salir |

Sin una terminal interactiva (por ejemplo, redirigida a un archivo), muestra el
estado una vez y termina.

## Cambiar de modo y reinicio guiado

Al guardar ajustes o cambiar de modo, el panel:

1. Pide confirmación.
2. Escribe **solo** esa línea en `.env` (`ALBA_ADAPTER`, `ALBA_VOICE`,
   `ALBA_SPEAK_RESPONSES`, `ALBA_PET_BUBBLE` o `ALBA_LOG_EVENTS`). Nunca toca
   tokens ni comandos.
3. Reinicia el bridge: Alba se desconecta 1–2 segundos y vuelve con los cambios.
   En PNGTuber la ventana se cierra y se vuelve a abrir.

El reinicio automático funciona cuando arrancaste con `npm start`, que vigila
el bridge y lo vuelve a levantar. Si lo arrancaste con `npm run bridge` o
`node src/index.mjs`, los ajustes se guardan igual pero tienes que reiniciarlo a
mano (el panel lo avisa).

Si definiste una variable en la terminal antes de `npm start` (por ejemplo
`$env:ALBA_ADAPTER='fake'`), esa manda sobre `.env` y el panel no puede cambiarla.

## Seguridad

- El panel habla con el bridge en `127.0.0.1`, con el token de `.env` y sin
  cabecera `Origin`, igual que la CLI.
- `POST /control` (silenciar, guardar ajustes, reiniciar) exige token; reiniciar
  exige además `confirmed: true`.
- `lights out` y cualquier orden que pueda cerrar procesos sigue pidiendo
  confirmación.

## Diseño

La propuesta original y las decisiones tomadas están en
[ideas/panel.md](ideas/panel.md).
