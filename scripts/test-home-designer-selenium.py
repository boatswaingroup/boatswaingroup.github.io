#!/usr/bin/env python3
"""Real Chromium regression tests for Boatswain Home Designer using Selenium."""
import json
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts"


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_args):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 4173), QuietHandler)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()

options = Options()
options.add_argument("--headless=new")
options.add_argument("--no-sandbox")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--window-size=1440,1100")
driver = None

try:
    driver = webdriver.Chrome(options=options)
    browser_errors = []
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": """
      window.addEventListener('error', e => {
        (window.__browserErrors ||= []).push(e.message || String(e.error));
      });
      window.addEventListener('unhandledrejection', e => {
        (window.__browserErrors ||= []).push(String(e.reason));
      });
    """})
    driver.get("http://127.0.0.1:4173/home-designer.html")
    wait = WebDriverWait(driver, 30)
    wait.until(lambda d: d.execute_script(
        "return !!window.BoatswainArchitecture && !!window.ClipperLib"
    ))

    results = driver.execute_async_script("""
      const done = arguments[0];
      try {
        const A = window.BoatswainArchitecture;
        const square = [
          {type:'wall',x:0,y:0,x2:10,y2:0},
          {type:'wall',x:10,y:0,x2:10,y2:10},
          {type:'wall',x:10,y:10,x2:0,y2:10},
          {type:'wall',x:0,y:10,x2:0,y2:0}
        ];
        const crossing = A.buildModel([
          {type:'wall',x:0,y:0,x2:10,y2:0},
          {type:'wall',x:5,y:-5,x2:5,y2:5}
        ],1,150);
        const concave = A.buildModel([
          {type:'wall',x:0,y:0,x2:6,y2:0},
          {type:'wall',x:6,y:0,x2:6,y2:2},
          {type:'wall',x:6,y:2,x2:2,y2:2},
          {type:'wall',x:2,y:2,x2:2,y2:6},
          {type:'wall',x:2,y:6,x2:0,y2:6},
          {type:'wall',x:0,y:6,x2:0,y2:0}
        ],1,150);
        const adjacent = A.buildModel([...square,{type:'wall',x:5,y:0,x2:5,y2:10}],1,150);
        const explicit = A.buildModel([
          {type:'roomPolygon',points:[{x:0,y:0},{x:6,y:0},{x:6,y:2},{x:2,y:2},{x:2,y:6},{x:0,y:6}]},
          {type:'shaft',x:.5,y:.5,x2:1.5,y2:1.5}
        ],1,150);
        const voids = A.buildModel([...square,
          {type:'shaft',x:2,y:2,x2:4,y2:4},
          {type:'shaft',x:3,y:2,x2:5,y2:4}
        ],1,150);
        const partial = A.buildModel([...square,{type:'shaft',x:9,y:9,x2:11,y2:11}],1,150);
        const openings = A.buildModel([
          {type:'wall',x:0,y:0,x2:8,y2:0},
          {type:'door',x:3,y:0,width:1.2,height:2.1,wallIndex:0},
          {type:'window',x:3.2,y:0,width:1.2,height:1.1,sill:.9,wallIndex:0}
        ],1,150,3);
        const tooWide = A.buildModel([
          {type:'wall',x:0,y:0,x2:3,y2:0},
          {type:'door',x:1.5,y:0,width:4,height:2.1,wallIndex:0}
        ],1,150,3);
        const project = A.buildProject({
          'Ground floor':[...square,{type:'stairs',x:2,y:2,width:1,run:4,targetFloor:'First floor'}],
          'First floor':square
        },1,150);
        done({
          engine:A.buildModel([{type:'wall',x:0,y:0,x2:4,y2:0},{type:'wall',x:4,y:0,x2:4,y2:4}],1,200).wallGeometry.engine,
          crossingSegments:crossing.metrics.splitWallSegmentCount,
          concaveArea:concave.rooms.reduce((n,r)=>n+r.areaSqm,0),
          adjacentRooms:adjacent.metrics.enclosedRoomCount,
          adjacentArea:adjacent.metrics.grossFloorAreaSqm,
          explicitArea:explicit.metrics.grossFloorAreaSqm,
          explicitVoid:explicit.metrics.voidAreaSqm,
          overlappingVoid: voids.metrics.voidAreaSqm,
          partialVoid:partial.metrics.voidAreaSqm,
          partialVoidFlag:partial.issues.some(i=>i.code==='VOID_OUTSIDE_ROOM'),
          openingOverlap:openings.issues.some(i=>i.code==='OPENING_OVERLAP'),
          openingBounds:tooWide.issues.some(i=>i.code==='OPENING_OUT_OF_BOUNDS'),
          destinationStairVoid:project.levels['First floor'].metrics.voidAreaSqm
        });
      } catch (e) { done({error:String(e.stack || e)}); }
    """)
    if "error" in results:
        raise AssertionError(results["error"])

    expected = {
        "engine": "clipper-lib-6.4.2",
        "crossingSegments": 4,
        "concaveArea": 20,
        "adjacentRooms": 2,
        "adjacentArea": 100,
        "explicitArea": 20,
        "explicitVoid": 1,
        "overlappingVoid": 6,
        "partialVoid": 0,
        "partialVoidFlag": True,
        "openingOverlap": True,
        "openingBounds": True,
        "destinationStairVoid": 4,
    }
    for key, value in expected.items():
        actual = results.get(key)
        assert actual == value, f"{key}: expected {value!r}, received {actual!r}"

    assert driver.find_element(By.ID, "plan").is_displayed(), "2D canvas should render"
    notice = driver.find_element(By.CSS_SELECTOR, ".measurement-notice")
    assert "not certified CAD/BIM" in notice.text, "Engineering limitation notice should be visible"
    driver.find_element(By.CSS_SELECTOR, '[data-tool="wall"]').click()
    canvas = driver.find_element(By.ID, "plan")
    driver.execute_script("""
      const c=arguments[0], r=c.getBoundingClientRect();
      const click=(x,y)=>{c.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+x,clientY:r.top+y}));};
      click(140,140); click(252,140);
    """, canvas)
    assert driver.find_element(By.ID, "wallCount").text == "1", "Canvas wall placement should work"

    # Exercise the 3D animation studio, timeline and camera path in a real browser.
    animation_button = driver.find_element(By.ID, "start3dAnimation")
    assert animation_button.is_displayed() and animation_button.is_enabled(), "3D animation action should be available"
    animation_button.click()
    assert driver.find_element(By.ID, "walkView").is_displayed(), "Starting animation should switch to the 3D view"
    status = driver.find_element(By.ID, "animationStatus")
    wait.until(lambda d: "3D build animation" in d.find_element(By.ID, "animationStatus").text)
    driver.find_element(By.ID, "addCameraKeyframeBtn").click()
    assert "1 keyframe" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Camera keyframe should be recorded"
    driver.execute_script("""
      const slider=document.getElementById('animationTimeline');
      slider.value='50';
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    """)
    driver.find_element(By.ID, "addCameraKeyframeBtn").click()
    assert "2 keyframes" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Second camera keyframe should extend the camera path"
    play_button = driver.find_element(By.ID, "animationPlayBtn")
    play_button.click()
    assert play_button.text == "Play", "Timeline playback should pause"
    play_button.click()
    assert play_button.text == "Pause", "Timeline playback should resume"
    wait.until(lambda d: "3D build animation complete" in d.find_element(By.ID, "animationStatus").text)
    driver.find_element(By.ID, "clearCameraKeyframesBtn").click()
    assert "no keyframes" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Camera path should be clearable"

    driver.set_window_size(390, 844)
    assert driver.find_element(By.ID, "plan").is_displayed(), "2D canvas should remain visible on mobile"
    mobile_overflow = driver.execute_script("return document.documentElement.scrollWidth > window.innerWidth + 1")
    assert not mobile_overflow, "Mobile layout should not introduce horizontal page overflow"
    browser_errors = driver.execute_script("return window.__browserErrors || []")
    assert not browser_errors, "Browser JavaScript errors: " + " | ".join(browser_errors)
    print("Selenium + Chromium Home Designer tests passed: " + json.dumps(results, sort_keys=True))
except Exception:
    if driver:
        ARTIFACTS.mkdir(parents=True, exist_ok=True)
        driver.save_screenshot(str(ARTIFACTS / "home-designer-failure.png"))
    raise
finally:
    if driver:
        driver.quit()
    server.shutdown()
    server.server_close()
