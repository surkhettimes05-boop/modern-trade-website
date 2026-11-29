import type { Metadata } from "next";
import FoundersClient from "./FoundersClient";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Founding 1,000",
  description: "Register your interest in PASALHO's Founding 1,000 opening community through the official form. Submission is subject to review.",
  path: "/founders",
});

export default function FoundersPage() {
  return <FoundersClient />;
}
