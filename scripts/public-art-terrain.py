"""Reproduce the older public edition's scenery under output/legacy-art-v2."""
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parents[1] / "src/client/assets"
OUTPUT = Path(__file__).resolve().parents[1] / "output/legacy-art-v2"
LEGACY = ASSETS / "white-village"

INK = "#40343b"
WOOD = "#9c674c"
WOOD_LIGHT = "#c49160"
WOOD_DARK = "#69483c"
STRAW = "#e4bf81"
GRASS = ("#6d916e", "#729475", "#7a9a73", "#5d805f", "#86a274", "#a1ac79")
DIRT = ("#c39c74", "#bc926c", "#d0aa80", "#ad8767")
WATER = ("#508b98", "#5a97a1", "#70a9b0", "#8bbbc1")


def canvas(width, height, color=(0, 0, 0, 0)):
    image = Image.new("RGBA", (width, height), color)
    return image, ImageDraw.Draw(image)


def save(name, image):
    image.save(OUTPUT / f"{name}.png", optimize=True)


def terrain():
    sheet, _ = canvas(128, 64)
    for index in range(8):
        rng = Random(814 + index)
        tile, d = canvas(16, 16, GRASS[0])
        for _ in range(15 if index else 6):
            x, y = rng.randrange(1, 15), rng.randrange(1, 15)
            color = rng.choice(GRASS[1:])
            d.line((x, y, x + rng.randrange(2), y), fill=color)
            if index and rng.randrange(3) == 0:
                d.point((x, y - 1), fill=GRASS[2])
        if index in (2, 5, 7):
            x, y = 4 + index, 11 - index
            d.line((x - 2, y - 1, x, y + 1, x + 2, y - 2), fill=GRASS[3])
            d.point((x + 2, y - 3), fill=GRASS[5])
        sheet.paste(tile, (index * 16, 0))

    for index in range(4):
        rng = Random(972 + index)
        tile, d = canvas(16, 16, DIRT[0])
        for _ in range(4 + index):
            x, y = rng.randrange(1, 13), rng.randrange(1, 15)
            d.line((x, y, x + rng.randrange(1, 4), y), fill=rng.choice(DIRT[1:]))
            if index and y > 2:
                d.point((x + 1, y - 1), fill=DIRT[2])
        sheet.paste(tile, (index * 16, 16))

        tile, d = canvas(16, 16, WATER[0])
        for y in (4, 10, 14):
            x = rng.randrange(2, 10)
            d.line((x, y, x + rng.randrange(4, 7), y), fill=WATER[1])
            d.line((x + 1, y, x + 3, y), fill=WATER[2])
        if index % 2:
            d.line((6, 7, 9, 7), fill=WATER[3])
        sheet.paste(tile, (index * 16, 32))

    bridge_tile, d = canvas(16, 16)
    d.rectangle((3, 0, 12, 15), fill=WOOD_DARK)
    d.rectangle((5, 0, 7, 15), fill=WOOD)
    d.line((5, 0, 5, 15), fill=WOOD_LIGHT)
    d.line((6, 4, 6, 8), fill="#ae7957")
    d.line((7, 10, 7, 14), fill="#ad7555")
    d.rectangle((3, 0, 11, 3), fill=INK)
    d.rectangle((4, 0, 10, 2), fill=WOOD_LIGHT)
    d.line((5, 0, 8, 0), fill=STRAW)
    sheet.paste(bridge_tile, (0, 48))
    save("ground", sheet)


