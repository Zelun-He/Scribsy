import { Activity } from "lucide-react";

export function Wordmark() {
  return (
    <>
      <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-primary text-white">
        <Activity size={22} strokeWidth={2.3} aria-hidden="true" />
      </span>
      Scribsy
    </>
  );
}
