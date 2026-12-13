"""Draws the Focus Nook app icons: Purl on a cushion with a ball of yarn.

Run from anywhere:  python make_icons.py
The art is a small grid of cells, enlarged without smoothing, so it stays crisp.
"""
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "icons")

BODY = "#F9DDB8"
LINE = "#877763"
LIGHT = "#FBE9D0"
EYE = "#3B2A21"
WHITE = "#FFFFFF"
BLUSH = "#F4A396"
CUSHION = "#F4BC93"
CUSHION_LINE = "#D48F63"
YARN = "#E8607A"
YARN_LINE = "#9E3550"
WALL = "#F7E7CD"
PAD = 3          # cells of plain wall around the art, so a round crop keeps the face
N = 20 + 2 * PAD  # grid size


def hex_rgb(h):
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16))


def ellipse(cells, cx, cy, rx, ry):
    for y in range(N):
        for x in range(N):
            if ((x + 0.5 - PAD - cx) / rx) ** 2 + ((y + 0.5 - PAD - cy) / ry) ** 2 <= 1:
                cells.add((x, y))


def ring(cells):
    out = set()
    for (x, y) in cells:
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                out.add((x + dx, y + dy))
    return out - cells


def art():
    grid = [[None] * N for _ in range(N)]

    def paint(cells, colour):
        # cells are given in art coordinates; the grid adds the border of wall around them
        for (x, y) in cells:
            x += PAD
            y += PAD
            if 0 <= x < N and 0 <= y < N:
                grid[y][x] = colour

    def pts(pairs):
        return set(pairs)

    cushion = set()
    ellipse(cushion, 10, 17, 8.5, 2.4)
    paint(ring({(x - PAD, y - PAD) for (x, y) in cushion}), CUSHION_LINE)
    paint(cushion, CUSHION)

    body = set()
    ellipse(body, 10, 10.5, 7.5, 7)
    ellipse(body, 10, 14, 8, 4.5)
    curl = pts([(10, 4), (11, 4), (10, 3), (11, 3), (12, 2), (13, 2), (14, 3), (13, 3)])
    shape = {(x - PAD, y - PAD) for (x, y) in body} | curl
    paint(ring(shape), LINE)
    paint(shape, BODY)
    shine = set()
    ellipse(shine, 6.5, 6.5, 4, 2)
    inner = set()
    ellipse(inner, 7.5, 7.5, 4, 2)
    paint({(x - PAD, y - PAD) for (x, y) in shine - inner}, LIGHT)

    eye = [".e.", "ewe", "eee", ".e."]
    for ox in (5, 12):
        for j, row in enumerate(eye):
            for i, ch in enumerate(row):
                if ch != ".":
                    paint(pts([(ox + i, 7 + j)]), EYE if ch == "e" else WHITE)

    paint(pts([(3, 11), (4, 11), (15, 11), (16, 11)]), BLUSH)
    paint(pts([(9, 11), (11, 11), (10, 12)]), EYE)

    ball = set()
    ellipse(ball, 17, 16.5, 3, 3)
    paint(ring({(x - PAD, y - PAD) for (x, y) in ball}), YARN_LINE)
    paint(ball, YARN)
    paint(pts([(16, 15), (15, 16)]), "#F7A4B4")

    for y in range(N):
        for x in range(N):
            if grid[y][x] is None:
                grid[y][x] = WALL
    return grid


def favicon():
    """A 16x16 head alone, for the browser tab."""
    grid = [[None] * 16 for _ in range(16)]

    def paint(cells, colour):
        for (x, y) in cells:
            if 0 <= x < 16 and 0 <= y < 16:
                grid[y][x] = colour

    body = set()
    for y in range(16):
        for x in range(16):
            if ((x + 0.5 - 8) / 7.5) ** 2 + ((y + 0.5 - 7.5) / 7) ** 2 <= 1:
                body.add((x, y))
    paint(ring(body), LINE)
    paint(body, BODY)
    for ox in (4, 10):
        for j, row in enumerate(["ee", "ee", "ee"]):
            for i, ch in enumerate(row):
                paint({(ox + i, 6 + j)}, EYE)
        paint({(ox, 6)}, WHITE)
    paint({(7, 10), (8, 11), (9, 10)}, EYE)
    return grid


def write_png(name, size, grid, background=None):
    n = len(grid)
    raw = bytearray()
    for py in range(size):
        raw.append(0)
        for px in range(size):
            colour = grid[min(n - 1, py * n // size)][min(n - 1, px * n // size)]
            rgb = hex_rgb(colour) if colour else background
            raw.extend(rgb if rgb else (0, 0, 0))
            raw.append(255 if colour or rgb else 0)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    with open(os.path.join(OUT, name), "wb") as fh:
        fh.write(png)
    print("wrote", name, size, "x", size)


def main():
    os.makedirs(OUT, exist_ok=True)
    grid = art()
    write_png("icon-192.png", 192, grid)
    write_png("icon-512.png", 512, grid)
    write_png("maskable-512.png", 512, grid)
    write_png("apple-touch-icon.png", 180, grid)
    write_png("favicon-32.png", 32, favicon(), background=None)


if __name__ == "__main__":
    main()
