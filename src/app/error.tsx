"use client";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto mt-10 max-w-md rounded-xl border border-down/30 bg-down/5 p-5 text-center">
      <p className="font-semibold text-down">משהו השתבש</p>
      <p className="mt-1 text-sm text-muted">לא ניתן היה לטעון את הדף. אם ספק הנתונים לא זמין או חסם זמנית בגלל עומס בקשות, נסו שוב בעוד דקה.</p>
      {error.digest ? <p className="mt-1 text-[11px] text-muted">מזהה תקלה: {error.digest}</p> : null}
      <button type="button" onClick={reset} className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-sm text-white">
        נסו שוב
      </button>
    </div>
  );
}
