export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      package_events: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          id: number
          package_id: string
          snapshot: Json
        }
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          id?: number
          package_id: string
          snapshot: Json
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          id?: number
          package_id?: string
          snapshot?: Json
        }
        Relationships: []
      }
      packages: {
        Row: {
          archived_at: string | null
          batch_id: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          category: Database["public"]["Enums"]["pkg_category"]
          code: string
          created_at: string
          created_by: string
          created_by_email: string | null
          district: string | null
          id: string
          notes: string | null
          returned_at: string | null
          returned_by_email: string | null
          status: Database["public"]["Enums"]["pkg_status"]
          updated_at: string
          weight_kg: number | null
        }
        Insert: {
          archived_at?: string | null
          batch_id?: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          category: Database["public"]["Enums"]["pkg_category"]
          code: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          district?: string | null
          id?: string
          notes?: string | null
          returned_at?: string | null
          returned_by_email?: string | null
          status?: Database["public"]["Enums"]["pkg_status"]
          updated_at?: string
          weight_kg?: number | null
        }
        Update: {
          archived_at?: string | null
          batch_id?: string | null
          carrier?: Database["public"]["Enums"]["carrier"]
          category?: Database["public"]["Enums"]["pkg_category"]
          code?: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          district?: string | null
          id?: string
          notes?: string | null
          returned_at?: string | null
          returned_by_email?: string | null
          status?: Database["public"]["Enums"]["pkg_status"]
          updated_at?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "packages_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "return_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      return_batches: {
        Row: {
          carrier: Database["public"]["Enums"]["carrier"]
          created_at: string
          created_by: string
          created_by_email: string | null
          id: string
          label: string
          package_count: number
        }
        Insert: {
          carrier: Database["public"]["Enums"]["carrier"]
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          label: string
          package_count?: number
        }
        Update: {
          carrier?: Database["public"]["Enums"]["carrier"]
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          label?: string
          package_count?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      carrier: "shopee" | "imile" | "total_express"
      pkg_category: "avaria" | "duplicado" | "pudo" | "devolucao"
      pkg_status: "pendente" | "devolvido"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      carrier: ["shopee", "imile", "total_express"],
      pkg_category: ["avaria", "duplicado", "pudo", "devolucao"],
      pkg_status: ["pendente", "devolvido"],
    },
  },
} as const
