# Voz de Alba

Alba dice en voz alta lo mismo que escribe en su globo: sus frases propias y la
respuesta del agente (opencode o Claude Code), frase por frase. La boca se mueve con el **volumen real
del audio** (voz de Windows) o al ritmo de la frase (Edge).

Si no hay ninguna voz disponible, Alba **no se rompe**: sigue hablando con el
globo, avisa una vez en la terminal del bridge y `npm run doctor` te dice qué falta.

## Elegir la voz

En `.env`:

```dotenv
ALBA_VOICE=auto
```

| Valor | Qué hace |
|---|---|
| `auto` (por defecto) | Usa Edge si está instalado; si no, la voz de Windows **del idioma** de `ALBA_VOICE_LANG`; si no hay ninguna, sin voz |
| `edge-tts` | Solo Edge |
| `sapi` | Solo la voz de Windows |
| `off` | Sin voz (el globo y la boca siguen funcionando) |

También puedes cambiarla desde el [panel](panel.md) («Ajustes → Voz»).

## Las dos voces

| | **Edge (edge-tts)** | **Windows (SAPI)** |
|---|---|---|
| Cómo suena | Natural, voz neuronal | Robótica |
| Español | Muchas: México, España, Argentina, Colombia… | Solo si Windows tiene una voz en español instalada |
| Internet | **Sí**: el texto viaja a Microsoft para sintetizarse | No |
| Instalar | Python + `pip install edge-tts` | Nada (viene con Windows) |
| Retraso | ~1,3 s por frase, preparada mientras habla la anterior; al arrancar el bridge tarda unos 6 s en estar lista | ~0,3 s |
| Boca | Se abre en cada palabra y se cierra entre palabras | Sigue el volumen real del audio |

### Activar Edge (recomendado para español)

1. Necesitas Python (`python --version`).
2. Instala el paquete, fuera del proyecto, en tu Python:

   ```powershell
   pip install edge-tts
   ```

3. Reinicia `npm start`. La terminal dirá `voz: edge-tts (es-MX-DaliaNeural)`.

Para otra voz, pon su nombre en `ALBA_VOICE_NAME`; por ejemplo
`es-ES-ElviraNeural`, `es-AR-ElenaNeural` o `es-CO-SalomeNeural`. La lista
completa sale con `edge-tts --list-voices`.

Alba usa el `python` del PATH. Si edge-tts está instalado en otro Python,
indica su ruta completa con `ALBA_EDGE_TTS_PYTHON`.

> **Privacidad:** con Edge, lo que dice Alba (incluida la respuesta de
> opencode si `ALBA_SPEAK_RESPONSES=true`) se envía a Microsoft para generar el
> audio. Si no quieres eso, usa `ALBA_VOICE=sapi` u `off`.

### Activar una voz de Windows en español

Windows trae voces en español solo si las instalas: **Configuración → Hora e
idioma → Voz → Agregar voces** (o el paquete de idioma español). Después
reinicia `npm start` y ejecuta `npm run doctor`: debe decir
`Voz: Windows (SAPI): Microsoft …`.

Algunas voces nuevas de Windows solo están disponibles para el Narrador y no
para SAPI; si `doctor` sigue sin encontrarla, usa Edge.

## Ajustes

| Variable | Para qué | Por defecto |
|---|---|---|
| `ALBA_VOICE` | `auto`, `edge-tts`, `sapi` u `off` | `auto` |
| `ALBA_VOICE_LANG` | Idioma para elegir la voz de Windows | `es` |
| `ALBA_VOICE_NAME` | Nombre exacto de la voz (Windows o Edge) | vacío |
| `ALBA_VOICE_RATE` | Velocidad, de -10 a 10 (en Edge, cada punto es un 10 %: `2` = 20 % más rápida) | `0` |
| `ALBA_VOICE_VOLUME` | Volumen, de 0 a 100 | `90` |
| `ALBA_VOICE_MUTED` | Empezar silenciada (se activa desde el panel) | `false` |
| `ALBA_EDGE_TTS_PYTHON` | Python con edge-tts instalado, si no es `python` del PATH | vacío |

## Cómo funciona

- Cada frase se **sintetiza al ponerse en cola**, así la siguiente ya está lista
  cuando termina la actual.
- Cada frase dura lo que dura su audio, hasta la última palabra (sin el silencio
  final), y el globo se escribe a ese mismo ritmo. Alba vuelve a reposo cuando
  termina de hablar.
- Un mensaje nuevo al agente corta lo que quedaba por decir.
- Dormida (`alba good night`), Alba no habla.
- edge-tts corre en un proceso de Python que el bridge mantiene abierto
  (`src/platform/edge-host.py`): cargar el paquete tarda unos segundos, así que
  se hace una sola vez al arrancar.
- El audio se reproduce con Windows (un proceso de PowerShell que el bridge
  mantiene abierto: `src/platform/voice-host.ps1`). Los archivos temporales
  van a la carpeta temporal del sistema (`alba-voice`) y se borran solos.
- **macOS y Linux:** la voz de Windows no existe, pero edge-tts sí. El audio se
  reproduce con `afplay` (macOS) o con el primero que exista de `paplay`,
  `aplay`, `mpg123` o `ffplay` (Linux; para MP3 hace falta `mpg123` o `ffplay`,
  por ejemplo `sudo apt install mpg123`). Sin reproductor, Alba avisa una vez y
  sigue con el globo.

## Problemas

| Síntoma | Qué hacer |
|---|---|
| `doctor`: «no hay voz de Windows en "es" ni edge-tts instalado» | Instala edge-tts o una voz de Windows en español (arriba) |
| Habla en inglés con acento raro | Pusiste `ALBA_VOICE_LANG=en` o una voz inglesa en `ALBA_VOICE_NAME` |
| Edge falla de golpe | Microsoft cambió su servicio: `pip install -U edge-tts`. Mientras, usa `sapi` |
| No suena nada pero el globo sí | Revisa el volumen de Windows y que no esté silenciada en el panel |
| Se oye entrecortado | Baja la velocidad (`ALBA_VOICE_RATE=-2`) o usa Edge |
