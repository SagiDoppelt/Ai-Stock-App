import type { Metadata } from "next";
import { AssistantChat } from "@/components/assistant/assistant-chat";
import { Disclaimer, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "העוזר שלי" };

export default function AssistantPage() {
  return (
    <>
      <PageHeader title="העוזר שלי" subtitle="שאלו על התיק, על מניות ועל העדכונים שלכם, או בקשו פעולה פשוטה. שום דבר לא משתנה בלי האישור שלכם." />
      <AssistantChat variant="page" />
      <Disclaimer />
    </>
  );
}
