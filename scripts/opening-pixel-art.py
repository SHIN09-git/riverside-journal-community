"""Draw Riverside's opening props, character gestures and dialogue expressions."""
from pathlib import Path

from PIL import Image, ImageDraw


ASSETS = Path(__file__).resolve().parents[1] / "src/client/assets/adventure"
INK = "#392f3c"
SKIN = ("#e8ad82", "#d39c75", "#edb693")
SKIN_SHADE = ("#b97966", "#976155", "#b37a69")
CLOTH = ("#428674", "#426984", "#98566a")
CLOTH_SHADE = ("#295a51", "#304759", "#663d52")


def canvas(width, height):
    image = Image.new("RGBA", (width, height))
    return image, ImageDraw.Draw(image)


def face(frame, person, direction):
    draw = ImageDraw.Draw(frame)
    draw.rectangle((11, 7, 15, 7), fill=SKIN[person])
    draw.rectangle((12, 8, 15, 9), fill=SKIN[person])
    if direction == 0:
        draw.point((12, 8), fill=INK)
        draw.point((15, 8), fill=INK)
        draw.point((14, 9), fill=SKIN_SHADE[person])
        return
    # Redraw the eyes and nose. The braid, bun, shield and satchel stay on their own side.
    eye = 11 if direction < 0 else 15
    draw.line((eye, 6, eye + direction, 6), fill=SKIN_SHADE[person])
    draw.point((eye, 7), fill=INK)
    draw.point((eye + direction, 9), fill=SKIN_SHADE[person])
    draw.line((12, 10, 13, 10), fill=SKIN_SHADE[person])


def map_pose(frame, stage):
    draw = ImageDraw.Draw(frame)
    top = (13, 12, 11)[stage]
    draw.polygon([(6, top + 1), (9, top), (14, top + 1), (18, top), (20, top + 3),
                  (19, top + 6), (14, top + 7), (9, top + 6), (5, top + 5)], fill=INK)
    draw.polygon([(7, top + 2), (9, top + 1), (14, top + 2), (18, top + 1),
                  (18, top + 5), (14, top + 6), (9, top + 5), (7, top + 4)], fill="#e0b661")
    draw.line((9, top + 1, 14, top + 2, 18, top + 1), fill="#f5d99b")
    draw.line((14, top + 2, 14, top + 5), fill="#bd834d")
    if stage:
        draw.line((9, top + 4, 11, top + 3, 13, top + 4, 16, top + 3), fill="#5f8b72")
    draw.point((6, top + 3), fill=SKIN[0])
    draw.point((19, top + 3), fill=SKIN[0])
    if stage == 2:
        draw.line((18, top + 5, 16, top + 3), fill=SKIN[0], width=2)


def shield_pose(frame, stage):
    draw = ImageDraw.Draw(frame)
    x, y = ((12, 9), (9, 8), (11, 9))[stage]
    draw.polygon([(14, 13), (19, 11), (22, 12), (22, 16), (20, 17), (17, 17),
                  (16, 19), (13, 18)], fill=CLOTH[1])
    draw.polygon([(x, y + 2), (x + 4, y), (x + 10, y + 1), (x + 11, y + 4),
                  (x + 9, y + 10), (x + 5, y + 12), (x + 1, y + 9)], fill=CLOTH_SHADE[1])
    draw.polygon([(x + 1, y + 3), (x + 4, y + 1), (x + 9, y + 2), (x + 9, y + 7),
                  (x + 6, y + 10), (x + 3, y + 8)], fill=CLOTH[1])
    draw.line((x + 2, y + 3, x + 4, y + 2, x + 8, y + 2), fill="#8fb1b4")
    draw.line((x + 4, y + 4, x + 4, y + 7), fill="#d7bd76", width=2)
    draw.line((x + 3, y + 5, x + 6, y + 5), fill="#d7bd76")


def tray_pose(frame, stage):
    draw = ImageDraw.Draw(frame)
    x, y = ((4, 16), (5, 13), (3, 12))[stage]
    draw.polygon([(3, 14), (7, 13), (10, 15), (10, 19), (6, 20), (3, 18)], fill=CLOTH_SHADE[2])
    draw.line((x + 1, y + 3, x + 13, y + 3), fill=SKIN[2], width=2)
    draw.ellipse((x, y + 1, x + 14, y + 4), fill="#573c41")
    draw.line((x + 2, y + 3, x + 12, y + 3), fill="#bb8b62")
    for offset, depth in ((3, 0), (8, 1)):
        draw.ellipse((x + offset, y - 2 + depth, x + offset + 4, y + 1 + depth), fill="#bb7a4c")
        draw.line((x + offset + 1, y - 1 + depth, x + offset + 3, y - 2 + depth), fill="#f4c579")
    draw.point((x + 12, y + 2), fill=SKIN[2])


