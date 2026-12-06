"""Reproduce the older public edition's actors under output/legacy-art-v2."""
from pathlib import Path

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parents[1] / "output/legacy-art-v2"
INK = "#3b313d"
SHADOW = (34, 39, 39, 78)
SKIN = "#dfaa83"
SKIN_SHADE = "#b87963"
HAIR = "#643e33"
HAIR_LIGHT = "#a3694b"
CLOTH = "#4f6f81"
CLOTH_LIGHT = "#71959a"
CLOTH_SHADE = "#364f65"
BOOT = "#684b44"
SCARF = "#ca8b58"
SCARF_LIGHT = "#e0aa6d"
METAL = "#adc1be"
METAL_LIGHT = "#d7dad2"


def canvas(width, height):
    image = Image.new("RGBA", (width, height))
    return image, ImageDraw.Draw(image)


def save(name, image):
    image.save(ASSETS / f"{name}.png", optimize=True)


def sword(d, hand, tip):
    x, y = hand
    tx, ty = tip
    neck = (round(x + (tx - x) * .28), round(y + (ty - y) * .28))
    d.line((*hand, *neck), fill=INK, width=3)
    d.line((*neck, *tip), fill=INK, width=4)
    d.line((*neck, *tip), fill=METAL, width=2)
    d.point(tip, fill=METAL_LIGHT)
    if abs(tx - x) > abs(ty - y):
        d.line((neck[0], neck[1] - 2, neck[0], neck[1] + 2), fill="#b4955f")
    else:
        d.line((neck[0] - 2, neck[1], neck[0] + 2, neck[1]), fill="#b4955f")


