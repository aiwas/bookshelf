# -*- coding: utf-8 -*-
from gen import *

def public_row(b):
    return (
        f'<div style="display: flex; gap: 14px; padding: 16px; background: {SURFACE}; '
        f'border-bottom: 1px solid {BORDER};">'
        + cover(b, 56, 80, 8)
        + f'<div style="display: flex; flex-direction: column; gap: 5px; min-width: 0; flex-grow: 1;">'
        + f'<div style="font-size: 14px; font-weight: 700; line-height: 1.5; text-wrap: pretty;">{b[1]}</div>'
        + f'<div style="font-size: 12px; color: {INK2};">{b[2]}</div>'
        + f'<div style="font-size: 11px; color: {MUTED};">{b[3]} · {b[4]}</div>'
        + f'<div style="display: flex; align-items: center; gap: 5px; margin-top: 3px; min-height: 44px;">'
        + f'<a href="#" style="font-size: 12px; font-weight: 700;">丸善ジュンク堂で見る</a>'
        + icon(I_EXT, 13, ACC, 1.8)
        + f'</div></div></div>'
    )

public = frame(
    f'<div style="flex: none; background: {SURFACE}; border-bottom: 1px solid {BORDER}; '
    f'padding: 26px 20px 18px; display: flex; flex-direction: column; gap: 7px;">'
    + f'<div style="font-size: 11px; color: {MUTED}; letter-spacing: 0.1em;">公開ページ</div>'
    + f'<div style="font-size: 21px; font-weight: 700;">わが家の本棚</div>'
    + f'<div style="font-size: 12px; color: {MUTED};">'
    + f'<span class="mono" style="font-size: 13px; color: {INK2};">238</span> 冊 · 最終更新 '
    + f'<span class="mono">2026-08-26</span></div>'
    + f'</div>'
    + f'<div style="flex: 1; overflow: hidden;">'
    + "".join(public_row(b) for b in BOOKS[:4])
    + f'</div>'
    + f'<div style="flex: none; padding: 16px 20px 24px; display: flex; flex-direction: column; gap: 6px; '
    + f'border-top: 1px solid {BORDER};">'
    + f'<div style="font-size: 11px; line-height: 1.8; color: {MUTED};">'
    + f'書誌情報・書影 : openBD / 国立国会図書館サーチ</div>'
    + f'<div style="font-size: 11px; line-height: 1.8; color: {MUTED};">'
    + f'メモ・評価・置き場所は公開されません</div>'
    + f'</div>'
)
write("PublicShelf.dc.html", public)
