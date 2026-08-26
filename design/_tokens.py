# 共通トークン（Tailwind v4 のスケールに合わせた素の値）
HEAD = '''<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500&display=swap">
  <style>
    body { margin: 0; font-family: "Zen Kaku Gothic New", "Hiragino Sans", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
    a { color: #2e6f5e; text-decoration: none; }
    a:hover { color: #1f4f43; }
    .mono { font-family: "IBM Plex Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  </style>
</helmet>
'''
FOOT = '''</x-dc>
</body>
</html>
'''
