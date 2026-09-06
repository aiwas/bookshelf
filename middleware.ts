/**
 * サイト全体を Basic 認証で閉じる。
 *
 * しばらくのあいだ自分以外に見せないための門。Vercel 組み込みの
 * Password Protection は有料プランでしか使えず、このプロジェクトは hobby
 * なので、Routing Middleware で自前で塞ぐ。Next.js でなくても、ルートに
 * この名前で置けば全リクエストの手前で動く。
 *
 * 例外は作っていない。公開ページの /s/:token もここで止まるので、リンクを
 * 渡した相手は開けない。見せて確かめたくなったら、matcher か中の分岐で
 * そこだけ通すこと。
 *
 * 守れるのはこのサイトだけで、Supabase の入口はここを通らない。
 * search-books-by-title と read-shelf-by-token は --no-verify-jwt で
 * 出してあり、Supabase の URL に直接届く。蔵書を守っているのは RLS。
 */
import { next } from '@vercel/functions'
// ここだけ .js を指す。このリポジトリの相対 import には .ts が付いている
// （Edge Function を Deno で動かすため）が、この1本は事情が違う。
// Vercel はこのファイルを自前の設定で型検査するので .ts 付きだと TS5097 で
// 落ち、Node ランタイムはバンドルせずファイルごとに変換して ESM として
// 読むので、拡張子を省くと実行時に解決できない。変換後の名前を指す
import { matchesBasicAuth } from './src/lib/basicAuth.js'

// edge ランタイムは非推奨になっている。Node.js のほうを明示する
export const config = { runtime: 'nodejs' }

/**
 * 環境変数の読み口。
 *
 * この tsconfig は node の型を持っていない（ブラウザ側と同じ設定で
 * 見ている）ので、使うぶんだけここで宣言する。Vercel のランタイムでは
 * process.env から環境変数を読める。
 */
declare const process: { env: Record<string, string | undefined> }

const REALM = 'Basic realm="bookshelf", charset="UTF-8"'

/** 断るときは必ず no-store。CDN に401を覚えさせない */
const DENY = { 'WWW-Authenticate': REALM, 'Cache-Control': 'no-store' }

export default function middleware(request: Request): Response {
  const user = process.env.BASIC_AUTH_USER ?? ''
  const password = process.env.BASIC_AUTH_PASSWORD ?? ''

  // 合言葉が置かれていなければ、通さないほうに倒す。開ける側に倒すと、
  // 環境変数を入れ忘れたデプロイがそのまま公開になる。門としては、
  // 開きっぱなしより閉じっぱなしのほうが気づける
  if (user === '' || password === '') {
    return new Response('BASIC_AUTH_USER と BASIC_AUTH_PASSWORD が設定されていません', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }

  if (matchesBasicAuth(request.headers.get('authorization'), { user, password })) {
    return next()
  }

  return new Response(null, { status: 401, headers: DENY })
}