def traveler(direction, action, index):
    frame, d = canvas(32, 32)
    steps = (0, 2, 1, 0, -2, -1)
    stride = steps[index] if action == "walk" else 0
    bob = int(action in ("walk", "idle") and index in (2, 5))
    advance = (0, -1, 2, 1)[index % 4] if action == "attack" else 0
    x = advance if direction == "right" else 0
    y = max(-1, bob + (advance if direction == "down" else -advance))
    d.ellipse((7, 21, 25, 26), fill=SHADOW)
    hand = (21 + x, 17 + y)
    tip = (
        ((29, 11), (28, 4), (28, 27), (23, 25)),
        ((25, 10), (22, 3), (31, 17), (29, 23)),
        ((24, 3), (27, 1), (10, 1), (8, 14)),
    )[direction][index % 4]
    if action == "attack" and direction == 2:
        sword(d, hand, tip)

    for leg, spacing in ((-1, 3), (1, 2)):
        foot_x = 16 + x + leg * spacing
        foot_y = 24 - max(0, stride * leg)
        if direction == 1:
            foot_x += leg * stride
        d.rectangle((foot_x - 2, foot_y - 5, foot_x + 1, foot_y), fill=INK)
        d.rectangle((foot_x - 1, foot_y - 3, foot_x, foot_y - 1), fill=BOOT)
        d.point((foot_x + 1, foot_y - 1), fill="#98715c")

    d.polygon([(9 + x, 14 + y), (14 + x, 12 + y), (20 + x, 12 + y), (23 + x, 15 + y),
               (22 + x, 20 + y), (19 + x, 22 + y), (11 + x, 21 + y), (8 + x, 18 + y)], fill=INK)
    d.polygon([(10 + x, 15 + y), (15 + x, 13 + y), (20 + x, 14 + y), (22 + x, 16 + y),
               (20 + x, 21 + y), (12 + x, 20 + y)], fill=CLOTH_SHADE)
    d.polygon([(11 + x, 15 + y), (16 + x, 14 + y), (20 + x, 15 + y), (19 + x, 19 + y),
               (13 + x, 19 + y)], fill=CLOTH)
    d.line((11 + x, 16 + y, 14 + x, 15 + y), fill=CLOTH_LIGHT)
    if direction == 2:
        d.rectangle((11 + x, 14 + y, 19 + x, 19 + y), fill="#8d634c", outline=INK)
        d.line((12 + x, 15 + y, 18 + x, 15 + y), fill=SCARF_LIGHT)
        d.point((15 + x, 17 + y), fill=METAL)
    else:
        d.line((18 + x, 14 + y, 13 + x, 20 + y), fill="#ad8660")
        d.line((12 + x, 20 + y, 20 + x, 21 + y), fill=BOOT)
        d.point((16 + x, 20 + y), fill=SCARF_LIGHT)
        d.point((9 + x, 18 + y + stride // 2), fill=SKIN_SHADE)
        d.point((22 + x, 18 + y - stride // 2), fill=SKIN)
    d.line((11 + x, 13 + y, 15 + x, 15 + y, 21 + x, 13 + y), fill=SCARF, width=2)
    d.point((11 + x, 14 + y), fill=SCARF_LIGHT)
    if direction == 2:
        d.line((18 + x, 13 + y, 20 + x, 17 + y), fill=SCARF, width=2)

    d.polygon([(9 + x, 6 + y), (12 + x, 2 + y), (17 + x, 1 + y), (22 + x, 3 + y),
               (24 + x, 7 + y), (23 + x, 11 + y), (20 + x, 14 + y),
               (12 + x, 14 + y), (9 + x, 11 + y)], fill=INK)
    face = [(10, 6), (13, 3), (18, 2), (22, 4), (23, 8), (21, 12), (14, 13), (10, 11)]
    d.polygon([(a + x, b + y) for a, b in face], fill=HAIR)
    d.line((12 + x, 5 + y, 16 + x, 3 + y, 19 + x, 3 + y), fill=HAIR_LIGHT)
    d.line((11 + x, 7 + y, 15 + x, 5 + y), fill="#8a5240")
    if direction == 0:
        d.polygon([(11, 9 + y), (15, 8 + y), (17, 6 + y), (20, 7 + y), (22, 9 + y),
                   (21, 11 + y), (19, 13 + y), (14, 13 + y), (11, 11 + y)], fill=SKIN)
        d.point((14, 10 + y), fill=INK)
        d.point((19, 9 + y), fill=INK)
        d.line((16, 12 + y, 18, 12 + y), fill=SKIN_SHADE)
    elif direction == 1:
        d.polygon([(15 + x, 8 + y), (19 + x, 6 + y), (22 + x, 8 + y), (23 + x, 10 + y),
                   (21 + x, 13 + y), (17 + x, 13 + y)], fill=SKIN)
        d.point((20 + x, 9 + y), fill=INK)
        d.line((17 + x, 11 + y, 18 + x, 12 + y), fill=SKIN_SHADE)
    else:
        d.line((18, 5 + y, 20, 8 + y, 18, 11 + y), fill="#8c543e")
        d.point((11, 10 + y), fill=SKIN_SHADE)

    if action == "attack" and direction != 2:
        sword(d, hand, tip)
        d.point(hand, fill=SKIN)
    return frame


def player():
    sheet, _ = canvas(192, 320)
    for group, action in enumerate(("idle", "walk", "attack")):
        for direction in range(3):
            for index in range(6):
                sheet.paste(traveler(direction, action, index), (index * 32, (group * 3 + direction) * 32))
    save("Player", sheet)

    tending, _ = canvas(96, 576)
    for index in range(2):
        frame = traveler(0, "idle", 0)
        d = ImageDraw.Draw(frame)
        at = 18 - index * 3
        d.line((10, 17, 13, at + 4, 19, at + 4, 22, 17), fill=SKIN, width=2)
        d.line((14, at + 6, 17, at + 3, 18, at - 2), fill="#657e52", width=2)
        d.line((17, at + 4, 12, at), fill="#9ba56a", width=2)
        d.line((17, at + 2, 21, at - 1), fill="#d4ae69", width=2)
        d.point((18, at - 3), fill="#e6c584")
        tending.paste(frame, (index * 48 + 8, 6 * 48 + 8))
    save("Player_Actions", tending)


def slime():
    sheet, _ = canvas(512, 192)
    arcs = ((0, 0, 0, 0), (0, 3, 8, 12, 13, 9, 4, 0))
    for row, heights in enumerate(arcs):
        for index, height in enumerate(heights):
            frame, d = canvas(32, 32)
            d.ellipse((4, 26, 27, 31), fill=SHADOW)
            bottom = 29 - height
            stretch = (0, 1, 1, -1)[index % 4] + int(height > 7)
            top = bottom - 10 - stretch
            spread = int(index == 0 or index == 7)
            d.polygon([(5 - spread, bottom - 5), (10, top + 2), (16, top),
                       (22, top + 1), (26 + spread, bottom - 6), (27, bottom - 2),
                       (24, bottom), (9, bottom), (4, bottom - 2)], fill="#315553")
            d.polygon([(6, bottom - 4), (11, top + 3), (16, top + 1), (21, top + 2),
                       (25, bottom - 5), (24, bottom - 1), (9, bottom - 1)], fill="#79a56e")
            d.polygon([(8, bottom - 5), (12, top + 3), (17, top + 2), (22, top + 4),
                       (20, bottom - 5), (13, bottom - 3)], fill="#b3c282")
            d.line((12, top + 4, 15, top + 3), fill="#e7dba4")
            d.rectangle((13, bottom - 6, 14, bottom - 5), fill=INK)
            d.rectangle((21, bottom - 6, 22, bottom - 5), fill=INK)
            d.point((18, bottom - 3), fill="#5d845f")
            sheet.paste(frame, (index * 64 + 16, row * 64 + 10))
    save("Slime_Green", sheet)


def skeleton_pose(direction, action, index):
    frame, d = canvas(32, 32)
    bones = "#d5c9ab"
    shade = "#847f71"
    cloak = "#625764"
    x = (0, 1, 2, 1, 0, 0)[index] if action == "advance" else (-1 if action == "hurt" and index < 2 else 0)
    y = int(index in (2, 5))
    foot = (0, 2, 1, 0, -2, -1)[index] if action == "advance" else 0
    d.ellipse((7, 21, 27, 27), fill=SHADOW)
    for leg, off in ((13, 1), (19, -1)):
        heel = 24 - max(0, foot * off)
        d.line((leg + x, 18, leg + x + off, heel), fill=INK, width=4)
        d.line((leg + x, 20, leg + x + off, heel - 1), fill=shade, width=2)
        d.point((leg + x, 21), fill=bones)
    d.polygon([(9 + x, 13 + y), (15 + x, 11 + y), (22 + x, 13 + y), (23 + x, 18 + y),
               (19 + x, 21 + y), (13 + x, 20 + y), (8 + x, 18 + y)], fill=INK)
    d.polygon([(10 + x, 14 + y), (16 + x, 13 + y), (22 + x, 14 + y),
               (22 + x, 17 + y), (18 + x, 20 + y), (12 + x, 19 + y)], fill=cloak)
    if direction != 2:
        for rib in range(15, 19, 2):
            d.line((13 + x, rib + y, 19 + x, rib + y), fill=bones if rib == 15 else shade)
        d.line((16 + x, 14 + y, 16 + x, 18 + y), fill="#ebe0bf")
    d.polygon([(10 + x, 6 + y), (13 + x, 3 + y), (20 + x, 3 + y), (24 + x, 7 + y),
               (23 + x, 11 + y), (20 + x, 14 + y), (14 + x, 13 + y), (10 + x, 10 + y)], fill=INK)
    d.polygon([(11 + x, 6 + y), (14 + x, 4 + y), (20 + x, 4 + y), (23 + x, 7 + y),
               (22 + x, 10 + y), (19 + x, 13 + y), (14 + x, 12 + y), (11 + x, 10 + y)], fill=bones)
    d.line((13 + x, 5 + y, 17 + x, 4 + y), fill="#efe2bf")
    if direction != 2:
        eye_x = (13 if direction == 0 else 19) + x
        d.rectangle((eye_x, 8 + y, eye_x + 1, 9 + y), fill=INK)
        if direction == 0:
            d.rectangle((19 + x, 8 + y, 20 + x, 9 + y), fill=INK)
        d.line((16 + x, 11 + y, 20 + x, 11 + y), fill=shade)
        d.point((18 + x, 12 + y), fill=INK)
        wrist = (21 + x, 17 + y)
        blade = (29, 11) if action == "advance" and index in (2, 3) else (25 + x, 25)
        sword(d, wrist, blade)
        d.point(wrist, fill=bones)
    else:
        d.line((16 + x, 5 + y, 16 + x, 8 + y, 18 + x, 9 + y), fill=shade)
    return frame


def skeleton():
    sheet, _ = canvas(192, 320)
    for start, action, count in ((0, "idle", 6), (3, "advance", 6), (7, "hurt", 4)):
        for direction in range(3):
            for index in range(count):
                sheet.paste(skeleton_pose(direction, action, index), (32 * index, 32 * (start + direction)))
    save("Skeleton", sheet)


def fallen_soldier(frame, d, last):
    d.ellipse((8, 21, 37, 27), fill=SHADOW)
    d.polygon([(8, 23), (11, 18), (19, 17), (23, 16), (30, 18), (34, 22), (32, 26),
               (17, 25), (9, 26)], fill=INK)
    d.polygon([(10, 23), (15, 19), (21, 19), (23, 23), (17, 24), (10, 25)], fill="#80565a")
    d.polygon([(19, 19), (23, 17), (30, 19), (32, 22), (28, 25), (23, 24)], fill="#566873")
    d.line((20, 20, 25, 19, 29, 20), fill=METAL)
    d.point((32, 22), fill=SKIN)
    sword(d, (27, 24), (42 if last else 38, 25))
    return frame


def soldier_pose(action, index):
    frame, d = canvas(48, 28)
    if action == "Death" and index >= 2:
        return fallen_soldier(frame, d, index == 3)

    stride = (0, 2, 3, 1, 0, -2, -3, -1)[index] if action == "Walk" else 0
    sway = int(index in (2, 5))
    if action == "Attack01":
        x = (0, -2, -3, 3, 5, 2)[index]
    elif action == "Hurt":
        x = (-3, -2, -1, 0)[index]
    else:
        x = 0
    y = index * 3 if action == "Death" else sway
    d.ellipse((11, 22, 35, 27), fill=SHADOW)
    for foot, shift in ((20, stride), (27, -stride)):
        d.polygon([(foot + x - 2, 17 + y), (foot + x + 1, 17 + y),
                   (foot + x + shift + 3, 25), (foot + x + shift + 1, 27),
                   (foot + x + shift - 3, 26)], fill=INK)
        d.line((foot + x, 19 + y, foot + x + shift, 24), fill="#525763", width=2)
        d.point((foot + x + shift + 1, 25), fill="#976c53")
    d.polygon([(16 + x, 10 + y), (21 + x, 11 + y), (18 + x, 20 + y),
               (19 + x, 23 + y), (9 + x, 23 + y), (12 + x, 17 + y)], fill="#503946", outline=INK)
    d.polygon([(16 + x, 12 + y), (18 + x, 12 + y), (17 + x, 18 + y),
               (13 + x, 21 + y), (11 + x, 21 + y)], fill="#8e5059")
    d.polygon([(16 + x, 12 + y), (19 + x, 10 + y), (27 + x, 10 + y), (32 + x, 13 + y),
               (31 + x, 18 + y), (27 + x, 21 + y), (19 + x, 20 + y), (15 + x, 16 + y)], fill=INK)
    d.polygon([(17 + x, 13 + y), (21 + x, 11 + y), (27 + x, 12 + y), (30 + x, 14 + y),
               (28 + x, 19 + y), (20 + x, 19 + y), (17 + x, 16 + y)], fill="#687c84")
    d.line((17 + x, 14 + y, 21 + x, 13 + y, 27 + x, 14 + y), fill="#a2b3ae")
    d.line((19 + x, 17 + y, 24 + x, 18 + y, 28 + x, 17 + y), fill="#465662")
    d.polygon([(17 + x, 6 + y), (19 + x, 3 + y), (24 + x, 1 + y), (28 + x, 3 + y),
               (30 + x, 6 + y), (31 + x, 10 + y), (28 + x, 13 + y), (20 + x, 12 + y),
               (17 + x, 10 + y)], fill=INK)
    d.polygon([(18 + x, 6 + y), (22 + x, 3 + y), (25 + x, 2 + y), (28 + x, 4 + y),
               (29 + x, 8 + y), (24 + x, 10 + y), (19 + x, 9 + y)], fill="#748d94")
    d.line((21 + x, 5 + y, 24 + x, 3 + y, 27 + x, 4 + y), fill=METAL)
    d.line((20 + x, 9 + y, 24 + x, 8 + y, 30 + x, 9 + y), fill="#464b5a", width=2)
    d.point((28 + x, 9 + y), fill="#ddad87")
    d.line((26 + x, 11 + y, 29 + x, 11 + y), fill="#a47964")
    wrist = (30 + x, 16 + y)
    blade = ((37, 22), (27, 4), (18, 6), (45, 9), (46, 17), (39, 23))[index] if action == "Attack01" else (37 + x, 25)
    sword(d, wrist, blade)
    d.ellipse((wrist[0] - 1, wrist[1] - 1, wrist[0] + 1, wrist[1] + 1), fill="#7f8f8b")
    d.polygon([(14 + x, 14 + y), (18 + x, 13 + y), (22 + x, 15 + y), (21 + x, 20 + y),
               (17 + x, 23 + y), (14 + x, 20 + y)], fill="#596675", outline=INK)
    d.line((15 + x, 16 + y, 18 + x, 14 + y, 20 + x, 16 + y), fill="#b2b0a0")
    d.line((18 + x, 16 + y, 17 + x, 20 + y), fill="#c5a066")
    return frame


def soldiers():
    for action, count in (("Idle", 6), ("Walk", 8), ("Attack01", 6), ("Hurt", 4), ("Death", 4)):
        sheet, _ = canvas(100 * count, 100)
        for index in range(count):
            sheet.paste(soldier_pose(action, index), (100 * index + 25, 32))
        save(f"Soldier_{action}", sheet)


if __name__ == "__main__":
    ASSETS.mkdir(parents=True, exist_ok=True)
    player()
    slime()
    skeleton()
    soldiers()
