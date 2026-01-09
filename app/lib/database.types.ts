export type QuestionType = "open_answer" | "boolean" | "scale_1_10";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          name: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          name?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          name?: string | null;
          created_at?: string;
        };
      };
      collections: {
        Row: {
          id: string;
          creator_id: string;
          title: string | null;
          description: string | null;
          is_open_for_submissions: boolean;
          created_at: string;
          closed_at: string | null;
        };
        Insert: {
          id?: string;
          creator_id: string;
          title?: string | null;
          description?: string | null;
          is_open_for_submissions?: boolean;
          created_at?: string;
          closed_at?: string | null;
        };
        Update: {
          id?: string;
          creator_id?: string;
          title?: string | null;
          description?: string | null;
          is_open_for_submissions?: boolean;
          created_at?: string;
          closed_at?: string | null;
        };
      };
      collection_invites: {
        Row: {
          id: string;
          collection_id: string;
          email: string;
          invited_at: string;
          accepted_at: string | null;
          user_id: string | null;
        };
        Insert: {
          id?: string;
          collection_id: string;
          email: string;
          invited_at?: string;
          accepted_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          id?: string;
          collection_id?: string;
          email?: string;
          invited_at?: string;
          accepted_at?: string | null;
          user_id?: string | null;
        };
      };
      artworks: {
        Row: {
          id: string;
          collection_id: string;
          contributor_id: string;
          title: string;
          artist_name: string | null;
          description: string | null;
          image_data: string;
          image_mime_type: string;
          source_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          collection_id: string;
          contributor_id: string;
          title: string;
          artist_name?: string | null;
          description?: string | null;
          image_data: string;
          image_mime_type: string;
          source_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          collection_id?: string;
          contributor_id?: string;
          title?: string;
          artist_name?: string | null;
          description?: string | null;
          image_data?: string;
          image_mime_type?: string;
          source_url?: string | null;
          created_at?: string;
        };
      };
      surveys: {
        Row: {
          id: string;
          collection_id: string;
          creator_id: string;
          title: string;
          is_open: boolean;
          ai_summary: string | null;
          created_at: string;
          closed_at: string | null;
        };
        Insert: {
          id?: string;
          collection_id: string;
          creator_id: string;
          title: string;
          is_open?: boolean;
          ai_summary?: string | null;
          created_at?: string;
          closed_at?: string | null;
        };
        Update: {
          id?: string;
          collection_id?: string;
          creator_id?: string;
          title?: string;
          is_open?: boolean;
          ai_summary?: string | null;
          created_at?: string;
          closed_at?: string | null;
        };
      };
      questions: {
        Row: {
          id: string;
          survey_id: string;
          question_text: string;
          question_type: QuestionType;
          order_index: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          survey_id: string;
          question_text: string;
          question_type: QuestionType;
          order_index: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          survey_id?: string;
          question_text?: string;
          question_type?: QuestionType;
          order_index?: number;
          created_at?: string;
        };
      };
      survey_responses: {
        Row: {
          id: string;
          survey_id: string;
          respondent_email: string | null;
          respondent_name: string | null;
          respondent_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          survey_id: string;
          respondent_email?: string | null;
          respondent_name?: string | null;
          respondent_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          survey_id?: string;
          respondent_email?: string | null;
          respondent_name?: string | null;
          respondent_id?: string | null;
          created_at?: string;
        };
      };
      answers: {
        Row: {
          id: string;
          response_id: string;
          question_id: string;
          artwork_id: string;
          answer_text: string | null;
          answer_boolean: boolean | null;
          answer_scale: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          response_id: string;
          question_id: string;
          artwork_id: string;
          answer_text?: string | null;
          answer_boolean?: boolean | null;
          answer_scale?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          response_id?: string;
          question_id?: string;
          artwork_id?: string;
          answer_text?: string | null;
          answer_boolean?: boolean | null;
          answer_scale?: number | null;
          created_at?: string;
        };
      };
    };
  };
}

// Helper types
export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type InsertTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type UpdateTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];

export type Profile = Tables<"profiles">;
export type Collection = Tables<"collections">;
export type CollectionInvite = Tables<"collection_invites">;
export type Artwork = Tables<"artworks">;
export type Survey = Tables<"surveys">;
export type Question = Tables<"questions">;
export type SurveyResponse = Tables<"survey_responses">;
export type Answer = Tables<"answers">;
