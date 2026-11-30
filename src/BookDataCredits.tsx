import { Show } from 'solid-js'

export default function BookDataCredits(props: { ndl?: boolean; rakuten: boolean }) {
  return (
    <>
      <Show when={props.ndl !== false}>
        書誌情報の提供元は
        <a href="https://ndlsearch.ndl.go.jp/" class="underline">
          国立国会図書館サーチ
        </a>
        <a href="https://creativecommons.org/licenses/by/4.0/" class="underline">
          （CC BY 4.0）
        </a>
        など。
      </Show>
      <Show when={props.rakuten}>
        {props.ndl !== false && ' '}
        <a href="https://developers.rakuten.com/" target="_blank">
          Supported by Rakuten Developers
        </a>
      </Show>
    </>
  )
}
