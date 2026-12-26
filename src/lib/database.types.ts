export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      records: {
        Row: {
          id: string;
          user_id: string;
          date: string | null;
          end_date: string | null;
          category: string;
          title: string;
          note: string | null;
          original: string | null;
          hospital: string | null;
          doctor: string | null;
          cost: string | null;
          planned: boolean;
          date_note: string | null;
          photos: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          date?: string | null;
          end_date?: string | null;
          category: string;
          title: string;
          note?: string | null;
          original?: string | null;
          hospital?: string | null;
          doctor?: string | null;
          cost?: string | null;
          planned?: boolean;
          date_note?: string | null;
          photos?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          date?: string | null;
          end_date?: string | null;
          category?: string;
          title?: string;
          note?: string | null;
          original?: string | null;
          hospital?: string | null;
          doctor?: string | null;
          cost?: string | null;
          planned?: boolean;
          date_note?: string | null;
          photos?: string[];
          updated_at?: string;
        };
      };
      profiles: {
        Row: {
          id: string;
          email: string | null;
          username: string | null;
          nickname: string | null;
          terms_agreed_at: string | null;
          sensitive_agreed_at: string | null;
          ai_transfer_agreed: boolean;
          marketing_agreed: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email?: string | null;
          username?: string | null;
          nickname?: string | null;
          terms_agreed_at?: string | null;
          sensitive_agreed_at?: string | null;
          ai_transfer_agreed?: boolean;
          marketing_agreed?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email?: string | null;
          username?: string | null;
          nickname?: string | null;
          terms_agreed_at?: string | null;
          sensitive_agreed_at?: string | null;
          ai_transfer_agreed?: boolean;
          marketing_agreed?: boolean;
          updated_at?: string;
        };
      };
      health_cards: {
        Row: {
          id: string;
          user_id: string;
          medications: Json;
          allergies: Json;
          conditions: Json;
          family_history: Json;
          past_medications: Json;
          supplements: Json;
          vaccinations: Json;
          specialty_cards: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          medications?: Json;
          allergies?: Json;
          conditions?: Json;
          family_history?: Json;
          past_medications?: Json;
          supplements?: Json;
          vaccinations?: Json;
          specialty_cards?: Json;
          updated_at?: string;
        };
        Update: {
          medications?: Json;
          allergies?: Json;
          conditions?: Json;
          family_history?: Json;
          updated_at?: string;
        };
      };
    };
    Functions: {
      check_username_available: {
        Args: { target_username: string };
        Returns: boolean;
      };
      find_username_by_email: {
        Args: { target_email: string };
        Returns: string | null;
      };
    };
  };
}
