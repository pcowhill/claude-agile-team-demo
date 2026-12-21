# Sample media: sources and licence

Every file in this directory is the team's own work, drawn in code and
nothing else: `tools/samples/scenes.ts` draws each frame of the three
clips and each of the two stills, pixel by pixel, with the small
rasteriser in `tools/samples/raster.ts`. The lettering is a 5×7 bitmap
font the team drew for them (`tools/samples/bitmapFont.ts`), so no font
file is used. The countdown's tones are sine waves computed in the same
file. No recording, photograph, footage, font or third-party file goes
into any of them.

- **Clips:** Screen demo, Moving shapes and Countdown, VP9 video (and, for
  Countdown, Opus sound) in WebM, 1280×720 at 30 frames a second.
- **Images:** Logo (a transparent PNG) and Backdrop (1920×1080 PNG). The
  logo is a made-up mark for these samples, not any real organisation's.

**Licence: CC0 1.0 Universal (public domain dedication).**
To the extent possible under law, the authors have waived all copyright and
related or neighbouring rights to these clips and images. They may be used,
changed and published, in videos or anywhere else, commercially or not,
**without attribution**. Full text:
https://creativecommons.org/publicdomain/zero/1.0/

`manifest.json` records each file's licence (`CC0-1.0`) and its source,
which is the scene it was drawn from.

To regenerate the files and the manifest, which needs FFmpeg with libvpx
and libopus:

```sh
node tools/samples/generateSamples.ts
```

The output is meant to repeat byte for byte, so a rerun that changes a file
means a scene changed.
