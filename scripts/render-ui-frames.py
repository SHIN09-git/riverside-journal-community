"""Draw the game's pixel-art interface frames with Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw


FRAMES = Path(__file__).resolve().parents[1] / "src/client/assets/ui-frames"


def panel(name, width, height, colors, corner=3):
    rim, shade, light, line, surface = colors
    image = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(image)
    right, base = width - 1, height - 1

    # Keep the decorative pixels inside the CSS border-image slices.
    draw.polygon(
        [(corner, 0), (right-corner, 0), (right, corner), (right, base-corner),
         (right-corner, base), (corner, base), (0, base-corner), (0, corner)],
        fill=rim,
    )
    draw.polygon(
        [(corner+1, 1), (right-corner-1, 1), (right-1, corner+1),
         (right-1, base-corner-1), (right-corner-1, base-1), (corner+1, base-1),
         (1, base-corner-1), (1, corner+1)],
        fill=shade,
    )
    draw.polygon(
        [(corner+1, 2), (right-corner-1, 2), (right-2, corner+1),
         (right-2, base-4), (2, base-4), (2, corner+1)],
        fill=light,
    )
    draw.rectangle((3, 4, right-3, base-4), fill=surface)
    draw.line((4, base-4, right-4, base-4), fill=line)
    draw.point([(2, corner+1), (right-2, corner+1)], fill=line)
    image.save(FRAMES / f"{name}.png", optimize=True)


if __name__ == "__main__":
    FRAMES.mkdir(parents=True, exist_ok=True)
    panel("button", 26, 19, ("#6f4a36", "#a6704e", "#faf0ca", "#c7a678", "#f0ddaf"))
    panel("pressed", 26, 18, ("#465444", "#78825c", "#e2e5bf", "#a1a679", "#c3cd9a"))
    panel("panel", 34, 23, ("#624837", "#98724f", "#ebd7a7", "#b6996c", "#dfc497"))
    panel("dialog", 32, 20, ("#684830", "#9e7350", "#f6e7c3", "#c3a474", "#eddaac"))
    panel("slot", 30, 32, ("#664831", "#a47755", "#f1e0ba", "#c5a77a", "#e7d1a2"), corner=4)
