# -*- coding: utf-8 -*-
from gen import *

# ============================================================ 空状態
bars = "".join(
    f'<div style="width: {w}px; height: 100%; background: {INK}; opacity: 0.18; flex: none;"></div>'
    for w in [2,4,2,6,3,2,5,2,3,6,2,4,2]
)
empty_art = (
    f'<div style="display: flex; flex-direction: column; align-items: center; gap: 14px;">'
    f'<div style="width: 132px; height: 64px; border: 1px solid {BORDER}; border-radius: 6px; background: {SURFACE}; '
    f'display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0 14px; box-sizing: border-box;">{bars}</div>'
    f'<div class="mono" style="font-size: 11px; color: {MUTED}; letter-spacing: 0.08em;">9 7 8 4 8 7 3 1 1 9 0 4 5</div>'
    f'</div>'
)
empty = frame(
    appbar("", "本棚", "")
    + f'<div style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; padding: 0 32px;">'
    + empty_art
    + f'<div style="display: flex; flex-direction: column; align-items: center; gap: 8px;">'
    + f'<div style="font-size: 17px; font-weight: 700;">まだ1冊も登録されていません</div>'
    + f'<div style="font-size: 13px; line-height: 1.8; color: {MUTED}; text-align: center; text-wrap: pretty;">'
    + f'本の裏表紙にあるバーコードを読み取ると、<br>ここに並んでいきます。</div>'
    + f'</div></div>'
    + f'<div style="flex: none; padding: 0 20px 32px; display: flex; flex-direction: column; gap: 8px;">'
    + btn("スキャンをはじめる", "primary")
    + btn("ISBNを入力", "ghost", 48)
    + f'</div>'
)
write("Empty.dc.html", empty)

# ============================================================ 連続スキャン
def barcode(n, seed, h, opacity):
    ws, x = [], seed
    for i in range(n):
        x = (x * 1103515245 + 12345) % 2147483648
        ws.append(1 + (x >> 16) % 4)
    return "".join(
        f'<div style="width: {w}px; height: {h}px; background: #ffffff; opacity: {opacity}; flex: none;"></div>'
        for w in ws
    )

roi = (
    f'<div style="position: relative; width: 300px; padding: 18px 20px; box-sizing: border-box; '
    f'border: 2px solid {ACC}; border-radius: 8px; background: rgba(46,111,94,0.10); '
    f'display: flex; flex-direction: column; gap: 6px; align-items: center;">'
    f'<div style="display: flex; align-items: flex-end; gap: 2px; height: 44px;">{barcode(38, 7, 44, 0.92)}</div>'
    f'<div class="mono" style="font-size: 11px; color: #ffffff; letter-spacing: 0.14em;">9784873119045</div>'
    f'</div>'
)
below = (
    f'<div style="width: 268px; opacity: 0.34; display: flex; flex-direction: column; gap: 5px; align-items: center;">'
    f'<div style="display: flex; align-items: flex-end; gap: 2px; height: 26px;">{barcode(34, 31, 26, 0.8)}</div>'
    f'<div class="mono" style="font-size: 10px; color: #ffffff; letter-spacing: 0.14em;">1920047008000</div>'
    f'</div>'
)
dup_toast = (
    f'<div style="position: absolute; left: 16px; right: 16px; bottom: 16px; background: {WARN_W}; '
    f'border: 1px solid #f0d9c6; border-radius: 10px; padding: 12px 14px; display: flex; align-items: center; gap: 10px;">'
    + icon(I_ALERT, 20, WARN)
    + f'<div style="display: flex; flex-direction: column; gap: 2px; min-width: 0;">'
    + f'<div style="font-size: 13px; font-weight: 700; color: {WARN};">もう持っています</div>'
    + f'<div style="font-size: 12px; color: {INK2}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">SQLアンチパターン</div>'
    + f'</div></div>'
)
viewfinder = (
    f'<div style="position: relative; flex: none; height: 424px; background: #141c19; '
    f'display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;">'
    + roi + below
    + f'<div style="position: absolute; top: 14px; left: 0; right: 0; text-align: center; font-size: 12px; color: rgba(255,255,255,0.72);">'
    + f'上段のISBNだけを読みます</div>'
    + dup_toast
    + f'</div>'
)
def scanned_row(b, first=False):
    return (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 16px; '
        f'background: {ACC_W if first else SURFACE}; border-bottom: 1px solid {BORDER};">'
        + cover(b, 30, 42, 7)
        + f'<div style="display: flex; flex-direction: column; gap: 3px; min-width: 0; flex-grow: 1;">'
        + f'<div style="font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{b[1]}</div>'
        + f'<div class="mono" style="font-size: 11px; color: {MUTED};">{b[0]}</div>'
        + f'</div>'
        + (icon(I_CHECK, 18, ACC, 2) if first else '')
        + f'</div>'
    )
scan = frame(
    appbar(icon(I_CLOSE, 22, INK), "スキャン", icon(I_TORCH, 20, MUTED))
    + viewfinder
    + f'<div style="flex: none; display: flex; align-items: center; justify-content: space-between; '
    + f'padding: 12px 16px; background: {SURFACE}; border-bottom: 1px solid {BORDER};">'
    + f'<div style="font-size: 13px; font-weight: 700;">読み取り済み <span class="mono" style="font-size: 15px; color: {ACC};">12</span> 冊</div>'
    + f'<div style="font-size: 12px; color: {MUTED};">連続スキャン中</div>'
    + f'</div>'
    + f'<div style="flex: 1; overflow: hidden; background: {SURFACE};">'
    + scanned_row(BOOKS[4], True) + scanned_row(BOOKS[1]) + scanned_row(BOOKS[0])
    + f'</div>'
    + f'<div style="flex: none; display: flex; gap: 8px; padding: 12px 16px 24px; background: {SURFACE}; border-top: 1px solid {BORDER};">'
    + f'<div style="width: 116px; flex: none;">{btn("手動で入力", "outline")}</div>'
    + f'<div style="flex-grow: 1;">{btn("一括登録へ (12)", "primary")}</div>'
    + f'</div>'
)
write("Main.dc.html", scan)
