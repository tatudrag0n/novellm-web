import Image from "next/image";

/** ペン先が「Novellm」を描くロゴ。黒インクの透過 PNG で、ダークでは CSS で白に反転する */
export function BrandLogo({ className = "h-6 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/novellm-logo.png"
      alt="Novellm"
      width={600}
      height={152}
      className={`brand-logo ${className}`}
    />
  );
}
