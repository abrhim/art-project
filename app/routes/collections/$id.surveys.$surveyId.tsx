import { useState } from "react";
import { Form, Link } from "react-router";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Separator } from "~/components/ui/separator";
import { ResponsiveDialog } from "~/components/responsive-dialog";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import { calculateMean, calculateMedian, calculateMode, aggregateBooleans } from "~/lib/stats";
import { generateSurveySummary } from "~/lib/gemini.server";
import type { Route } from "./+types/$id.surveys.$surveyId";
import type { Question, Answer, Artwork } from "~/lib/database.types";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.survey?.title || "Survey"} Results - museo.` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: survey, error } = await supabase
    .from("surveys")
    .select(`
      *,
      questions(*),
      survey_responses(
        *,
        answers(*)
      ),
      collection:collections(
        *,
        artworks(*)
      )
    `)
    .eq("id", params.surveyId)
    .single();

  if (error || !survey) {
    throw new Response("Survey not found", { status: 404 });
  }

  // Verify access
  const isOwner = survey.creator_id === user.id;
  const collection = survey.collection as any;

  if (!isOwner) {
    // Check if invited
    const { data: invite } = await supabase
      .from("collection_invites")
      .select("id")
      .eq("collection_id", collection.id)
      .eq("user_id", user.id)
      .single();

    if (!invite) {
      throw new Response("Access denied", { status: 403 });
    }
  }

  // Sort questions
  const questions = (survey.questions as Question[]).sort(
    (a, b) => a.order_index - b.order_index
  );

  // Sort artworks
  const artworks = (collection?.artworks as Artwork[])?.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  ) || [];

  // Process all answers
  const responses = survey.survey_responses || [];
  const allAnswers: Answer[] = responses.flatMap((r: any) => r.answers || []);

  // Group answers by artwork and question
  const answersByArtwork: Record<string, Record<string, Answer[]>> = {};
  for (const answer of allAnswers) {
    if (!answersByArtwork[answer.artwork_id]) {
      answersByArtwork[answer.artwork_id] = {};
    }
    if (!answersByArtwork[answer.artwork_id][answer.question_id]) {
      answersByArtwork[answer.artwork_id][answer.question_id] = [];
    }
    answersByArtwork[answer.artwork_id][answer.question_id].push(answer);
  }

  // Get respondent info for each answer
  const respondentMap: Record<string, { name: string; email: string }> = {};
  for (const response of responses as any[]) {
    for (const answer of response.answers || []) {
      respondentMap[answer.id] = {
        name: response.respondent_name || "Anonymous",
        email: response.respondent_email || "",
      };
    }
  }

  return {
    survey,
    questions,
    artworks,
    responses,
    answersByArtwork,
    respondentMap,
    isOwner,
    collectionId: params.id,
    responseCount: responses.length,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);
  const formData = await request.formData();
  const intent = formData.get("intent");

  // Verify ownership
  const { data: survey } = await supabase
    .from("surveys")
    .select(`
      *,
      questions(*),
      survey_responses(*, answers(*)),
      collection:collections(artworks(*))
    `)
    .eq("id", params.surveyId)
    .eq("creator_id", user.id)
    .single();

  if (!survey) {
    return { error: "Access denied" };
  }

  if (intent === "close") {
    // Generate AI summary
    const questions = (survey.questions as any[]).sort(
      (a, b) => a.order_index - b.order_index
    );
    const responses = survey.survey_responses || [];
    const allAnswers: Answer[] = responses.flatMap((r: any) => r.answers || []);
    const artworks = (survey.collection as any)?.artworks || [];

    // Aggregate responses for AI
    const questionSummaries = questions.map((q) => {
      const qAnswers = allAnswers.filter((a) => a.question_id === q.id);

      let aggregatedResponses = "";
      if (q.question_type === "scale_1_10") {
        const values = qAnswers.map((a) => a.answer_scale).filter(Boolean) as number[];
        const mean = calculateMean(values);
        aggregatedResponses = `Average rating: ${mean}/10 (from ${values.length} responses)`;
      } else if (q.question_type === "boolean") {
        const values = qAnswers.map((a) => a.answer_boolean).filter((v) => v !== null) as boolean[];
        const agg = aggregateBooleans(values);
        aggregatedResponses = `Yes: ${agg.trueCount}, No: ${agg.falseCount}`;
      } else {
        const texts = qAnswers.map((a) => a.answer_text).filter(Boolean);
        aggregatedResponses = texts.length > 0
          ? `Sample responses: "${texts.slice(0, 3).join('", "')}"`
          : "No responses";
      }

      return {
        questionText: q.question_text,
        questionType: q.question_type,
        aggregatedResponses,
      };
    });

    let aiSummary = null;
    try {
      aiSummary = await generateSurveySummary({
        surveyTitle: survey.title,
        questions: questionSummaries,
        artworkCount: artworks.length,
        responseCount: responses.length,
      });
    } catch (e) {
      console.error("AI summary failed:", e);
    }

    const { error } = await supabase
      .from("surveys")
      .update({
        is_open: false,
        closed_at: new Date().toISOString(),
        ai_summary: aiSummary,
      })
      .eq("id", params.surveyId);

    if (error) {
      return { error: "Failed to close survey" };
    }

    return { success: "Survey closed" };
  }

  if (intent === "reopen") {
    const { error } = await supabase
      .from("surveys")
      .update({
        is_open: true,
        closed_at: null,
      })
      .eq("id", params.surveyId);

    if (error) {
      return { error: "Failed to reopen survey" };
    }

    return { success: "Survey reopened" };
  }

  return {};
}

export default function SurveyResults({ loaderData, actionData }: Route.ComponentProps) {
  const {
    survey,
    questions,
    artworks,
    answersByArtwork,
    respondentMap,
    isOwner,
    collectionId,
    responseCount,
  } = loaderData;

  const [detailDialog, setDetailDialog] = useState<{
    open: boolean;
    title: string;
    content: React.ReactNode;
  }>({ open: false, title: "", content: null });

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const surveyLink = `${baseUrl}/surveys/${survey.id}/take`;

  const copyLink = async () => {
    await navigator.clipboard.writeText(surveyLink);
  };

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collectionId}/surveys`} viewTransition>Back to Surveys</Link>
        </Button>
      }
    >
      <main className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between mb-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="font-serif text-3xl font-semibold">
                  {survey.title}
                </h1>
                {survey.is_open ? (
                  <Badge variant="secondary">Open</Badge>
                ) : (
                  <Badge variant="outline">Closed</Badge>
                )}
              </div>
              <p className="text-muted-foreground">
                {responseCount} response{responseCount !== 1 ? "s" : ""} &middot;{" "}
                {artworks.length} artwork{artworks.length !== 1 ? "s" : ""}
              </p>
            </div>

            {isOwner && (
              <div className="flex gap-2">
                {survey.is_open ? (
                  <>
                    <Button variant="outline" size="sm" onClick={copyLink}>
                      Copy Link
                    </Button>
                    <Form method="post">
                      <input type="hidden" name="intent" value="close" />
                      <Button type="submit" variant="outline" size="sm">
                        Close Survey
                      </Button>
                    </Form>
                  </>
                ) : (
                  <Form method="post">
                    <input type="hidden" name="intent" value="reopen" />
                    <Button type="submit" variant="outline" size="sm">
                      Reopen Survey
                    </Button>
                  </Form>
                )}
              </div>
            )}
          </div>

          {actionData?.error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20 mb-4">
              {actionData.error}
            </div>
          )}
          {actionData?.success && (
            <div className="bg-green-50 text-green-700 text-sm p-3 rounded border border-green-200 mb-4">
              {actionData.success}
            </div>
          )}
        </div>

        {/* AI Summary */}
        {survey.ai_summary && (
          <Card className="mb-8 border-primary/20 bg-primary/5">
            <CardHeader>
              <CardTitle className="font-serif flex items-center gap-2">
                <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                </svg>
                Curator's Summary
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {survey.ai_summary}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Results by Artwork */}
        {responseCount === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground mb-4">
                No responses yet. Share the survey link to start collecting feedback.
              </p>
              {survey.is_open && (
                <Button onClick={copyLink}>Copy Survey Link</Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-8">
            {artworks.map((artwork) => (
              <ArtworkResults
                key={artwork.id}
                artwork={artwork}
                questions={questions}
                answers={answersByArtwork[artwork.id] || {}}
                respondentMap={respondentMap}
                onShowDetail={(title, content) =>
                  setDetailDialog({ open: true, title, content })
                }
              />
            ))}
          </div>
        )}
      </main>

      <ResponsiveDialog
        open={detailDialog.open}
        onOpenChange={(open) => setDetailDialog((d) => ({ ...d, open }))}
        title={detailDialog.title}
      >
        {detailDialog.content}
      </ResponsiveDialog>
    </Layout>
  );
}

