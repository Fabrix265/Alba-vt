# Creditos y licencias

El codigo de Alba-vt es MIT. El arte de terceros **no se distribuye con este
repositorio**: los modelos Live2D y las imagenes viven en `assets/`, que git
ignora. Cada recurso conserva su propia licencia.

Proyecto no oficial: no esta afiliado a VTube Studio, Live2D Inc. ni a los
agentes de codigo con los que se integra.

## Modelos Live2D

Los modelos de muestra que trae VTube Studio se cargan desde la instalacion de
VTube Studio; no se copian al repositorio. Anota aqui cada modelo que uses con
su autor, enlace y licencia.

| Modelo | Autor | Enlace | Licencia |
|---|---|---|---|
| Akari (muestra de VTube Studio) | DenchiSoft / Live2D | https://denchisoft.com/ | Uso segun la licencia de VTube Studio |
| | | | |

## Recursos (props, sonidos, overlays)

| Id | Autor | Enlace | Licencia |
|---|---|---|---|
| | | | |

## Software de terceros

| Proyecto | Licencia |
|---|---|
| [VTube Studio](https://denchisoft.com/) | Propietario |
| [Live2D Cubism](https://www.live2d.com/) | Propietario |
| [ws](https://github.com/websockets/ws) | MIT |
| [dotenv](https://github.com/motdotla/dotenv) | BSD-2-Clause |
| [Electron](https://www.electronjs.org/) (dependencia opcional: ventana PNGTuber y panel) | MIT |
| [edge-tts](https://github.com/rany2/edge-tts) (opcional; lo instalas tú con `pip`, no se distribuye) | LGPL-3.0 |

### Voces

- **Voz de Edge (edge-tts):** usa el servicio de voces en línea de Microsoft
  Edge; el texto que dice Alba viaja a Microsoft para sintetizarse. Las voces
  son de Microsoft y su uso queda sujeto a sus condiciones. Alba no guarda ni
  redistribuye el audio (se borra a los pocos segundos).
- **Voz de Windows (SAPI):** voces instaladas en tu Windows; funcionan sin
  conexión y se rigen por la licencia de Windows.

## Paquetes de avatar

Si instalas un [paquete de avatar](docs/avatar-packages.md), `npm run avatar --
install` te muestra la fila con su autor, enlace y licencia para copiarla aquí.
