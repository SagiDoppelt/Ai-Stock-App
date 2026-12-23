import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getInterestsView } from "@/lib/services/personalization-service";
import { TOPICS, topicLabel } from "@/lib/personalization/topics";
import { TopicPicker, TopicSuggestionList } from "@/components/feed/topic-actions";
import { CustomInterests, InterestDescription, LearnedPreferences, RestoreDismissed } from "@/components/feed/interests-manager";
import { FeedItem } from "@/components/feed/feed-item";
import { ButtonLink, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "תחומי העניין שלי" };

export default function InterestsPage() {
  return (
    <>
      <PageHeader title="תחומי העניין שלי" subtitle="מה שבחרת נשמר בנפרד ממה שהמערכת למדה מהמשוב שלך. אפשר לשנות או לאפס כל אחד מהם." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את תחומי העניין כי החיבור למסד הנתונים נכשל." />;
  }
  if (!user) return <EmptyState title="התחברו כדי לשמור תחומי עניין" action={<ButtonLink href="/sign-in?next=/interests">התחברות</ButtonLink>} />;
  const v = await getInterestsView(user.id);
  const selected = Object.fromEntries(v.interests.filter((i) => i.kind === "topic").map((i) => [i.value, i.id]));
  const custom = v.interests.filter((i) => i.kind === "custom");

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <Card>
          <CardHeader title="נושאים שבחרתי" subtitle="לחיצה מוסיפה או מסירה. אלה תחומי העניין המפורשים שלך, והם מקבלים את המשקל הגבוה ביותר בדירוג." />
          <TopicPicker topics={TOPICS.map((t) => ({ id: t.id, label: t.label }))} selected={selected} />
        </Card>
        <Card>
          <CardHeader title="תחומים משלי" subtitle="מילים או שמות שמחפשים בכותרות ובתקצירים, למשל שם חברה או טכנולוגיה." />
          <CustomInterests items={custom} />
        </Card>
        <Card>
          <CardHeader title="ספרו במילים מה מעניין אתכם" subtitle="נשמר בחשבון. נזהה בטקסט נושאים מוכרים ונציע להוסיף אותם, רק באישורכם." />
          <InterestDescription initial={v.description} followed={Object.keys(selected)} />
        </Card>
        <Card>
          <CardHeader title="מה למדנו מהמשוב שלך" subtitle="כל סימון כן/לא מזיז את המשקל של הנושאים והחברות בפריט. סימון שלילי אחד לא מבטל נושא." />
          <LearnedPreferences rows={v.learned} />
        </Card>
      </div>
      <div className="space-y-4">
        <Card>
          <CardHeader title="אולי יעניין אותך גם" />
          <TopicSuggestionList suggestions={v.suggestions.map((s) => ({ topicId: s.topicId, label: s.label, reason: s.reason }))} />
          <RestoreDismissed count={v.dismissed.length} />
        </Card>
        {v.holdingTopics.length ? (
          <Card>
            <CardHeader title="תחומים מהתיק שלך" subtitle="נגזרים מהמניות שבתיק ומשפיעים על הדירוג גם בלי שתבחרו בהם." />
            <p className="text-sm">{v.holdingTopics.map(topicLabel).join(" · ")}</p>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="המשוב האחרון שלך" subtitle="אפשר לשנות או לבטל כל סימון." />
          {v.votes.length ? (
            <ul className="space-y-2">
              {v.votes.map((x) => (
                <FeedItem key={x.item.id} compact entry={JSON.parse(JSON.stringify({ item: x.item, reasons: ["סימנת את הפריט הזה"], slot: "personal", vote: x.vote }))} />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">עוד לא סימנת פריטים.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
