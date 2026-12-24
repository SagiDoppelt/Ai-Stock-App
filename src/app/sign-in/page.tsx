import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { approvalRequired } from "@/lib/access";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "התחברות" };

export default function SignInPage() {
  return (
    <div className="mx-auto mt-8 max-w-sm">
      <Suspense fallback={null}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  await connection();
  return <SignInForm needsApproval={approvalRequired()} />;
}
