"""Optional smoke test. Run with Chrome, Playwright for Python and ffmpeg (libx264)."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from unittest.mock import patch

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import start


def dummy_video(target):
    filters = ",".join(
        f"drawbox=x={x-12}:y={y-54}:w=24:h=54:color={color}:t=fill"
        for x, y, color in [(192, 270, "red"), (416, 270, "blue"),
                            (230, 166, "green"), (410, 166, "white")]
    )
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=0x293947:s=640x360:d=2",
                    "-vf", filters, "-c:v", "libx264", "-pix_fmt", "yuv420p", str(target)], check=True)


def check(page, url, temp, coach):
    page.set_default_timeout(9000)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(
        (url, "file:", "blob:", "data:")) else r.abort())
    page.goto(url)
    page.click("#play")
    page.wait_for_function("pos > 3.8")
    page.click("#play")
    page.click("[data-camera=top]")
    assert page.evaluate("camera==='top' && !playing")
    page.click("#ask")
    assert json.loads(page.locator("#requestData").text_content())["demo"]
    page.click("#decline")
    coach.assert_not_called()

    clip = temp / "synthetic.mp4"
    dummy_video(clip)
    page.click("#newGame")
    page.locator("#movieIn").set_input_files(clip)
    page.select_option("#fps", "6")
    page.click("#mode")
    canvas = page.locator("#setupCanvas")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    scale = min(box["width"]/640, box["height"]/360)
    points = [(77, 313), (563, 313), (512, 137), (128, 137)]
    for x, y in [(192, 270), (416, 270), (230, 166), (410, 166)]:
        points.extend([(x, y), (x, y-36)])
    for x, y in points:
        page.mouse.click(box["x"]+box["width"]/2+(x-320)*scale,
                         box["y"]+box["height"]/2+(y-180)*scale)
    page.click("#go")
    page.wait_for_function("match.mode==='shirt' && vid?.readyState>=2")
    assert page.evaluate("match.tracks.every(track=>track.length===13)")
    page.click("#rename")
    name = "Private</script> $&"
    page.fill("#renameIn", name)
    page.click("#ren")
    page.click("#ask")
    stats = page.locator("#requestData").text_content()
    assert "Private" not in stats and "synthetic" not in stats
    page.click("#confirmGPT")
    page.wait_for_selector("#coachResult")
    assert page.locator("#reply").text_content() == "<b>mock</b>"
    coach.assert_called_once()
    assert coach.call_args.args[0] == json.loads(stats)

    page.click("#stepR")
    pos = page.evaluate("pos")
    page.click("#portable")
    page.check("#withVideo")
    with page.expect_download() as download:
        page.click("#makeHTML")
    exported = temp / "result.html"
    download.value.save_as(exported)
    text = exported.read_text(encoding="utf8")
    assert "unit-test-placeholder" not in text and "<b>mock</b>" not in text
    page.context.set_offline(True)
    page.goto(exported.as_uri())
    page.wait_for_function("vid?.readyState>=2 && !vid.seeking")
    assert page.evaluate("match.names[0]") == name
    assert page.evaluate("Math.abs(vid.currentTime-pos)<.02 && match.mode==='shirt'")
    assert page.evaluate("pos") == pos
    page.set_viewport_size({"width": 390, "height": 844})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors


if __name__ == "__main__":
    with start.make_server(0, "unit-test-placeholder") as server, tempfile.TemporaryDirectory() as folder:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with patch("start.coach", return_value="<b>mock</b>") as gpt, sync_playwright() as pw:
                browser = pw.chromium.launch(channel="chrome", headless=True,
                                             args=["--disable-background-networking"])
                check(browser.new_page(), "http://"+server.host+"/", Path(folder), gpt)
                browser.close()
                print("OK: demo, four tracks, GPT preview, mock response, portable video, mobile")
        finally:
            server.shutdown()
