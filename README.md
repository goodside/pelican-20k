# Pelican on a bicycle, in 20KB

[![Twelve moments from the demo, from a crude doodle to a black hole](docs/preview.jpg)](https://x.com/goodside/status/2135412442935279620)

**[Watch the video on X](https://x.com/goodside/status/2135412442935279620)**, where it was first posted, or [download it in full quality](../../releases/latest) (130 MB).

Claude Opus 5.6 draws a pelican on a bicycle. It starts as a bad doodle and ends in a black hole 82.5 seconds later, then loops. The whole demo, music included, is one 20,477-byte Linux executable, written in C++ and GLSL with some assembly.

There are no images, 3D models, or audio files inside. The pelican, the scenery, and the soundtrack are all computed as it runs.

## Play in a browser

Download [`docs/index.html`](docs/index.html), open it in a browser with hardware acceleration, and choose **Play with sound**. The self-contained WebGL 2 player draws the full 82.5-second loop and synthesizes the music locally. It uses fewer samples and can lower the scene resolution to keep up. Press **I** to see the frame rate and resolution.

See the [browser notes](docs/realtime.md) for controls, quality differences, measurements and GitHub Pages setup.

## About the video

**The video was rendered offline, not captured from the program running live.** Parts of the demo are far too slow for that on the hardware used.

- **Picture:** drawn frame by frame from this repo's shaders. A little over half the frames came from a WebGL port on an M1 Pro. The rest came from the Linux program on a CPU software renderer.
- **Sound:** recorded from the executable.
- **Differences:** some of the earlier scenes were rendered before a small fix to the pelican's beak, so they won't match the program exactly. Star positions also vary, because GPUs round differently.

A full render of all 2,475 frames takes an estimated 15 minutes on an M1 Pro.

## Rendering it offline (recommended)

**This is the best way to see it.** Running the demo live will probably skip frames on almost any graphics card. On an M1 Pro, the slowest parts take about two seconds per frame. Rendering offline draws every frame at full quality and gives you a smooth video.

It draws in Chrome using WebGL, so it doesn't need Linux. You need Chrome, Python 3, a C++ compiler, and ffmpeg.

1. Write the soundtrack to a file and start a local web server:

   ```
   git clone https://github.com/goodside/pelican-20k
   cd pelican-20k/src
   g++ -O2 wav.cpp -o wav
   ./wav audio.wav
   python3 -m http.server -d web 8000
   ```

2. Open <http://localhost:8000/render.html> in Chrome and click **Render**. Keep the tab open and visible until it saves `pelican.h264`, about 400 MB. Expect roughly 15 minutes on an M1 Pro. To try it quickly first, set the frames to 0 and 60.

3. Stop the server with Ctrl+C, then join the picture and sound. Adjust the path if your downloads go somewhere else:

   ```
   ffmpeg -framerate 30 -i ~/Downloads/pelican.h264 -i audio.wav \
     -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a aac -b:a 320k -shortest pelican.mp4
   ```

If you only want to watch it, the finished video is on the [releases page](../../releases/latest).

## Running it live

This runs the real 20KB program, but [rendering it offline](#rendering-it-offline-recommended) looks far better on most hardware.

Download `pelican_20k` from the [releases page](../../releases/latest), then:

```
chmod +x pelican_20k
./pelican_20k
```

It opens a 1920×1080 window. Any key quits.

- **System:** 64-bit Linux on Intel or AMD, with X11 (or XWayland).
- **Graphics:** OpenGL 4.3 or newer, with a compatibility profile.
- **Libraries:** glibc, libX11, and libGL.
- **Sound:** `pacat` or `aplay`. Without either, it plays silently.

**Expect it to be slow.** It keeps time with the music by skipping frames. In WebGL on an M1 Pro, the beach takes about half a second per frame and the Saturn flyby about two seconds.

**It hasn't been tested on Linux with a real graphics card**, only with Mesa's software renderer. Reports are welcome.

There is no error handling, because that costs bytes. With no display attached, it simply segfaults. Some antivirus tools may also flag it, since it unpacks itself in memory. You can build it yourself instead.

SHA-256: `0e289e5251a44d02eac5484cd0e28ce9ce54ee4f047a16975eaf8d16059ac3f8`

## How it fits in 20KB

Nothing is stored that can be calculated, and what's left is compressed to 30% of its size: 65,968 bytes down to 19,881.

| Part | Compressed bytes (approx.) |
| --- | ---: |
| Pelican, bike, and shared shader code | 3,070 |
| Doodle, pixel-art, synthwave, and fractal scenes | 2,610 |
| Space and the black hole | 2,070 |
| Beach | 2,000 |
| Timeline, cameras, and flight paths | 1,940 |
| Art styles | 1,800 |
| Edge smoothing, glow, and final color | 540 |
| Synthesizer and score | 3,500 |
| Window, OpenGL setup, and everything else | 2,350 |
| Unpacker | 596 |

- **Shapes are formulas.** The pelican is a signed distance field: a function that says how far any point is from its surface. The GPU steps along a ray for every pixel until it hits something.
- **Music is code.** A small software synthesizer plays a text score at startup.
- **The compressor is custom.** It predicts each bit from 16 different views of the preceding bytes and blends the guesses, a technique called context mixing.
- **The unpacker is 596 bytes of x86-64 assembly**, including the file header, whose unused fields hold its constants. It unpacks into memory with `memfd_create` and starts the result with `execveat`.
- **Library functions are found by hash.** The program walks the loaded libraries and matches 3-byte hashes instead of storing 44 function names. This saved about 400 bytes.
- **Shader variable names were chosen by search**, trying thousands of combinations to find ones that compress well. The first long search saved about 650 bytes.

## The black hole

Light near the hole follows null geodesics in Schwarzschild spacetime, the paths general relativity gives for a black hole that doesn't spin. Each ray is integrated in up to 90 steps.

**Physically based**

- **Bent light:** the rings of warped nebula, the far side of the disk arching over the top, and the occasional Einstein ring all come from the ray paths.
- **Spaghettification:** each point of a falling pelican falls freely on its own, so the bird stretches along the fall and narrows across it.
- **Freezing and fading:** as seen from far away, the pelicans slow near the horizon and never cross it. Their light reddens and dims to black.

**Approximated or artistic**

- Farther than 20 Schwarzschild radii out, bending uses a weak-field formula.
- The redshift dims and tints colors plausibly, but doesn't shift a real spectrum.
- The exhaust trails are bent with a first-order formula.
- The disk's colors and brightness are styled. They ignore its temperature and rotation.
- The pelicans have no strength at all, so they stretch smoothly. A real body would resist, then tear apart.

## Building it

On Ubuntu 24.04:

```
sudo apt install g++ nasm python3 libgl-dev libx11-dev
cd src
g++ -O3 -march=native -ffast-math -fno-math-errno cm.cpp -o cm -pthread
./all.sh 0 1
```

This writes `src/tiny`, which should match the release byte for byte with GCC 13.3 and NASM 2.16. Other compiler versions will give a slightly different size.

Shaders are in `sh/`, and the player, music, compressor, and unpacker are in `src/`. See [docs/NOTES.md](docs/NOTES.md) for what each file does, how the size searches work, and how to render the video.

## How it was made

Claude Opus 5.6 wrote all the code, shaders, and music. I directed it in one long conversation. These are the requests that shaped the result, paraphrased and in order:

1. **The original idea:** a C++ demoscene video of a pelican riding a bicycle. It should start deliberately primitive, as a joke about the model's abilities, then escalate absurdly while the music grows with it, and loop cleanly.
2. Take out the on-screen text, and make it Linux only.
3. Make the executable as small as possible, using assembly tricks where they help.
4. Redo the music as dark dubstep from the fractal scene onward.
5. Give the black hole more time.
6. A batch of changes: a shorter Saturn flyby, a flock that winds from a line into a spiral, a more interesting fractal, art styles that accelerate into a flashing spectacle, exhaust that looks like science fiction instead of a meme, and Pit Viper-style sunglasses.
7. Smooth the jump between the black hole and the doodle's pupil.
8. Fix the stripes on the beak that stayed still while the beak moved.
9. Make the pelicans' fall into the black hole physically realistic, starting with spaghettification.
10. Hold on the black hole longer, with a glitchy musical climax that suggests normal rules breaking down.
11. Make the beach scene more photorealistic.
12. Do the same for the space scenes, and have the pelicans swoop into view instead of appearing.

The black hole, and the joke that it turns out to be the doodle's pupil, were Claude's idea.

The other prompts didn't change the demo. They were mostly questions about size, speed, and physics, talk about how to describe it, and the logistics of moving the rendering from a cloud CPU to my Mac's GPU.

## License

[MIT](LICENSE)