def resident_sheets():
    base = Image.open(ASSETS / "White_Villagers.png").convert("RGBA")
    source = Image.open(ASSETS / "White_Portraits.png").convert("RGBA")
    motion, _ = canvas(24 * 7, 24 * 3)
    moods, _ = canvas(48 * 3, 48 * 3)

    for person, pose in enumerate((map_pose, shield_pose, tray_pose)):
        body = base.crop((24 * person, 0, 24 * (person + 1), 24))
        for index in range(7):
            frame = body.copy()
            if index == 1:
                face(frame, person, 0)
                draw = ImageDraw.Draw(frame)
                draw.line((9, 13, 11, 14), fill=CLOTH[person])
                draw.point((16, 13), fill=CLOTH_SHADE[person])
            elif 2 <= index <= 4:
                pose(frame, index - 2)
            elif index > 4:
                face(frame, person, -1 if index == 5 else 1)
            motion.paste(frame, (index * 24, person * 24))

        bust = source.crop((48 * person, 0, 48 * (person + 1), 48))
        moods.paste(bust, (0, 48 * person))
        for index in (1, 2):
            frame = bust.copy()
            draw = ImageDraw.Draw(frame)
            sx = 1 if person == 2 else 0
            tone, shade = SKIN[person], SKIN_SHADE[person]
            draw.rectangle((18 + sx, 17, 33 + sx, 20), fill=tone)
            draw.rectangle((22 + sx, 24, 30 + sx, 27), fill=tone)
            if index == 1:
                draw.line((19 + sx, 18, 23 + sx, 17), fill="#5f392c", width=2)
                draw.line((29 + sx, 17, 33 + sx, 18), fill="#5f392c", width=2)
                draw.rectangle((21 + sx, 20, 22 + sx, 21), fill=INK)
                draw.rectangle((29 + sx, 20, 30 + sx, 21), fill=INK)
                draw.line((24 + sx, 27, 26 + sx, 26, 28 + sx, 26), fill="#965650")
                draw.point((17 + sx, 23), fill=shade)
            elif person == 1:
                draw.line((19, 17, 23, 18), fill="#5f392c", width=2)
                draw.line((28, 17, 33, 17), fill="#5f392c", width=2)
                draw.rectangle((21, 19, 22, 20), fill=INK)
                draw.rectangle((29, 19, 30, 20), fill=INK)
                draw.line((24, 25, 28, 25, 30, 24), fill="#965650")
                draw.point((23, 26), fill=shade)
            else:
                draw.line((19 + sx, 19, 21 + sx, 18, 23 + sx, 19), fill=INK)
                draw.line((28 + sx, 19, 30 + sx, 18, 32 + sx, 19), fill=INK)
                draw.line((23 + sx, 24, 25 + sx, 26, 28 + sx, 26, 30 + sx, 24), fill="#965650")
                draw.line((25 + sx, 25, 28 + sx, 25), fill="#f7c6a2")
                draw.point((19 + sx, 23), fill=shade)
                draw.point((32 + sx, 23), fill=shade)
                if person == 0:
                    draw.rectangle((28, 18, 32, 20), fill=tone)
                    draw.rectangle((30, 18, 31, 20), fill=INK)
            moods.paste(frame, (index * 48, person * 48))

    motion.save(ASSETS / "White_Villagers_Motion.png")
    moods.save(ASSETS / "White_Portraits_Moods.png")


def waypost(d, arrow):
    d.ellipse((3, 31, 22, 35), fill=(43, 53, 42, 125))
    d.polygon([(8, 33), (8, 6), (11, 3), (14, 6), (14, 33)], fill="#4c382f")
    d.line((10, 8, 10, 31), fill="#a87349", width=2)
    d.polygon([(2, 8), (17, 6), (22, 11), (18, 17), (2, 18)], fill="#4c382f")
    d.polygon([(3, 9), (17, 8), (20, 11), (17, 15), (3, 16)], fill="#aa794e")
    d.line((4, 9, 16, 8), fill="#e1ae71")
    d.line((5, 12, 15, 11), fill="#edd7a5")
    if arrow:
        d.line((12, 8, 16, 11, 12, 14), fill="#edd7a5")
    else:
        d.point((5, 13), fill="#97704d")
        d.point((15, 13), fill="#97704d")
    d.polygon([(9, 18), (17, 18), (16, 26), (14, 24), (12, 27), (12, 19)], fill="#375352")
    d.line((13, 19, 13, 24), fill="#78ac83")


