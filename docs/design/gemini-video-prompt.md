# Home-page clip — Gemini (Veo) prompts

The clip plays once on the home page (muted) and rests on its last frame.
Source image: `assets/icon-source.jpg`. Its background is exactly `#0E1734`, the
same navy as the home page, so a clip that keeps it blends in with no frame.

## Step 1 (image, optional but recommended): kids start at the red house

Attach `assets/icon-source.jpg`:

> Edit this image. Keep everything exactly the same: same 3D clay style, colors,
> lighting, camera angle, the dark navy background, the round platform, the blue
> house on the left, the red house on the right and the white arched bridge
> between their roofs. Change only one thing: move the two little yellow kids,
> still holding hands, to the right end of the white bridge, standing where it
> meets the red house's roof, both turned toward the blue house on the left, as if
> about to walk across. Same size and look for the kids.

## Step 2 (video): the walk from the red house to the blue house

Attach the image from step 1 (or the original):

> Animate this exact image as an 8-second, high-quality 3D clay animation.
> Keep the scene identical to the image: the same soft clay style, colors and
> lighting, the same plain dark navy background (#0E1734) with nothing added, the
> same round floating platform, the blue house on the left, the red house on the
> right and the white arched bridge between their roofs.
> Camera: locked off and centered, no cuts (at most a very slow, subtle push-in).
> Action: the two little yellow kids, holding hands, walk together from the red
> house on the right, up and over the white bridge, and down to the blue house on
> the left, with small, bouncy, happy steps; the younger one gently swings their
> joined hands. When they reach the blue house they stop on its roof, turn to the
> camera and give a small wave.
> Subtle magic only: a faint soft glow on the bridge under their feet as they
> walk, the windows of both houses glowing warm, and the blue house's window
> glowing a little brighter as they arrive. The platform floats very gently.
> No text, no logos, no extra characters or objects, no changes to the houses.
> Audio: soft ambient chimes only, no voices.
> Vertical 9:16 if available (extend the same plain navy above and below);
> otherwise 16:9.

## Then

Download the MP4 and hand it over. It gets compressed to ~1–2 MB (ffmpeg) and
saved as `src/assets/home.mp4`; the next build picks it up automatically.
