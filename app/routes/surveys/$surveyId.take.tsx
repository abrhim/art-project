import { useState } from "react";
import { Link, redirect, useNavigate } from "react-router";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Card, CardContent } from "~/components/ui/card";
import { Progress } from "~/components/ui/progress";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$surveyId.take";
import type { Question, Artwork } from "~/lib/database.types";

export function meta({ data }: Route.MetaArgs) {
  return [{ title: `${data?.survey?.title || "Survey"} - museo.` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { supabase } = createServerClient(request);

  const { data: survey, error } = await supabase
    .from("surveys")
    .select(`
      *,
      questions(*),
      collection:collections(
        *,
        artworks(*)
      )
    `)
    .eq("id", params.surveyId)
    .eq("is_open", true)
    .single();

  if (error || !survey) {
    throw new Response("Survey not found or is closed", { status: 404 });
  }

  // Sort questions by order_index
  const questions = (survey.questions as Question[]).sort(
    (a, b) => a.order_index - b.order_index
  );

  // Sort artworks by created_at
  const artworks = ((survey.collection as any)?.artworks as Artwork[])?.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  ) || [];

  return {
    survey,
    questions,
    artworks,
    collectionTitle: (survey.collection as any)?.title || "Collection",
  };
}

interface AnswerState {
  [artworkId: string]: {
    [questionId: string]: string | boolean | number | null;
  };
}

export default function TakeSurvey({ loaderData }: Route.ComponentProps) {
  const { survey, questions, artworks, collectionTitle } = loaderData;
  const navigate = useNavigate();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerState>({});

  const currentArtwork = artworks[currentIndex];
  const progress = ((currentIndex + 1) / artworks.length) * 100;

  const setAnswer = (questionId: string, value: string | boolean | number | null) => {
    setAnswers((prev) => ({
      ...prev,
      [currentArtwork.id]: {
        ...prev[currentArtwork.id],
        [questionId]: value,
      },
    }));
  };

  const getAnswer = (questionId: string) => {
    return answers[currentArtwork.id]?.[questionId] ?? null;
  };

  const canProceed = () => {
    const artworkAnswers = answers[currentArtwork.id] || {};
    return questions.every((q) => {
      const answer = artworkAnswers[q.id];
      if (q.question_type === "open_answer") {
        return typeof answer === "string" && answer.trim().length > 0;
      }
      return answer !== null && answer !== undefined;
    });
  };

  const handleNext = () => {
    if (currentIndex < artworks.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      // Store answers in sessionStorage and navigate to complete
      sessionStorage.setItem(
        `survey_${survey.id}_answers`,
        JSON.stringify(answers)
      );
      navigate(`/surveys/${survey.id}/complete`);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  if (artworks.length === 0) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <h1 className="font-serif text-2xl font-semibold mb-2">No Artwork</h1>
          <p className="text-muted-foreground">This survey has no artwork to evaluate.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between mb-2">
            <h1 className="font-serif text-lg font-semibold truncate">
              {survey.title}
            </h1>
            <span className="text-sm text-muted-foreground">
              {currentIndex + 1} of {artworks.length}
            </span>
          </div>
          <Progress value={progress} className="h-1" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="grid md:grid-cols-2 gap-8">
          {/* Artwork Display */}
          <div>
            <div className="aspect-square bg-muted rounded overflow-hidden mb-4">
              <img
                src={currentArtwork.image_data}
                alt={currentArtwork.title}
                className="w-full h-full object-contain"
              />
            </div>
            <h2 className="font-serif text-xl font-semibold">
              {currentArtwork.title}
            </h2>
            {currentArtwork.artist_name && (
              <p className="text-muted-foreground">{currentArtwork.artist_name}</p>
            )}
            {currentArtwork.description && (
              <p className="text-sm text-muted-foreground mt-2">
                {currentArtwork.description}
              </p>
            )}
          </div>

          {/* Questions */}
          <div className="space-y-6">
            {questions.map((question) => (
              <QuestionInput
                key={question.id}
                question={question}
                value={getAnswer(question.id)}
                onChange={(value) => setAnswer(question.id, value)}
              />
            ))}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex justify-between mt-8 pt-8 border-t border-border">
          <Button
            variant="outline"
            onClick={handlePrevious}
            disabled={currentIndex === 0}
          >
            Previous
          </Button>
          <Button onClick={handleNext} disabled={!canProceed()}>
            {currentIndex === artworks.length - 1 ? "Finish Survey" : "Next Artwork"}
          </Button>
        </div>
      </main>
    </div>
  );
}

function QuestionInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: string | boolean | number | null;
  onChange: (value: string | boolean | number | null) => void;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <Label className="text-base font-medium mb-4 block">
          {question.question_text}
        </Label>

        {question.question_type === "open_answer" && (
          <Textarea
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Your thoughts..."
            rows={3}
          />
        )}

        {question.question_type === "boolean" && (
          <RadioGroup
            value={value === true ? "true" : value === false ? "false" : ""}
            onValueChange={(v) => onChange(v === "true")}
            className="flex gap-4"
          >
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="true" id={`${question.id}-yes`} />
              <Label htmlFor={`${question.id}-yes`}>Yes</Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="false" id={`${question.id}-no`} />
              <Label htmlFor={`${question.id}-no`}>No</Label>
            </div>
          </RadioGroup>
        )}

        {question.question_type === "scale_1_10" && (
          <div className="space-y-3">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>1 - Low</span>
              <span>10 - High</span>
            </div>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChange(n)}
                  className={`
                    flex-1 py-2 text-sm font-medium rounded border transition-colors
                    ${
                      value === n
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border hover:bg-muted"
                    }
                  `}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
