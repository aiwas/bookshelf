# -*- coding: utf-8 -*-
from _tokens import HEAD, FOOT

INK, INK2, MUTED, BORDER = "#1b2320", "#4a5551", "#7b8783", "#e2e7e4"
BG, SURFACE = "#f7f8f7", "#ffffff"
ACC, ACC_W = "#2e6f5e", "#eaf2ee"
WARN, WARN_W = "#b4531f", "#fbeee4"

BOOKS = [
    ("9784873115658", "リーダブルコード", "Dustin Boswell / Trevor Foucher", "オライリー・ジャパン", "2012", "#dfe6e2"),
    ("9784274226298", "達人プログラマー", "David Thomas / Andrew Hunt", "オーム社", "2020", "#e6e3da"),
    ("9784873115894", "SQLアンチパターン", "Bill Karwin", "オライリー・ジャパン", "2013", "#dde2e8"),
    ("9784774142043", "Webを支える技術", "山本陽平", "技術評論社", "2010", "#e8e0e0"),
    ("9784873119045", "プログラミングTypeScript", "Boris Cherny", "オライリー・ジャパン", "2020", "#e2e6da"),
    ("9784297142933", "Web API設計実践入門", "柴田芳樹", "技術評論社", "2024", "#e0e4e6"),
]

def cover(b, w, h, fs=10):
    """書影プレースホルダ。背表紙の線と誌名だけの素朴な箱。"""
    return (
        f'<div style="width: {w}px; height: {h}px; flex: none; background: {b[5]}; '
        f'border: 1px solid {BORDER}; border-left: 3px solid rgba(27,35,32,0.18); border-radius: 3px; '
        f'display: flex; align-items: flex-start; padding: {max(4,int(w*0.09))}px; box-sizing: border-box; overflow: hidden;">'
        f'<span style="font-size: {fs}px; line-height: 1.4; color: {INK2}; font-weight: 500; '
        f'text-wrap: pretty; overflow: hidden;">{b[1]}</span></div>'
    )

def icon(path, size=20, color=INK, sw=1.6):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" '
            f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" style="flex: none;">{path}</svg>')

I_BACK   = '<path d="M15 18l-6-6 6-6"></path>'
I_CLOSE  = '<path d="M18 6L6 18M6 6l12 12"></path>'
I_SEARCH = '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path>'
I_TORCH  = '<path d="M9 3h6l-1 5 3 3-5 10-1-8H8l1-5-2-2z"></path>'
I_PLUS   = '<path d="M12 5v14M5 12h14"></path>'
I_KEY    = '<rect x="3" y="6" width="18" height="12" rx="2"></rect><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"></path>'
I_BOOKS  = '<path d="M4 5v14M8 5v14M13 6l4 13"></path><path d="M3 19h18"></path>'
I_GEAR   = '<circle cx="12" cy="12" r="3"></circle><path d="M12 3v2M12 19v2M4.6 7l1.7 1M17.7 16l1.7 1M4.6 17l1.7-1M17.7 8l1.7-1M3 12h2M19 12h2"></path>'
I_EXT    = '<path d="M14 4h6v6"></path><path d="M20 4l-8 8"></path><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"></path>'
I_CHECK  = '<path d="M4 12l5 5L20 6"></path>'
I_ALERT  = '<circle cx="12" cy="12" r="9"></circle><path d="M12 8v5M12 16h.01"></path>'
I_SCAN   = '<path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"></path><path d="M4 12h16"></path>'

def frame(inner, bg=BG):
    """390x844 のモバイルフレーム。ステータスバーは描かない（実機の本物が上に載るため）。"""
    return (f'<div style="width: 390px; height: 844px; background: {bg}; color: {INK}; '
            f'display: flex; flex-direction: column; overflow: hidden;">{inner}</div>')

def appbar(left, title, right, bg=SURFACE, fg=INK):
    return (f'<div style="height: 52px; flex: none; background: {bg}; display: flex; align-items: center; '
            f'justify-content: space-between; padding: 0 8px; border-bottom: 1px solid {BORDER};">'
            f'<div style="width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">{left}</div>'
            f'<div style="font-size: 15px; font-weight: 700; color: {fg};">{title}</div>'
            f'<div style="width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">{right}</div>'
            f'</div>')

def btn(label, kind="primary", h=52):
    if kind == "primary":
        st = f'background: {ACC}; color: #ffffff; border: 1px solid {ACC};'
    elif kind == "outline":
        st = f'background: {SURFACE}; color: {INK}; border: 1px solid {BORDER};'
    else:
        st = f'background: transparent; color: {ACC}; border: 1px solid transparent;'
    return (f'<div style="height: {h}px; border-radius: 10px; {st} display: flex; align-items: center; '
            f'justify-content: center; font-size: 15px; font-weight: 700; cursor: pointer;">{label}</div>')

def write(name, body):
    with open(name, "w", encoding="utf-8") as f:
        f.write(HEAD + body + "\n" + FOOT)
    print("wrote", name)
