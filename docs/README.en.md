# Pickleball Replay

Explore a doubles rally in a rotatable 3D court, compare positioning at the same instant and export the replay for a partner or coach. The app and coaching text are in Russian. This guide maps the main controls to English.

[Download ZIP](https://github.com/riantseviavip/pickleball-replay/releases/latest/download/Pickleball-Replay.zip) · [Standalone HTML](https://github.com/riantseviavip/pickleball-replay/releases/latest/download/Pickleball-Replay.html) · [Русский](../README.md) · [MIT](../LICENSE)

![Interactive replay with four players and a marked ball trajectory](preview.png)

## Try the example

Open the standalone HTML or extract the project and open `index.html` in desktop Chrome or Edge. The six-second rally is hand-annotated. Press Space to play or pause, drag to orbit and scroll to zoom. Select a player with 1–4 and step with the arrow keys. **Сверху** is the top view, **Мяч** follows the ball, and **Стопы** shows footwork.

## Analyze a video

1. Choose **Загрузить видео** and select a local MP4 (H.264). Use a fixed camera with all four court corners visible. You can also capture a browser tab where supported. A pasted link alone does not import frames.
2. The entire recording is selected by default. Try a short stretch at 6 fps first. Split the recording when the camera angle or the teams' ends change.
3. Click the four court corners clockwise or counterclockwise in this specific order from the camera's perspective — near left, near right, far right, far left. Check the projected net and kitchen lines.
4. Press **Разобрать всех** to run MediaPipe on your device. It downloads runtime files from jsDelivr and a model from Google Storage. For offline tracking use **По цвету формы** and mark each player's feet and shirt center in turn. On macOS the local launcher can also use Apple Vision with Xcode or Command Line Tools installed.
5. Check all four tracks against the source video. Team A is near the camera and appears on the left in top view. **Имя** edits a player name. **Уточнить позицию** corrects a position. Occlusions can cause missing or swapped tracks.
6. Tag shots in order with **Отметить** and mark floor contacts with **Уточнить отскок**. Bright moving spots are candidates. Ball height and trajectory between events are estimates. One camera cannot resolve every contact.

**У кухни** is the share of observed time near the kitchen line. **В линию** is the share of joint observations with at most one meter of depth difference. **Путь** is approximate distance traveled. Coverage includes short interpolations. Alternative positions are illustrative coaching suggestions. The app does not predict the winner, referee line calls or calculate DUPR.

## Optional local launcher

Use Python 3.10+ and the extracted ZIP. No pip packages are needed to run the app.

```sh
python3 start.py
```

This opens a loopback-only viewer at `http://127.0.0.1:8775/`. Press Ctrl+C in the terminal to stop it. Use `--port 8776` if needed.

For optional GPT feedback, run `python3 start.py --gpt`, `Start.command` on macOS or `Start.bat` on Windows. Enter your own [OpenAI API key](https://platform.openai.com/api-keys) at the hidden terminal prompt or press Enter to skip. The launcher also supports `OPENAI_API_KEY` with `--gpt` and `OPENAI_MODEL` (default `gpt-5.4-mini`).

**Разбор GPT** opens a preview. Expand **Что будет отправлено** to review the numeric summary. **Отправить в OpenAI** confirms one [billable API request](https://openai.com/api/pricing/). The local server sends coaching instructions, duration, a demo flag, aggregate percentages and counts for four anonymous slots. No video, player names or notes are included. The app does not write the key to disk or send it to the browser. Never post it in an issue.

## Export

- **Сохранить** saves in this browser. The arrow next to Blender downloads a JSON backup without footage. Restore it via **Мои матчи → Открыть JSON**.
- **HTML** in the Python launcher builds a portable interactive file. Video is optional. If selected, the **entire original file including audio** is embedded even when you analyze a short section. Review names and annotations before sharing.
- **Скачать разбор** downloads the text report. **Записать повтор** records the synchronized replay without audio in MP4 or WebM where supported.
- **Blender** exports scene data as JSON. With Blender 5 in PATH, run the following command from the project folder.

```sh
blender -b --factory-startup --python-exit-code 1 -P blender/build_replay.py -- match.json -o replay.blend
```

The browser uses a Canvas renderer. Blender builds a separate editable scene from the tracking data.

## Tests

`python3 -m unittest discover -s tests` runs the standard-library tests. The optional `python3 tests/browser_smoke.py` requires Chrome, Playwright for Python and FFmpeg with libx264. Both checks use a simulated OpenAI response.
