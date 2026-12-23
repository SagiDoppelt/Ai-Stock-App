import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "התחברות" };

export default function SignInPage() {
  return (
    <div className="mx-auto mt-8 max-w-sm">
      <Suspense fallback={null}>
        <SignInForm />
      </Suspense>
    </div>
  );
}
