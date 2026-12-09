import os
from PIL import Image, ImageDraw, ImageFont

def load_font(paths, size):
    for p in paths:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()

bold_paths = [
    "/system/fonts/Roboto-Bold.ttf",
    "/system/fonts/DroidSans-Bold.ttf",
    "/system/fonts/NotoSans-Bold.ttf",
]
reg_paths = [
    "/system/fonts/Roboto-Regular.ttf",
    "/system/fonts/DroidSans.ttf",
    "/system/fonts/NotoSans-Regular.ttf",
]

# 1. สร้าง Feature Graphic 1024x500 px ตัวอักษรใหญ่ขึ้น ~3 เท่า
fg = Image.new("RGB", (1024, 500), color=(15, 23, 42))
draw = ImageDraw.Draw(fg)
draw.rectangle([36, 36, 988, 464], outline=(34, 197, 94), width=6)

font_title = load_font(bold_paths, 96)
font_sub = load_font(reg_paths, 42)
font_tag = load_font(bold_paths, 34)

draw.text((85, 115), "Stocktrade Pro", fill=(255, 255, 255), font=font_title)
draw.text((85, 240), "Trading Simulator • Chart Analysis", fill=(148, 163, 184), font=font_sub)
draw.text((85, 305), "Risk & Trade Journal", fill=(34, 197, 94), font=font_tag)

fg.save("feature-graphic-1024x500.png", "PNG")

# 2. สร้าง App Icon 512x512 px ตัวอักษรใหญ่ชัดเจน
icon = Image.new("RGB", (512, 512), color=(15, 23, 42))
idraw = ImageDraw.Draw(icon)
idraw.rounded_rectangle([28, 28, 484, 484], radius=96, outline=(34, 197, 94), width=14)

font_icon_main = load_font(bold_paths, 78)
font_icon_sub = load_font(bold_paths, 64)

idraw.text((64, 150), "Stock", fill=(255, 255, 255), font=font_icon_main)
idraw.text((64, 235), "Trade", fill=(255, 255, 255), font=font_icon_main)
idraw.text((64, 330), "PRO", fill=(34, 197, 94), font=font_icon_sub)

icon.save("app-icon-512x512.png", "PNG")

print("UPDATED 3X FONT SUCCESS")