function ArtworkResults({
  artwork,
  questions,
  answers,
  respondentMap,
  onShowDetail,
}: {
  artwork: Artwork;
  questions: Question[];
  answers: Record<string, Answer[]>;
  respondentMap: Record<string, { name: string; email: string }>;
  onShowDetail: (title: string, content: React.ReactNode) => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex gap-4">
          <div className="w-20 h-20 bg-muted rounded overflow-hidden shrink-0">
            <img
              src={artwork.image_data}
              alt={artwork.title}
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <CardTitle className="font-serif text-lg">{artwork.title}</CardTitle>
            {artwork.artist_name && (
              <CardDescription>{artwork.artist_name}</CardDescription>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {questions.map((question) => (
          <QuestionResult
            key={question.id}
            question={question}
            answers={answers[question.id] || []}
            respondentMap={respondentMap}
            onShowDetail={onShowDetail}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function QuestionResult({
  question,
  answers,
  respondentMap,
  onShowDetail,
}: {
  question: Question;
  answers: Answer[];
  respondentMap: Record<string, { name: string; email: string }>;
  onShowDetail: (title: string, content: React.ReactNode) => void;
}) {
  if (question.question_type === "scale_1_10") {
    const values = answers.map((a) => a.answer_scale).filter(Boolean) as number[];
    const mean = calculateMean(values);
    const median = calculateMedian(values);
    const mode = calculateMode(values);

    const showDetails = () => {
      onShowDetail(question.question_text, (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div className="p-3 bg-muted rounded">
              <div className="text-2xl font-semibold">{mean.toFixed(1)}</div>
              <div className="text-xs text-muted-foreground">Mean</div>
            </div>
            <div className="p-3 bg-muted rounded">
              <div className="text-2xl font-semibold">{median}</div>
              <div className="text-xs text-muted-foreground">Median</div>
            </div>
            <div className="p-3 bg-muted rounded">
              <div className="text-2xl font-semibold">{mode.join(", ") || "-"}</div>
              <div className="text-xs text-muted-foreground">Mode</div>
            </div>
          </div>
          <Separator />
          <div className="space-y-2">
            <h4 className="font-medium text-sm">Individual Responses</h4>
            {answers.map((answer) => (
              <div key={answer.id} className="flex justify-between text-sm py-1">
                <span className="text-muted-foreground">
                  {respondentMap[answer.id]?.name || "Anonymous"}
                </span>
                <span className="font-medium">{answer.answer_scale}/10</span>
              </div>
            ))}
          </div>
        </div>
      ));
    };

    return (
      <div className="flex items-center justify-between py-2 border-b border-border last:border-0">
        <span className="text-sm text-muted-foreground flex-1">
          {question.question_text}
        </span>
        <button
          onClick={showDetails}
          className="flex items-center gap-2 text-sm font-medium hover:text-primary transition-colors"
        >
          <span className="text-lg">{mean.toFixed(1)}</span>
          <span className="text-muted-foreground">/10</span>
        </button>
      </div>
    );
  }

  if (question.question_type === "boolean") {
    const values = answers.map((a) => a.answer_boolean).filter((v) => v !== null) as boolean[];
    const agg = aggregateBooleans(values);

    const showDetails = () => {
      onShowDetail(question.question_text, (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 text-center">
            <div className="p-4 bg-green-50 rounded">
              <div className="text-2xl font-semibold text-green-700">{agg.trueCount}</div>
              <div className="text-sm text-green-600">Yes</div>
            </div>
            <div className="p-4 bg-red-50 rounded">
              <div className="text-2xl font-semibold text-red-700">{agg.falseCount}</div>
              <div className="text-sm text-red-600">No</div>
            </div>
          </div>
          <Separator />
          <div className="space-y-2">
            <h4 className="font-medium text-sm">Individual Responses</h4>
            {answers.map((answer) => (
              <div key={answer.id} className="flex justify-between text-sm py-1">
                <span className="text-muted-foreground">
                  {respondentMap[answer.id]?.name || "Anonymous"}
                </span>
                <span className={answer.answer_boolean ? "text-green-600" : "text-red-600"}>
                  {answer.answer_boolean ? "Yes" : "No"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ));
    };

    return (
      <div className="flex items-center justify-between py-2 border-b border-border last:border-0">
        <span className="text-sm text-muted-foreground flex-1">
          {question.question_text}
        </span>
        <button
          onClick={showDetails}
          className="flex items-center gap-3 text-sm hover:text-primary transition-colors"
        >
          <span className="text-green-600 font-medium">{agg.trueCount} Yes</span>
          <span className="text-muted-foreground">/</span>
          <span className="text-red-600 font-medium">{agg.falseCount} No</span>
        </button>
      </div>
    );
  }

  // Open answer
  const texts = answers.map((a) => a.answer_text).filter(Boolean);

  const showDetails = () => {
    onShowDetail(question.question_text, (
      <div className="space-y-4">
        {answers.map((answer) => (
          <div key={answer.id} className="p-3 bg-muted rounded">
            <p className="text-sm mb-2">{answer.answer_text}</p>
            <p className="text-xs text-muted-foreground">
              — {respondentMap[answer.id]?.name || "Anonymous"}
            </p>
          </div>
        ))}
      </div>
    ));
  };

  return (
    <div className="flex items-center justify-between py-2 border-b border-border last:border-0">
      <span className="text-sm text-muted-foreground flex-1">
        {question.question_text}
      </span>
      <button
        onClick={showDetails}
        className="text-sm font-medium hover:text-primary transition-colors"
      >
        {texts.length} response{texts.length !== 1 ? "s" : ""}
      </button>
    </div>
  );
}
