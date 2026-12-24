/**
 * A8.net 発行HTMLの注入枠（SSOT）。
 *
 * 使い方: A8.net 管理画面で発行された広告コードを `html` のバッククォート内へ
 * 1 文字も変更せずに貼り付け、`status` を 'active' に変える。String.raw のため
 * エスケープは不要（A8 のコードにバッククォートと `${` は含まれない）。
 *
 * status:
 *   'pending_url' … 未発行・未注入。リンクも計測ピクセルも公式直リンクも出力せず、
 *                   掲載一時停止の注記だけを表示する（fail-closed）。
 *   'active'      … `html` を無改変のまま出力する。
 */
export const A8_SLOTS = Object.freeze({
  'xserver-vps-cloud': Object.freeze({
    program: 'XServer VPS クラウド',
    programEn: 'XServer VPS Cloud',
    status: 'pending_url',
    html: String.raw``,
  }),
});

/** 枠オブジェクト単体の状態解決（テストから任意の枠を渡して検証できる純粋関数）。 */
export function resolveA8Slot(key, slot) {
  if (!slot) return null;
  const html = typeof slot.html === 'string' ? slot.html : '';
  const active = slot.status === 'active' && html.trim().length > 0;
  if (active && !/a8\.net/.test(html)) {
    throw new Error(`[a8-slot] ${key}: status is "active" but html is not an A8.net issued tag`);
  }
  // active のときは発行HTMLを 1 文字も加工せずに返す
  return { key, program: slot.program, programEn: slot.programEn, status: active ? 'active' : 'pending_url', active, html: active ? html : '' };
}

/** 注入済みかつ有効化済みのときだけ active を返す。それ以外はすべて pending 扱い。 */
export function getA8Slot(key) {
  return resolveA8Slot(key, A8_SLOTS[key]);
}

/**
 * URL 形式のリンクを組み立てられないエントリかどうか。
 * A8 注入枠は有効化後も発行 HTML をそのまま出すだけなので、URL を使う CTA からは常に除外し、
 * 表示は A8Slot コンポーネントに任せる。
 */
export function isPendingOffer(entry) {
  if (!entry) return false;
  return Boolean(entry.a8Slot) || entry.status === 'pending_url' || !entry.url;
}

export function pendingNotice(entry, lang = 'ja') {
  const slot = entry?.a8Slot ? getA8Slot(entry.a8Slot) : null;
  const ja = slot?.program ?? 'このサービス';
  const en = slot?.programEn ?? 'This service';
  return lang === 'en'
    ? `${en}: partner link temporarily suspended while the program is being switched.`
    : `${ja}：提携プログラム切替のため広告リンクの掲載を一時停止しています。`;
}
