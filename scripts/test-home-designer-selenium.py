#!/usr/bin/env python3
"""Real Chromium regression tests for Boatswain Home Designer using Selenium."""
import json
import struct
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts"


def write_minimal_glb(path: Path):
    """Create a tiny valid triangle GLB so model import is tested without a remote asset."""
    positions = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    indices = struct.pack("<3H", 0, 1, 2)
    binary = positions + indices
    document = {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": 36, "target": 34962},
            {"buffer": 0, "byteOffset": 36, "byteLength": 6, "target": 34963},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3",
             "min": [0, 0, 0], "max": [1, 1, 0]},
            {"bufferView": 1, "componentType": 5123, "count": 3, "type": "SCALAR"},
        ],
    }
    json_chunk = json.dumps(document, separators=(",", ":")).encode("utf-8")
    json_chunk += b" " * ((4 - len(json_chunk) % 4) % 4)
    binary += b"\0" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(json_chunk) + 8 + len(binary)
    path.write_bytes(
        b"glTF" + struct.pack("<II", 2, total)
        + struct.pack("<I4s", len(json_chunk), b"JSON") + json_chunk
        + struct.pack("<I4s", len(binary), b"BIN\0") + binary
    )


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
options.add_argument("--enable-webgl")
options.add_argument("--use-gl=angle")
options.add_argument("--use-angle=swiftshader")
options.add_argument("--enable-unsafe-swiftshader")
options.add_argument("--window-size=1440,1100")
# The suite asserts readiness explicitly; do not wait for remote imagery/fonts
# to finish downloading before moving between local app modules.
options.page_load_strategy = "eager"
driver = None

