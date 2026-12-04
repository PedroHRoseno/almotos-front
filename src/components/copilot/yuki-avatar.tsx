import { cn } from "@/lib/utils";

/** Persona do Copiloto: o Consultor Yuki. A foto fica em public/consultor-yuki.webp. */
export const ASSISTANT_NAME = "Consultor Yuki";
export const ASSISTANT_PHOTO = "/consultor-yuki.webp";

export function YukiAvatar({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ASSISTANT_PHOTO}
      alt={ASSISTANT_NAME}
      className={cn("shrink-0 rounded-full object-cover object-[50%_28%] ring-1 ring-border", className)}
    />
  );
}
