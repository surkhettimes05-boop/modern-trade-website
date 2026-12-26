"use client";

import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { WHATSAPP_ENQUIRY_URL } from "@/lib/whatsappOrder";

export default function WhatsAppOrderShortcut() {
  const pathname = usePathname();
  if (pathname === "/whatsapp-order" || pathname === "/cart" || pathname.startsWith("/product/")) return null;

  return (
    <a
      href={WHATSAPP_ENQUIRY_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="whatsapp-enquiry"
      aria-label="Ask PASALHO a question on WhatsApp"
    >
      <MessageCircle size={28} />
    </a>
  );
}
