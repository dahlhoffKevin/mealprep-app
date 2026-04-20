"""
Icon generator for the MealPrep app.

Design concept:
- Dark background matching the app's base color (#0d1117)
- A centered "bowl" silhouette in the app's accent green (#4ade80)
- A stylized leaf inside/emerging from the bowl in lighter green (#86efac)
- A ✦ sparkle accent in the top-right corner

Produces all variants needed by Expo:
- icon.png                      (1024x1024, dark bg)
- android-icon-foreground.png   (1024x1024, transparent bg, content in safe zone)
- android-icon-background.png   (1024x1024, solid dark)
- android-icon-monochrome.png   (1024x1024, white shapes on transparent)
- favicon.png                   (64x64)
- splash-icon.png               (1024x1024, dark bg)
"""

import math
import os

from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = "/sessions/festive-vibrant-bell/mnt/mealprep-app/assets/images"
SIZE = 1024

# ─── Palette ──────────────────────────────────────────────────────────────────
BG_DARK = (13, 17, 23, 255)            # #0d1117
BOWL_GREEN = (74, 222, 128, 255)       # #4ade80
LEAF_LIGHT = (134, 239, 172, 255)      # #86efac
BOWL_INNER = (13, 42, 26, 255)         # #0d2a1a (app's hero dark-green)
SPARKLE_COLOR = (134, 239, 172, 255)   # lighter green, matches accent2
WHITE = (255, 255, 255, 255)
TRANSPARENT = (0, 0, 0, 0)


# ─── Shape helpers ────────────────────────────────────────────────────────────
def leaf_polygon(cx, cy, width, height, tilt_deg=0, segments=80):
    """
    Generate a pointed leaf / almond polygon centered at (cx, cy).

    Both tips sharply pointed — the shape is the intersection of two circles,
    which produces the classic pointed-oval "vesica piscis" leaf silhouette.
    Much more leaf-like than an ellipse.
    """
    points = []
    tilt = math.radians(tilt_deg)
    cos_t, sin_t = math.cos(tilt), math.sin(tilt)

    # Vesica construction: two circles of radius R whose centers are offset
    # along the x-axis by `d`. We pick R and d such that the intersection
    # has the requested width and height.
    # Height of intersection = 2 * sqrt(R^2 - (d/2)^2)
    # Width of intersection  = 2 * R - d
    # Given H and W, solve:
    #   R = (W^2 + H^2) / (4 * W)
    #   d = 2R - W
    W, H = width, height
    R = (W * W + H * H) / (4 * W)
    d = 2 * R - W

    # Right arc: circle centered at (-d/2, 0) — arc on the right side
    # Left arc:  circle centered at (+d/2, 0) — arc on the left side
    # Parametrize the right arc from top tip to bottom tip, then left arc back.
    # Top tip is at (0, +H/2), bottom at (0, -H/2).

    # Right side: from top to bottom, going through (W/2, 0)
    half = segments // 2
    for i in range(half + 1):
        t = i / half  # 0..1
        # Angle on the right-circle (centered at -d/2, 0) goes from ~pi/2 toward -pi/2
        # passing through angle 0 (rightmost point). At top tip the angle is some theta_top.
        theta_top = math.atan2(H / 2, d / 2)          # positive angle
        theta_bot = -theta_top
        theta = theta_top + t * (theta_bot - theta_top)
        x = -d / 2 + R * math.cos(theta)
        y = R * math.sin(theta)
        xr = x * cos_t - y * sin_t
        yr = x * sin_t + y * cos_t
        points.append((cx + xr, cy - yr))

    # Left side: from bottom tip back to top tip, passing through leftmost.
    # Left circle is centered at (+d/2, 0). From that center:
    #   bottom tip (0, -H/2) is at angle theta_top - pi   (~ -2.15)
    #   leftmost   (-(R - d/2), 0) is at angle pi          (~ +3.14) ≡ -pi
    #   top tip    (0, +H/2) is at angle pi - theta_top    (~ +2.15)
    # Linear interp from bot to top would pass through angle 0 — wrong arc.
    # Trick: shift top by -2*pi so interpolation goes through -pi (leftmost).
    theta_top = math.atan2(H / 2, d / 2)
    bot_angle_B = theta_top - math.pi
    top_angle_B_cw = (math.pi - theta_top) - 2 * math.pi  # pass through -pi
    for i in range(1, half + 1):
        t = i / half
        theta = bot_angle_B + t * (top_angle_B_cw - bot_angle_B)
        x = d / 2 + R * math.cos(theta)
        y = R * math.sin(theta)
        xr = x * cos_t - y * sin_t
        yr = x * sin_t + y * cos_t
        points.append((cx + xr, cy - yr))

    return points


