# Real-time WebGL player

Download [`index.html`](index.html), open it in a browser with hardware acceleration, and choose **Play with sound**. If GitHub shows the source, use **Download raw file**. The first launch compiles the shaders, prepares the stereo buffer and times a few frames. This took about ten seconds in fresh Chrome and Edge sessions on the test machine.

All 82.5 seconds play from that one file. You can open it offline. Playback needs WebGL 2 with floating-point render targets, WebAssembly and Web Audio. Switching tabs pauses the demo. The art montage from 41.25 to 48.75 seconds contains rapidly changing and flashing images.

| Control | Shortcut |
| --- | --- |
| Play or pause | Space or click the picture during playback |
| Seek | Drag the timeline or use the left and right arrows to skip five seconds |
| Mute or unmute | M |
| Show frame rate, internal height and scene samples | I |
| Cycle through Auto, 1080p and Eco | Q |
| Toggle fullscreen where supported | F |

**Auto** adapts scene resolution and sampling to the GPU. **1080p** locks the scene resolution. **Eco** limits it to 540 lines and a single scene sample. All three keep the final output at 1920 × 1080 and preserve the original 160 × 90 and 320 × 180 retro modes.

## Host it on GitHub Pages

The checked-in HTML is ready to serve. Once it is on `main`, a maintainer can open **Settings → Pages**, select **Deploy from a branch**, choose **`main`** and **`/docs`**, then save. GitHub displays the published URL after deployment. For this repository the default project URL would be `https://goodside.github.io/pelican-20k/`.

This uses [branch publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). It serves the contents of `docs/` with `index.html` at the project root. The empty `.nojekyll` file skips Jekyll processing. No build workflow is required. Other static hosts can serve the HTML alone as UTF-8. Preserve whitespace in the packed data block.

## What changes in real time

The [build adapter](../realtime/shaders.mjs) reads the [seven scenes](../sh/) and [director](../src/tl.glsl) from the same sources as the original demo. It applies the following changes to the browser build only.

- **Sampling.** In photographic shots the [offline shader](../sh/main.glsl) takes a first sample and then averages 28 shutter and lens samples per pixel. The [live shader](../realtime/sample.glsl) uses up to seven on the coast. During the Saturn flyby it traces one primary sample per pixel, with an extra sky pass for the close flyby. The [lens pass](../realtime/resolve.glsl) gathers neighbouring colours using camera depth and rider velocity. It approximates the original exposure, especially at fast silhouettes, thin spokes and out-of-focus stars. Other scenes use a fixed sample pattern per draw instead of a stencil-based edge pass.
- **Flock.** The director computes each bent exhaust position and each rider’s bounding sphere once per frame. A separate pass evaluates the 13 trails of 17 segments and checks visibility against the light path. The straight approach and bent segments share an intersection routine. Once the flock is gone at bar 33, the renderer can skip the empty intersection and trail work. The original light integration, tidal deformation, disk and return through the eye remain in the scene.
- **Resolution.** The [player](../realtime/player.js) probes the GPU at startup and monitors frame times during playback. It can trade fine detail for frame rate. Reduced resolution is most visible on feathers, distant riders, small stars and the fractal.
- **Loop.** When the final zoom has reached the opening pose, the director uses the opening camera values exactly. This avoids small rounding differences at the seam.

The [renderer](../realtime/renderer.js) reads back just the 24 four-component camera and scene controls from the first row of the director texture each frame. Rendering uses the original hash table, noise seed and font. The picture never needs to be encoded or saved.

The [Wasm entry point](../realtime/synth.cpp) uses the original C++ synth and score. A temporary [worker](../realtime/audio.js) produces 3,638,250 stereo frames at 44.1 kHz. The player applies the WAV exporter's gain factor and loops the resulting Web Audio buffer. Its clock drives the animation, including after a seek or pause. The synth temporarily uses about 209 MiB of Wasm memory at startup. The worker exits after transferring the sound.

## Measurements

These are local measurements on Windows in isolated, muted browsers using ANGLE over Direct3D 11. The tests wait for one pixel to be read back after each final draw to include GPU completion. The reported rate counts finished frames per second of wall time. It does not measure physical display refresh or speaker latency.

| GPU and browser | Profile | Mean fps | Slowest sliding second | Longest frame gap |
| --- | --- | ---: | ---: | ---: |
| RTX 5080 Laptop, Chrome 159 | 1080p | 59.89 | 56 frames | 45.2 ms |
| RTX 5080 Laptop, Chrome 159 | Auto | 59.95 | 56 frames | 79.0 ms |
| Radeon 610M, Edge 159 | Auto, loop 1 | 54.36 | 32 frames | 189.7 ms |
| Radeon 610M, Edge 159 | Auto, loop 2 | 54.97 | 34 frames | 51.9 ms |

