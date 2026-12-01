import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PASALHO",
    short_name: "PASALHO",
    description: "Groceries and everyday essentials in Birendranagar, Surkhet.",
    start_url: "/",
    display: "standalone",
    background_color: "#fff9e9",
    theme_color: "#103d2b",
    icons: [
      { src: "/pasalho-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/pasalho-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
