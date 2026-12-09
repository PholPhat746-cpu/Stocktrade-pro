from PIL import Image, ImageDraw, ImageFont
def fnt(sz):
    for p in ["/system/fonts/Roboto-Bold.ttf", "/system/fonts/Roboto-Regular.ttf"]:
        try: return ImageFont.truetype(p, sz)
        except: pass
    return ImageFont.load_default()
screens = [
    ("screen-1-home.png", "Stocktrade Pro", "Simulated Trading & Portfolio", ["Virtual Balance: $100,000.00", "BTC/USDT  +4.28%", "ETH/USDT  +2.65%", "AAPL      +1.42%"]),
    ("screen-2-chart.png", "Live Chart & Risk", "Position Size & R:R Calculator", ["Entry: 94,250.00", "Stop Loss:92,800.00", "Take Profit: 97,500.00", "Risk/Reward: 1 : 2.24"]),
    ("screen-3-journal.png", "Trade Journal", "Performance & Win Rate Stats", ["Win Rate: 64.5%", "Total Trades: 31", "Net P&L: +$14,820", "Leaderboard: Top 10"])
]
for fname, title, sub, rows in screens:
    im = Image.new("RGB", (1080, 1920), (15, 23, 42))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([48, 48, 1032, 1872], radius=48, outline=(34, 197, 94), width=6)
    d.text((100, 140), title, fill=(255, 255, 255), font=fnt(76))
    d.text((100, 240), sub, fill=(34, 197, 94), font=fnt(40))
    y = 420for r in rows:
        d.rounded_rectangle([100, y, 980, y+210], radius=24, fill=(30, 41, 59), outline=(51, 65, 85), width=3)
        d.text((140, y+70), r, fill=(248, 250, 252), font=fnt(44))
        y += 260
    im.save(fname, "PNG")
print("SCREENS READY")
