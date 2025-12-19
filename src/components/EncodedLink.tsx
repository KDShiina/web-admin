"use client";

import React from "react";
import { toBase64Url } from "@/lib/obfuscate";

type Props = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  fullReload?: boolean; // default true to preserve encoded URL in address bar
};

export default function EncodedLink({ href, children, className, fullReload = true, onClick, ...rest }: Props) {
  const token = toBase64Url(String(href));
  const encHref = `/go?t=${token}`;

  const handleClick: React.MouseEventHandler<HTMLAnchorElement> = (e) => {
    if (onClick) onClick(e);
    if (e.defaultPrevented) return;
    if (fullReload && typeof window !== "undefined") {
      e.preventDefault();
      window.location.assign(encHref);
    }
  };

  return (
    <a href={encHref} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
