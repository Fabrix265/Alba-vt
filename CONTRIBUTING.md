# Contribuir a Alba-vt

¡Gracias por querer mejorar a Alba! Esta guía resume cómo está pensado el
proyecto para que tu cambio encaje a la primera.

## Preparar el entorno

```bash
git clone https://github.com/Fabrix265/Alba-vt.git
cd Alba-vt
npm run setup -- --mode fake --yes   # dependencias + .env con token, sin tocar nada global
npm test                             # usa el adapter fake: no necesitas VTube Studio
npm run demo -- --fake               # idle → thinking → coding → answering → idle
```

Requisitos: Node 24 o superior. Electron es una dependencia opcional (solo para
la ventana PNGTuber y el panel); VTube Studio solo hace falta para el modo
`vtuber`.

## Cómo está organizado

Lee el [README](README.md#estructura-del-proyecto) para el mapa del repo. Las reglas que
mantienen el diseño simple:

1. **El core no sabe quién le habla.** Cada cliente (`clients/<nombre>/`)
   traduce sus eventos al esquema canónico `{source, type, tool, ok, text, meta}`.
2. **Intenciones, no comandos de VTS.** El core emite intenciones (`coding`,
   `error`, `sleep`…); solo los adapters saben de VTS o de la ventana.
3. **Los plugins de cada agente son tontos.** Solo reenvían eventos por HTTP.
4. **Comportamiento = JSON.** Una reacción, comando, escena, recurso o modelo
   nuevo se agrega editando `config/`. Si para eso tienes que tocar código,
   abre primero un issue: probablemente falta algo en el diseño.
5. **Degradar, no romper.** Si falta un archivo, un permiso o un programa,
   Alba sigue funcionando y lo avisa **una vez por causa**.

## Qué se acepta (y qué no)

- Dependencias: solo `ws` y `dotenv` (y Electron opcional). Para agregar otra,
  propónla en un issue antes.
- Código: ESM puro (`.mjs`), sin bundler, sin rutas ni puertos de tu máquina
  (todo va en `config/` o `.env`).
- **Nunca** subas tokens, `.env`, rutas personales ni arte de terceros. Los
  modelos, PNG, GIF y sonidos viven en `assets/` (ignorado por git). Para
  compartir un avatar usa un [paquete de avatar](docs/avatar-packages.md) con
  licencia que permita redistribuirlo.
- El bridge escucha solo en `127.0.0.1` y rechaza peticiones de navegador: no
  lo cambies.

## Pruebas

- Cada cambio de comportamiento lleva su prueba en `test/` (Node test runner,
  sin dependencias extra).
- Las pruebas no pueden necesitar VTS, Electron, red ni voz: usa el adapter
  `fake` y los dobles de `test/fixtures/`.
- La CI corre en Windows, macOS y Linux: evita supuestos de un solo sistema.

## Agregar un cliente nuevo (otro agente de código)

Sigue [docs/adding-a-client.md](docs/adding-a-client.md) y el ejemplo de
`clients/claude-code/`: un traductor puro (fácil de probar) y un punto de
entrada mínimo que solo reenvía.

## Pull requests

- Cambios pequeños, un commit por paso lógico.
- Describe cómo lo probaste (la plantilla del PR te lo pregunta).
- Si cambias algo que ve el usuario, actualiza `docs/`.

## Reportar un problema

Abre un issue con la salida de `npm run doctor` (ya oculta los tokens), el modo
(`pngtuber`/`vtuber`), el agente y tu sistema operativo.
