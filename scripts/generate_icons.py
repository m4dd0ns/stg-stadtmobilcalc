"""Erzeugt die Add-on-Icons (rote Kachel mit weißem Euro-Zeichen)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "extension" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

SIZE = 1024
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Weicher Verlauf von Rot zu Dunkelrot
for y in range(SIZE):
    t = y / (SIZE - 1)
    r = int(227 + (185 - 227) * t)
    g = int(5 + (4 - 5) * t)
    b = int(27 + (22 - 27) * t)
    draw.line([(0, y), (SIZE, y)], fill=(r, g, b, 255))

# Abgerundete Ecken als Maske
mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=224, fill=255)
img.putalpha(mask)

# Dezenter Glanz oben
gloss = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
gd = ImageDraw.Draw(gloss)
gd.ellipse([-260, -700, SIZE + 260, 480], fill=(255, 255, 255, 28))
gloss.putalpha(Image.composite(gloss.getchannel("A"), Image.new("L", (SIZE, SIZE), 0), mask))
img = Image.alpha_composite(img, gloss)

draw = ImageDraw.Draw(img)

font_path = None
for candidate in (
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
):
    if Path(candidate).exists():
        font_path = candidate
        break
if font_path is None:
    raise SystemExit("Keine passende Schriftart gefunden.")

font = ImageFont.truetype(font_path, 690)
bbox = draw.textbbox((0, 0), "€", font=font)
w = bbox[2] - bbox[0]
h = bbox[3] - bbox[1]
x = (SIZE - w) / 2 - bbox[0]
y = 420 - h / 2 - bbox[1] - 30
# Schatten
draw.text((x + 10, y + 18), "€", font=font, fill=(110, 0, 12, 110))
draw.text((x, y), "€", font=font, fill=(255, 255, 255, 255))

# Zwei kurze Linien unten als "Fahrt"-Akzent
bar_w = 430
bar_h = 46
left = (SIZE - bar_w) / 2
for i, (width, alpha) in enumerate(((bar_w, 255), (bar_w * 0.58, 175))):
    top = 770 + i * 86
    overlay = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.rounded_rectangle([left, top, left + width, top + bar_h], radius=bar_h // 2, fill=(255, 255, 255, alpha))
    img = Image.alpha_composite(img, overlay)

img = img.resize((512, 512), Image.LANCZOS)
for size in (48, 96, 128):
    resized = img.resize((size, size), Image.LANCZOS)
    resized.save(OUT / f"icon-{size}.png")
print("Icons geschrieben nach", OUT)