def leaf_tips(cx, cy, height, tilt_deg=0):
    """Return (top_tip, bottom_tip) coordinates for a leaf after tilt."""
    tilt = math.radians(tilt_deg)
    cos_t, sin_t = math.cos(tilt), math.sin(tilt)
    tips = []
    for y in (height / 2, -height / 2):
        xr = 0 * cos_t - y * sin_t
        yr = 0 * sin_t + y * cos_t
        tips.append((cx + xr, cy - yr))
    return tips[0], tips[1]


def sparkle_polygon(cx, cy, r_outer, r_inner_ratio=0.28):
    """Four-point sparkle (✦-style) as a polygon with concave inner points."""
    r_inner = r_outer * r_inner_ratio
    points = []
    for i in range(8):
        angle = math.radians(i * 45 - 90)  # start pointing up
        r = r_outer if i % 2 == 0 else r_inner
        points.append((cx + r * math.cos(angle), cy + r * math.sin(angle)))
    return points


def rounded_rect_mask(size, radius):
    """Create an alpha mask for a rounded square."""
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


# ─── Core renderer ────────────────────────────────────────────────────────────
def render_main_content(
    img,
    bowl_color=BOWL_GREEN,
    bowl_inner_color=BOWL_INNER,
    leaf_color=LEAF_LIGHT,
    sparkle_color=SPARKLE_COLOR,
    scale=1.0,
    include_sparkle=True,
):
    """Draw the bowl + leaf + optional sparkle onto `img`."""
    draw = ImageDraw.Draw(img)
    cx, cy = SIZE // 2, SIZE // 2

    # Shift content slightly down so the sparkle fits above
    offset_y = int(30 * scale)
    leaf_cy = cy + offset_y

    # Outer plate (big filled circle — "bowl" viewed from above)
    plate_r = int(370 * scale)
    draw.ellipse(
        (cx - plate_r, leaf_cy - plate_r,
         cx + plate_r, leaf_cy + plate_r),
        fill=bowl_color,
    )

    # Inner bowl (darker circle — thin rim visible)
    inner_r = int(320 * scale)
    draw.ellipse(
        (cx - inner_r, leaf_cy - inner_r,
         cx + inner_r, leaf_cy + inner_r),
        fill=bowl_inner_color,
    )

    # Leaf (pointed vesica) centered inside the bowl, tilted up-right
    leaf_w = int(280 * scale)
    leaf_h = int(520 * scale)
    leaf_tilt = -18
    leaf_pts = leaf_polygon(cx, leaf_cy, leaf_w, leaf_h, tilt_deg=leaf_tilt)
    draw.polygon(leaf_pts, fill=leaf_color)

    # Midrib vein — straight line between the two actual leaf tips.
    top_tip, bot_tip = leaf_tips(cx, leaf_cy, leaf_h, tilt_deg=leaf_tilt)
    # Shorten a touch so the vein doesn't poke out past the tips
    def shrink(a, b, factor):
        return (
            a[0] + (b[0] - a[0]) * factor,
            a[1] + (b[1] - a[1]) * factor,
        )
    vein_start = shrink(top_tip, bot_tip, 0.06)
    vein_end = shrink(bot_tip, top_tip, 0.06)
    vein_color = tuple(max(0, c - 70) for c in leaf_color[:3]) + (leaf_color[3],)
    draw.line([vein_start, vein_end], fill=vein_color, width=max(4, int(12 * scale)))

    # Sparkle top-right corner
    if include_sparkle:
        sx = int(SIZE * 0.82)
        sy = int(SIZE * 0.18)
        sp_r = int(90 * scale)
        draw.polygon(sparkle_polygon(sx, sy, sp_r), fill=sparkle_color)


# ─── Icon variants ────────────────────────────────────────────────────────────
def make_main_icon():
    """1024x1024 with dark bg, full design. Used for icon.png and splash-icon.png."""
    img = Image.new("RGBA", (SIZE, SIZE), BG_DARK)
    render_main_content(img, scale=1.0, include_sparkle=True)
    return img


