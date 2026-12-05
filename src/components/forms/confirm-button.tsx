"use client";

import { Button } from "@/components/ui/button";

/** Submit-Button mit Sicherheitsabfrage für unwiderrufliche Aktionen. */
export function ConfirmButton({ message, ...props }: React.ComponentProps<typeof Button> & { message: string }) {
  return (
    <Button
      type="submit"
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
