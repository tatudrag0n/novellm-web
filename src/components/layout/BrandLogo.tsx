import Image from "next/image";

/**
 * ペン先が「Novellm」を描くロゴ。黒インクの透過 PNG で、ダークでは CSS で白に反転する。
 *
 * Cloudflare Workers では next/image の最適化（sharp）が動かず /_next/image が 500 を返すため、
 * unoptimized で原本をそのまま配信する（600x152 の PNG なので最適化は不要）。
 */
export function BrandLogo({ className = "h-6 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/novellm-logo.png"
      alt="Novellm"
      width={600}
      height={152}
      unoptimized
      priority
      className={`brand-logo ${className}`}
    />
  );
}