def bench(d):
    d.ellipse((1, 15, 30, 19), fill=(43, 53, 42, 110))
    d.rectangle((5, 6, 8, 17), fill="#4c382f")
    d.rectangle((24, 7, 27, 17), fill="#4c382f")
    d.polygon([(5, 6), (26, 6), (29, 11), (27, 13), (1, 13), (1, 10)], fill="#4c382f")
    d.polygon([(6, 7), (25, 7), (27, 10), (3, 10)], fill="#ba8354")
    d.line((4, 10, 26, 10), fill="#e0a975")
    d.line((8, 8, 21, 8), fill="#8f6045")
    d.line((5, 12, 24, 12), fill="#835841")


def banner(d):
    d.ellipse((1, 34, 20, 39), fill=(36, 46, 57, 150))
    d.polygon([(2, 37), (4, 31), (14, 30), (18, 35), (16, 37)], fill="#414e57")
    d.line((5, 32, 13, 31), fill="#798a8d")
    d.line((8, 4, 8, 34), fill="#514a42", width=3)
    d.line((8, 6, 8, 33), fill="#ac9371")
    d.rectangle((3, 6, 21, 8), fill="#4b443f")
    d.line((3, 6, 21, 6), fill="#ac9371")
    d.polygon([(10, 8), (20, 8), (20, 19), (18, 21), (19, 25),
               (15, 21), (14, 27), (11, 21)], fill="#654455")
    d.line((11, 9, 12, 21), fill="#a07078")
    d.line((15, 11, 18, 15, 15, 17), fill="#c29b7a")


def target(d):
    d.ellipse((2, 32, 22, 37), fill=(42, 47, 44, 120))
    d.polygon([(5, 35), (9, 29), (15, 29), (19, 35)], fill="#5c4b41")
    d.rectangle((10, 8, 14, 33), fill="#684a37")
    d.line((11, 9, 11, 31), fill="#a77754")
    d.polygon([(2, 7), (8, 3), (17, 4), (21, 10), (20, 17), (15, 23), (8, 22), (3, 17)], fill="#453f42")
    d.polygon([(4, 8), (8, 5), (16, 6), (19, 10), (18, 17), (14, 21), (8, 20), (5, 16)], fill="#9f704f")
    d.line((8, 6, 8, 19), fill="#764f3c")
    d.line((14, 7, 14, 19), fill="#764f3c")
    d.ellipse((8, 9, 16, 17), outline="#e1be86")
    d.rectangle((11, 12, 13, 14), fill="#8f5255")


def wall(d):
    d.ellipse((0, 25, 31, 31), fill=(36, 46, 57, 150))
    d.polygon([(2, 27), (1, 17), (5, 13), (5, 7), (12, 4), (21, 7),
              (23, 13), (27, 13), (30, 20), (28, 27)], fill="#414e57")
    for shape in (
        [(6, 8), (12, 6), (19, 8), (20, 13), (6, 12)],
        [(4, 15), (10, 14), (13, 18), (11, 21), (3, 20)],
        [(13, 15), (22, 14), (23, 20), (15, 21)],
        [(25, 16), (28, 20), (27, 24), (24, 21)],
        [(4, 22), (10, 23), (10, 26), (3, 25)],
        [(12, 23), (22, 22), (27, 24), (26, 26), (12, 26)],
    ):
        d.polygon(shape, fill="#677981")
        d.line(shape[:2], fill="#899b9a")
    d.line((14, 8, 13, 12, 15, 15), fill="#475861")


def props_sheet():
    sheet, _ = canvas(96, 80)
    for paint, size, at in (
        (lambda d: waypost(d, False), (24, 36), (0, 0)),
        (lambda d: waypost(d, True), (24, 36), (24, 0)),
        (bench, (32, 20), (48, 0)),
        (banner, (24, 40), (0, 40)),
        (target, (24, 38), (24, 40)),
        (wall, (32, 32), (48, 32)),
    ):
        part, draw = canvas(*size)
        paint(draw)
        sheet.paste(part, at)
    sheet.save(ASSETS / "Opening_Props.png")


if __name__ == "__main__":
    resident_sheets()
    props_sheet()
