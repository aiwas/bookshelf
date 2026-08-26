# -*- coding: utf-8 -*-
from gen import *

def pill(text, tone="soft"):
    if tone == "acc":
        st = f'background: {ACC_W}; color: {ACC}; border: 1px solid #cfe3da;'
    else:
        st = f'background: {SURFACE}; color: {INK2}; border: 1px solid {BORDER};'
    return (f'<div style="height: 30px; padding: 0 11px; border-radius: 999px; {st} display: flex; '
            f'align-items: center; font-size: 12px; font-weight: 500;">{text}</div>')

def stars(n=4):
    full = '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"></path>'
    out = []
    for i in range(5):
        c = ACC if i < n else BORDER
        out.append(f'<svg width="22" height="22" viewBox="0 0 24 24" fill="{c}" stroke="none" style="flex: none;">{full}</svg>')
    return f'<div style="display: flex; gap: 4px;">{"".join(out)}</div>'

def field_label(t):
    return f'<div style="font-size: 11px; color: {MUTED}; letter-spacing: 0.04em;">{t}</div>'

def meta_row(k, v, mono=False):
    cls = ' class="mono"' if mono else ''
    return (f'<div style="display: flex; gap: 16px; padding: 11px 0; border-bottom: 1px solid {BORDER};">'
            f'<div style="width: 76px; flex: none; font-size: 12px; color: {MUTED};">{k}</div>'
            f'<div{cls} style="font-size: 13px; color: {INK}; flex-grow: 1;">{v}</div></div>')

# ============================================================ 書籍詳細
b = BOOKS[2]
detail = frame(
    appbar(icon(I_BACK, 22, INK), "", '<div style="font-size: 20px; color: ' + INK + '; line-height: 1;">···</div>')
    + f'<div style="flex: 1; overflow: hidden; display: flex; flex-direction: column;">'
    + f'<div style="background: {SURFACE}; padding: 24px 20px 20px; display: flex; flex-direction: column; '
    + f'align-items: center; gap: 16px; border-bottom: 1px solid {BORDER};">'
    + cover(b, 132, 190, 12)
    + f'<div style="display: flex; flex-direction: column; align-items: center; gap: 6px;">'
    + f'<div style="font-size: 18px; font-weight: 700; text-align: center; text-wrap: balance;">{b[1]}</div>'
    + f'<div style="font-size: 13px; color: {INK2};">{b[2]}</div>'
    + f'<div class="mono" style="font-size: 11px; color: {MUTED}; letter-spacing: 0.06em;">{b[0]}</div>'
    + f'</div>'
    + f'<div style="display: flex; gap: 6px;">{pill("読了", "acc")}{pill("リビング上段")}</div>'
    + f'</div>'
    + f'<div style="padding: 16px 20px; display: flex; flex-direction: column; gap: 16px;">'
    + f'<div style="display: flex; flex-direction: column; gap: 7px;">{field_label("評価")}{stars(4)}</div>'
    + f'<div style="display: flex; flex-direction: column; gap: 7px;">{field_label("メモ")}'
    + f'<div style="background: {SURFACE}; border: 1px solid {BORDER}; border-radius: 10px; padding: 12px 14px; '
    + f'font-size: 13px; line-height: 1.9; color: {INK2};">「ナイーブツリー」の章だけで元が取れた。再読するなら4章から。</div></div>'
    + f'<div style="display: flex; flex-direction: column;">'
    + meta_row("出版社", b[3]) + meta_row("出版年", b[4]) + meta_row("登録日", "2026-08-12", True)
    + f'</div>'
    + f'</div></div>'
    + f'<div style="flex: none; padding: 12px 20px 24px; background: {SURFACE}; border-top: 1px solid {BORDER};">'
    + f'<div style="height: 52px; border-radius: 10px; border: 1px solid {BORDER}; background: {SURFACE}; '
    + f'display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer;">'
    + f'<span style="font-size: 14px; font-weight: 700; color: {INK};">丸善ジュンク堂で見る</span>'
    + icon(I_EXT, 16, MUTED) + f'</div></div>'
)
write("BookDetail.dc.html", detail)

# ============================================================ 手入力
digits = "9784873115894"
def digit_box(d, i):
    filled = d != "_"
    return (f'<div class="mono" style="width: 22px; height: 34px; border-radius: 4px; flex: none; '
            f'background: {SURFACE if filled else "#f0f2f0"}; border: 1px solid {ACC if i == 12 else BORDER}; '
            f'display: flex; align-items: center; justify-content: center; font-size: 15px; '
            f'color: {INK if filled else MUTED};">{d if filled else ""}</div>')

manual = frame(
    appbar(icon(I_BACK, 22, INK), "手動で入力", "")
    + f'<div style="flex: 1; padding: 20px 20px 0; display: flex; flex-direction: column; gap: 24px;">'
    + f'<div style="display: flex; flex-direction: column; gap: 10px;">'
    + field_label("ISBN（13桁）")
    + f'<div style="display: flex; gap: 3px;">' + "".join(digit_box(d, i) for i, d in enumerate(digits)) + f'</div>'
    + f'<div style="display: flex; align-items: center; gap: 6px;">' + icon(I_CHECK, 14, ACC, 2.4)
    + f'<span style="font-size: 12px; color: {ACC};">チェックディジット一致</span></div>'
    + f'</div>'
    + f'<div style="display: flex; align-items: center; gap: 12px;">'
    + f'<div style="flex-grow: 1; height: 1px; background: {BORDER};"></div>'
    + f'<div style="font-size: 11px; color: {MUTED};">ISBNがない本は</div>'
    + f'<div style="flex-grow: 1; height: 1px; background: {BORDER};"></div>'
    + f'</div>'
    + f'<div style="display: flex; flex-direction: column; gap: 10px;">'
    + field_label("書名で探す")
    + f'<div style="height: 48px; border-radius: 10px; background: {SURFACE}; border: 1px solid {BORDER}; '
    + f'display: flex; align-items: center; gap: 8px; padding: 0 12px;">' + icon(I_SEARCH, 18, MUTED)
    + f'<div style="font-size: 14px; color: {MUTED};">書名の一部を入力</div></div>'
    + f'</div>'
    + f'<div style="display: flex; flex-direction: column; gap: 10px;">'
    + field_label("見つかりました")
    + f'<div style="background: {SURFACE}; border: 1px solid {ACC}; border-radius: 10px; padding: 14px; '
    + f'display: flex; gap: 14px; align-items: center;">' + cover(BOOKS[2], 46, 66, 8)
    + f'<div style="display: flex; flex-direction: column; gap: 4px; min-width: 0;">'
    + f'<div style="font-size: 14px; font-weight: 700;">{BOOKS[2][1]}</div>'
    + f'<div style="font-size: 12px; color: {INK2};">{BOOKS[2][2]}</div>'
    + f'<div style="font-size: 11px; color: {MUTED};">{BOOKS[2][3]} · {BOOKS[2][4]}</div>'
    + f'</div></div>'
    + f'<div style="font-size: 11px; color: {MUTED};">出典 · openBD</div>'
    + f'</div></div>'
    + f'<div style="flex: none; padding: 12px 20px 24px;">{btn("この本を追加", "primary")}</div>'
)
write("ManualEntry.dc.html", manual)
