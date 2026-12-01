import Image from "next/image";

type BrandLogoProps = {
  className?: string;
  size?: number;
  wordmark?: boolean;
  light?: boolean;
};

export default function BrandLogo({ className = "", size = 42, wordmark = true, light = false }: BrandLogoProps) {
  return (
    <span className={`brand-logo ${light ? "brand-logo-light" : ""} ${className}`.trim()}>
      <Image src="/pasalho-icon-192.png" alt={wordmark ? "" : "PASALHO"} width={size} height={size} priority className="brand-logo-symbol" />
      {wordmark && <span className="brand-logo-wordmark">PASALHO</span>}
    </span>
  );
}
