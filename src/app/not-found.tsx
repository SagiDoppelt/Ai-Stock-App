import { ButtonLink, EmptyState } from "@/components/ui/primitives";

export default function NotFound() {
  return <EmptyState title="הדף לא נמצא" description="הדף שחיפשתם לא קיים." action={<ButtonLink href="/">חזרה ללוח הבקרה</ButtonLink>} />;
}
