import { useState } from "react";
import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.surveys.new";
import type { QuestionType } from "~/lib/database.types";

const surveySchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  questions: z
    .array(
      z.object({
        questionText: z.string().min(1, "Question text is required").max(500),
        questionType: z.enum(["open_answer", "boolean", "scale_1_10"]),
      })
    )
    .min(1, "At least one question is required")
    .max(6, "Maximum 6 questions allowed"),
});

export function meta() {
  return [{ title: "Create Survey - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select("*, artworks(count)")
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (error || !collection) {
    throw new Response("Collection not found or access denied", { status: 404 });
  }

  const artworkCount = collection.artworks?.[0]?.count ?? 0;
  if (artworkCount === 0) {
    throw new Response("Collection has no artwork", { status: 400 });
  }

  return { collection, artworkCount };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  // Verify ownership
  const { data: collection } = await supabase
    .from("collections")
    .select("id")
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (!collection) {
    return { error: "Access denied" };
  }

  const formData = await request.formData();
  const title = formData.get("title") as string;
  const questionsJson = formData.get("questions") as string;

  let questions;
  try {
    questions = JSON.parse(questionsJson);
  } catch {
    return { error: "Invalid questions data" };
  }

  const result = surveySchema.safeParse({ title, questions });
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  // Create survey
  const { data: survey, error: surveyError } = await supabase
    .from("surveys")
    .insert({
      collection_id: params.id!,
      creator_id: user.id,
      title,
    })
    .select()
    .single();

  if (surveyError || !survey) {
    return { error: "Failed to create survey" };
  }

  // Create questions
  const questionInserts = questions.map((q: any, index: number) => ({
    survey_id: survey.id,
    question_text: q.questionText,
    question_type: q.questionType as QuestionType,
    order_index: index,
  }));

  const { error: questionsError } = await supabase
    .from("questions")
    .insert(questionInserts);

  if (questionsError) {
    // Rollback survey
    await supabase.from("surveys").delete().eq("id", survey.id);
    return { error: "Failed to create questions" };
  }

  throw redirect(`/collections/${params.id}/surveys/${survey.id}`);
}

interface QuestionInput {
  questionText: string;
  questionType: QuestionType;
}

export default function CreateSurvey({ loaderData, actionData }: Route.ComponentProps) {
  const { collection, artworkCount } = loaderData;
  const [questions, setQuestions] = useState<QuestionInput[]>([
    { questionText: "", questionType: "scale_1_10" },
  ]);

  const addQuestion = () => {
    if (questions.length < 6) {
      setQuestions([...questions, { questionText: "", questionType: "scale_1_10" }]);
    }
  };

  const removeQuestion = (index: number) => {
    if (questions.length > 1) {
      setQuestions(questions.filter((_, i) => i !== index));
    }
  };

  const updateQuestion = (index: number, field: keyof QuestionInput, value: string) => {
    const updated = [...questions];
    updated[index] = { ...updated[index], [field]: value };
    setQuestions(updated);
  };

  const questionTypeLabels: Record<QuestionType, string> = {
    open_answer: "Open Answer (text response)",
    boolean: "Yes/No (boolean)",
    scale_1_10: "Scale 1-10 (rating)",
  };

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}/surveys`} viewTransition>Back to Surveys</Link>
        </Button>
      }
    >
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Create Survey
          </h1>
          <p className="text-muted-foreground">
            Design questions to ask about {artworkCount} artwork{artworkCount !== 1 ? "s" : ""}
          </p>
        </div>

        <Form method="post" className="space-y-8">
          {actionData?.error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
              {actionData.error}
            </div>
          )}

          <input type="hidden" name="questions" value={JSON.stringify(questions)} />

          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Survey Details</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="title">Survey Title</Label>
                <Input
                  id="title"
                  name="title"
                  required
                  placeholder="e.g., Artistic Merit Assessment"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Questions</CardTitle>
              <CardDescription>
                Add 1-6 questions. Each question will be asked for every artwork in the collection.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {questions.map((question, index) => (
                <div key={index} className="p-4 border border-border rounded space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-muted-foreground">
                      Question {index + 1}
                    </span>
                    {questions.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeQuestion(index)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label>Question Text</Label>
                    <Input
                      value={question.questionText}
                      onChange={(e) => updateQuestion(index, "questionText", e.target.value)}
                      placeholder="e.g., How does this piece make you feel?"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Response Type</Label>
                    <Select
                      value={question.questionType}
                      onValueChange={(value) => updateQuestion(index, "questionType", value)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="scale_1_10">
                          {questionTypeLabels.scale_1_10}
                        </SelectItem>
                        <SelectItem value="boolean">
                          {questionTypeLabels.boolean}
                        </SelectItem>
                        <SelectItem value="open_answer">
                          {questionTypeLabels.open_answer}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}

              {questions.length < 6 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={addQuestion}
                  className="w-full"
                >
                  Add Another Question
                </Button>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" asChild>
              <Link to={`/collections/${collection.id}/surveys`} viewTransition>Cancel</Link>
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={questions.some((q) => !q.questionText.trim())}
            >
              Create Survey
            </Button>
          </div>
        </Form>
      </main>
    </Layout>
  );
}
