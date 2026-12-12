import Image from "next/image";

/**
 * ペン先アイコン + サイト名テキストのロゴ。
 *
 * 元のロゴ画像（ペン先から一筆書きで「Novellm」を描くスクリプト体）は
 * ヘッダーの 28px 程度では文字が潰れて読めないため、左端のペン先だけを
 * 切り出したアイコン（public/novellm-icon.png）に、太めのセリフ体の
 * テキストを横に置く構成にした。アイコンは黒インクの透過 PNG で
 * ダークテーマでは CSS で白に反転し、テキストは currentColor で追随する。
 *
 * Cloudflare Workers では next/image の最適化（sharp）が動かず /_next/image が 500 を返すため、
 * unoptimized で原本をそのまま配信する（56x70 の PNG なので最適化は不要）。
 *
 * className は全体の高さ指定（h-7 等）。テキストはその高さ帯に収まる固定サイズ。
 * name を渡すとサイト名の表示を差し替える（管理画面でサイト名を変えたとき用）。
 */
export function BrandLogo({
  className = "h-6",
  name = "Novellm",
}: {
  className?: string;
  name?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Image
        src="/novellm-icon.png"
        alt=""
        aria-hidden
        width={56}
        height={70}
        unoptimized
        priority
        className="brand-logo h-full w-auto shrink-0"
      />
      <span className="brand-wordmark max-w-[12rem] truncate text-xl leading-none">
        {name}
      </span>
    </span>
  );
}
