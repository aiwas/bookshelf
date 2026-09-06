/* @refresh reload */
import { render } from 'solid-js/web'
import './index.css'
import PublicShelfScreen from './PublicShelfScreen.tsx'

/**
 * 公開ページの入口。本体（index.tsx）とは別の束にしてある。
 *
 * ここを開くのは本棚の持ち主ではなく、リンクを渡された他人。カメラも
 * 読み取り機の wasm も認証も要らないので、同じ束に混ぜると数百KBの道具を
 * 見ず知らずの人のモバイル回線に配ることになる。
 *
 * App.tsx のルータ（URL を使わない View のユニオン）もここには持ち込まない。
 * このページは1画面しか持たない。
 */
const root = document.getElementById('root')

render(() => <PublicShelfScreen />, root!)
