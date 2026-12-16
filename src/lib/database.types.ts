export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      records: {
        Row: {
          id: string;
          user_id: string;
          date: string | null;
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
      health_cards: {
        Row: {
          id: string;
          user_id: string;
          medications: Json;
          allergies: Json;
          conditions: Json;
          family_history: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          medications?: Json;
          allergies?: Json;
          conditions?: Json;
          family_history?: Json;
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
  };
}