def house():
    sheet, _ = canvas(96, 128)
    frame, d = canvas(70, 114)
    d.ellipse((2, 102, 67, 112), fill=(46, 48, 41, 80))
    d.polygon([(6, 57), (54, 47), (64, 58), (64, 104), (51, 111), (6, 111)], fill=INK)
    d.polygon([(8, 58), (51, 53), (51, 108), (8, 108)], fill="#b58c64")
    d.polygon([(53, 54), (62, 59), (62, 102), (53, 108)], fill="#875e4b")
    for y in range(66, 109, 7):
        d.line((8, y, 51, y), fill="#a37858")
        d.line((9, y + 1, 50, y + 1), fill="#c79b6c")
        d.line((53, y, 62, y - 5), fill=WOOD_DARK)
    for x in (8, 25, 50):
        d.rectangle((x, 61, x + 2, 109), fill=WOOD_DARK)
        d.line((x + 1, 61, x + 1, 105), fill="#ca9666")
    d.rectangle((7, 104, 51, 110), fill="#635954")
    d.line((9, 105, 49, 105), fill="#8a8170")

    # The game recolors the glass for inn, granary and watch posts.
    for x, y in ((12, 77), (38, 68)):
        d.rectangle((x - 2, y - 2, x + 11, y + 13), fill=WOOD_DARK, outline=INK)
        d.rectangle((x, y, x + 9, y + 10), fill="#577c86")
        d.polygon([(x + 1, y + 1), (x + 7, y + 1), (x + 1, y + 7)], fill="#9fc4b7")
        d.line((x + 4, y, x + 4, y + 10), fill=WOOD_DARK)
        d.line((x, y + 6, x + 9, y + 6), fill=WOOD_DARK)
        d.line((x - 2, y + 12, x + 11, y + 12), fill=STRAW)
    d.polygon([(56, 71), (61, 68), (61, 82), (56, 85)], fill=INK)
    d.polygon([(57, 72), (60, 70), (60, 81), (57, 83)], fill="#577c86")
    d.line((57, 73, 59, 72), fill="#9fc4b7")
    d.line((57, 78, 60, 76), fill=WOOD_DARK)
    d.polygon([(28, 108), (28, 88), (31, 84), (40, 84), (44, 88), (44, 108)], fill=INK)
    d.polygon([(30, 106), (30, 89), (33, 86), (39, 86), (42, 89), (42, 106)], fill="#91634f")
    d.line((34, 89, 34, 105), fill="#b07e5b")
    d.line((39, 91, 39, 105), fill=WOOD_DARK)
    d.point((39, 99), fill="#e7c798")
    d.polygon([(26, 109), (45, 109), (48, 112), (24, 112)], fill="#77736a")
    d.line((26, 109, 45, 109), fill="#ae9e86")

    roof = Image.new("L", frame.size)
    ImageDraw.Draw(roof).polygon([(0, 63), (15, 31), (28, 14), (53, 11), (67, 46), (69, 55),
                                  (52, 67), (3, 71)], fill=255)
    shingles, paint = canvas(70, 114, "#293e46")
    paint.polygon([(0, 63), (28, 14), (38, 16), (53, 64), (3, 71)], fill="#42616a")
    paint.polygon([(11, 46), (26, 18), (37, 18), (42, 38)], fill="#506c71")
    for y in range(14, 72, 7):
        offset = (y // 7 % 2) * 4
        for x in range(-8 + offset, 70, 8):
            color = "#3a545d" if x < 47 else "#2a4149"
            edge = "#608287" if x < 47 else "#4b6970"
            paint.line((x, y + 5, x + 6, y + 4), fill=color)
            paint.line((x + 1, y + 3, x + 4, y + 2), fill=edge)
            paint.line((x + 7, y + 1, x + 7, y + 4), fill=color)
    frame.paste(shingles, (0, 0), roof)
    d.line((1, 65, 3, 70, 52, 66, 69, 55), fill=INK, width=3)
    d.line((3, 67, 51, 63, 66, 53), fill="#725d56", width=2)
    d.line((2, 61, 15, 32, 29, 14, 53, 11), fill="#80908b", width=2)
    d.line((39, 15, 53, 63), fill="#1f353d", width=2)

    d.polygon([(47, 10), (51, 7), (60, 7), (60, 29), (55, 35), (47, 31)], fill="#3d343b")
    d.polygon([(48, 12), (54, 11), (54, 32), (48, 30)], fill="#aa7766")
    d.polygon([(55, 11), (59, 10), (59, 28), (55, 32)], fill="#775850")
    for y in (16, 22, 28):
        d.line((48, y, 52, y), fill="#76504a")
    d.polygon([(46, 10), (50, 6), (60, 6), (62, 10), (56, 13), (46, 13)], fill=WOOD_DARK)
    d.line((48, 10, 57, 10, 60, 8), fill="#c0a083")
    sheet.paste(frame, (13, 1))
    save("House_1_Wood_Base_Blue", sheet)


def oak_tree(small):
    size = (28, 35) if small else (44, 56)
    width, height = size
    def coordinates(points):
        return [(round(x * width / 44), round(y * height / 56)) for x, y in points]

    # The thicker branches on the lower right are visible where the crown parts.
    frame, d = canvas(*size)
    d.ellipse((1, height - 8, width - 2, height - 1), fill=(46, 55, 41, 78))
    d.polygon(coordinates([(8, 54), (15, 48), (17, 33), (30, 31), (28, 47), (34, 53),
                           (25, 54), (21, 51), (16, 54)]), fill="#483b39")
    d.polygon(coordinates([(13, 51), (18, 46), (19, 35), (25, 32), (24, 47),
                           (28, 52), (22, 49), (18, 51)]), fill="#986c50")
    d.line(coordinates([(17, 49), (21, 45), (22, 39)]), fill="#c09665", width=1)

    outline = [(1, 23), (4, 17), (4, 12), (9, 9), (11, 4), (17, 4),
               (21, 1), (28, 1), (32, 5), (37, 7), (40, 13), (42, 17),
               (41, 23), (43, 27), (40, 35), (36, 39), (29, 42),
               (25, 40), (22, 43), (16, 42), (13, 39), (7, 37), (3, 32)]
    d.polygon(coordinates(outline), fill="#344e45")
    layers = [
        ("#466852", [(3, 24), (7, 16), (13, 12), (22, 11), (31, 8), (38, 14),
                     (40, 18), (38, 24), (41, 28), (36, 36), (29, 39), (24, 37),
                     (20, 40), (15, 38), (13, 34), (8, 35), (4, 30)]),
        ("#5c8059", [(4, 23), (7, 20), (10, 13), (17, 13), (22, 9), (29, 9),
                     (33, 13), (39, 16), (38, 22), (35, 26), (35, 31), (29, 33),
                     (25, 30), (20, 36), (14, 34), (13, 30), (8, 31), (5, 27)]),
        ("#799459", [(8, 17), (10, 11), (13, 10), (14, 6), (20, 6), (23, 3),
                     (28, 3), (31, 7), (36, 9), (37, 15), (33, 19), (28, 17),
                     (25, 21), (19, 20), (15, 24), (11, 22)]),
        ("#92a361", [(13, 9), (20, 8), (24, 5), (28, 5), (31, 9), (34, 10),
                     (32, 13), (28, 13), (25, 16), (22, 14), (18, 16), (13, 14)]),
    ]
    for color, points in layers:
        d.polygon(coordinates(points), fill=color)
    rng = Random(108 if small else 205)
    shades = {
        (92, 128, 89): ("#63885c", "#698b5e"),
        (121, 148, 89): ("#849c5c", "#79985e"),
        (146, 163, 97): ("#9eae68", "#8b9e5b"),
        (70, 104, 82): ("#4e7051", "#587856"),
    }
    for _ in range(70 if small else 130):
        x, y = rng.randrange(2, width - 3), rng.randrange(2, height - 12)
        left, right = frame.getpixel((x, y))[:3], frame.getpixel((x + 1, y))[:3]
        if left in shades and left == right:
            d.line((x, y, x + 1, y), fill=rng.choice(shades[left]))
    return frame


def trees():
    big, _ = canvas(64, 80)
    big.paste(oak_tree(False), (10, 9))
    save("Oak_Tree", big)
    small, _ = canvas(96, 48)
    crown = oak_tree(True)
    small.paste(crown.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (2, 2))
    small.paste(crown, (34, 2))
    small.paste(crown.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (66, 2))
    save("Oak_Tree_Small", small)


def cliff_edge():
    frame, d = canvas(16, 16)
    d.polygon([(0, 0), (15, 0), (15, 11), (12, 12), (9, 11), (6, 14), (2, 14), (0, 13)], fill="#455057")
    d.polygon([(0, 1), (7, 0), (12, 3), (10, 6), (2, 7), (0, 6)], fill="#7c8789")
    d.polygon([(11, 6), (13, 3), (15, 2), (15, 9), (12, 10)], fill="#68757c")
    d.polygon([(0, 9), (6, 8), (9, 11), (5, 13), (1, 12)], fill="#687478")
    d.line((0, 2, 5, 2, 7, 1), fill="#a0a9a2")
    d.line((5, 8, 8, 7, 10, 8), fill="#96a09a")
    return frame


def cliffs():
    sheet, _ = canvas(48, 96)
    north = cliff_edge()
    for row in range(0, 96, 48):
        for x in range(0, 48, 16):
            sheet.paste(north, (x, row))
            sheet.paste(north.transpose(Image.Transpose.ROTATE_90 if x else Image.Transpose.ROTATE_270), (x, row + 16))
            sheet.paste(north.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (x, row + 32))
    save("Cliff_Tile", sheet)


def bridge_and_fence():
    bridge, _ = canvas(144, 64)
    frame, d = canvas(32, 16)
    d.rectangle((0, 2, 31, 13), fill=WOOD_DARK)
    for x in range(0, 32, 4):
        d.rectangle((x, 3, x + 2, 12), fill=WOOD_LIGHT if x % 3 else WOOD)
        d.line((x + 1, 4, x + 1, 8), fill="#b38356")
        d.point((x + 1, 10), fill=WOOD_DARK)
    for y in (1, 12):
        d.rectangle((0, y, 31, y + 2), fill=WOOD_DARK, outline=INK)
        d.line((1, y, 30, y), fill=WOOD_LIGHT)
        for x in (1, 27):
            d.rectangle((x, y - 1, x + 3, y + 3), fill=WOOD, outline=INK)
            d.point((x + 1, y), fill=STRAW)
    bridge.paste(frame, (0, 0))
    save("Bridge_Wood", bridge)

    fence, _ = canvas(64, 64)
    frame, d = canvas(28, 16)
    d.ellipse((1, 11, 26, 15), fill=(43, 48, 44, 75))
    for y in (5, 9):
        d.rectangle((1, y, 26, y + 2), fill=WOOD_DARK)
        d.line((2, y, 25, y), fill=WOOD_LIGHT)
    for x in (2, 22):
        d.polygon([(x, 13), (x, 3), (x + 2, 1), (x + 4, 2), (x + 4, 13)], fill=INK)
        d.rectangle((x + 1, 3, x + 2, 12), fill=WOOD)
        d.point((x + 2, 3), fill=STRAW)
    fence.paste(frame, (20, 0))
    save("Fences", fence)


def chest():
    frame, d = canvas(16, 16)
    d.ellipse((0, 11, 15, 15), fill=(45, 38, 45, 76))
    d.polygon([(0, 7), (2, 4), (12, 4), (15, 7), (15, 13), (14, 14), (1, 14), (0, 13)], fill=INK)
    d.polygon([(1, 7), (3, 5), (12, 5), (14, 7), (12, 8), (2, 8)], fill=WOOD_LIGHT)
    d.rectangle((1, 9, 14, 12), fill=WOOD_DARK)
    d.line((1, 10, 14, 10), fill=WOOD)
    d.rectangle((6, 7, 9, 11), fill="#a28d67", outline=INK)
    d.point((7, 8), fill=STRAW)
    d.point((8, 10), fill=INK)
    save("Chest", frame)


def grass_sprig(index):
    frame, d = canvas(16, 16)
    d.ellipse((1, 11, 15, 15), fill=(48, 74, 49, 87))
    for x, height, bend in ((5, 5 + index, -2), (7, 4, -2), (8, 10, 1), (10, 6, 3),
                            (11, 4 + index, 3)):
        d.line((x, 13, x, 10, x + bend, 13 - height), fill="#466a54", width=2)
        d.line((x, 11, x + bend, 13 - height), fill="#91a46c")
    if index:
        color = ("#eed89b", "#c8888d")[index - 1]
        d.line((9, 3, 9, 6), fill=color)
        d.line((8, 4, 10, 4), fill=color)
        d.point((9, 4), fill="#e2ae70")
    return frame


def barrel():
    frame, d = canvas(16, 16)
    d.ellipse((1, 11, 14, 15), fill=(46, 41, 36, 90))
    d.polygon([(3, 5), (6, 3), (10, 3), (13, 5), (13, 12), (11, 14), (5, 14), (3, 12)], fill=INK)
    d.rectangle((4, 6, 12, 12), fill=WOOD)
    d.line((5, 6, 5, 12), fill=WOOD_LIGHT)
    d.line((10, 6, 10, 12), fill=WOOD_DARK)
    d.rectangle((4, 7, 12, 8), fill="#646469")
    d.rectangle((4, 11, 12, 12), fill="#646469")
    d.ellipse((4, 3, 12, 6), fill=WOOD_LIGHT, outline=INK)
    return frame


def lantern():
    frame, d = canvas(16, 48)
    d.ellipse((0, 42, 15, 47), fill=(49, 45, 41, 100))
    d.rectangle((4, 32, 9, 45), fill=WOOD_DARK)
    d.line((5, 31, 5, 43), fill=WOOD_LIGHT)
    d.line((6, 40, 6, 11, 12, 9), fill=INK, width=3)
    d.line((6, 37, 6, 12, 11, 10), fill="#7f7a69")
    d.polygon([(7, 14), (10, 12), (14, 12), (15, 15), (14, 23), (8, 23), (7, 20)], fill=INK)
    d.rectangle((9, 16, 13, 21), fill="#da9a4f")
    d.rectangle((10, 16, 12, 19), fill="#f7d78c")
    d.point((11, 17), fill="#fff1b1")
    d.line((8, 14, 13, 14), fill="#848e80")
    return frame


def timber():
    frame, d = canvas(32, 16)
    d.ellipse((1, 11, 30, 15), fill=(46, 48, 39, 82))
    d.polygon([(0, 10), (4, 6), (19, 4), (24, 2), (27, 3), (28, 6), (31, 8), (29, 13),
               (23, 15), (5, 15), (1, 13)], fill=INK)
    d.polygon([(3, 10), (6, 7), (21, 5), (25, 3), (27, 4), (26, 7), (27, 12),
               (21, 13), (5, 14)], fill=WOOD)
    d.line((5, 10, 13, 9, 21, 8), fill=WOOD_LIGHT)
    d.line((7, 12, 15, 11, 22, 11), fill=WOOD_DARK)
    d.ellipse((25, 7, 30, 13), fill=STRAW, outline=WOOD_DARK)
    d.point((28, 10), fill=WOOD)
    return frame


def basket():
    frame, d = canvas(16, 16)
    d.ellipse((1, 10, 15, 15), fill=(45, 39, 39, 74))
    d.arc((4, 1, 11, 10), 175, 360, fill=WOOD_DARK, width=2)
    d.arc((5, 2, 10, 9), 175, 350, fill=WOOD_LIGHT)
    d.polygon([(1, 7), (4, 5), (12, 5), (15, 7), (13, 13), (10, 15), (5, 15),
               (2, 12)], fill=INK)
    d.polygon([(3, 9), (12, 9), (12, 12), (10, 14), (6, 14), (3, 12)], fill=WOOD)
    d.ellipse((2, 6, 13, 9), fill=WOOD_DARK, outline=STRAW)
    d.line((5, 11, 11, 11), fill=WOOD_LIGHT)
    d.line((6, 13, 10, 13), fill=STRAW)
    d.line((5, 10, 6, 13), fill=WOOD_DARK)
    d.line((10, 10, 9, 13), fill=WOOD_DARK)
    return frame


def folded_sack():
    frame, d = canvas(16, 16)
    d.ellipse((1, 10, 15, 15), fill=(45, 39, 39, 70))
    d.polygon([(2, 10), (4, 7), (8, 6), (7, 4), (10, 2), (14, 3), (13, 7),
               (15, 10), (14, 13), (10, 15), (4, 14), (1, 12)], fill=WOOD_DARK)
    d.polygon([(3, 10), (5, 8), (9, 7), (13, 9), (14, 11), (11, 13), (4, 13),
               (2, 12)], fill="#bc976a")
    d.polygon([(5, 9), (9, 8), (12, 10), (8, 11), (3, 11)], fill="#e2ba86")
    d.line((7, 5, 11, 3, 13, 4), fill="#d8af7d")
    d.line((8, 6, 13, 6), fill="#eac795")
    d.line((6, 12, 10, 12, 12, 11), fill="#9e7858")
    return frame


def decor_and_chickens():
    # These adapted Sprout Lands Basic tiles already serve the legacy maps.
    props = Image.open(LEGACY / "props.png").convert("RGBA")
    buildings = Image.open(LEGACY / "sprites.png").convert("RGBA")
    sheet, _ = canvas(112, 192)
    for index in range(3):
        sheet.paste(grass_sprig(index), (index * 16, 0))
    for source, target in (
        ((32, 0, 48, 16), (16, 32)),   # Pebble
        ((48, 0, 64, 16), (32, 32)),   # Boulder
        ((96, 32, 112, 48), (48, 0)),  # Crate
        ((64, 32, 80, 48), (48, 16)),  # Herb
        ((32, 32, 48, 48), (80, 32)),  # Grain
    ):
        sheet.paste(props.crop(source), target)
    sheet.paste(basket(), (80, 0))
    sheet.paste(folded_sack(), (96, 0))
    sheet.paste(barrel(), (64, 0))
    sheet.paste(lantern(), (64, 64))
    sheet.paste(timber(), (0, 112))
    save("Outdoor_Decor_Free", sheet)

    birds, _ = canvas(64, 64)
    for index, x in enumerate((28, 46)):
        frame = buildings.crop((x, 88, x + 16, 104))
        birds.paste(frame, (8 + index * 32, 9))
        birds.paste(frame.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (8 + index * 32, 41))
    save("Chicken", birds)


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    terrain()
    house()
    trees()
    cliffs()
    bridge_and_fence()
    chest()
    decor_and_chickens()
