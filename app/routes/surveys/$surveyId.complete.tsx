import { useEffect, useState } from "react";
import { Form, Link, redirect, useNavigate } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { getUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$surveyId.complete";

const completeSchema = z.object({
  email: z.string().email("Please enter a valid email"),
  name: z.string().min(1, "Please enter your name"),
  answers: z.string().min(1, "No answers provided"),
});

export function meta() {
  return [{ title: "Complete Survey - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { supabase } = createServerClient(request);
  const user = await getUser(request);

  const { data: survey, error } = await supabase
    .from("surveys")
    .select(`*, collection:collections(id, title)`)
    .eq("id", params.surveyId)
    .eq("is_open", true)
    .single();

  if (error || !survey) {
    throw new Response("Survey not found or is closed", { status: 404 });
  }

  return {
    survey,
    collectionId: (survey.collection as any)?.id,
    collectionTitle: (survey.collection as any)?.title,
    user,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { supabase } = createServerClient(request);
  const user = await getUser(request);

  // Verify survey is open
  const { data: survey } = await supabase
    .from("surveys")
    .select("id, is_open")
    .eq("id", params.surveyId)
    .eq("is_open", true)
    .single();

  if (!survey) {
    return { error: "Survey is closed" };
  }

  const formData = await request.formData();
  const email = formData.get("email") as string;
  const name = formData.get("name") as string;
  const answersJson = formData.get("answers") as string;

  const result = completeSchema.safeParse({ email, name, answers: answersJson });
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  let answers;
  try {
    answers = JSON.parse(answersJson);
  } catch {
    return { error: "Invalid answers data" };
  }

  // Create survey response
  const { data: response, error: responseError } = await supabase
    .from("survey_responses")
    .insert({
      survey_id: params.surveyId!,
      respondent_email: email,
      respondent_name: name,
      respondent_id: user?.id || null,
    })
    .select()
    .single();

  if (responseError || !response) {
    console.error("Response error:", responseError);
    return { error: "Failed to save response" };
  }

  // Get questions for this survey
  const { data: questions } = await supabase
    .from("questions")
    .select("id, question_type")
    .eq("survey_id", params.surveyId!);

  if (!questions) {
    return { error: "Failed to load questions" };
  }

  // Create answers
  const answerInserts = [];
  for (const [artworkId, artworkAnswers] of Object.entries(answers)) {
    for (const [questionId, value] of Object.entries(artworkAnswers as Record<string, any>)) {
      const question = questions.find((q) => q.id === questionId);
      if (!question) continue;

      const answerData: any = {
        response_id: response.id,
        question_id: questionId,
        artwork_id: artworkId,
      };

      if (question.question_type === "open_answer") {
        answerData.answer_text = value;
      } else if (question.question_type === "boolean") {
        answerData.answer_boolean = value;
      } else if (question.question_type === "scale_1_10") {
        answerData.answer_scale = value;
      }

      answerInserts.push(answerData);
    }
  }

  const { error: answersError } = await supabase
    .from("answers")
    .insert(answerInserts);

  if (answersError) {
    console.error("Answers error:", answersError);
    return { error: "Failed to save answers" };
  }

  return { success: true };
}

export default function CompleteSurvey({ loaderData, actionData }: Route.ComponentProps) {
  const { survey, collectionId, collectionTitle, user } = loaderData;
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<string>("");
  const [hasAnswers, setHasAnswers] = useState(false);

  useEffect(() => {
    // Retrieve answers from sessionStorage
    const stored = sessionStorage.getItem(`survey_${survey.id}_answers`);
    if (stored) {
      setAnswers(stored);
      setHasAnswers(true);
    } else {
      // No answers, redirect back to survey
      navigate(`/surveys/${survey.id}/take`);
    }
  }, [survey.id, navigate]);

  if (actionData?.success) {
    // Clear sessionStorage
    sessionStorage.removeItem(`survey_${survey.id}_answers`);

    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="py-12 text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="font-serif text-2xl font-semibold mb-2">Thank You!</h2>
            <p className="text-muted-foreground mb-6">
              Your responses have been recorded. The survey creator will be notified.
            </p>
            <Button asChild>
              <Link to="/" viewTransition>Return Home</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!hasAnswers) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          <CardTitle className="font-serif text-2xl">Almost Done!</CardTitle>
          <CardDescription>
            Please provide your details to save your survey responses
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-6">
            {actionData?.error && (
              <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                {actionData.error}
              </div>
            )}

            <input type="hidden" name="answers" value={answers} />

            <div className="space-y-2">
              <Label htmlFor="name">Your Name</Label>
              <Input
                id="name"
                name="name"
                required
                defaultValue={user ? "" : ""}
                placeholder="How should we identify you?"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                defaultValue={user?.email || ""}
                placeholder="your@email.com"
              />
              <p className="text-xs text-muted-foreground">
                We'll use this to show you the results when available
              </p>
            </div>

            <Button type="submit" className="w-full">
              Submit Survey
            </Button>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
