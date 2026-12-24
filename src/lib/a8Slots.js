/**
 * A8.net 発行HTMLの注入枠（SSOT）。
 *
 * `materials` の各バッククォート内は A8.net 管理画面で発行された広告コードそのもの。
 * 1 文字も変更しない（改行・属性の追加削除も不可）。String.raw のためエスケープは不要
 * （A8 のコードにバッククォートと `${` は含まれない）。
 *
 * materials（A8 の素材ID と置き場所の対応）:
 *   text      … 素材ID 001。表・文中などの短いテキスト枠
 *   cta       … 素材ID 003。CTA ボタン周辺のテキスト枠
 *   banner    … 素材ID 012。横長バナー枠（468x60）
 *   rectangle … 素材ID 011。レクタングル枠（300x250）
 *
 * status:
 *   'pending_url' … 未発行・未注入。リンクも計測ピクセルも公式直リンクも出力せず、
 *                   掲載一時停止の注記だけを表示する（fail-closed）。
 *   'active'      … 素材の HTML を無改変のまま出力する。
 */
export const A8_SLOTS = Object.freeze({
  'xserver-vps-cloud': Object.freeze({
    program: 'XServer VPS クラウド',
    programEn: 'XServer VPS Cloud',
    status: 'active',
    materials: Object.freeze({
      text: String.raw`<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" rel="nofollow">XServer VPS クラウド</a>
<img border="0" width="1" height="1" src="https://www16.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ASX02" alt="">`,
      cta: String.raw`<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" rel="nofollow">VPS1台から複数台まで、用途に合わせて選ぶだけで自動構築！【XServer VPS クラウド】</a>
<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4ATCFM" alt="">`,
      banner: String.raw`<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" rel="nofollow">
<img border="0" width="468" height="60" alt="" src="https://www25.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026012000&mc=1"></a>
<img border="0" width="1" height="1" src="https://www19.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV9VL" alt="">`,
      rectangle: String.raw`<a href="https://px.a8.net/svt/ejp?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" rel="nofollow">
<img border="0" width="300" height="250" alt="" src="https://www22.a8.net/svt/bgt?aid=261128386843&wid=001&eno=01&mid=s00000001642026011000&mc=1"></a>
<img border="0" width="1" height="1" src="https://www13.a8.net/0.gif?a8mat=4BGVYA+DXWFQQ+CO4+4AV25T" alt="">`,
    }),
  }),
});

export const A8_MATERIALS = Object.freeze(['text', 'cta', 'banner', 'rectangle']);

/** 枠オブジェクト単体の状態解決（テストから任意の枠を渡して検証できる純粋関数）。 */
export function resolveA8Slot(key, slot, material = 'text') {
  if (!slot) return null;
  const materials = slot.materials ?? { text: slot.html };
  const raw = materials[material] ?? materials.text;
  const html = typeof raw === 'string' ? raw : '';
  const active = slot.status === 'active' && html.trim().length > 0;
  if (active && !/a8\.net/.test(html)) {
    throw new Error(`[a8-slot] ${key}: status is "active" but the ${material} material is not an A8.net issued tag`);
  }
  // active のときは発行HTMLを 1 文字も加工せずに返す
  return { key, program: slot.program, programEn: slot.programEn, status: active ? 'active' : 'pending_url', active, material, html: active ? html : '' };
}

/** 注入済みかつ有効化済みのときだけ active を返す。それ以外はすべて pending 扱い。 */
export function getA8Slot(key, material = 'text') {
  return resolveA8Slot(key, A8_SLOTS[key], material);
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
