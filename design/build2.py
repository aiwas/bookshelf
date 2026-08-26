# -*- coding: utf-8 -*-
from gen import *

# ============================================================ 一括レビュー
def pill(text, tone="soft"):
    if tone == "warn":
        st = f'background: {WARN_W}; color: {WARN}; border: 1px solid #f0d9c6;'
    elif tone == "acc":
        st = f'background: {ACC_W}; color: {ACC}; border: 1px solid #cfe3da;'
    else:
        st = f'background: {SURFACE}; color: {INK2}; border: 1px solid {BORDER};'
    return (f'<div style="height: 30px; padding: 0 11px; border-radius: 999px; {st} display: flex; '
            f'align-items: center; font-size: 12px; font-weight: 500;">{text}</div>')

def checkbox(on=True):
    if on:
        return (f'<div style="width: 22px; height: 22px; flex: none; border-radius: 6px; background: {ACC}; '
                f'display: flex; align-items: center; justify-content: center;">{icon(I_CHECK, 14, "#ffffff", 2.4)}</div>')
    return f'<div style="width: 22px; height: 22px; flex: none; border-radius: 6px; border: 1.5px solid {BORDER}; background: {SURFACE};"></div>'

def review_row(b, on=True, dup=False):
    return (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; min-height: 68px; '
        f'box-sizing: border-box; background: {SURFACE}; border-bottom: 1px solid {BORDER};">'
        + checkbox(on)
        + cover(b, 34, 48, 7)
        + f'<div style="display: flex; flex-direction: column; gap: 3px; min-width: 0; flex-grow: 1;">'
        + f'<div style="font-size: 13px; font-weight: 500; color: {MUTED if not on else INK}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{b[1]}</div>'
        + f'<div style="font-size: 11px; color: {MUTED}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{b[2]} · {b[3]}</div>'
        + f'</div>'
        + (pill("重複", "warn") if dup else '')
        + f'</div>'
    )

review = frame(
    appbar(icon(I_BACK, 22, INK), "一括登録", "")
    + f'<div style="flex: none; background: {SURFACE}; border-bottom: 1px solid {BORDER}; padding: 12px 16px; '
    + f'display: flex; flex-direction: column; gap: 10px;">'
    + f'<div style="font-size: 12px; color: {MUTED};">まとめて設定</div>'
    + f'<div style="display: flex; gap: 8px; flex-wrap: wrap;">'
    + pill("場所 · リビング上段", "acc") + pill("状態 · 所有") + pill("+ タグ")
    + f'</div></div>'
    + f'<div style="flex: 1; overflow: hidden;">'
    + review_row(BOOKS[4]) + review_row(BOOKS[1]) + review_row(BOOKS[2], on=False, dup=True)
    + review_row(BOOKS[0]) + review_row(BOOKS[3]) + review_row(BOOKS[5])
    + f'</div>'
    + f'<div style="flex: none; padding: 12px 16px 24px; background: {SURFACE}; border-top: 1px solid {BORDER}; '
    + f'display: flex; flex-direction: column; gap: 8px;">'
    + f'<div style="font-size: 12px; color: {MUTED}; text-align: center;">重複1冊を除外しています</div>'
    + btn("11冊を本棚に追加", "primary")
    + f'</div>'
)
write("Review.dc.html", review)

# ============================================================ 本棚一覧
def grid_cell(b):
    return (f'<div style="display: flex; flex-direction: column; gap: 6px;">'
            + cover(b, 102, 146, 10)
            + f'<div style="font-size: 11px; line-height: 1.5; color: {INK2}; text-wrap: pretty; '
            + f'display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">{b[1]}</div>'
            + f'</div>')

def navitem(ic, label, active=False):
    c = ACC if active else MUTED
    return (f'<div style="flex-grow: 1; height: 56px; display: flex; flex-direction: column; align-items: center; '
            f'justify-content: center; gap: 3px; cursor: pointer;">'
            + icon(ic, 22, c) + f'<div style="font-size: 10px; color: {c}; font-weight: {"700" if active else "400"};">{label}</div></div>')

search_field = (
    f'<div style="height: 44px; border-radius: 10px; background: {SURFACE}; border: 1px solid {BORDER}; '
    f'display: flex; align-items: center; gap: 8px; padding: 0 12px;">'
    + icon(I_SEARCH, 18, MUTED) + f'<div style="font-size: 14px; color: {MUTED};">書名・著者で絞り込む</div></div>'
)
shelf = frame(
    appbar("", "本棚", icon(I_PLUS, 22, INK))
    + f'<div style="flex: none; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px;">'
    + search_field
    + f'<div style="display: flex; gap: 6px; overflow: hidden;">'
    + pill("すべて 238", "acc") + pill("読了 96") + pill("積読 138") + pill("貸出中 4")
    + f'</div></div>'
    + f'<div style="flex: 1; overflow: hidden; padding: 4px 16px 0;">'
    + f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px;">'
    + "".join(grid_cell(b) for b in (BOOKS + BOOKS)[:9])
    + f'</div></div>'
    + f'<div style="flex: none; background: {SURFACE}; border-top: 1px solid {BORDER}; display: flex; padding-bottom: 12px;">'
    + navitem(I_BOOKS, "本棚", True) + navitem(I_SCAN, "スキャン") + navitem(I_GEAR, "設定")
    + f'</div>'
)
write("Shelf.dc.html", shelf)
