# Proceso de voz de Alba para Windows. Lo arranca src/platform/windows-voice.mjs
# y recibe ordenes en JSON, una por linea, por stdin. Responde una linea JSON
# por orden en stdout. Sin red: usa la voz de Windows (SAPI) y el reproductor
# de Windows Media para el audio.
#   {"id":1,"op":"voices"}
#   {"id":2,"op":"synth","text":"...","out":"C:\\...\\a.wav","voice":"","culture":"es","rate":0,"volume":100}
#   {"id":3,"op":"play","path":"C:\\...\\a.wav","volume":90}
#   {"id":4,"op":"stop"}
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$player = $null
$wavPlayer = $null

function Reply($object) {
  [Console]::Out.WriteLine(($object | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}

function Find-Voice($name, $culture) {
  $voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo }
  if ($name) {
    $match = $voices | Where-Object { $_.Name -eq $name } | Select-Object -First 1
    if ($match) { return $match }
  }
  if ($culture) {
    return $voices | Where-Object { $_.Culture.Name -like "$culture*" } | Select-Object -First 1
  }
  return $null
}

# El reproductor de Windows Media necesita un ciclo de mensajes para avanzar:
# se lee stdin de forma asincrona y, mientras no llega nada, se atienden los
# mensajes de Windows.
Add-Type -AssemblyName System.Windows.Forms
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
$pending = $null

while ($true) {
  if ($null -eq $pending) { $pending = $reader.ReadLineAsync() }
  while (-not $pending.IsCompleted) {
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 15
  }
  $line = $pending.Result
  $pending = $null
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $request = $line | ConvertFrom-Json
    $id = $request.id
    switch ($request.op) {
      'voices' {
        $list = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object {
          @{ name = $_.VoiceInfo.Name; culture = $_.VoiceInfo.Culture.Name; gender = "$($_.VoiceInfo.Gender)" }
        })
        Reply @{ id = $id; ok = $true; voices = $list }
      }
      'synth' {
        $voice = Find-Voice $request.voice $request.culture
        if (-not $voice) { Reply @{ id = $id; ok = $false; error = 'no-voice' }; continue }
        $synth.SelectVoice($voice.Name)
        $synth.Rate = [Math]::Max(-10, [Math]::Min(10, [int]$request.rate))
        $synth.Volume = [Math]::Max(0, [Math]::Min(100, [int]$request.volume))
        $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
        $synth.SetOutputToWaveFile([string]$request.out, $format)
        $synth.Speak([string]$request.text)
        $synth.SetOutputToNull()
        Reply @{ id = $id; ok = $true; voice = $voice.Name }
      }
      'play' {
        $file = [string]$request.path
        if ($file.ToLower().EndsWith('.wav')) {
          # WAV: SoundPlayer reproduce en su propio hilo, sin bucle de mensajes.
          if ($null -ne $wavPlayer) { $wavPlayer.Stop() }
          $wavPlayer = New-Object System.Media.SoundPlayer $file
          $wavPlayer.Load()
          $wavPlayer.Play()
        } else {
          # MP3 (edge-tts): reproductor de Windows Media.
          if ($null -eq $player) { $player = New-Object -ComObject WMPlayer.OCX }
          $player.settings.volume = [Math]::Max(0, [Math]::Min(100, [int]$request.volume))
          $player.URL = $file
          $player.controls.play()
        }
        Reply @{ id = $id; ok = $true }
      }
      'stop' {
        if ($null -ne $wavPlayer) { $wavPlayer.Stop() }
        if ($null -ne $player) { $player.controls.stop() }
        Reply @{ id = $id; ok = $true }
      }
      default { Reply @{ id = $id; ok = $false; error = 'unknown-op' } }
    }
  } catch {
    Reply @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
$synth.Dispose()
