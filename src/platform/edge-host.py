# Proceso persistente de edge-tts para Alba. Lo arranca src/platform/edge-voice.mjs.
# Importar edge_tts tarda varios segundos; asi se hace una sola vez.
# Recibe ordenes JSON por stdin (una por linea) y responde una linea JSON:
#   {"id":1,"op":"synth","text":"...","out":"C:\\...\\a.mp3","voice":"es-MX-DaliaNeural","rate":"+0%","volume":"+0%"}
#   -> {"id":1,"ok":true,"words":[[inicio_ms, duracion_ms], ...]}
# Necesita internet: el texto viaja a Microsoft para sintetizarse.
import asyncio
import json
import sys

import edge_tts

DEFAULT_VOICE = "es-MX-DaliaNeural"


def reply(payload):
    sys.stdout.write(json.dumps(payload) + "\n")
    sys.stdout.flush()


async def synth(request):
    options = dict(
        voice=request.get("voice") or DEFAULT_VOICE,
        rate=request.get("rate") or "+0%",
        volume=request.get("volume") or "+0%",
    )
    try:
        communicate = edge_tts.Communicate(request["text"], boundary="WordBoundary", **options)
    except TypeError:
        # Versiones antiguas de edge-tts sin la opcion `boundary`.
        communicate = edge_tts.Communicate(request["text"], **options)
    words = []
    with open(request["out"], "wb") as audio:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                # offset y duration vienen en unidades de 100 ns.
                words.append([round(chunk["offset"] / 10000), round(chunk["duration"] / 10000)])
    return {"words": words}


async def main():
    sys.stdin.reconfigure(encoding="utf-8")
    loop = asyncio.get_running_loop()
    reply({"id": 0, "ok": True, "ready": True, "version": getattr(edge_tts, "__version__", "?")})
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        line = line.strip()
        if not line:
            continue
        request_id = None
        try:
            request = json.loads(line)
            request_id = request.get("id")
            if request.get("op") == "synth":
                reply({"id": request_id, "ok": True, **(await synth(request))})
            elif request.get("op") == "ping":
                reply({"id": request_id, "ok": True})
            else:
                reply({"id": request_id, "ok": False, "error": "unknown-op"})
        except Exception as error:  # noqa: BLE001 - se informa al bridge y se sigue
            reply({"id": request_id, "ok": False, "error": str(error) or error.__class__.__name__})


asyncio.run(main())