The target is 60 fps. Auto kept the authored resolutions on the RTX. On the integrated Radeon, the scene briefly dropped to 224 × 126 internally for about 1.9 seconds during the infall. The first Radeon loop also had an isolated stall near 58.7 seconds. Performance varies with the GPU, driver and competing load.

### Matched 1080p frames

The [reference test](../realtime/reference.mjs) calls the original WebGL frame function without starting its video encoder. Both renderers used the same Chrome build and RTX GPU. Each number is the median of five warm draws at the same timestamp. Saving the images is outside the timing window. The live test includes the seek UI. At 49 seconds, the median fell from 237.0 to 7.5 ms per frame, a **31.6× speedup for that frame**. Both versions ran at 1920 × 1080 here, with no adaptive downscaling. Some simpler shots cost slightly more in the live player.

The biggest change in the flyby is how the player handles motion blur and depth of field. The offline renderer traces the moving scene repeatedly as the shutter and aperture change. The player traces it once at the centre of the exposure, then samples nearby pixels 28 times at 1080p (20 times below 720p). Each of those lookups reuses an existing image. A separate sky pass fills in the background behind the lead rider. This saves the cost of tracing the flock for each lens sample. It can miss detail that is hidden from the centre ray. The timings include all changes together.

| Time | Shot | Offline ms | Live ms | Mean absolute RGB error, 0–255 |
| ---: | --- | ---: | ---: | ---: |
| 2 s | Drawing | 1.0 | 1.2 | 0.00 |
| 20 s | Neon | 4.4 | 6.3 | 0.13 |
| 26.5 s | Coast | 51.9 | 9.4 | 1.90 |
| 35 s | Fractal | 14.6 | 6.9 | 2.80 |
| 49 s | Saturn flyby | 237.0 | 7.5 | 2.19 |
| 60.4 s | Flock | 41.8 | 9.5 | 0.65 |
| 70 s | Black hole | 24.0 | 3.1 | 0.33 |
| 81.5 s | Return | 0.9 | 0.9 | 0.00 |

At 49 seconds the mean absolute error was 2.19 levels per colour channel. The mean structural similarity (SSIM) over 8 × 8 luminance tiles was 0.9654. The table shows selected frames from 31 comparisons. These measurements describe individual images and cannot capture flicker or motion over time.

## Rebuild and test

The browser file is 39,785 bytes with the tested toolchain. The Linux executable has its own separate size budget and build. To regenerate the HTML from the repository root, use a recent Node.js with npm and Clang++ with a WebAssembly target and `wasm-ld`. The measured build used Node.js 25.2.1, npm 11.6.2 and Clang 21.0.0git. Compiler versions can affect the byte count.

```sh
npm --prefix realtime ci --ignore-scripts
npm --prefix realtime run build
```

On Windows, the [compiler helper](../realtime/compile.mjs) looks for LLVM next to an Emscripten SDK if `emcc.bat` is on PATH. You can also set `CXX` to a compatible Clang++ executable. The [builder](../realtime/build.mjs) minifies with Terser, packs the ES module, worker, controls, CSS, shaders and binary data together using Roadroller, and verifies a byte-exact round trip. The browser loads the module and worker from temporary local blob URLs. Commit the regenerated `docs/index.html` alongside source changes.

The [tests](../realtime/test.mjs) use an installed Chrome by default. Use `--edge` for Edge or set `CHROME` to a Chromium executable. Run these independently on an idle machine. The printed GPU name tells you which adapter was used.

```sh
npm --prefix realtime test
npm --prefix realtime test -- --http
npm --prefix realtime test -- --full --sync --native --capture --bench
npm --prefix realtime test -- --full --sync --twice --edge
node realtime/reference.mjs
python realtime/compare.py
```

The default test opens the file from disk and checks that there are no external requests. It exercises the controls, WebGL errors, stereo data, portrait and landscape layouts and a byte-for-byte match between the opening frame and the last seekable instant. `--http` serves only the HTML at a local project subpath for the test. `--full` watches playback wrap, `--twice` repeats it and `--sync` waits for GPU completion. `--native` selects the 1080p browser setting.

The benchmark and [image comparison](../realtime/compare.py) cover 31 timestamps. For the latter, use Python 3.10 or later with NumPy and Pillow. Use the same GPU and browser for both capture runs. All generated measurements, frames and intermediate Wasm go in `realtime/work/`, which Git ignores.