def make_android_foreground():
    """
    Transparent bg, content scaled down so everything sits within Android's
    safe zone (center 66% of the canvas). Sparkle is repositioned inside the
    safe zone so it survives circular launcher masks.
    """
    img = Image.new("RGBA", (SIZE, SIZE), TRANSPARENT)
    draw = ImageDraw.Draw(img)
    cx, cy = SIZE // 2, SIZE // 2
    scale = 0.70
    leaf_tilt = -18

    # Outer plate
    plate_r = int(370 * scale)
    draw.ellipse(
        (cx - plate_r, cy - plate_r, cx + plate_r, cy + plate_r),
        fill=BOWL_GREEN,
    )
    # Inner bowl
    inner_r = int(320 * scale)
    draw.ellipse(
        (cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r),
        fill=BOWL_INNER,
    )
    # Leaf
    leaf_w = int(280 * scale)
    leaf_h = int(520 * scale)
    leaf_pts = leaf_polygon(cx, cy, leaf_w, leaf_h, tilt_deg=leaf_tilt)
    draw.polygon(leaf_pts, fill=LEAF_LIGHT)
    # Midrib vein
    top_tip, bot_tip = leaf_tips(cx, cy, leaf_h, tilt_deg=leaf_tilt)
    def shrink(a, b, factor):
        return (a[0] + (b[0] - a[0]) * factor, a[1] + (b[1] - a[1]) * factor)
    vein_color = tuple(max(0, c - 70) for c in LEAF_LIGHT[:3]) + (LEAF_LIGHT[3],)
    draw.line(
        [shrink(top_tip, bot_tip, 0.06), shrink(bot_tip, top_tip, 0.06)],
        fill=vein_color,
        width=max(4, int(12 * scale)),
    )

    # Sparkle, pulled inward so it stays inside circular masks
    sx = cx + int(SIZE * 0.18)
    sy = cy - int(SIZE * 0.22)
    draw.polygon(
        sparkle_polygon(sx, sy, int(70 * scale)),
        fill=SPARKLE_COLOR,
    )

    return img


def make_android_background():
    """Solid dark bg."""
    return Image.new("RGBA", (SIZE, SIZE), BG_DARK)


def make_android_monochrome():
    """
    White silhouette of the main content on transparent bg.
    Used by Android 13+ themed icons. Must use only white + alpha.
    """
    img = Image.new("RGBA", (SIZE, SIZE), TRANSPARENT)
    draw = ImageDraw.Draw(img)
    cx, cy = SIZE // 2, SIZE // 2
    scale = 0.70

    # Silhouette: outer plate + leaf
    plate_r = int(360 * scale)
    draw.ellipse(
        (cx - plate_r, cy - plate_r, cx + plate_r, cy + plate_r),
        fill=WHITE,
    )
    # Punch out the inner bowl with transparency
    inner_r = int(300 * scale)
    # We can't "erase" easily, but we can redraw as transparent with a mask.
    # Simpler: draw an alpha-0 circle via a mask composite.
    mask = Image.new("L", (SIZE, SIZE), 255)
    mdraw = ImageDraw.Draw(mask)
    mdraw.ellipse(
        (cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r),
        fill=0,
    )
    # Apply: where mask is 0, alpha = 0
    r, g, b, a = img.split()
    a = Image.eval(a, lambda px: px)  # copy
    a = Image.composite(a, Image.new("L", (SIZE, SIZE), 0), mask)
    img = Image.merge("RGBA", (r, g, b, a))

    # Redraw leaf on top in white
    draw = ImageDraw.Draw(img)
    leaf_pts = leaf_polygon(cx, cy, int(280 * scale), int(520 * scale), tilt_deg=-18)
    draw.polygon(leaf_pts, fill=WHITE)

    # Sparkle inside safe zone
    sx = cx + int(SIZE * 0.18)
    sy = cy - int(SIZE * 0.22)
    draw.polygon(sparkle_polygon(sx, sy, int(70 * scale)), fill=WHITE)

    return img


def make_favicon():
    """Scaled-down version of the main icon."""
    main = make_main_icon()
    return main.resize((64, 64), Image.LANCZOS)


# ─── Write all files ──────────────────────────────────────────────────────────
def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    main_icon = make_main_icon()
    main_icon.save(os.path.join(OUT_DIR, "icon.png"))
    main_icon.save(os.path.join(OUT_DIR, "splash-icon.png"))

    fg = make_android_foreground()
    fg.save(os.path.join(OUT_DIR, "android-icon-foreground.png"))

    bg = make_android_background()
    bg.save(os.path.join(OUT_DIR, "android-icon-background.png"))

    mono = make_android_monochrome()
    mono.save(os.path.join(OUT_DIR, "android-icon-monochrome.png"))

    fav = make_favicon()
    fav.save(os.path.join(OUT_DIR, "favicon.png"))

    print("Generated:")
    for name in [
        "icon.png",
        "splash-icon.png",
        "android-icon-foreground.png",
        "android-icon-background.png",
        "android-icon-monochrome.png",
        "favicon.png",
    ]:
        path = os.path.join(OUT_DIR, name)
        size_kb = os.path.getsize(path) / 1024
        print(f"  {name}: {size_kb:.1f} KB")


if __name__ == "__main__":
    main()