try:
    driver = webdriver.Chrome(options=options)
    driver.set_page_load_timeout(25)
    browser_errors = []
    driver.execute_cdp_cmd("Page.addScriptToEvaluateOnNewDocument", {"source": """
      // Keep Selenium's interaction/orientation suite light; the Playwright
      // smoke suite separately loads and validates the full Blender GLB.
      window.__BOATSWAIN_TEST_DISABLE_GLTF = true;
      // Simulate touch-first input so the phone/tablet orientation distinction
      // is tested independently of the desktop CI runner hardware.
      const nativeMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => query === '(pointer: coarse)'
        ? { matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }
        : nativeMatchMedia(query);
      window.addEventListener('error', e => {
        (window.__browserErrors ||= []).push((e.message || String(e.error)) + ' at ' + e.filename + ':' + e.lineno);
      });
      window.addEventListener('unhandledrejection', e => {
        (window.__browserErrors ||= []).push(String(e.reason));
      });
    """})
    # The public landing page stays clean; its single entry link must open the
    # dedicated full-screen Game World and create the 3D canvas only after click.
    driver.set_window_size(1440, 1100)
    driver.get("http://127.0.0.1:4173/")
    wait = WebDriverWait(driver, 30)
    assert not driver.find_element(By.ID, "estate-experience").is_displayed(), "Landing page must not show the 3D estate experience"
    assert driver.find_elements(By.CSS_SELECTOR, "#estate3dCanvas canvas") == [], "Landing page must not initialise a 3D canvas"
    game_entry = driver.find_element(By.ID, "enterGameWorld")
    assert game_entry.is_displayed(), f"Game World entry must be visible (element: {game_entry.get_attribute('outerHTML')})"
    assert game_entry.get_attribute("href").endswith("/?mode=game#estate-experience"), "Game World entry must navigate to the dedicated game route"
    game_entry.click()
    wait.until(lambda d: "game-mode" in (d.find_element(By.TAG_NAME, "body").get_attribute("class") or ""))
    wait.until(lambda d: d.find_element(By.CSS_SELECTOR, "#estate3dCanvas canvas").is_displayed())
    assert driver.find_element(By.ID, "estate-experience").is_displayed(), "Game World entry must reveal the 3D scene"
    assert not driver.find_element(By.CSS_SELECTOR, ".hero").is_displayed(), "Game World should open without the landing introduction"

    # Verify the dedicated landscape-first Game World entry and mobile orientation gate.
    driver.set_window_size(390, 844)
    driver.get("http://127.0.0.1:4173/?mode=game#estate-experience")
    wait = WebDriverWait(driver, 30)
    wait.until(lambda d: d.find_element(By.ID, "gameOrientationGate").is_displayed())
    assert "Turn your phone sideways" in driver.find_element(By.ID, "gameOrientationTitle").text, "Portrait users must receive a clear landscape instruction"
    tablet_state = driver.execute_script("return window.__boatswainGameOrientationUpdate({width:768,height:1024,pointerCoarse:true})")
    assert tablet_state["isPhone"] is False and tablet_state["required"] is False, "Portrait tablet must not be classified as a phone"
    assert not driver.find_element(By.ID, "gameOrientationGate").is_displayed(), "Portrait tablet must not be forced into landscape"
    phone_state = driver.execute_script("return window.__boatswainGameOrientationUpdate({width:390,height:844,pointerCoarse:true})")
    assert phone_state["required"] is True, "Portrait phone must retain the landscape gate"
    driver.set_window_size(1024, 768)
    driver.execute_script("window.__boatswainGameOrientationUpdate({width:1024,height:768,pointerCoarse:true})")
    wait.until(lambda d: d.execute_script("return document.body.classList.contains('game-ready')"))
    wait.until(lambda d: d.find_element(By.ID, "estate3dCanvas").is_displayed() and d.find_element(By.CSS_SELECTOR, "#estate3dCanvas canvas").is_displayed())
    assert driver.find_element(By.ID, "estate3dCanvas").is_displayed(), "Game World must reveal the 3D scene in landscape"
    world_menu = driver.find_element(By.CSS_SELECTOR, ".game-world-menu")
    assert world_menu.find_element(By.TAG_NAME, "summary").is_displayed(), "Game World destinations should be grouped behind one menu"
    driver.execute_script("arguments[0].open = true", world_menu)
    explore_menu = world_menu.find_element(By.CSS_SELECTOR, ".world-menu-group")
    driver.execute_script("arguments[0].open = true", explore_menu)
    assert driver.find_element(By.CSS_SELECTOR, ".game-world-toolbar a[href='./home-designer.html']").is_displayed(), "Game HUD menu should link into home building"
    assert driver.find_element(By.CSS_SELECTOR, ".game-world-toolbar a[href='./']").is_displayed(), "Game menu must provide a clear exit"
    settings_menu = driver.find_element(By.CSS_SELECTOR, ".game-world-settings")
    assert settings_menu.find_element(By.TAG_NAME, "summary").is_displayed(), "Estate settings and farm actions should be grouped into a submenu"
    driver.execute_script("arguments[0].open = true", settings_menu)
    assert driver.find_element(By.ID, "estateAnimalPicker").is_displayed(), "Farm animal interactions must remain available inside settings"
    walk_toggle = driver.find_element(By.ID, "estateWalkToggle")
    assert walk_toggle.is_displayed() and walk_toggle.is_enabled(), "Walking controls must remain inside the game viewport"
    driver.execute_script("document.getElementById('estateWalkToggle')?.click()")
    assert walk_toggle.get_attribute("aria-pressed") == "true", "Walk mode must activate from the in-scene control"
    assert driver.find_element(By.ID, "estateWalkToggle").text == "Stop walking", "Walk control must expose its active state"
    assert driver.find_element(By.CSS_SELECTOR, ".game-world-toolbar a[href='./']").is_displayed(), "Game mode must provide a clear exit"
    # Mobile Home Designer and supporting module navigation checks run before
    # the detailed desktop modelling session, keeping WebGL asset tests stable.
    driver.set_window_size(390, 844)
    driver.get("http://127.0.0.1:4173/home-designer.html")
    wait = WebDriverWait(driver, 30)
    wait.until(lambda d: d.execute_script("return !!window.BoatswainArchitecture && !!document.querySelector('#plan')"))
    assert not driver.find_element(By.CSS_SELECTOR, ".mobile-workspace-panel").get_attribute("open"), "Mobile design tools panel should start collapsed"
    assert not driver.find_element(By.CSS_SELECTOR, ".right .mobile-workspace-panel").get_attribute("open"), "Mobile summary and asset panel should start collapsed"
    assert not driver.find_element(By.CSS_SELECTOR, ".designer-canvas-menu").get_attribute("open"), "Mobile canvas actions should start in a compact menu"
    assert driver.find_element(By.CSS_SELECTOR, ".mobile-workspace-panel > summary").is_displayed(), "Mobile workspace panel menu should be visible"
    mobile_designer_width = driver.execute_script("return {width:document.documentElement.scrollWidth,viewport:window.innerWidth}")
    assert mobile_designer_width["width"] <= mobile_designer_width["viewport"] + 1, "Home Designer mobile layout should not overflow horizontally: " + json.dumps(mobile_designer_width)
    assert not driver.find_element(By.CSS_SELECTOR, ".app-mobile-menu").get_attribute("open"), "Home Designer navigation should collapse into its mobile menu"
    for page in ["farm-world.html", "academy.html", "workforce.html", "construction-studio.html", "property-income.html", "farm-operations.html"]:
        driver.get("http://127.0.0.1:4173/" + page)
        wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".app-mobile-menu > summary").is_displayed())
        menu = driver.find_element(By.CSS_SELECTOR, ".app-mobile-menu")
        assert not menu.get_attribute("open"), page + " navigation should start collapsed on mobile"
        menu.find_element(By.TAG_NAME, "summary").click()
        assert menu.find_element(By.CSS_SELECTOR, ".app-mobile-menu-panel a").is_displayed(), page + " navigation should open from its menu trigger"
        menu.find_element(By.TAG_NAME, "summary").click()

    driver.set_window_size(1440, 1100)
    driver.get("http://127.0.0.1:4173/home-designer.html?plot=P-03-04&startX=4.2&startZ=4&avatar=builder&outfit=gold")
    wait = WebDriverWait(driver, 30)
    wait.until(lambda d: d.execute_script(
        "return !!window.BoatswainArchitecture && !!window.ClipperLib && !!window.__boatswainAvatar"
    ))
    assert driver.find_element(By.ID, "siteContextNotice").is_displayed(), "Selected estate plot context should be shown"
    avatar_info = driver.execute_script("return window.__boatswainAvatarInfo")
    assert avatar_info["role"] == "builder" and avatar_info["outfit"] == "gold", "Selected builder role and outfit should carry into Home Designer"
    assert avatar_info["plot"] == "P-03-04" and avatar_info["startX"] == 4.2 and avatar_info["startZ"] == 4, "Avatar should start at the selected estate plot coordinates"
    driver.find_element(By.ID, "walkViewBtn").click()
    wait.until(lambda d: d.find_element(By.ID, "walkView").is_displayed() and d.execute_script("return document.body.dataset.designerView === 'walk'"))
    driver.find_element(By.ID, "walkModeBtn").click()
    assert driver.find_element(By.ID, "walkPad").is_displayed(), "Touch movement controls should appear in walk mode"
    start_position = driver.execute_script("return [window.__boatswainAvatar.position.x, window.__boatswainAvatar.position.z]")
    move_button = driver.find_element(By.CSS_SELECTOR, '#walkPad [data-move="w"]')
    ActionChains(driver).move_to_element(move_button).click_and_hold().pause(0.35).release().perform()
    moved_position = driver.execute_script("return [window.__boatswainAvatar.position.x, window.__boatswainAvatar.position.z]")
    assert moved_position != start_position, "On-screen movement should move the visible 3D avatar"
    driver.find_element(By.ID, "planViewBtn").click()
    try:
        wait.until(lambda d: d.find_element(By.ID, "planView").is_displayed() and not d.find_element(By.ID, "walkView").is_displayed() and d.execute_script("return document.body.dataset.designerView === 'plan'"))
    except Exception:
        print("Designer view state:", driver.execute_script("return {view:document.body.dataset.designerView,layout:document.getElementById('designerLayout').className,planHidden:document.getElementById('planView').hidden,walkHidden:document.getElementById('walkView').hidden,planDisplay:getComputedStyle(document.getElementById('planView')).display,walkDisplay:getComputedStyle(document.getElementById('walkView')).display}"))
        print("View button handler:", driver.execute_script("return document.getElementById('planViewBtn').getAttribute('onclick')"))
        raise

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
    notice = driver.find_element(By.CSS_SELECTOR, ".measurement-notice[aria-label=\"Measurement and engineering limitation\"]")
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
    assert "failed" not in status.text.lower(), "3D build animation must initialize successfully: " + status.text
    assert driver.execute_script("return !!window.__boatswainAnimationStarted"), "3D build animation startup signal should be set"
    assert driver.find_element(By.ID, "animationTimeline").is_enabled(), "Animation timeline should be available after startup"
    keyframe_button = driver.find_element(By.ID, "addCameraKeyframeBtn")
    driver.execute_script("arguments[0].scrollIntoView({block:'center',inline:'nearest'});", keyframe_button)
    wait.until(lambda d: keyframe_button.is_displayed() and keyframe_button.is_enabled())
    keyframe_button.click()
    assert "1 keyframe" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Camera keyframe should be recorded"
    driver.execute_script("""
      const slider=document.getElementById('animationTimeline');
      slider.value='50';
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    """)
    driver.find_element(By.ID, "addCameraKeyframeBtn").click()
    assert "2 keyframes" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Second camera keyframe should extend the camera path"
    # Move the playhead back near the start so a fast CI frame cannot finish the animation before pause is asserted.
    driver.execute_script("""const slider=document.getElementById('animationTimeline');slider.value='10';slider.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('animationSpeed').value='0.5';document.getElementById('animationSpeed').dispatchEvent(new Event('change',{bubbles:true}));""")
    play_button = driver.find_element(By.ID, "animationPlayBtn")
    # The timeline may already be paused if the first animation completed during keyframe capture.
    if play_button.text != "Pause":
        play_button.click()
        wait.until(lambda d: d.find_element(By.ID, "animationPlayBtn").text == "Pause")
    play_button.click()
    assert play_button.text == "Play", "Timeline playback should pause"
    play_button.click()
    assert play_button.text == "Pause", "Timeline playback should resume"
    wait.until(lambda d: "3D build animation complete" in d.find_element(By.ID, "animationStatus").text)
    driver.find_element(By.ID, "clearCameraKeyframesBtn").click()
    assert "no keyframes" in driver.find_element(By.ID, "cameraKeyframeSummary").text, "Camera path should be clearable"

    # Import a local GLB fixture and verify that transform controls become available.
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    glb_path = ARTIFACTS / "selenium-triangle.glb"
    write_minimal_glb(glb_path)
    driver.find_element(By.ID, "modelFileInput").send_keys(str(glb_path))
    wait.until(lambda d: d.find_element(By.ID, "assetCount").text == "1 imported model")
    scale_input = driver.find_element(By.ID, "assetScale")
    assert scale_input.is_enabled(), "Imported model transform controls should be enabled"
    driver.execute_script("arguments[0].scrollIntoView({block:'center'});", scale_input)
    scale_input.clear()
    scale_input.send_keys("1.5")
    asset_x_input = driver.find_element(By.ID, "assetX")
    driver.execute_script("arguments[0].scrollIntoView({block:'center'});", asset_x_input)
    asset_x_input.clear()
    driver.find_element(By.ID, "assetX").send_keys("2")

    # Exercise local reusable asset storage, lighting/weather presets and GLB scene export.
    try:
        wait.until(lambda d: "selenium-triangle.glb" in d.execute_script("return Array.from(document.querySelectorAll('#assetLibrarySelect option')).map(option => option.value).join('|')"))
    except Exception as error:
        storage_status = driver.execute_script("return {status: window.__boatswainAssetLibraryStatus || null, values: Array.from(document.querySelectorAll('#assetLibrarySelect option')).map(option => option.value)}")
        raise AssertionError("Imported GLB was not visible in the local asset picker: " + json.dumps(storage_status)) from error
    library = driver.find_element(By.ID, "assetLibrarySelect")
    library_values = driver.execute_script("return Array.from(document.querySelectorAll('#assetLibrarySelect option')).map(option => option.value)")
    assert "selenium-triangle.glb" in library_values, "Imported GLB should be saved to the local asset library"
    wait.until(lambda d: d.execute_script("return typeof window.__boatswainSetEnvironment === 'function'"))
    environment_text = driver.execute_script("document.getElementById('environmentPreset').value='night';document.getElementById('weatherPreset').value='rain';window.__boatswainSetEnvironment();return document.getElementById('environmentStatus').textContent")
    assert "Night" in environment_text and "Rain" in environment_text, "Environment controls should update lighting and weather status: " + environment_text

    # Reload to verify IndexedDB persistence, then restore into a clean 3D scene.
    driver.refresh()
    WebDriverWait(driver, 30).until(lambda d: "selenium-triangle.glb" in d.execute_script("return Array.from(document.querySelectorAll('#assetLibrarySelect option')).map(option => option.value).join('|')"))
    driver.find_element(By.ID, "start3dAnimation").click()
    wait.until(lambda d: d.find_element(By.ID, "walkView").is_displayed())
    driver.execute_script("window.__boatswainReturnToPlan?.()")
    wait.until(lambda d: d.find_element(By.ID, "planView").is_displayed())
    library = driver.find_element(By.ID, "assetLibrarySelect")
    driver.execute_script("arguments[0].value = 'selenium-triangle.glb'; arguments[0].dispatchEvent(new Event('change', { bubbles: true }));", library)
    assert library.get_attribute("value") == "selenium-triangle.glb", "Saved model should be selected before restoration"
    restore_button = driver.find_element(By.ID, "restoreLibraryAsset")
    assert restore_button.get_attribute("hidden") is None, "Saved asset restore control should remain available in the editor"
    WebDriverWait(driver, 15).until(lambda d: d.execute_script("return window.__boatswainRestoreReady === true"))
    try:
        driver.set_script_timeout(25)
        restore_state = driver.execute_async_script("""
          const done = arguments[arguments.length - 1];
          if (typeof window.__boatswainRestoreSavedAsset !== 'function') return done({error: 'restore handler unavailable'});
          window.__boatswainRestoreSavedAsset().then(root => done({
            ok: !!root,
            count: document.getElementById('assetCount').textContent,
            status: document.getElementById('animationStatus').textContent
          })).catch(error => done({
            error: error.message,
            count: document.getElementById('assetCount').textContent,
            status: document.getElementById('animationStatus').textContent
          }));
        """)
    except Exception as error:
        restore_state = driver.execute_script("return {count: document.getElementById('assetCount').textContent, status: document.getElementById('animationStatus').textContent, selected: document.getElementById('assetLibrarySelect').value}")
        raise AssertionError("Saved GLB restore stalled: " + json.dumps(restore_state)) from error
    assert restore_state.get("ok") and restore_state.get("count") == "1 imported model", "Saved GLB restore failed: " + json.dumps(restore_state)
    assert restore_state["count"] == "1 imported model", "Saved GLB restore did not complete: " + restore_state["status"] + " · " + restore_state["count"]
    driver.execute_script("document.getElementById('exportSceneGlb')?.click()")
    wait.until(lambda d: any(marker in d.execute_script("return document.getElementById('sceneExportStatus').textContent") for marker in ("Scene GLB exported", "GLB export failed")))
    export_status = driver.execute_script("return document.getElementById('sceneExportStatus').textContent")
    assert "Scene GLB exported" in export_status, "Scene export should produce a binary GLB: " + export_status
    assert "floor-by-floor illustrative assembly" in driver.execute_script("return document.getElementById('buildStageLabel').textContent")

    driver.execute_script("document.getElementById('start3dAnimation').click()")
    wait.until(lambda d: d.find_element(By.ID, "house3d").is_displayed())
    driver.set_window_size(390, 844)
    assert driver.find_element(By.ID, "house3d").is_displayed(), "3D canvas should remain visible on mobile"
    mobile_overflow = driver.execute_script("return document.documentElement.scrollWidth > window.innerWidth + 1")
    assert not mobile_overflow, "Mobile layout should not introduce horizontal page overflow"
    # Verify the Farm World page in a real browser, including the published 150-acre schedule.
    driver.set_window_size(1440, 1100)
    driver.get("http://127.0.0.1:4173/farm-world.html")
    wait.until(lambda d: "Boatswain Farm Settlement" in d.title)
    assert "150-acre integrated mechanised agricultural city" in driver.find_element(By.TAG_NAME, "p").text.lower() or "150-acre" in driver.find_element(By.TAG_NAME, "body").text.lower()
    schedule = driver.execute_script("""
      const rows = [...document.querySelectorAll('#land-use tbody tr')];
      return {count: rows.length, acres: rows.reduce((sum, row) => sum + Number(row.cells[1].textContent.trim()), 0)};
    """)
    assert schedule == {"count": 13, "acres": 150}, "Farm World land-use schedule must contain 13 rows totalling 150 acres"
    assert "1,500,000 m²" in driver.find_element(By.TAG_NAME, "body").text, "The source measurement discrepancy must be disclosed"
    driver.set_window_size(390, 844)
    farm_mobile_overflow = driver.execute_script("return document.documentElement.scrollWidth > window.innerWidth + 1")
    assert not farm_mobile_overflow, "Farm World must not introduce horizontal overflow on mobile"
    # Verify the actual estate exploration HUD is anchored to the 3D viewport on desktop and mobile.
    driver.set_window_size(1440, 1100)
    driver.get("http://127.0.0.1:4173/?mode=game#estate-experience")
    wait.until(lambda d: d.execute_script("return !!window.__boatswainEstateReady && !!window.__boatswainEstateAvatar && !!document.querySelector('#estate3dCanvas canvas')"))
    estate_view = driver.find_element(By.CSS_SELECTOR, ".estate-experience .experience-view")
    driver.execute_script("arguments[0].scrollIntoView({block:'center'});", estate_view)
    walk_toggle = driver.find_element(By.ID, "estateWalkToggle")
    walk_pad = driver.find_element(By.CSS_SELECTOR, ".estate-scene-hud .visitor-pad")
    assert estate_view.is_displayed() and walk_toggle.is_displayed(), "Estate 3D viewport and navigation HUD should render"
    assert not walk_pad.is_displayed(), "Walk pad should remain hidden until visitor walking is enabled"
    driver.execute_script("arguments[0].click();", walk_toggle)
    wait.until(lambda d: d.find_element(By.CSS_SELECTOR, ".estate-scene-hud .visitor-pad").is_displayed())
    assert driver.find_element(By.ID, "estateWalkToggle").get_attribute("aria-pressed") == "true", "Walk toggle should expose the active state"
    start_estate_position = driver.execute_script("return [window.__boatswainEstateAvatar.position.x, window.__boatswainEstateAvatar.position.z]")
    driver.execute_async_script("""
      const done=arguments[0],button=document.querySelector('.estate-scene-hud [data-avatar-move="w"]');
      button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:3,pointerType:'touch'}));
      setTimeout(()=>{button.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:3,pointerType:'touch'}));done();},320);
    """)
    moved_estate_position = driver.execute_script("return [window.__boatswainEstateAvatar.position.x, window.__boatswainEstateAvatar.position.z]")
    assert moved_estate_position != start_estate_position, "Estate on-screen movement pad should move the 3D visitor avatar"
    view_rect = estate_view.rect
    pad_rect = walk_pad.rect
    assert pad_rect["x"] >= view_rect["x"] and pad_rect["y"] >= view_rect["y"], "Walk pad must be inside the 3D viewport, not below it"
    assert pad_rect["x"] + pad_rect["width"] <= view_rect["x"] + view_rect["width"] + 2, "Walk pad must fit within the viewport width"
    driver.execute_script("document.getElementById('estateViewFarm').click()")
    wait.until(lambda d: d.find_element(By.ID, "estateWalkToggle").get_attribute("aria-pressed") == "false")
    assert not walk_pad.is_displayed(), "Changing scene camera preset should exit walking mode"
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    driver.save_screenshot(str(ARTIFACTS / "estate-3d-desktop.png"))
    # Start a fresh landscape-sized mobile session instead of resizing a live
    # WebGL scene. This exercises the actual mobile viewport without carrying
    # over desktop camera state or triggering a second renderer resize.
    driver.set_window_size(844, 390)
    driver.get("http://127.0.0.1:4173/?mode=game#estate-experience")
    wait = WebDriverWait(driver, 30)
    wait.until(lambda d: d.execute_script("return document.body.classList.contains('game-ready')"))
    wait.until(lambda d: d.execute_script("return !!document.querySelector('#estate3dCanvas canvas') && !!window.__boatswainEstateAvatar"))
    mobile_menu = driver.find_element(By.CSS_SELECTOR, ".game-world-menu")
    assert mobile_menu.is_displayed(), "Landscape mobile Game World should show a compact world-menu trigger"
    mobile_menu_summary = mobile_menu.find_element(By.TAG_NAME, "summary")
    assert mobile_menu_summary.is_displayed(), "World menu trigger must remain visible in landscape"
    assert not driver.find_element(By.CSS_SELECTOR, ".game-world-toolbar").is_displayed(), "World destinations must stay tucked away until the menu is opened"
    mobile_walk_toggle = driver.find_element(By.ID, "estateWalkToggle")
    mobile_walk_toggle.click()
    mobile_pad = driver.find_element(By.CSS_SELECTOR, ".estate-scene-hud .visitor-pad")
    wait.until(lambda d: mobile_pad.is_displayed())
    mobile_start = driver.execute_script("return [window.__boatswainEstateAvatar.position.x, window.__boatswainEstateAvatar.position.z]")
    mobile_move = driver.find_element(By.CSS_SELECTOR, '.estate-scene-hud .visitor-pad [data-avatar-move="w"]')
    driver.execute_async_script("""
      const done=arguments[0],button=document.querySelector('.estate-scene-hud .visitor-pad [data-avatar-move="w"]');
      button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:9,pointerType:'touch'}));
      setTimeout(()=>{button.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:9,pointerType:'touch'}));done();},320);
    """)
    mobile_end = driver.execute_script("return [window.__boatswainEstateAvatar.position.x, window.__boatswainEstateAvatar.position.z]")
    assert mobile_end != mobile_start, "Landscape mobile humanoid controller should move the visitor avatar"
    mobile_geometry = driver.execute_script("""
      const view = document.querySelector('.estate-experience .experience-view');
      const pad = document.querySelector('.estate-scene-hud .visitor-pad');
      if (!view || !pad) return {error: 'Missing estate viewport or visitor pad'};
      const v = view.getBoundingClientRect();
      const p = pad.getBoundingClientRect();
      const viewport = window.innerWidth;
      const width = document.documentElement.scrollWidth;
      const offenders = [...document.querySelectorAll('body *')].map(el => {
        const rect = el.getBoundingClientRect();
        return {tag: el.tagName, id: el.id, className: typeof el.className === 'string' ? el.className : '', left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width)};
      }).filter(item => item.right > viewport + 1 || item.left < -1).sort((a,b) => b.right-a.right).slice(0,12);
      return {
        view: {x: v.x, y: v.y, right: v.right, bottom: v.bottom},
        pad: {x: p.x, y: p.y, right: p.right, bottom: p.bottom, width: p.width, height: p.height},
        width, viewport, offenders
      };
    """)
    assert "error" not in mobile_geometry, "Mobile HUD elements must exist: " + json.dumps(mobile_geometry)
    assert mobile_geometry["pad"]["x"] >= mobile_geometry["view"]["x"] and mobile_geometry["pad"]["y"] >= mobile_geometry["view"]["y"], "Mobile walk controls must stay inside the viewport"
    assert mobile_geometry["pad"]["right"] <= mobile_geometry["view"]["right"] + 2, "Mobile walk pad must not overflow the 3D viewport width"
    assert mobile_geometry["pad"]["bottom"] <= mobile_geometry["view"]["bottom"] + 2, "Mobile humanoid controller must stay inside the 3D viewport height"
    assert mobile_geometry["pad"]["width"] > 0 and mobile_geometry["pad"]["height"] > 0, "Mobile humanoid controller must have a visible touch target"
    assert mobile_geometry["width"] <= mobile_geometry["viewport"] + 1, "Estate 3D HUD mobile overflow: " + json.dumps(mobile_geometry)
    driver.save_screenshot(str(ARTIFACTS / "estate-3d-mobile.png"))
    browser_errors = driver.execute_script("return window.__browserErrors || []")
    assert not browser_errors, "Browser JavaScript errors: " + " | ".join(browser_errors)
    print("Selenium + Chromium Home Designer and Farm World tests passed: " + json.dumps(results, sort_keys=True))
except Exception:
    if driver:
        ARTIFACTS.mkdir(parents=True, exist_ok=True)
        try:
            driver.save_screenshot(str(ARTIFACTS / "home-designer-failure.png"))
        except Exception as screenshot_error:
            print("Could not capture failure screenshot:", screenshot_error)
    raise
finally:
    if driver:
        driver.quit()
    server.shutdown()
    server.server_close()
